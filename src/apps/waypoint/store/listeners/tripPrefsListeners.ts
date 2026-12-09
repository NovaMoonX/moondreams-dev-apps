import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripMemberPrefs } from '@apps/waypoint/types';

const toPrefs = (
  tripId: string,
  data: Partial<TripMemberPrefs>,
): TripMemberPrefs => ({
  tripId,
  welcomeClosedAt: data.welcomeClosedAt ?? null,
  timeToPlanDismissedAt: data.timeToPlanDismissedAt ?? null,
  timeToPlanDismissedSigns: data.timeToPlanDismissedSigns ?? null,
  updatedAt: data.updatedAt ?? 0,
});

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
      onChange(snapshot.exists() ? toPrefs(tripId, snapshot.data()) : null),
    () => onChange(null),
  );
}
