import {
  collection,
  onSnapshot,
  query,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TravelInfo } from '@apps/waypoint/types';

export function startTravelInfoListener(
  tripId: string | null,
  onChange: (items: TravelInfo[]) => void,
): Unsubscribe {
  if (!tripId) {
    onChange([]);
    return () => undefined;
  }

  return onSnapshot(
    query(collection(db, 'apps', 'waypoint', 'trips', tripId, 'travelInfo')),
    (snapshot) => {
      onChange(
        snapshot.docs.map((docSnapshot) => ({
          id: docSnapshot.id,
          ...(docSnapshot.data() as Omit<TravelInfo, 'id'>),
        })),
      );
    },
    // An empty list would ask people who already added their travel, so a failed read stays unloaded.
    () => undefined,
  );
}
