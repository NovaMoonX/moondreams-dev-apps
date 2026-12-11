import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import type { TripFlightStatus } from '@apps/waypoint/types';

export interface FlightStatusState {
  tripId: string | null;
  items: TripFlightStatus[];
  loaded: boolean;
}

const initialState: FlightStatusState = {
  tripId: null,
  items: [],
  loaded: false,
};

export const flightStatusSlice = createSlice({
  name: 'waypoint/flightStatus',
  initialState,
  reducers: {
    setFlightStatuses(
      state,
      action: PayloadAction<{ tripId: string; items: TripFlightStatus[] }>,
    ) {
      state.tripId = action.payload.tripId;
      state.items = action.payload.items;
      state.loaded = true;
    },
    clearFlightStatuses: () => initialState,
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
  },
});

export const { setFlightStatuses, clearFlightStatuses } = flightStatusSlice.actions;
export const flightStatusReducer = flightStatusSlice.reducer;

export default flightStatusReducer;
