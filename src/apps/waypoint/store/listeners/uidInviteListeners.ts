import {
  collection,
  query,
  where,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { createFirestoreCollectionListener } from '@/store/listeners/createFirestoreCollectionListener';
import type { TripUidInvite } from '@apps/waypoint/types';

const UID_INVITES_COLLECTION = collection(db, 'apps', 'waypoint', 'uidInvites');

const normalize = (_id: string, data: DocumentData) => data as TripUidInvite;

export function startMyUidInvitesListener(
  uid: string | null,
  onChange: (invites: TripUidInvite[]) => void,
): Unsubscribe {
  if (!uid) {
    onChange([]);
    return () => undefined;
  }

  return createFirestoreCollectionListener<TripUidInvite>({
    query: query(
      UID_INVITES_COLLECTION,
      where('uid', '==', uid),
      where('declinedAt', '==', null),
    ),
    normalize,
    onData: onChange,
    onError: (error) => console.error('Reading uid invitations failed', error),
  });
}

export function startTripUidInvitesListener(
  tripId: string | null,
  onChange: (invites: TripUidInvite[]) => void,
): Unsubscribe {
  if (!tripId) {
    onChange([]);
    return () => undefined;
  }

  return createFirestoreCollectionListener<TripUidInvite>({
    query: query(UID_INVITES_COLLECTION, where('tripId', '==', tripId)),
    normalize,
    onData: onChange,
    onError: (error) => console.error('Reading uid invitations failed', error),
  });
}

/** Every invitation this person sent, across trips, for the "From your trips" list. */
export function startSentUidInvitesListener(
  uid: string,
  onChange: (invites: TripUidInvite[]) => void,
  onFail: (error: Error) => void,
): Unsubscribe {
  return createFirestoreCollectionListener<TripUidInvite>({
    query: query(UID_INVITES_COLLECTION, where('invitedBy', '==', uid)),
    normalize,
    onData: onChange,
    onError: onFail,
  });
}
