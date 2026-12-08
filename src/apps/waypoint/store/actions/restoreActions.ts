import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';
import { getErrorMessage } from '@/utils';

export interface RestoreCounts {
  moveBack: number;
  comeBack: number;
  archive: number;
  archiveLinked: number;
  keptAdded: number;
  deletedSince: number;
}

export interface RestoreResult {
  dryRun: boolean;
  counts: RestoreCounts;
  writes: number;
  versionId: string | null;
  versionAt: number | null;
  batchId: string | null;
}

const READABLE_CODES = [
  'functions/invalid-argument',
  'functions/not-found',
  'functions/permission-denied',
  'functions/failed-precondition',
];

const getRestoreErrorMessage = (error: unknown) => {
  const code = error instanceof FirebaseError ? error.code : null;
  if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded') {
    return "We couldn't reach the server to restore this version. Check your connection and try again.";
  }
  if (code !== null && READABLE_CODES.includes(code)) {
    return getErrorMessage(error, "We couldn't restore this version.");
  }
  return "Something went wrong while restoring this version. Give it another try in a moment.";
};

export type RestoreOutcome =
  | { kind: 'done'; result: RestoreResult }
  | { kind: 'failed'; message: string; raw: string };

/** Restores the itinerary to how it stood at `at`; with `dryRun` it only says what would change. */
export const restoreTripVersion = async (
  tripId: string,
  at: number,
  dryRun: boolean,
): Promise<RestoreOutcome> => {
  try {
    const call = httpsCallable<
      { tripId: string; at: number; dryRun: boolean },
      RestoreResult
    >(functions, 'restoreWaypointTripVersion');
    const { data } = await call({ tripId, at, dryRun });
    return { kind: 'done', result: data };
  } catch (error) {
    return {
      kind: 'failed',
      message: getRestoreErrorMessage(error),
      raw: error instanceof Error ? error.message : String(error),
    };
  }
};

const count = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

/** What a restore does (or did), in one line, or null when the plan already matches. */
export const describeRestoreEffect = (counts: RestoreCounts, isDone = false): string | null => {
  const { moveBack, comeBack, archive, archiveLinked } = counts;
  const goes = isDone ? 'went' : moveBack === 1 ? 'goes' : 'go';
  const comes = isDone ? 'came' : comeBack === 1 ? 'comes' : 'come';
  const is = isDone ? (archive === 1 ? 'was' : 'were') : archive === 1 ? 'is' : 'are';
  const linked = archiveLinked > 0 ? ` (${count(archiveLinked, 'has', 'have')} a to-do or expense linked)` : '';
  const parts = [
    moveBack > 0 ? `${count(moveBack, 'item', 'items')} ${goes} back to how ${moveBack === 1 ? 'it was' : 'they were'}` : null,
    comeBack > 0 ? `${count(comeBack, 'archived event', 'archived events')} ${comes} back` : null,
    archive > 0 ? `${count(archive, 'event', 'events')} ${is} archived${linked}` : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return null;
  return `${parts.join(', ')}.`;
};

/** What a restore leaves alone, beyond travel info, the checklist and money. */
export const describeRestoreKept = (counts: RestoreCounts): string[] =>
  [
    counts.keptAdded > 0
      ? `${count(counts.keptAdded, 'stay or rental', 'stays and rentals')} added since ${counts.keptAdded === 1 ? 'stays' : 'stay'} as ${counts.keptAdded === 1 ? 'it is' : 'they are'}.`
      : null,
    counts.deletedSince > 0
      ? `${count(counts.deletedSince, 'item', 'items')} deleted since ${counts.deletedSince === 1 ? "isn't" : "aren't"} brought back.`
      : null,
  ].filter((line): line is string => line !== null);
