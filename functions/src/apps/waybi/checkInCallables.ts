import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  getDatabase,
  ServerValue,
  type Reference,
} from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import {
  ASK_GAP_MS,
  answer,
  ask,
  askPush,
  replyFor,
  type Answer,
  type CheckInStore,
} from './checkIn.js';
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
  directBetween: async (a, b, nowMs) => {
    const [ab, ba] = await Promise.all([
      root.child(`waybi/direct/${a}/${b}/until`).get(),
      root.child(`waybi/direct/${b}/${a}/until`).get(),
    ]);
    return [ab.val(), ba.val()].some((u) => typeof u === 'number' && u > nowMs);
  },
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
  writeDirect: async (owner, viewer, untilMs) => {
    const ref = root.child(`waybi/direct/${owner}/${viewer}`);
    const before = (await ref.child('createdAt').get()).val();
    await ref.update({
      until: untilMs,
      createdAt: typeof before === 'number' ? before : ServerValue.TIMESTAMP,
    });
  },
});

async function nameOf(uid: string): Promise<string> {
  try {
    return (await getAuth().getUser(uid)).displayName ?? '';
  } catch (error) {
    logger.warn('waybi.checkIn.nameFailed', { error: String(error) });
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
  if (!result.ok) {
    throw new HttpsError(
      result.reason === 'tooSoon'
        ? 'resource-exhausted'
        : 'failed-precondition',
      'Not asked.',
      {
        reason: result.reason,
      },
    );
  }
  const sent = await pushToWaybi(
    root,
    [to],
    askPush(await nameOf(asker), asker),
  );
  logger.info('waybi.checkIn.asked', { sent: sent.sent });
  // The asker's phone says when the person has no phone that can hear it yet.
  return { delivered: sent.sent > 0 };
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
  if (!result.ok)
    throw new HttpsError('failed-precondition', 'Not answered.', {
      reason: result.reason,
    });
  const reply = replyFor(choice as Answer);
  if (reply) await pushToWaybi(root, [from], reply(await nameOf(owner), owner));
  return { liveUntil: result.liveUntil ?? null };
});
