import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase, type Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { askDelivery } from './blocks.js';
import { dayKey, zoneOrDefault } from './historyDays.js';
import {
  HISTORY_ASK_GAP_MS,
  answerDayAsk,
  askForDay,
  dayAskPush,
  dayYesPush,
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
  delivery: (from, to) =>
    askDelivery(
      { read: async (path) => (await root.child(path).get()).val() },
      from,
      to,
    ),
  circlesOf: async (uid) =>
    keysOf((await root.child(`waybi/userCircles/${uid}`).get()).val()),
  turnedOff: async (owner, asker) =>
    (await root.child(`waybi/lookSettings/${owner}/${asker}`).get()).val() ===
    'never',
  dayReaches: async (owner, asker) =>
    typeof (
      await root.child(`waybi/access/${owner}/${asker}/history/via`).get()
    ).val() === 'string',
  asksSince: async (owner, sinceMs, asker) => {
    // One entry per asker, and a person shares circles with at most a few hundred people.
    const [asks, blocks] = await Promise.all([
      root.child(`waybi/historyAsks/${owner}`).get(),
      root.child(`waybi/blocks/${owner}`).get(),
    ]);
    const all = asks.val() as Record<string, { askedAt?: unknown }> | null;
    const blocked = keysOf(blocks.val());
    return Object.entries(all ?? {}).filter(
      ([from, r]) =>
        typeof r?.askedAt === 'number' &&
        r.askedAt >= sinceMs &&
        (from === asker || !blocked.includes(from)),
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
  const result = await askForDay(store(root), asker, to, Date.now());
  if (!result.ok) refuse(result.reason, 'Not asked.');
  const sent = await tryPush(async () =>
    pushToWaybi(root, [to], dayAskPush(await nameOf(asker), asker), {
      rehearse: result.ok && result.rehearse,
    }),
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
        pushToWaybi(root, [from], dayYesPush(await nameOf(owner), owner), {
          rehearse: result.ok && result.rehearse,
        }),
      )
    : 0;
  logger.info('waybi.dayAsk.answered', { answer: choice, sent });
  return { day: result.day ?? null };
});
