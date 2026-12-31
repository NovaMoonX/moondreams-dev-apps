import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase, type Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { askDelivery } from './blocks.js';
import { dayKey, zoneOrDefault } from './historyDays.js';
import { mayHaveCopies, readFacts } from './historyShare.js';
import { shareStore } from './syncDaySharing.js';
import {
  HISTORY_ASK_GAP_MS,
  answerDayAsk,
  askForDay,
  dayAskPush,
  dayYesPush,
  forgetYesesNoLongerShared,
  type DayAskRetentionStore,
  type HistoryAnswer,
  type HistoryAskStore,
} from './historyAsk.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;
const keysOf = (v: unknown) =>
  v && typeof v === 'object' ? Object.keys(v) : [];

const store = (root: Reference): HistoryAskStore => ({
  circlesOf: async (uid) =>
    keysOf((await root.child(`waybi/userCircles/${uid}`).get()).val()),
  // Day sharing turned off for this one person: an ask from them is refused like any other.
  turnedOff: async (owner, asker) =>
    (await root.child(`waybi/historyOff/${owner}/people/${asker}`).get()).val() === true,
  // They already get the person's days (a copy is written for them), so there's nothing to ask.
  dayReaches: async (owner, asker) =>
    mayHaveCopies(await readFacts(shareStore(root), owner, asker)),
  asksSince: async (owner, sinceMs) => {
    // One entry per asker, and a person shares circles with at most a few hundred people.
    const all = (
      await root.child(`waybi/historyAsks/${owner}`).get()
    ).val() as Record<string, { askedAt?: unknown }> | null;
    return Object.values(all ?? {}).filter(
      (r) => typeof r?.askedAt === 'number' && r.askedAt >= sinceMs,
    ).length;
  },
  readAsk: async (owner, asker) =>
    (await root.child(`waybi/historyAsks/${owner}/${asker}`).get()).val(),
  claimAsk: async (owner, asker, nowMs) => {
    // The first pass may run on a cached null: "leave it" returns what it was given, so the server's value decides.
    const r = await root
      .child(`waybi/historyAsks/${owner}/${asker}`)
      .transaction(
        (now: { askedAt?: unknown } | null) =>
          now &&
          typeof now.askedAt === 'number' &&
          nowMs - now.askedAt < HISTORY_ASK_GAP_MS
            ? now
            : { askedAt: nowMs },
        undefined,
        false,
      );
    return r.committed && r.snapshot.val()?.askedAt === nowMs;
  },
  claimAnswer: async (owner, asker, choice, nowMs) => {
    const r = await root
      .child(`waybi/historyAsks/${owner}/${asker}`)
      .transaction(
        (now: { askedAt?: number; answer?: HistoryAnswer } | null) =>
          now && !now.answer
            ? { ...now, answer: choice, answeredAt: nowMs }
            : now,
        undefined,
        false,
      );
    return (
      r.committed &&
      r.snapshot.val()?.answeredAt === nowMs &&
      r.snapshot.val()?.answer === choice
    );
  },
  todayFor: async (owner, nowMs) =>
    dayKey(
      nowMs,
      zoneOrDefault(
        (await root.child(`waybi/history/${owner}/zone`).get()).val(),
      ),
    ),
  writeYes: async (owner, viewer, choice) => {
    await root.child(`waybi/historyYes/${owner}/${viewer}`).set(choice);
  },
  writeStartIfNone: async (owner, choice) => {
    await root
      .child(`waybi/historyStart/${owner}`)
      .transaction((now: unknown) => now ?? choice, undefined, false);
  },
});

const CODES: Record<
  string,
  | 'invalid-argument'
  | 'not-found'
  | 'resource-exhausted'
  | 'failed-precondition'
> = {
  badAnswer: 'invalid-argument',
  noAsk: 'not-found',
  tooSoon: 'resource-exhausted',
  tooManyAsks: 'resource-exhausted',
};
const refuse = (reason: string, message: string): never => {
  logger.info('waybi.dayAsk.refused', { reason });
  // Never (`turnedOff`) reads like any other refusal to the asker, so it is never told apart.
  const code = reason === 'turnedOff' ? 'resource-exhausted' : CODES[reason];
  throw new HttpsError(code ?? 'failed-precondition', message, {
    reason: reason === 'turnedOff' ? 'tooSoon' : reason,
  });
};

