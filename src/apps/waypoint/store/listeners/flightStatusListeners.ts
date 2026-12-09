import {
  collection,
  onSnapshot,
  query,
  type Unsubscribe,
} from 'firebase/firestore';

import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { db } from '@/lib/firebase/config';
import type { TripFlightStatus } from '@apps/waypoint/types';

const FALLBACK_KEY = 'waypoint.flightStatus';

export function startFlightStatusListener(
  tripId: string,
  onChange: (items: TripFlightStatus[]) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'apps', 'waypoint', 'trips', tripId, 'flights')),
    (snapshot) => {
      clearFallback(FALLBACK_KEY);
      onChange(
        snapshot.docs.map((docSnapshot) => ({
          ...(docSnapshot.data() as Omit<TripFlightStatus, 'id'>),
          id: docSnapshot.id,
        })),
      );
    },
    (error) => {
      console.error('Flight status listener failed', error);
      onChange([]);
      reportFallback({
        key: FALLBACK_KEY,
        feature: 'Flight status',
        wanted: 'The live status of the trip’s flights',
        used: 'The times the person typed, with no status line',
        reason: 'The flight status list could not be read',
        cause: { stage: 'flightStatusListener', detail: error.message },
        facts: [tripId],
      });
    },
  );
}
