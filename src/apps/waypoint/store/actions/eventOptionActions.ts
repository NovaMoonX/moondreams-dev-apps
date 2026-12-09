import { createAsyncThunk } from '@reduxjs/toolkit';

import type { EventOption, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';

/** What a person types for an option: a place or a title, an optional different time, a note. */
export type OptionFields = Pick<
  EventOption,
  | 'title'
  | 'locationName'
  | 'address'
  | 'latitude'
  | 'longitude'
  | 'place'
  | 'dayIndex'
  | 'startTime'
  | 'endTime'
  | 'startAt'
  | 'endAt'
  | 'note'
>;

interface CreateEventOptionInput {
  uid: string;
  trip: TripSpace;
  eventId: string;
  fields: OptionFields;
}

export const createEventOption = createAsyncThunk<EventOption, CreateEventOptionInput, { rejectValue: string }>(
  'waypoint/eventOptions/create',
  async (_input, { rejectWithValue }) => rejectWithValue('Not built yet.'),
);

interface UpdateEventOptionInput {
  uid: string;
  trip: TripSpace;
  option: OptionView;
  fields: OptionFields;
}

/** The author edits their own option (a pending suggestion is edited in place). */
export const updateEventOption = createAsyncThunk<void, UpdateEventOptionInput, { rejectValue: string }>(
  'waypoint/eventOptions/update',
  async (_input, { rejectWithValue }) => rejectWithValue('Not built yet.'),
);

interface VoteOnOptionInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  /** `'keep'` votes to keep the event as it is. Voting for what already has your vote takes it back. */
  target: 'keep' | OptionView;
  /** Every option of the event, so the vote moves off whichever held it. */
  views: OptionView[];
}

export const voteOnOption = createAsyncThunk<void, VoteOnOptionInput, { rejectValue: string }>(
  'waypoint/eventOptions/vote',
  async (_input, { rejectWithValue }) => rejectWithValue('Not built yet.'),
);

interface SwapInOptionInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  option: OptionView;
}

/** Swaps an option into the event (same id, people, to-dos, expenses and reminder settings); the event
 * as it was becomes an option. Resolves to that option's id, which swapping in again undoes, or `null`
 * when the event was a placeholder (nothing to keep). */
export const swapInOption = createAsyncThunk<{ swappedOutId: string | null }, SwapInOptionInput, { rejectValue: string }>(
  'waypoint/eventOptions/swapIn',
  async (_input, { rejectWithValue }) => rejectWithValue('Not built yet.'),
);

interface DeleteEventOptionInput {
  uid: string;
  trip: TripSpace;
  option: OptionView;
}

export const deleteEventOption = createAsyncThunk<void, DeleteEventOptionInput, { rejectValue: string }>(
  'waypoint/eventOptions/delete',
  async (_input, { rejectWithValue }) => rejectWithValue('Not built yet.'),
);
