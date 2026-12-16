import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { generateUuid } from '@/utils';
import type { TripSpace, TripVersion } from '@apps/waypoint/types';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';

export const MAX_VERSION_NAME_LENGTH = 80;

interface CreateTripVersionInput {
  uid: string;
  trip: TripSpace;
  name: string;
}

export const createTripVersion = createAsyncThunk<
  TripVersion,
  CreateTripVersionInput,
  { rejectValue: string }
>(
  'waypoint/history/createVersion',
  async ({ uid, trip, name }, { rejectWithValue }) => {
    if (!isTripAdmin(trip, uid)) {
      return rejectWithValue('Only Admins can save a version of the plan.');
    }
    const trimmed = name.trim().slice(0, MAX_VERSION_NAME_LENGTH);
    if (!trimmed) {
      return rejectWithValue('Give this version a name.');
    }

    const now = Date.now();
    const version: TripVersion = {
      id: generateUuid(),
      tripId: trip.id,
      kind: 'NAMED',
      name: trimmed,
      at: now,
      createdBy: uid,
      createdAt: now,
    };
    await setDoc(
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'versions', version.id),
      version,
    );
    return version;
  },
);
