import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import type { TripMemberPrefs } from '@apps/waypoint/types';

export interface TripPrefsState {
  prefs: TripMemberPrefs | null;
  tripId: string | null;
  loaded: boolean;
}

const initialState: TripPrefsState = {
  prefs: null,
  tripId: null,
  loaded: false,
};

export const tripPrefsSlice = createSlice({
  name: 'waypoint/tripPrefs',
  initialState,
  reducers: {
    setTripPrefs(
      state,
      action: PayloadAction<{ tripId: string; prefs: TripMemberPrefs | null }>,
    ) {
      state.tripId = action.payload.tripId;
      state.prefs = action.payload.prefs;
      state.loaded = true;
    },
    clearTripPrefs: () => initialState,
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
  },
});

export const { setTripPrefs, clearTripPrefs } = tripPrefsSlice.actions;
export const tripPrefsReducer = tripPrefsSlice.reducer;

export default tripPrefsReducer;
