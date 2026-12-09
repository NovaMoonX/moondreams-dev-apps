import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { RootState } from '@/store';
import { generateUuid } from '@/utils';
import { getErrorMessage } from '@/utils/errorUtils';
import { isValidHttpUrl } from '@/utils/urlUtils';
import {
  DEFAULT_REMINDER_MINUTES_BEFORE,
  EVENT_LINK_KINDS_BY_TYPE,
} from '@apps/waypoint/constants';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import {
  validateEventTime,
  type EventFields,
} from '@apps/waypoint/store/actions/eventActions';
import type {
  EventOption,
  IdeaDetails,
  IdeaType,
  MealType,
  StayIdeaDetails,
  TimeBlock,
  TimelineEvent,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import {
  isIdeaOnItinerary,
  selectLiveItineraryIds,
} from '@apps/waypoint/store/selectors';
import {
  cancelEventReminder,
  scheduleEventReminder,
} from '@apps/waypoint/utils/reminders';
import {
  canCreateItem,
  canDeleteIdea,
  canEditExistingItem,
  canEditIdea,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';

interface CreateIdeaInput {
  uid: string;
  trip: TripSpace;
  ideaType: IdeaType;
  title: string;
  linkUrl: string | null;
  notes: string | null;
  ideaDetails: IdeaDetails | null;
  stay?: StayIdeaDetails | null;
}

export const createIdea = createAsyncThunk<
  TripIdea,
  CreateIdeaInput,
  { rejectValue: string }
>(
  'waypoint/ideas/create',
  async ({ uid, trip, ...fields }, { rejectWithValue }) => {
    if (!isTripMember(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to add ideas to this trip.',
      );
    }
    if (!fields.title.trim()) {
      return rejectWithValue('Enter a name for this idea.');
    }

    if (fields.linkUrl?.trim() && !isValidHttpUrl(fields.linkUrl)) {
      return rejectWithValue('Enter a valid link, like https://example.com.');
    }

    const ideaRef = doc(
      collection(db, 'apps', 'waypoint', 'trips', trip.id, 'ideas'),
    );
    const now = Date.now();
    const idea: TripIdea = {
      id: ideaRef.id,
      tripId: trip.id,
      ideaType: fields.ideaType,
      title: fields.title.trim(),
      notes: fields.notes?.trim() || null,
      linkUrl: fields.linkUrl?.trim() || null,
      ideaDetails: fields.ideaDetails ?? null,
      stay: fields.ideaType === 'STAY' ? (fields.stay ?? null) : null,
      addedByUid: uid,
      voterUids: [uid],
      convertedToEntityId: null,
      createdAt: now,
      lastEditedAt: now,
    };

    await setDoc(ideaRef, idea);
    return idea;
  },
);

interface ToggleIdeaVoteInput {
  uid: string;
  trip: TripSpace;
  ideaId: string;
  hasVoted: boolean;
}

export const toggleIdeaVote = createAsyncThunk<
  void,
  ToggleIdeaVoteInput,
  { rejectValue: string }
>(
  'waypoint/ideas/toggleVote',
  async ({ uid, trip, ideaId, hasVoted }, { rejectWithValue }) => {
    if (!isTripMember(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to vote on this idea.',
      );
    }

    const ideaRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'ideas',
      ideaId,
    );
    await updateDoc(ideaRef, {
      voterUids: hasVoted ? arrayRemove(uid) : arrayUnion(uid),
    });
  },
);

interface UpdateIdeaInput extends CreateIdeaInput {
  idea: TripIdea;
}

export const updateIdea = createAsyncThunk<
  void,
  UpdateIdeaInput,
  { rejectValue: string }
>(
  'waypoint/ideas/update',
  async ({ uid, trip, idea, ...fields }, { rejectWithValue }) => {
    if (!canEditIdea(trip, uid, idea)) {
      return rejectWithValue(
        'Only the person who added this idea can change it.',
      );
    }
    if (!fields.title.trim()) {
      return rejectWithValue('Enter a name for this idea.');
    }
    if (fields.linkUrl?.trim() && !isValidHttpUrl(fields.linkUrl)) {
      return rejectWithValue('Enter a valid link, like https://example.com.');
    }

    if (
      fields.ideaType !== 'STAY' &&
      idea.stay !== null &&
      (idea.stay.candidate.pickedAt != null ||
        idea.stay.candidate.isShortlisted)
    ) {
      return rejectWithValue(
        idea.stay.candidate.pickedAt != null
          ? 'This stay is booked, so it stays a stay. Remove the booked stay first.'
          : 'This stay is on the shortlist. Take it off the shortlist first.',
      );
    }

    const ideaRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'ideas',
      idea.id,
    );
    const toWrite = (stay: TripIdea['stay']) => ({
      ideaType: fields.ideaType,
      title: fields.title.trim(),
      notes: fields.notes?.trim() || null,
      linkUrl: fields.linkUrl?.trim() || null,
      ideaDetails: fields.ideaDetails ?? null,
      stay,
      lastEditedAt: Date.now(),
    });
    if (fields.ideaType !== 'STAY' || !fields.stay || idea.stay === null) {
      await updateDoc(
        ideaRef,
        toWrite(fields.ideaType === 'STAY' ? (fields.stay ?? null) : null),
      );
      return;
    }
    const formStay = fields.stay;
    // Others mark, shortlist or book this stay while the poster edits it, so theirs are kept.
    await runHeldTransaction(trip.id, async (transaction) => {
      const latest = await transaction.get(ideaRef);
      if (!latest.exists()) throw new Error('This idea is no longer there.');
      const latestCandidate =
        (latest.data() as TripIdea).stay?.candidate ?? null;
      transaction.update(
        ideaRef,
        toWrite({
          ...formStay,
          candidate: {
            ...formStay.candidate,
            marks: latestCandidate?.marks ?? {},
            isShortlisted: latestCandidate?.isShortlisted ?? false,
            pickedAt: latestCandidate?.pickedAt ?? null,
          },
        }),
      );
    });
  },
);

