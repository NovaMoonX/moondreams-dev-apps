import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  setDoc,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { updateEventSuggestion } from '@apps/waypoint/store/actions/eventSuggestionActions';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import type {
  EventOption,
  EventSuggestion,
  TimelineEvent,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import {
  planOptionSwap,
  type SwappedOutRestore,
} from '@apps/waypoint/utils/optionSwap';
import {
  cancelEventReminder,
  scheduleEventReminder,
} from '@apps/waypoint/utils/reminders';
import {
  canDeleteOption,
  canSwapOption,
  isTripActive,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';
import {
  getMyVote,
  suggestionToOption,
  type OptionView,
} from '@apps/waypoint/utils/suggestionToOption';
import { isRelativeTrip } from '@apps/waypoint/utils/tripTime';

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

interface UpdateEventOptionInput {
  uid: string;
  trip: TripSpace;
  option: OptionView;
  fields: OptionFields;
}

interface VoteOnOptionInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  /** `'keep'` votes to keep the event as it is. Voting for what already has your vote takes it back. */
  target: 'keep' | OptionView;
  /** Every option of the event, so the vote moves off whichever held it. */
  views: OptionView[];
}

interface SwapInOptionInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  option: OptionView;
  /** Only when undoing a swap: what the option swapped back out held before. */
  restored?: SwappedOutRestore | null;
}

interface DeleteEventOptionInput {
  uid: string;
  trip: TripSpace;
  option: OptionView;
}

const tripPath = (tripId: string) =>
  ['apps', 'waypoint', 'trips', tripId] as const;
const eventRefOf = (tripId: string, eventId: string) =>
  doc(db, ...tripPath(tripId), 'events', eventId);
const optionRefOf = (tripId: string, optionId: string) =>
  doc(db, ...tripPath(tripId), 'eventOptions', optionId);
const suggestionRefOf = (tripId: string, suggestionId: string) =>
  doc(db, ...tripPath(tripId), 'eventSuggestions', suggestionId);
const ideaRefOf = (tripId: string, ideaId: string) =>
  doc(db, ...tripPath(tripId), 'ideas', ideaId);

const trimmed = (value: string | null) => value?.trim() || null;

const toStoredFields = (fields: OptionFields): OptionFields => ({
  title: fields.title.trim(),
  locationName: trimmed(fields.locationName),
  address: trimmed(fields.address),
  latitude: fields.latitude,
  longitude: fields.longitude,
  place: fields.place,
  dayIndex: fields.dayIndex,
  startTime: fields.startTime,
  endTime: fields.endTime,
  startAt: fields.startAt,
  endAt: fields.endAt,
  note: trimmed(fields.note),
});

/** What is wrong with the typed option, or `null`. Every time field may be empty: the option then keeps the event's. */
function checkOptionFields(trip: TripSpace, fields: OptionFields) {
  if (!fields.title.trim()) {
    return 'Add a place or a name for this option.';
  }
  const isRelative = isRelativeTrip(trip);
  const start = isRelative ? fields.startTime : fields.startAt;
  const end = isRelative ? fields.endTime : fields.endAt;
  if (end !== null && start === null) {
    return 'Choose a start time for the end time.';
  }
  return end !== null && start !== null && end <= start
    ? 'The end time needs to be after the start time.'
    : null;
}

export const createEventOption = createAsyncThunk<
  EventOption,
  CreateEventOptionInput,
  { rejectValue: string }
>(
  'waypoint/eventOptions/create',
  async ({ uid, trip, eventId, fields }, { rejectWithValue }) => {
    if (!isTripMember(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to add options to this trip.',
      );
    }
    const error = checkOptionFields(trip, fields);
    if (error) {
      return rejectWithValue(error);
    }

    const optionRef = doc(collection(db, ...tripPath(trip.id), 'eventOptions'));
    const now = Date.now();
    const option: EventOption = {
      id: optionRef.id,
      tripId: trip.id,
      eventId,
      ...toStoredFields(fields),
      votes: {},
      ideaId: null,
      createdBy: uid,
      createdAt: now,
      lastEditedAt: now,
    };
    try {
      await setDoc(optionRef, option);
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to add this option.'),
      );
    }
    return option;
  },
);

/** The author edits their own option (a pending suggestion is edited in place). */
export const updateEventOption = createAsyncThunk<
  void,
  UpdateEventOptionInput,
  { rejectValue: string }