/** A push that fails after the ask or answer was recorded never turns the call into an error. */
async function tryPush(send: () => Promise<{ sent: number }>): Promise<number> {
  try {
    return (await send()).sent;
  } catch (error) {
    logger.warn('waybi.dayAsk.pushFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return 0;
  }
}

async function nameOf(uid: string): Promise<string> {
  try {
    return (await getAuth().getUser(uid)).displayName ?? '';
  } catch (error) {
    logger.warn('waybi.dayAsk.nameFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return '';
  }
}

const OPTIONS = { region: 'us-central1', timeoutSeconds: 30 } as const;

/** Signed in only. Asks `to` to share their day: records the ask (once per 7 days per pair) and notifies them. */
export const askWaybiDay = onCall(OPTIONS, async (request) => {
  const asker = request.auth?.uid;
  if (!asker) throw new HttpsError('unauthenticated', 'Sign in to ask.');
  const to = request.data?.to;
  if (typeof to !== 'string' || !UID.test(to))
    throw new HttpsError('invalid-argument', 'Who to ask is missing.');
  const root = getDatabase().ref();
  // Blocks both ways, as a check-in ask goes (blocks.ts): the asker can't ask someone they blocked.
  const delivery = await askDelivery(
    { read: async (path) => (await root.child(path).get()).val() },
    asker,
    to,
  );
  if (delivery === 'refuse')
    throw new HttpsError('failed-precondition', 'Not asked.');
  const result = await askForDay(store(root), asker, to, Date.now());
  if (!result.ok) refuse(result.reason, 'Not asked.');
  // Someone the person blocked: the ask looks sent to them and goes unanswered, and nobody is notified (#1911's rule,
  // the owner's yes Dec 31). It's kept answered Not now, so it never shows in the person's own list of asks.
  if (delivery === 'rehearse') {
    await store(root).claimAnswer(to, asker, 'notNow', Date.now());
    logger.info('waybi.dayAsk.asked', { sent: 0 });
    return { asked: true };
  }
  const sent = await tryPush(async () =>
    pushToWaybi(root, [to], dayAskPush(await nameOf(asker), asker)),
  );
  logger.info('waybi.dayAsk.asked', { sent });
  return { asked: true };
});

/** Signed in only. The asked person's answer: Yes (their day, for this one person, from today on) or Not now. */
export const answerWaybiDay = onCall(OPTIONS, async (request) => {
  const owner = request.auth?.uid;
  if (!owner) throw new HttpsError('unauthenticated', 'Sign in to answer.');
  const from = request.data?.from;
  if (typeof from !== 'string' || !UID.test(from))
    throw new HttpsError('invalid-argument', 'Whose ask is missing.');
  const root = getDatabase().ref();
  const choice = request.data?.answer;
  const result = await answerDayAsk(
    store(root),
    owner,
    from,
    choice,
    Date.now(),
  );
  if (!result.ok) return refuse(result.reason, 'Not answered.');
  const sent = result.tellAsker
    ? await tryPush(async () =>
        pushToWaybi(root, [from], dayYesPush(await nameOf(owner), owner)),
      )
    : 0;
  logger.info('waybi.dayAsk.answered', { answer: choice, sent });
  return { day: result.day ?? null };
});

// The REST API's shallow read gives only a node's keys, without each person's records under it.
async function keysUnder(root: Reference, path: string): Promise<string[]> {
  const keys: string[] = [];
  (await root.child(path).get()).forEach((child) => {
    if (child.key !== null) keys.push(child.key);
  });
  return keys;
}

/** The daily job's and the leave trigger's view of `waybi/historyAsks` and `waybi/historyYes`. */
export const dayAskRetentionStore = (
  root: Reference,
  ownersOf: (path: string) => Promise<string[]> = (path) =>
    keysUnder(root, path),
): DayAskRetentionStore => ({
  askOwners: () => ownersOf('waybi/historyAsks'),
  asksTo: async (owner) =>
    ((await root.child(`waybi/historyAsks/${owner}`).get()).val() ??
      {}) as Record<string, unknown>,
  removeAskIf: async (owner, asker, done) => {
    // The first pass may run on a cached value: "leave it" returns what it was given, so the server's value decides.
    let removed = false;
    const r = await root
      .child(`waybi/historyAsks/${owner}/${asker}`)
      .transaction(
        (now: unknown) => {
          removed = now !== null && done(now);
          return removed ? null : now;
        },
        undefined,
        false,
      );
    return r.committed && removed && !r.snapshot.exists();
  },
  yesOwners: () => ownersOf('waybi/historyYes'),
  yesesOf: async (owner) =>
    keysOf((await root.child(`waybi/historyYes/${owner}`).get()).val()),
  membersOf: async (cid) =>
    keysOf((await root.child(`waybi/circles/${cid}/members`).get()).val()),
  shareACircle: async (a, b) => {
    const [mine, theirs] = await Promise.all([
      keysOf((await root.child(`waybi/userCircles/${a}`).get()).val()),
      keysOf((await root.child(`waybi/userCircles/${b}`).get()).val()),
    ]);
    const both = mine.filter((cid) => theirs.includes(cid));
    // In a circle together means both member records are there, whatever level or break.
    const there = await Promise.all(
      both.map(async (cid) => {
        const [x, y] = await Promise.all([
          root.child(`waybi/circles/${cid}/members/${a}`).get(),
          root.child(`waybi/circles/${cid}/members/${b}`).get(),
        ]);
        return x.exists() && y.exists();
      }),
    );
    return there.some(Boolean);
  },
  removeYeses: async (a, b) => {
    await root.update({
      [`waybi/historyYes/${a}/${b}`]: null,
      [`waybi/historyYes/${b}/${a}`]: null,
    });
  },
});

/**
 * After `uid`'s record in `cid` is removed (syncWaybiCircleMember): a yes to see the other's day between them and
 * anyone they no longer share a circle with is removed. Never throws, so the sharing sync isn't held up.
 */
export async function forgetWaybiDayYesesFor(
  root: Reference,
  cid: string,
  uid: string,
): Promise<number> {
  try {
    const cleared = await forgetYesesNoLongerShared(
      dayAskRetentionStore(root),
      uid,
      cid,
    );
    if (cleared > 0) logger.info('waybi.dayAsk.yesesForgotten', { cleared });
    return cleared;
  } catch (error) {
    logger.warn('waybi.dayAsk.forgetFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return 0;
  }
}