interface SetStayShortlistInput {
  uid: string;
  trip: TripSpace;
  idea: TripIdea;
  isShortlisted: boolean;
}

export const setStayShortlist = createAsyncThunk<
  void,
  SetStayShortlistInput,
  { rejectValue: string }
>(
  'waypoint/ideas/setStayShortlist',
  async ({ uid, trip, idea, isShortlisted }, { rejectWithValue }) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue('You do not have permission to shortlist stays.');
    }
    await updateDoc(
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'ideas', idea.id),
      { 'stay.candidate.isShortlisted': isShortlisted },
    );
  },
);

interface DeleteIdeaInput {
  uid: string;
  trip: TripSpace;
  idea: TripIdea;
}

export const deleteIdea = createAsyncThunk<
  void,
  DeleteIdeaInput,
  { rejectValue: string }
>('waypoint/ideas/delete', async ({ uid, trip, idea }, { rejectWithValue }) => {
  if (!canDeleteIdea(trip, uid, idea)) {
    return rejectWithValue(
      'Only the person who added this idea, or an Admin, can delete it.',
    );
  }
  await deleteDoc(
    doc(db, 'apps', 'waypoint', 'trips', trip.id, 'ideas', idea.id),
  );
});

interface ConvertIdeaToEventInput {
  uid: string;
  trip: TripSpace;
  idea: TripIdea;
  event: EventFields;
}

export const convertIdeaToEvent = createAsyncThunk<
  TimelineEvent,
  ConvertIdeaToEventInput,
  { rejectValue: string }
>(
  'waypoint/ideas/convertToEvent',
  async ({ uid, trip, idea, event }, { rejectWithValue }) => {
    if (!canCreateItem(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to add timeline events.',
      );
    }
    if (!event.title.trim()) {
      return rejectWithValue('Event title is required.');
    }
    const timeError = validateEventTime(trip, event);
    if (timeError) {
      return rejectWithValue(timeError);
    }

    const ideaRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'ideas',
      idea.id,
    );
    const eventRef = doc(
      collection(db, 'apps', 'waypoint', 'trips', trip.id, 'events'),
    );
    const now = Date.now();
    const trimmedTitle = event.title.trim();
    const reminderId = await scheduleEventReminder({
      trip,
      uid,
      event: { ...event, id: eventRef.id, title: trimmedTitle },
    });
    const linkUrl = event.linkUrl?.trim() || null;
    const createdEvent: TimelineEvent = {
      ...event,
      id: eventRef.id,
      tripId: trip.id,
      title: trimmedTitle,
      locationName: event.locationName?.trim() || null,
      address: event.address?.trim() || null,
      linkUrl,
      linkPreview: linkUrl ? event.linkPreview : null,
      linkKind: linkUrl ? event.linkKind : null,
      groupLabel: event.groupLabel?.trim() || null,
      stackLabel: event.stackLabel?.trim() || null,
      notes: event.notes?.trim() || null,
      changeHistory: [],
      reminderId,
      isArchived: false,
      archivedBy: null,
      archivedAt: null,
      seenBy: { [uid]: now },
      lastJoin: null,
      keepVotes: {},
      createdBy: uid,
      createdAt: now,
      lastEditedAt: now,
    };

    try {
      await runHeldTransaction(trip.id, async (transaction) => {
        const ideaSnapshot = await transaction.get(ideaRef);
        if (!ideaSnapshot.exists()) {
          throw new Error(
            'This idea was removed, so it can no longer be added to the itinerary.',
          );
        }
        const linkedEventId: string | null =
          ideaSnapshot.data().convertedToEntityId ?? null;
        const linkedEvent =
          linkedEventId === null
            ? null
            : await transaction.get(
                doc(
                  db,
                  'apps',
                  'waypoint',
                  'trips',
                  trip.id,
                  'events',
                  linkedEventId,
                ),
              );
        if (linkedEvent?.exists()) {
          throw new Error('Someone already added this idea to the itinerary.');
        }

        transaction.set(eventRef, createdEvent);
        transaction.update(ideaRef, { convertedToEntityId: eventRef.id });
      });
    } catch (conversionError) {
      if (reminderId) {
        await cancelEventReminder(reminderId);
      }
      return rejectWithValue(
        conversionError instanceof Error
          ? conversionError.message
          : 'Unable to add this idea to the itinerary.',
      );
    }

    return createdEvent;
  },
);

