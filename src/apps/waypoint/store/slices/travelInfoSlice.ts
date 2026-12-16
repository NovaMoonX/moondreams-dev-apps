import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import type { TravelInfo } from '@apps/waypoint/types';

export interface TravelInfoState {
  tripId: string | null;
  items: TravelInfo[];
  loaded: boolean;
}

const initialState: TravelInfoState = {
  tripId: null,
  items: [],
  loaded: false,
};

export const travelInfoSlice = createSlice({
  name: 'waypoint/travelInfo',
  initialState,
  reducers: {
    setTravelInfo(
      state,
      action: PayloadAction<{ tripId: string; items: TravelInfo[] }>,
    ) {
      state.tripId = action.payload.tripId;
      state.items = action.payload.items;
      state.loaded = true;
    },
    clearTravelInfo: () => initialState,
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
  },
});

export const { setTravelInfo, clearTravelInfo } = travelInfoSlice.actions;
export const travelInfoReducer = travelInfoSlice.reducer;

export default travelInfoReducer;
