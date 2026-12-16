import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripMemberPrefs } from '@apps/waypoint/types';

export function startTripPrefsListener(
  uid: string | null,
  tripId: string | null,
  onChange: (prefs: TripMemberPrefs | null) => void,
): Unsubscribe {
  if (!uid || !tripId) {
    onChange(null);
    return () => undefined;
  }

  return onSnapshot(
    doc(db, 'apps', 'waypoint', 'tripPrefs', uid, 'trips', tripId),
    (snapshot) =>
      onChange(snapshot.exists() ? (snapshot.data() as TripMemberPrefs) : null),
    () => onChange(null),
  );
}