interface PencilIdeaInInput {
  uid: string;
  trip: TripSpace;
  idea: TripIdea;
  event: EventFields;
}

/** Holds a spot on the plan with the idea as its first option, keeping the idea's author and voters. */
export const pencilIdeaIn = createAsyncThunk<
  TimelineEvent,
  PencilIdeaInInput,
  { rejectValue: string }
>(
  'waypoint/ideas/pencilIn',
  async ({ uid, trip, idea, event }, { getState, rejectWithValue }) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue(
        'Only someone who can change the plan can pencil an idea in.',
      );
    }
    const timeError = validateEventTime(trip, event);
    if (timeError) {
      return rejectWithValue(timeError);
    }
    const tripPath = ['apps', 'waypoint', 'trips', trip.id] as const;
    const ideaRef = doc(db, ...tripPath, 'ideas', idea.id);
    const eventRef = doc(collection(db, ...tripPath, 'events'));
    const optionRef = doc(collection(db, ...tripPath, 'eventOptions'));
    const liveIds = selectLiveItineraryIds(getState() as RootState, trip.id);
    const now = Date.now();
    const placeholder: TimelineEvent = {
      ...event,
      isPlaceholder: true,
      locationName: null,
      address: null,
      latitude: null,
      longitude: null,
      place: null,
      reminderEnabled: false,
      reminderId: null,
      id: eventRef.id,
      tripId: trip.id,
      seenBy: { [uid]: now },
      lastJoin: null,
      keepVotes: {},
      createdBy: uid,
      createdAt: now,
      lastEditedAt: now,
    };
    try {
      await runHeldTransaction(trip.id, async (transaction) => {
        const snapshot = await transaction.get(ideaRef);
        if (!snapshot.exists()) {
          throw new Error(
            'This idea was removed, so it can no longer be pencilled in.',
          );
        }
        const latest = { ...snapshot.data(), id: idea.id } as TripIdea;
        if (isIdeaOnItinerary(latest, liveIds)) {
          throw new Error('Someone already put this idea on the plan.');
        }
        const option: EventOption = {
          id: optionRef.id,
          tripId: trip.id,
          eventId: eventRef.id,
          title: latest.title.trim(),
          locationName: null,
          address: null,
          latitude: null,
          longitude: null,
          place: null,
          dayIndex: null,
          startTime: null,
          endTime: null,
          startAt: null,
          endAt: null,
          note: latest.notes?.trim() || null,
          votes: Object.fromEntries(
            latest.voterUids.map((voter) => [voter, now]),
          ),
          ideaId: idea.id,
          createdBy: latest.addedByUid,
          createdAt: now,
          lastEditedAt: now,
        };
        transaction.set(eventRef, placeholder);
        transaction.set(optionRef, option);
        transaction.update(ideaRef, { convertedToEntityId: optionRef.id });
      });
    } catch (pencilError) {
      return rejectWithValue(
        getErrorMessage(pencilError, 'Unable to pencil this idea in.'),
      );
    }
    return placeholder;
  },
);

const MEAL_FOR_PART: Record<TimeBlock, MealType> = {
  MORNING: 'BREAKFAST',
  AFTERNOON: 'LUNCH',
  EVENING: 'DINNER',
};

