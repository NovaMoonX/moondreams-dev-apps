import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';

export interface ChangeChecklistLabelInput {
  tripId: string;
  from: string;
  /** `null` removes the label. */
  to: string | null;
}

// The function's own sentences are written for people; anything else reaches the client as "internal".
const READABLE_CODES = [
  'functions/unauthenticated',
  'functions/permission-denied',
  'functions/not-found',
  'functions/already-exists',
  'functions/failed-precondition',
  'functions/invalid-argument',
];

/** Renames a saved checklist label on every to-do that carries it, or removes an unused one. */
export async function changeChecklistLabel(
  input: ChangeChecklistLabelInput,
): Promise<number> {
  try {
    const change = httpsCallable<
      ChangeChecklistLabelInput,
      { changedCount: number }
    >(functions, 'changeWaypointChecklistLabel');
    return (await change(input)).data.changedCount;
  } catch (error) {
    throw new Error(
      error instanceof FirebaseError && READABLE_CODES.includes(error.code)
        ? error.message
        : "We couldn't change that label. Check your connection and try again.",
      { cause: error },
    );
  }
}
