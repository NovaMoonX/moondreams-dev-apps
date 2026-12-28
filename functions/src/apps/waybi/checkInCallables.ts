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
  ASK_GAP_MS,
  answer,
  ask,
  askPush,
  replyFor,
  type Answer,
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
    // One entry per asker, and a person shares circles with at most a few hundred people.
    const [asks, blocks] = await Promise.all([
      root.child(`waybi/checkIns/${owner}`).get(),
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
    const r = await root
      .child(`waybi/checkIns/${owner}/${asker}`)
      .transaction(
        (now: { askedAt?: unknown } | null) =>
          now &&
          typeof now.askedAt === 'number' &&
          nowMs - now.askedAt < ASK_GAP_MS
            ? now
            : { askedAt: nowMs },
        undefined,
        false,
      );
    return r.committed && r.snapshot.val()?.askedAt === nowMs;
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

/** A push that fails after the ask or answer was recorded never turns the call into an error. */
async function tryPush(send: () => Promise<{ sent: number }>): Promise<number> {
  try {
    return (await send()).sent;
  } catch (error) {
    logger.warn('waybi.checkIn.pushFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return 0;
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

/** Signed in only. Asks `to` how they are: records the ask (once per 10 minutes per pair) and sends them a push. */
export const askWaybiCheckIn = onCall(OPTIONS, async (request) => {
  const asker = request.auth?.uid;
  if (!asker) throw new HttpsError('unauthenticated', 'Sign in to ask.');
  const to = request.data?.to;
  if (typeof to !== 'string' || !UID.test(to))
    throw new HttpsError('invalid-argument', 'Who to ask is missing.');
  const root = getDatabase().ref();
  const result = await ask(store(root), asker, to, Date.now());
  if (!result.ok) refuse(result.reason, 'Not asked.');
  const sent = await tryPush(async () =>
    pushToWaybi(root, [to], askPush(await nameOf(asker), asker), {
      rehearse: result.ok && result.rehearse,
    }),
  );
  logger.info('waybi.checkIn.asked', { sent });
  // The asker's phone says when the person has no phone that can hear it yet.
  return { delivered: sent > 0 };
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
    ? await tryPush(async () =>
        pushToWaybi(root, [from], reply(await nameOf(owner), owner), {
          rehearse: result.rehearse,
        }),
      )
    : 0;
  logger.info('waybi.checkIn.answered', { answer: choice, sent });
  return { liveUntil: result.liveUntil ?? null };
});
