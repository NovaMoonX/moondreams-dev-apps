import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { toAnswerId } from './ownerItemKey.js';
import type { Undo } from './ownerRecordOrder.js';

if (getApps().length === 0) {
  initializeApp();
}

export type OwnerAnswerKind = 'answered' | 'done' | 'skipped';

/** More than one pull request's owner lines ever need; a pull request with more reads as unanswered, never as answered. */
export const MAX_LISTED = 100;

// Admin SDK only: no rule matches these paths, so no client reads or writes them, the admin's included.
const itemsOf = (prNumber: number) =>
  getFirestore().collection(`pipeline/ownerAnswers/prs/${prNumber}/items`);

// What each record was before a change, so a GitHub step that fails can put every one back.
const readBefore = async (prNumber: number, keys: string[]) => {
  const refs = keys.map((key) => itemsOf(prNumber).doc(toAnswerId(key)));
  const snapshots = refs.length === 0 ? [] : await getFirestore().getAll(...refs);
  return refs.map((ref, index) => ({ ref, data: snapshots[index]?.exists ? (snapshots[index].data() as DocumentData) : null }));
};

const toUndo = (before: Awaited<ReturnType<typeof readBefore>>): Undo => async () => {
  const batch = getFirestore().batch();
  before.forEach(({ ref, data }) => (data === null ? batch.delete(ref) : batch.set(ref, data)));
  await batch.commit();
};

/**
 * Records that the owner answered, or settled, these owner lines of a pull request on the dashboard, by their record keys
 * (`findRecordKeys`, read from GitHub just before). Called only after `assertAdmin`; returns how to take it back.
 */
export const writeOwnerRecords = async (
  prNumber: number,
  recordKeys: string[],
  kind: OwnerAnswerKind,
  uid: string,
): Promise<Undo> => {
  const keys = Array.from(new Set(recordKeys.filter((key) => key !== '')));
  if (keys.length === 0) return async () => undefined;
  const before = await readBefore(prNumber, keys);
  const batch = getFirestore().batch();
  const at = Date.now();
  before.forEach(({ ref }, index) => batch.set(ref, { key: keys[index], kind, at, uid, prNumber }));
  await batch.commit();
  return toUndo(before);
};

/** Takes back the owner's records when they reopen a line on the dashboard; returns how to put them back. */
export const forgetOwnerRecords = async (prNumber: number, recordKeys: string[]): Promise<Undo> => {
  const keys = Array.from(new Set(recordKeys.filter((key) => key !== '')));
  if (keys.length === 0) return async () => undefined;
  const before = await readBefore(prNumber, keys);
  const batch = getFirestore().batch();
  before.forEach(({ ref }) => batch.delete(ref));
  await batch.commit();
  return toUndo(before);
};

class TooManyAnswers extends Error {}

/** The ids of every line the owner has answered on a pull request; more than `MAX_LISTED` is an error, so nothing is left out unseen. */
export const readAnsweredIds = async (prNumber: number) => {
  const { docs } = await itemsOf(prNumber).select().limit(MAX_LISTED + 1).get();
  if (docs.length > MAX_LISTED) throw new TooManyAnswers(`more than ${MAX_LISTED} answers`);
  return new Set(docs.map((doc) => doc.id));
};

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
      if (error instanceof TooManyAnswers) {
        throw new HttpsError('resource-exhausted', `More than ${MAX_LISTED} answers on one pull request.`);
      }
      logger.error('readOwnerReviewAnswers: read failed', error instanceof Error ? error.name : 'unknown');
      throw new HttpsError('unavailable', "Couldn't read the answers.");
    }
  },
);
