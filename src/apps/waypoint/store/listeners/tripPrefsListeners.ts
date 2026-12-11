import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripMemberPrefs, WaypointPersonPrefs } from '@apps/waypoint/types';

const toPrefs = (tripId: string, data: Partial<TripMemberPrefs>): TripMemberPrefs => ({
  tripId,
  welcomeClosedAt: data.welcomeClosedAt ?? null,
  timeToPlanDismissedAt: data.timeToPlanDismissedAt ?? null,
  timeToPlanDismissedSigns: data.timeToPlanDismissedSigns ?? null,
  walletOfferClosedAt: data.walletOfferClosedAt ?? null,
  walletCardAddedAt: data.walletCardAddedAt ?? null,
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

export function startPersonPrefsListener(
  uid: string | null,
  onChange: (prefs: WaypointPersonPrefs | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  if (!uid) return () => undefined;

  return onSnapshot(
    doc(db, 'apps', 'waypoint', 'tripPrefs', uid),
    (snapshot) => {
      const data = snapshot.data() as Partial<WaypointPersonPrefs> | undefined;
      onChange(
        data
          ? { mapsApp: data.mapsApp ?? null, updatedAt: data.updatedAt ?? 0 }
          : null,
      );
    },
    onError,
  );
}
