import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { MapsApp } from '@/utils/mapUrlUtils';
import type {
  TimeToPlanSign,
  TripMemberPrefs,
  WaypointPersonPrefs,
} from '@apps/waypoint/types';

interface CloseWelcomeInput {
  uid: string;
  tripId: string;
}

export const closeWelcome = createAsyncThunk<void, CloseWelcomeInput>(
  'waypoint/tripPrefs/closeWelcome',
  async ({ uid, tripId }) => {
    const now = Date.now();
    const prefs: Pick<TripMemberPrefs, 'tripId' | 'welcomeClosedAt' | 'updatedAt'> = {
      tripId,
      welcomeClosedAt: now,
      updatedAt: now,
    };
    await setDoc(
      doc(db, 'apps', 'waypoint', 'tripPrefs', uid, 'trips', tripId),
      prefs,
      { merge: true },
    );
  },
);

interface DismissTimeToPlanInput {
  uid: string;
  tripId: string;
  signs: TimeToPlanSign[];
}

/** "Not yet": the card stays away until a sign shows that wasn't showing now. */
export const dismissTimeToPlan = createAsyncThunk<void, DismissTimeToPlanInput>(
  'waypoint/tripPrefs/dismissTimeToPlan',
  async ({ uid, tripId, signs }) => {
    const now = Date.now();
    const prefs: Pick<
      TripMemberPrefs,
      'tripId' | 'timeToPlanDismissedAt' | 'timeToPlanDismissedSigns' | 'updatedAt'
    > = {
      tripId,
      timeToPlanDismissedAt: now,
      timeToPlanDismissedSigns: signs,
      updatedAt: now,
    };
    await setDoc(
      doc(db, 'apps', 'waypoint', 'tripPrefs', uid, 'trips', tripId),
      prefs,
      { merge: true },
    );
  },
);

interface CloseWalletOfferInput {
  uid: string;
  tripId: string;
}

/** "Not now" on the Wallet offer: the row stays away for this trip. */
export const closeWalletOffer = createAsyncThunk<void, CloseWalletOfferInput>(
  'waypoint/tripPrefs/closeWalletOffer',
  async ({ uid, tripId }) => {
    const now = Date.now();
    const prefs: Pick<
      TripMemberPrefs,
      'tripId' | 'walletOfferClosedAt' | 'updatedAt'
    > = { tripId, walletOfferClosedAt: now, updatedAt: now };
    await setDoc(
      doc(db, 'apps', 'waypoint', 'tripPrefs', uid, 'trips', tripId),
      prefs,
      { merge: true },
    );
  },
);

interface SetMapsAppInput {
  uid: string;
  mapsApp: MapsApp;
}

export const setMapsApp = createAsyncThunk<void, SetMapsAppInput>(
  'waypoint/tripPrefs/setMapsApp',
  async ({ uid, mapsApp }) => {
    const prefs: WaypointPersonPrefs = { mapsApp, updatedAt: Date.now() };
    await setDoc(doc(db, 'apps', 'waypoint', 'tripPrefs', uid), prefs, {
      merge: true,
    });
  },
);
