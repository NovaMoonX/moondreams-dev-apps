import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';

export type RemindFrom = 'PEOPLE' | 'DUES' | 'TODO';

export interface RemindInput {
  tripId: string;
  targetUid: string;
  from: RemindFrom;
  itemId: string | null;
}

/** `ALREADY` is a reminder sent earlier today by this person. */
export type RemindOutcome = 'SENT' | 'HELD' | 'ALREADY';

// The function's own sentences are written for people; anything else reaches the client as "internal".
const READABLE_CODES = [
  'functions/unauthenticated',
  'functions/permission-denied',
  'functions/not-found',
  'functions/failed-precondition',
  'functions/invalid-argument',
];

export async function remindMember(input: RemindInput): Promise<RemindOutcome> {
  try {
    const remind = httpsCallable<RemindInput, { status: 'SENT' | 'HELD' }>(
      functions,
      'remindWaypointMember',
    );
    return (await remind(input)).data.status;
  } catch (error) {
    if (
      error instanceof FirebaseError &&
      error.code === 'functions/already-exists'
    ) {
      return 'ALREADY';
    }
    throw new Error(
      error instanceof FirebaseError && READABLE_CODES.includes(error.code)
        ? error.message
        : "We couldn't send that reminder. Check your connection and try again.",
      { cause: error },
    );
  }
}