>(
  'waypoint/eventOptions/update',
  async ({ uid, trip, option, fields }, { dispatch, rejectWithValue }) => {
    if (option.createdBy !== uid) {
      return rejectWithValue('You can only edit your own option.');
    }
    const error = checkOptionFields(trip, fields);
    if (error) {
      return rejectWithValue(error);
    }
    const stored = toStoredFields(fields);

    if (option.suggestionId !== null) {
      const result = await dispatch(
        updateEventSuggestion({
          uid,
          trip,
          suggestion: { id: option.suggestionId, createdBy: option.createdBy },
          suggestedTitle: stored.title,
          suggestedStartAt: stored.startAt,
          suggestedEndAt: stored.endAt,
          suggestedDayIndex: stored.dayIndex,
          suggestedStartTime: stored.startTime,
          suggestedEndTime: stored.endTime,
          suggestedLocationName: stored.locationName,
          suggestedAddress: stored.address,
          suggestedLatitude: stored.latitude,
          suggestedLongitude: stored.longitude,
          suggestedPlace: stored.place,
          note: stored.note,
        }),
      );
      return updateEventSuggestion.rejected.match(result)
        ? rejectWithValue(result.payload ?? 'Unable to save this option.')
        : undefined;
    }

    const optionRef = optionRefOf(trip.id, option.id);
    try {
      await runHeldTransaction(trip.id, async (transaction) => {
        const snapshot = await transaction.get(optionRef);
        if (!snapshot.exists()) {
          throw new Error('This option was already swapped in or removed.');
        }
        transaction.update(optionRef, { ...stored, lastEditedAt: Date.now() });
      });
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to save this option.'),
      );
    }
    return undefined;
  },
);

export const voteOnOption = createAsyncThunk<
  void,
  VoteOnOptionInput,
  { rejectValue: string }
>(
  'waypoint/eventOptions/vote',
  async ({ uid, trip, event, target, views }, { rejectWithValue }) => {
    if (!isTripMember(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to vote on this trip.',
      );
    }
    if (event.isArchived) {
      return rejectWithValue('This event was removed.');
    }
    if (target === 'keep' && event.isPlaceholder === true) {
      return rejectWithValue(
        'There is nothing to keep until a place is picked.',
      );
    }

    const targetId = target === 'keep' ? 'keep' : target.id;
    const isTakingBack = getMyVote(uid, event, views) === targetId;
    const batch = writeBatch(db);

    // Only a holder that has the person's vote is touched, so a vote never creates an empty map.
    const setKeep = (isVoting: boolean) =>
      batch.update(eventRefOf(trip.id, event.id), {
        [`keepVotes.${uid}`]: isVoting ? Date.now() : deleteField(),
      });
    const setOption = (view: OptionView, isVoting: boolean) =>
      view.suggestionId === null
        ? batch.update(optionRefOf(trip.id, view.id), {
            [`votes.${uid}`]: isVoting ? Date.now() : deleteField(),
          })
        : batch.update(suggestionRefOf(trip.id, view.suggestionId), {
            upvotedBy: isVoting ? arrayUnion(uid) : arrayRemove(uid),
          });
    const setTarget = (isVoting: boolean) =>
      target === 'keep' ? setKeep(isVoting) : setOption(target, isVoting);

    setTarget(!isTakingBack);
    if (!isTakingBack) {
      if (target !== 'keep' && uid in (event.keepVotes ?? {})) {
        setKeep(false);
      }
      views
        .filter((view) => view.id !== targetId && uid in view.votes)
        .forEach((view) => setOption(view, false));
    }

    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to save your vote.'),
      );
    }
    return undefined;
  },
);

const COMPARED_OPTION_FIELDS = [
  'title',
  'dayIndex',
  'startTime',
  'endTime',
  'startAt',
  'endAt',
] as const;

/** Swaps an option into the event (same id, people, to-dos, expenses and reminder settings); the event
 * as it was becomes an option. Resolves to that option's id, which swapping in again undoes, or `null`
 * when the event was a placeholder (nothing to keep). */
export const swapInOption = createAsyncThunk<
  { swappedOutId: string | null },
  SwapInOptionInput,
  { rejectValue: string }
