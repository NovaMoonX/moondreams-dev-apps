import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripMemberPrefs } from '@apps/waypoint/types';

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
