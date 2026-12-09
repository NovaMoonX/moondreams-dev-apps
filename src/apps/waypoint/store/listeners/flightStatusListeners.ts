import {
  collection,
  onSnapshot,
  query,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripFlightStatus } from '@apps/waypoint/types';

export function startFlightStatusListener(
  tripId: string,
  onChange: (items: TripFlightStatus[]) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'apps', 'waypoint', 'trips', tripId, 'flights')),
    (snapshot) => {
      onChange(
        snapshot.docs.map((docSnapshot) => ({
          ...(docSnapshot.data() as Omit<TripFlightStatus, 'id'>),
          id: docSnapshot.id,
        })),
      );
    },
    // A missing status only hides the line; the typed times still show.
    () => undefined,
  );
}
