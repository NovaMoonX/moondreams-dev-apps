import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import {
  addHeldCases,
  deliverHeld,
  emptyHeldList,
  type HeldList,
} from '@/store/heldLists';
import { waypointHeldActions } from '@apps/waypoint/store/heldLists';
import type { EventOption } from '@apps/waypoint/types';

export interface EventOptionsState {
  tripId: string | null;
  items: EventOption[];
  hold: HeldList<EventOption>;
  loaded: boolean;
}

const belongs = () => true;

const initialState: EventOptionsState = {
  tripId: null,
  items: [],
  hold: emptyHeldList<EventOption>(),
  loaded: false,
};

export const eventOptionsSlice = createSlice({
  name: 'waypoint/eventOptions',
  initialState,
  reducers: {
    setEventOptions(
      state,
      action: PayloadAction<{ tripId: string; options: EventOption[] }>,
    ) {
      if (action.payload.tripId !== state.tripId) {
        state.hold = emptyHeldList();
      }
      state.tripId = action.payload.tripId;
      state.items = deliverHeld(state.hold, action.payload.options, belongs);
      state.loaded = true;
    },
    clearEventOptions: () => initialState,
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
    addHeldCases<EventOption, EventOptionsState>(
      builder,
      waypointHeldActions,
      'eventOptions',
      {
        belongs,
        show: (state, list) => {
          state.items = list;
        },
        accepts: (state, scope) => state.loaded && state.tripId === scope,
      },
    );
  },
});

export const { setEventOptions, clearEventOptions } = eventOptionsSlice.actions;
export const eventOptionsReducer = eventOptionsSlice.reducer;

export default eventOptionsReducer;