export const buildIdeaEvent = (
  idea: TripIdea,
  dayIndex: number,
): EventFields => {
  const partOfDay = idea.ideaDetails?.suggestedTimeBlocks[0] ?? null;
  const details = idea.ideaDetails;
  const eventType = idea.ideaType === 'RESTAURANT' ? 'DINING' : 'ACTIVITY';
  const linkUrl = idea.linkUrl?.trim() || null;
  return {
    isPlaceholder: false,
    placeholderArea: null,
    markEmoji: null,
    showPhotoOnRoute: null,
    eventType,
    customTypeLabel: null,
    dayIndex,
    endDayIndex: dayIndex,
    title: idea.title.trim(),
    startAt: null,
    endAt: null,
    startTime: null,
    endTime: null,
    partOfDay,
    timezone: null,
    endTimezone: null,
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails:
      eventType === 'DINING'
        ? {
            mealType: partOfDay === null ? 'SNACK' : MEAL_FOR_PART[partOfDay],
            cuisines: details && 'cuisines' in details ? details.cuisines : [],
          }
        : {
            settings: details && 'settings' in details ? details.settings : [],
          },
    notes: idea.notes?.trim() || null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl,
    linkPreview: null,
    linkKind: linkUrl ? (EVENT_LINK_KINDS_BY_TYPE[eventType][0] ?? null) : null,
    groupLabel: null,
    stackLabel: null,
    outingId: null,
    outingOrder: null,
    reminderMinutesBefore: DEFAULT_REMINDER_MINUTES_BEFORE,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
  };
};

interface AddIdeasToPlanInput {
  uid: string;
  trip: TripSpace;
  picks: { idea: TripIdea; dayIndex: number }[];
}

export interface AddIdeasToPlanResult {
  batchId: string;
  events: TimelineEvent[];
  /** Titles of picks that were already on the plan or gone by the time of the tap. */
  skipped: string[];
}

/** Turns several undecided ideas into untimed events in one batch, one History row and one Undo. */
export const addIdeasToPlan = createAsyncThunk<
  AddIdeasToPlanResult,
  AddIdeasToPlanInput,
  { rejectValue: string }
>(
  'waypoint/ideas/addToPlan',
  async ({ uid, trip, picks }, { getState, rejectWithValue }) => {
    if (!canCreateItem(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to add timeline events.',
      );
    }
    const state = getState() as RootState;
    const liveIds = selectLiveItineraryIds(state, trip.id);
    const current =
      state.waypoint.ideas.tripId === trip.id ? state.waypoint.ideas.items : [];
    const latestPicks = picks.map(({ idea, dayIndex }) => ({
      title: idea.title,
      dayIndex,
      latest: current.find((candidate) => candidate.id === idea.id) ?? null,
    }));
    const isAdded = (latest: TripIdea | null): latest is TripIdea =>
      latest !== null && !isIdeaOnItinerary(latest, liveIds);
    const toAdd = latestPicks.flatMap(({ latest, dayIndex }) =>
      isAdded(latest) ? [{ latest, dayIndex }] : [],
    );
    const skipped = latestPicks
      .filter(({ latest }) => !isAdded(latest))
      .map(({ title }) => title);
    const batchId = generateUuid();
    const now = Date.now();
    const built = toAdd.map(({ latest, dayIndex }) => {
      const fields = buildIdeaEvent(latest, dayIndex);
      const timeError = validateEventTime(trip, fields);
      return { latest, fields, timeError };
    });
    const failed = built.find(({ timeError }) => timeError !== null);
    if (failed) {
      return rejectWithValue(
        failed.timeError ?? 'Choose a valid event date and time.',
      );
    }

    const batch = writeBatch(db);
    const events = built.map(({ latest, fields }): TimelineEvent => {
      const eventRef = doc(
        collection(db, 'apps', 'waypoint', 'trips', trip.id, 'events'),
      );
      const createdEvent: TimelineEvent = {
        ...fields,
        id: eventRef.id,
        tripId: trip.id,
        lastJoin: null,
        keepVotes: {},
        seenBy: { [uid]: now },
        historyBatchId: batchId,
        historyBatchKind: 'IDEAS_TO_PLAN',
        createdBy: uid,
        createdAt: now,
        lastEditedAt: now,
      };
      batch.set(eventRef, createdEvent);
      batch.update(
        doc(db, 'apps', 'waypoint', 'trips', trip.id, 'ideas', latest.id),
        {
          convertedToEntityId: eventRef.id,
        },
      );
      return createdEvent;
    });
    if (events.length > 0) await batch.commit();
    return { batchId, events, skipped };
  },
);
