import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { getErrorMessage } from '@/utils/errorUtils';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import type { EventSuggestion, TripSpace } from '@apps/waypoint/types';
import { isRelativeTrip } from '@apps/waypoint/utils/tripTime';

type SuggestedTimeFields = Pick<
  EventSuggestion,
  | 'suggestedStartAt'
  | 'suggestedEndAt'
  | 'suggestedDayIndex'
  | 'suggestedStartTime'
  | 'suggestedEndTime'
>;

function validateSuggestedTime(trip: TripSpace, fields: SuggestedTimeFields) {
  const isRelative = isRelativeTrip(trip);
  const start = isRelative
    ? fields.suggestedStartTime
    : fields.suggestedStartAt;
  const end = isRelative ? fields.suggestedEndTime : fields.suggestedEndAt;
  if (end !== null && start === null) {
    return 'Choose a start time for the end time.';
  }
  return end !== null && start !== null && end <= start
    ? 'The suggested end time must be after the start time.'
    : null;
}

interface UpdateEventSuggestionInput {
  uid: string;
  trip: TripSpace;
  suggestion: Pick<EventSuggestion, 'id' | 'createdBy'>;
  suggestedTitle: string;
  suggestedStartAt: number | null;
  suggestedEndAt: number | null;
  suggestedDayIndex: number | null;
  suggestedStartTime: string | null;
  suggestedEndTime: string | null;
  suggestedLocationName: string | null;
  suggestedAddress: string | null;
  suggestedLatitude: number | null;
  suggestedLongitude: number | null;
  suggestedPlace: EventSuggestion['suggestedPlace'];
  note: string | null;
}

export const updateEventSuggestion = createAsyncThunk<
  EventSuggestion,
  UpdateEventSuggestionInput,
  { rejectValue: string }
>(
  'waypoint/eventSuggestions/update',
  async ({ uid, trip, suggestion, ...fields }, { rejectWithValue }) => {
    if (suggestion.createdBy !== uid) {
      return rejectWithValue('You can only edit your own suggestion.');
    }
    if (!fields.suggestedTitle.trim()) {
      return rejectWithValue('Enter a title for the suggested change.');
    }

    const timeError = validateSuggestedTime(trip, fields);
    if (timeError) {
      return rejectWithValue(timeError);
    }

    const changes = {
      suggestedTitle: fields.suggestedTitle.trim(),
      suggestedStartAt: fields.suggestedStartAt,
      suggestedEndAt: fields.suggestedEndAt,
      suggestedDayIndex: fields.suggestedDayIndex,
      suggestedStartTime: fields.suggestedStartTime,
      suggestedEndTime: fields.suggestedEndTime,
      suggestedLocationName: fields.suggestedLocationName?.trim() || null,
      suggestedAddress: fields.suggestedAddress?.trim() || null,
      suggestedLatitude: fields.suggestedLatitude,
      suggestedLongitude: fields.suggestedLongitude,
      suggestedPlace: fields.suggestedPlace,
      note: fields.note?.trim() || null,
    };

    const suggestionRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'eventSuggestions',
      suggestion.id,
    );
    try {
      // Reads the live document first: an Admin may have approved or declined this
      // suggestion while the edit modal was open, and the edit must not resurrect it.
      const currentSuggestion = await runHeldTransaction(
        trip.id,
        async (transaction) => {
          const snapshot = await transaction.get(suggestionRef);
          if (!snapshot.exists()) {
            throw new Error('This suggestion was already approved or removed.');
          }

          transaction.update(suggestionRef, changes);
          return snapshot.data() as EventSuggestion;
        },
      );
      return { ...currentSuggestion, ...changes };
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to save this suggestion.'),
      );
    }
  },
);