>(
  'waypoint/eventOptions/swapIn',
  async (
    { uid, trip, event, option, restored = null },
    { rejectWithValue },
  ) => {
    if (!canSwapOption(trip, uid)) {
      return rejectWithValue(
        isTripActive(trip)
          ? 'Only an Admin can swap in an option once the trip has started.'
          : 'Only an Admin or Editor can swap in an option.',
      );
    }

    const eventRef = eventRefOf(trip.id, event.id);
    const isSuggestion = option.suggestionId !== null;
    const sourceRef = isSuggestion
      ? suggestionRefOf(trip.id, option.suggestionId ?? '')
      : optionRefOf(trip.id, option.id);
    const swappedOutRef = isSuggestion
      ? doc(collection(db, ...tripPath(trip.id), 'eventOptions'))
      : optionRefOf(trip.id, option.id);
    const now = Date.now();
    const previousReminderId = event.reminderId ?? null;

    const preview = planOptionSwap({
      trip,
      event,
      option,
      swappedOutId: swappedOutRef.id,
      now,
      restored: isSuggestion ? null : restored,
    });
    const reminderId =
      preview.isTimeChanged && event.reminderEnabled
        ? await scheduleEventReminder({ trip, uid, event: preview.event })
        : previousReminderId;
    const isReminderNew = reminderId !== previousReminderId;

    try {
      const result = await runHeldTransaction(trip.id, async (transaction) => {
        const [eventSnapshot, sourceSnapshot] = await Promise.all([
          transaction.get(eventRef),
          transaction.get(sourceRef),
        ]);
        if (
          !eventSnapshot.exists() ||
          eventSnapshot.data().isArchived === true
        ) {
          throw new Error('This event was removed.');
        }
        if (!sourceSnapshot.exists()) {
          throw new Error('This option was already swapped in or removed.');
        }
        const current: OptionView = isSuggestion
          ? suggestionToOption({
              ...(sourceSnapshot.data() as EventSuggestion),
              id: sourceSnapshot.id,
            })
          : {
              ...(sourceSnapshot.data() as EventOption),
              id: option.id,
              suggestionId: null,
            };
        if (
          COMPARED_OPTION_FIELDS.some(
            (field) => (current[field] ?? null) !== (option[field] ?? null),
          )
        ) {
          throw new Error(
            'This option was just edited. Take another look first.',
          );
        }
        const ideaSnapshot = current.ideaId
          ? await transaction.get(ideaRefOf(trip.id, current.ideaId))
          : null;

        const plan = planOptionSwap({
          trip,
          event: { ...(eventSnapshot.data() as TimelineEvent), id: event.id },
          option: current,
          swappedOutId: swappedOutRef.id,
          now,
          restored: isSuggestion ? null : restored,
        });
        transaction.update(eventRef, {
          ...plan.eventUpdates,
          reminderId,
          historyBatchId: null,
          historyBatchKind: null,
          historyRelatedId: null,
          lastEditedAt: now,
        });
        if (plan.swappedOut) {
          transaction.set(swappedOutRef, plan.swappedOut);
        }
        if (!plan.swappedOut || isSuggestion) {
          transaction.delete(sourceRef);
        }
        if (
          ideaSnapshot?.exists() &&
          typeof ideaSnapshot.data().convertedToEntityId === 'string'
        ) {
          transaction.update(ideaSnapshot.ref, {
            convertedToEntityId: event.id,
          });
        }
        return { swappedOutId: plan.swappedOut?.id ?? null };
      });
      if (isReminderNew) {
        await cancelEventReminder(previousReminderId);
      }
      return result;
    } catch (swapError) {
      if (isReminderNew) {
        await cancelEventReminder(reminderId);
      }
      return rejectWithValue(
        getErrorMessage(swapError, 'Unable to swap in this option.'),
      );
    }
  },
);

/** Puts an option's idea back to undecided in the batch, when the idea is still there and still points at it. */
function clearIdeaOf(
  batch: WriteBatch,
  state: RootState,
  tripId: string,
  option: Pick<EventOption, 'id' | 'ideaId'>,
) {
  const ideas: TripIdea[] =
    state.waypoint.ideas.tripId === tripId ? state.waypoint.ideas.items : [];
  const idea = ideas.find((candidate) => candidate.id === option.ideaId);
  if (idea?.convertedToEntityId === option.id) {
    batch.update(ideaRefOf(tripId, idea.id), { convertedToEntityId: null });
  }
}

export const deleteEventOption = createAsyncThunk<
  void,
  DeleteEventOptionInput,
  { rejectValue: string }
>(
  'waypoint/eventOptions/delete',
  async ({ uid, trip, option }, { getState, rejectWithValue }) => {
    if (!canDeleteOption(trip, uid, option)) {
      return rejectWithValue(
        'Only the person who added this option, or an Admin, can remove it.',
      );
    }
    try {
      if (option.suggestionId !== null) {
        await deleteDoc(suggestionRefOf(trip.id, option.suggestionId));
        return undefined;
      }
      const batch = writeBatch(db);
      batch.delete(optionRefOf(trip.id, option.id));
      clearIdeaOf(batch, getState() as RootState, trip.id, option);
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to remove this option.'),
      );
    }
    return undefined;
  },
);

/** Adds to a batch the removal of the options and pending suggestions of events being deleted, with their ideas back to undecided; only what the person may remove, since a rest left behind is hidden with its event. */
export function addOptionRemovals(
  batch: WriteBatch,
  state: RootState,
  trip: TripSpace,
  uid: string,
  eventIds: string[],
) {
  const { eventOptions, eventSuggestions } = state.waypoint;
  const options = eventOptions.tripId === trip.id ? eventOptions.items : [];
  const suggestions =
    eventSuggestions.tripId === trip.id ? eventSuggestions.items : [];
  options
    .filter(
      (option) =>
        eventIds.includes(option.eventId) && canDeleteOption(trip, uid, option),
    )
    .forEach((option) => {
      batch.delete(optionRefOf(trip.id, option.id));
      clearIdeaOf(batch, state, trip.id, option);
    });
  suggestions
    .filter(
      (suggestion) =>
        eventIds.includes(suggestion.eventId) &&
        canDeleteOption(trip, uid, suggestion),
    )
    .forEach((suggestion) =>
      batch.delete(suggestionRefOf(trip.id, suggestion.id)),
    );
}
