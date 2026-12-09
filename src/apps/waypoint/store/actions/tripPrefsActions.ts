import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TimeToPlanSign, TripMemberPrefs } from '@apps/waypoint/types';

interface CloseWelcomeInput {
  uid: string;
  tripId: string;
}

export const closeWelcome = createAsyncThunk<void, CloseWelcomeInput>(
  'waypoint/tripPrefs/closeWelcome',
  async ({ uid, tripId }) => {
    const now = Date.now();
    const prefs: Pick<
      TripMemberPrefs,
      'tripId' | 'welcomeClosedAt' | 'updatedAt'
    > = {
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
      | 'tripId'
      | 'timeToPlanDismissedAt'
      | 'timeToPlanDismissedSigns'
      | 'updatedAt'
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
