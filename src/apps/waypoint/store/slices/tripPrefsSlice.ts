import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import type {
  TripMemberPrefs,
  WaypointPersonPrefs,
} from '@apps/waypoint/types';

/** What a tap on a Navigate button or directions link was after, held while the person picks a maps app. */
export type MapsTarget =
  | {
      kind: 'NAVIGATE';
      location: {
        locationName: string | null;
        address: string | null;
        latitude: number | null;
        longitude: number | null;
      };
    }
  | {
      kind: 'DIRECTIONS';
      from: { latitude: number; longitude: number };
      to: { latitude: number; longitude: number };
      mode: 'driving' | 'walking' | 'bicycling' | 'transit';
    };

export interface MapsSheetState {
  /** Null when the sheet only changes the saved choice. */
  target: MapsTarget | null;
}

export interface TripPrefsState {
  prefs: TripMemberPrefs | null;
  tripId: string | null;
  loaded: boolean;
  personPrefs: WaypointPersonPrefs | null;
  isPersonPrefsLoaded: boolean;
  mapsSheet: MapsSheetState | null;
}

const initialState: TripPrefsState = {
  prefs: null,
  tripId: null,
  loaded: false,
  personPrefs: null,
  isPersonPrefsLoaded: false,
  mapsSheet: null,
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
    clearTripPrefs(state) {
      state.prefs = null;
      state.tripId = null;
      state.loaded = false;
    },
    setPersonPrefs(state, action: PayloadAction<WaypointPersonPrefs | null>) {
      state.personPrefs = action.payload;
      state.isPersonPrefsLoaded = true;
    },
    clearPersonPrefs(state) {
      state.personPrefs = null;
      state.isPersonPrefsLoaded = false;
    },
    openMapsSheet(state, action: PayloadAction<MapsTarget | null>) {
      state.mapsSheet = { target: action.payload };
    },
    closeMapsSheet(state) {
      state.mapsSheet = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
  },
});

export const {
  setTripPrefs,
  clearTripPrefs,
  setPersonPrefs,
  clearPersonPrefs,
  openMapsSheet,
  closeMapsSheet,
} = tripPrefsSlice.actions;
export const tripPrefsReducer = tripPrefsSlice.reducer;

export default tripPrefsReducer;
