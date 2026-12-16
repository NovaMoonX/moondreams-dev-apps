import {
  collection,
  FieldPath,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripSpace } from '@apps/waypoint/types';

export function readTrip(id: string, data: Omit<TripSpace, 'id'>): TripSpace {
  return {
    id,
    ...data,
    sharedAlbumUrl: data.sharedAlbumUrl ?? null,
    sharedAlbumSetByUid: data.sharedAlbumSetByUid ?? null,
    sharedAlbumSetAt: data.sharedAlbumSetAt ?? null,
    photosAddedBy: data.photosAddedBy ?? {},
    isArchived: data.isArchived ?? false,
    city: data.city ?? null,
    noExpenseKeys: data.noExpenseKeys ?? [],
    checklistLabels: data.checklistLabels ?? [],
    stayCriteria: (data.stayCriteria ?? []).filter(
      (criterion: { id: string }, index: number, list: { id: string }[]) =>
        list.findIndex((other) => other.id === criterion.id) === index,
    ),
    watchedMeals: data.watchedMeals ?? null,
    areDatesTentative: data.areDatesTentative ?? null,
    tags: data.tags ?? [],
    planningStartedAt: data.planningStartedAt ?? null,
    planningStartedBy: data.planningStartedBy ?? null,
  };
}

export function startTripListener(
  uid: string,
  onChange: (trips: TripSpace[]) => void,
): Unsubscribe {
  if (!uid) {
    onChange([]);
    return () => undefined;
  }

  const tripsQuery = query(
    collection(db, 'apps', 'waypoint', 'trips'),
    where(new FieldPath('members', uid, 'uid'), '==', uid),
  );

  return onSnapshot(
    tripsQuery,
    (snapshot) => {
      const trips = snapshot.docs.map((docSnapshot) =>
        readTrip(docSnapshot.id, docSnapshot.data() as Omit<TripSpace, 'id'>),
      );

      onChange(trips);
    },
    () => {
      onChange([]);
    },
  );
}
