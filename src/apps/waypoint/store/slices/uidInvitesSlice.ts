import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import type { TripUidInvite } from '@apps/waypoint/types';

export interface UidInvitesState {
  /** Invitations to the signed-in user that they haven't turned down, across every trip. */
  mine: TripUidInvite[];
  mineLoaded: boolean;
  /** Invitations sent for whichever trip is open, declined ones included. */
  forTrip: TripUidInvite[];
  forTripLoaded: boolean;
}

const initialState: UidInvitesState = {
  mine: [],
  mineLoaded: false,
  forTrip: [],
  forTripLoaded: false,
};

export const uidInvitesSlice = createSlice({
  name: 'waypoint/uidInvites',
  initialState,
  reducers: {
    setMyUidInvites(state, action: PayloadAction<TripUidInvite[]>) {
      state.mine = action.payload;
      state.mineLoaded = true;
    },
    setTripUidInvites(state, action: PayloadAction<TripUidInvite[]>) {
      state.forTrip = action.payload;
      state.forTripLoaded = true;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
  },
});

export const { setMyUidInvites, setTripUidInvites } = uidInvitesSlice.actions;
export const uidInvitesReducer = uidInvitesSlice.reducer;
