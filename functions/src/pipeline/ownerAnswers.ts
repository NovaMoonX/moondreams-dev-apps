import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { toAnswerId, toItemKey } from './ownerItemKey.js';

if (getApps().length === 0) {
  initializeApp();
}

export type OwnerAnswerKind = 'answered' | 'done' | 'skipped';

const MAX_LISTED = 500;

// Admin SDK only: no rule matches these paths, so no client reads or writes them, the admin's included.
const itemsOf = (prNumber: number) =>
  getFirestore().collection(`pipeline/ownerAnswers/prs/${prNumber}/items`);

/** Records that the owner answered, or settled, these lines of a pull request on the dashboard. Called only after `assertAdmin`. */
export const recordOwnerAnswers = async (
  prNumber: number,
  texts: string[],
  kind: OwnerAnswerKind,
  uid: string,
) => {
  const keys = Array.from(new Set(texts.map(toItemKey).filter((key) => key !== '')));
  if (keys.length === 0) return;
  const batch = getFirestore().batch();
  const at = Date.now();
  keys.forEach((key) =>
    batch.set(itemsOf(prNumber).doc(toAnswerId(key)), { key, kind, at, uid, prNumber }),
  );
  await batch.commit();
};

/** Takes back an owner's record when they reopen the line on the dashboard. */
export const forgetOwnerAnswer = async (prNumber: number, text: string) => {
  const key = toItemKey(text);
  if (key === '') return;
  await itemsOf(prNumber).doc(toAnswerId(key)).delete();
};

/** The ids of every line the owner has answered on a pull request. */
export const readAnsweredIds = async (prNumber: number) =>
  new Set(
    (await itemsOf(prNumber).select().limit(MAX_LISTED).get()).docs.map((doc) => doc.id),
  );

const readPrNumber = (data: unknown) => {
  const prNumber =
    typeof data === 'object' && data !== null ? (data as { prNumber?: unknown }).prNumber : null;
  if (typeof prNumber !== 'number' || !Number.isInteger(prNumber) || prNumber <= 0 || prNumber > 10_000_000) {
    throw new HttpsError('invalid-argument', 'Bad pull request number.');
  }
  return prNumber;
};

/**
 * Open to anyone, for the `Owner review` check: which owner lines of a pull request have an answer, as hashed ids only.
 * It reads and returns no words, no answer and no one's identity, and writes nothing.
 */
export const readOwnerReviewAnswers = onCall(
  { region: 'us-central1', maxInstances: 3, timeoutSeconds: 30 },
  async (request) => {
    const prNumber = readPrNumber(request.data);
    try {
      return { prNumber, answered: Array.from(await readAnsweredIds(prNumber)) };
    } catch (error) {
      logger.error('readOwnerReviewAnswers: read failed', error instanceof Error ? error.name : 'unknown');
      throw new HttpsError('unavailable', "Couldn't read the answers.");
    }
  },
);
