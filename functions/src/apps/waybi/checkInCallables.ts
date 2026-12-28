import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  getDatabase,
  ServerValue,
  type Reference,
} from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { askDelivery } from './blocks.js';
import {
  answer,
  ask,
  askPush,
  askTimes,
  deliveryOf,
  withAsk,
  replyFor,
  type Answer,
  type CheckInRecord,
  type CheckInStore,
} from './checkIn.js';
import { nameForOthers } from './invites.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;
const keysOf = (v: unknown) =>
  v && typeof v === 'object' ? Object.keys(v) : [];

const store = (root: Reference): CheckInStore => ({
  circlesOf: async (uid) =>
    keysOf((await root.child(`waybi/userCircles/${uid}`).get()).val()),
  sharesWith: async (owner, viewer, nowMs) => {
    const until = (
      await root.child(`waybi/direct/${owner}/${viewer}/until`).get()
    ).val();
    return typeof until === 'number' && until > nowMs;
  },
  asksSince: async (owner, sinceMs, asker) => {
    // One entry per asker (a day of ask times each), and a person shares circles with at most a few hundred people.
    // An ask by someone the person blocked counts only for that asker, so a block gives nothing away.
    const [asks, blocks] = await Promise.all([
      root.child(`waybi/checkIns/${owner}`).get(),
      root.child(`waybi/blocks/${owner}`).get(),
    ]);
    const all = asks.val() as Record<string, unknown> | null;
    const blocked = keysOf(blocks.val());
    return Object.entries(all ?? {})
      .filter(([from]) => from === asker || !blocked.includes(from))
      .reduce<number>((n, [, r]) => n + askTimes(r, sinceMs).length, 0);
  },
  delivery: (from, to) =>
    askDelivery(
      { read: async (path) => (await root.child(path).get()).val() },
      from,
      to,
    ),
  readAsk: async (owner, asker) =>
    (await root.child(`waybi/checkIns/${owner}/${asker}`).get()).val(),
  claimAsk: async (owner, asker, nowMs) => {
    // The first pass may run on a cached null: "leave it" returns what it was given, so the server's value decides.
    // The write replaces the record, which drops the last answer and asks older than a day (`withAsk`).
    const r = await root
      .child(`waybi/checkIns/${owner}/${asker}`)
      .transaction(
        (now: unknown) => withAsk(now, nowMs) ?? now,
        undefined,
        false,
      );
    const written = r.snapshot.val() as CheckInRecord | null;
    return r.committed && written?.askedAt === nowMs ? written : null;
  },
  claimAnswer: async (owner, asker, choice, nowMs) => {
    const r = await root
      .child(`waybi/checkIns/${owner}/${asker}`)
      .transaction(
        (now: { askedAt?: number; answer?: Answer } | null) =>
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
  directUntil: async (owner, viewer) => {
    const v = (
      await root.child(`waybi/direct/${owner}/${viewer}/until`).get()
    ).val();
    return typeof v === 'number' ? v : null;
  },
  writeDirect: async (owner, viewer, untilMs, nowMs) => {
    const ref = root.child(`waybi/direct/${owner}/${viewer}`);
    const before = (await ref.get()).val() as {
      until?: unknown;
      createdAt?: unknown;
    } | null;
    const running = typeof before?.until === 'number' && before.until > nowMs;
    // A share that had ended is a new one: its old note ("At the dentist") and start don't carry over.
    await ref.update(
      running
        ? { until: untilMs }
        : { until: untilMs, createdAt: ServerValue.TIMESTAMP, note: null },
    );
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
  logger.info('waybi.checkIn.refused', { reason });
  throw new HttpsError(CODES[reason] ?? 'failed-precondition', message, {
    reason,
  });
};

type PushReport = { sent: number; failed: number; removed: number };

/** A push that fails after the ask or answer was recorded never turns the call into an error: it answers null. */
async function tryPush(
  send: () => Promise<PushReport>,
): Promise<PushReport | null> {
  try {
    return await send();
  } catch (error) {
    logger.warn('waybi.checkIn.pushFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return null;
  }
}

async function nameOf(uid: string): Promise<string> {
  try {
    return nameForOthers((await getAuth().getUser(uid)).displayName) ?? '';
  } catch (error) {
    logger.warn('waybi.checkIn.nameFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return '';
  }
}

const OPTIONS = { region: 'us-central1', timeoutSeconds: 30 } as const;

/**
 * Signed in only. Asks `to` how they are: records the ask (once per 10 minutes per pair) and sends them a push.
 * Answers `{ askedAt, delivery, delivered, recentAsks }`: when it was asked, whether a phone of theirs got the push
 * (`sent`, `noPhone`, `failed`), and the asker's asks to them in the last 24 hours, this one included. Nothing about
 * how they answer, which only `replyFor` tells.
 */
export const askWaybiCheckIn = onCall(OPTIONS, async (request) => {
  const asker = request.auth?.uid;
  if (!asker) throw new HttpsError('unauthenticated', 'Sign in to ask.');
  const to = request.data?.to;
  if (typeof to !== 'string' || !UID.test(to))
    throw new HttpsError('invalid-argument', 'Who to ask is missing.');
  const root = getDatabase().ref();
  const result = await ask(store(root), asker, to, Date.now());
  if (!result.ok) return refuse(result.reason, 'Not asked.');
  const report = await tryPush(async () =>
    pushToWaybi(root, [to], askPush(await nameOf(asker), asker), {
      rehearse: result.rehearse,
    }),
  );
  const delivery = deliveryOf(report);
  logger.info('waybi.checkIn.asked', {
    sent: report?.sent ?? 0,
    delivery,
    recentAsks: result.recentAsks,
  });
  // The asker's phone says "They got a message at 2:10 PM", or that their phone can't get messages yet.
  return {
    askedAt: result.askedAt,
    delivery,
    delivered: delivery === 'sent',
    recentAsks: result.recentAsks,
  };
});

/** Signed in only. The asked person's answer: Go Live for 1 hour (a one-to-one share), I'm OK or Not now. */
export const answerWaybiCheckIn = onCall(OPTIONS, async (request) => {
  const owner = request.auth?.uid;
  if (!owner) throw new HttpsError('unauthenticated', 'Sign in to answer.');
  const from = request.data?.from;
  if (typeof from !== 'string' || !UID.test(from))
    throw new HttpsError('invalid-argument', 'Whose ask is missing.');
  const root = getDatabase().ref();
  const choice = request.data?.answer;
  const result = await answer(store(root), owner, from, choice, Date.now());
  if (!result.ok) return refuse(result.reason, 'Not answered.');
  const reply = replyFor(choice as Answer);
  const sent = reply
    ? ((
        await tryPush(async () =>
          pushToWaybi(root, [from], reply(await nameOf(owner), owner), {
            rehearse: result.rehearse,
          }),
        )
      )?.sent ?? 0)
    : 0;
  logger.info('waybi.checkIn.answered', { answer: choice, sent });
  return { liveUntil: result.liveUntil ?? null };
});
