import { getDatabase, onValue, ref } from '@react-native-firebase/database';

import { callFunction } from '@/lib/firebase/callable';

// Deleting an account: the person asks, the server dates it 14 days out (`waybi/deletions/{uid}`, which only the
// server writes), and an hourly sweep deletes it then. Until it starts they can cancel; while it stands the rules hide
// their spot from everyone and refuse new spots and day history from their phone.

/** `waybi/deletions/{uid}`: when they asked, when it runs, and when the sweep started (no cancelling after). */
export type PendingDeletion = {
  requestedAt: number;
  deleteAt: number;
  startedAt: number | null;
};

function readPendingDeletion(value: unknown): PendingDeletion | null {
  if (typeof value !== 'object' || value === null) return null;
  const { requestedAt, deleteAt, startedAt } = value as Record<string, unknown>;
  if (typeof requestedAt !== 'number' || typeof deleteAt !== 'number')
    return null;
  return {
    requestedAt,
    deleteAt,
    startedAt: typeof startedAt === 'number' ? startedAt : null,
  };
}

/** The signed-in person's own deletion request, or null when there is none. */
export const watchPendingDeletion = (
  uid: string,
  onChange: (pending: PendingDeletion | null) => void,
  onError: (error: Error) => void,
) =>
  onValue(
    ref(getDatabase(), `waybi/deletions/${uid}`),
    (snapshot) => onChange(readPendingDeletion(snapshot.val())),
    onError,
  );

/**
 * Asks for the account to be deleted; asking again keeps the first date. `places` is what happens to the person's own
 * places in their circles: `leave` leaves them for the others without their name, `take` removes them.
 */
export const requestAccountDeletion = (places: 'leave' | 'take') =>
  callFunction<{ requestedAt: number; deleteAt: number }>(
    'requestWaybiAccountDeletion',
    { places },
  );

/** Takes the request back. Refused with `details.reason` `already-deleting` once the sweep has started. */
export const cancelAccountDeletion = () =>
  callFunction<{ cancelled: true }>('cancelWaybiAccountDeletion', {});

/** The day the account goes, as people say it: "Monday, January 4". */
export const deletionDay = (deleteAt: number) =>
  new Date(deleteAt).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
