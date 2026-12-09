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
  batchAt: number | null;
  remindersSynced: boolean;
}

const READABLE_CODES = [
  'functions/invalid-argument',
  'functions/not-found',
  'functions/permission-denied',
  'functions/failed-precondition',
];

const getRestoreErrorMessage = (error: unknown) => {
  const code = error instanceof FirebaseError ? error.code : null;
  if (
    code === 'functions/unavailable' ||
    code === 'functions/deadline-exceeded'
  ) {
    return "We couldn't reach the server to restore this version. Check your connection and try again.";
  }
  if (code !== null && READABLE_CODES.includes(code)) {
    return getErrorMessage(error, "We couldn't restore this version.");
  }
  return 'Something went wrong while restoring this version. Give it another try in a moment.';
};

export type RestoreOutcome =
  | { kind: 'done'; result: RestoreResult }
  | { kind: 'failed'; message: string; raw: string };

interface RestoreRequest {
  tripId: string;
  at: number;
  dryRun: boolean;
  /** The restored version's name, kept in the name of the version saved first. */
  name: string | null;
  /** When set, the restore refuses if anything changed after this moment (an undo's guard). */
  latestAt: number | null;
}

/** Restores the itinerary to how it stood at `at`; with `dryRun` it only says what would change. */
export const restoreTripVersion = async (
  request: RestoreRequest,
): Promise<RestoreOutcome> => {
  try {
    const call = httpsCallable<RestoreRequest, RestoreResult>(
      functions,
      'restoreWaypointTripVersion',
    );
    const { data } = await call(request);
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

/** What a restore changes, in one short line, or null when the plan already matches. */
export const describeRestoreEffect = (counts: RestoreCounts): string | null => {
  const { moveBack, comeBack, archive } = counts;
  const parts = [
    moveBack > 0 ? `moves ${count(moveBack, 'item', 'items')} back` : null,
    comeBack > 0
      ? `brings back ${count(comeBack, 'archived event', 'archived events')}`
      : null,
    archive > 0 ? `archives ${count(archive, 'event', 'events')}` : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return null;
  const line = parts.join(', ');
  return `This ${line}.`;
};

/** A warning when an event the restore archives has a to-do or expense linked to it. */
export const describeRestoreLinked = ({
  archiveLinked,
}: RestoreCounts): string | null =>
  archiveLinked === 0
    ? null
    : `${archiveLinked === 1 ? 'One event it archives has' : `${archiveLinked} events it archives have`} a to-do or expense linked. The link stays, on the archived event.`;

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
