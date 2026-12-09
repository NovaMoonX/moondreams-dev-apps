import {
  collection,
  query,
  where,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { createFirestoreCollectionListener } from '@/store/listeners/createFirestoreCollectionListener';
import type { TripEmailInvite } from '@apps/waypoint/types';

const EMAIL_INVITES_COLLECTION = collection(
  db,
  'apps',
  'waypoint',
  'emailInvites',
);

// Invitations written before "Not for me" was kept as a mark have no `declinedAt`.
const normalize = (_id: string, data: DocumentData): TripEmailInvite => ({
  ...(data as TripEmailInvite),
  declinedAt: typeof data.declinedAt === 'number' ? data.declinedAt : null,
});

export function startMyEmailInvitesListener(
  email: string | null,
  onChange: (invites: TripEmailInvite[]) => void,
): Unsubscribe {
  if (!email) {
    onChange([]);
    return () => undefined;
  }

  return createFirestoreCollectionListener<TripEmailInvite>({
    query: query(
      EMAIL_INVITES_COLLECTION,
      where('email', '==', email.trim().toLowerCase()),
    ),
    normalize,
    onData: (invites) =>
      onChange(invites.filter((invite) => invite.declinedAt === null)),
    // Someone whose email isn't verified can't read these; that just means no invitations, not an error screen.
    onError: () => onChange([]),
  });
}

export function startTripEmailInvitesListener(
  tripId: string | null,
  onChange: (invites: TripEmailInvite[]) => void,
): Unsubscribe {
  if (!tripId) {
    onChange([]);
    return () => undefined;
  }

  return createFirestoreCollectionListener<TripEmailInvite>({
    query: query(EMAIL_INVITES_COLLECTION, where('tripId', '==', tripId)),
    normalize,
    onData: onChange,
    onError: () => onChange([]),
  });
}

/** Every address this person invited, across trips, for the "From your trips" list. */
export function startSentEmailInvitesListener(
  uid: string,
  onChange: (invites: TripEmailInvite[]) => void,
  onFail: (error: Error) => void,
): Unsubscribe {
  return createFirestoreCollectionListener<TripEmailInvite>({
    query: query(EMAIL_INVITES_COLLECTION, where('invitedBy', '==', uid)),
    normalize,
    onData: onChange,
    onError: onFail,
  });
}
