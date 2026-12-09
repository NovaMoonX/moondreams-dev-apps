import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { RootState } from '@/store';
import { generateUuid } from '@/utils';
import { getDayCount, getLocalDayIndex } from '@/utils/dateRangeUtils';
import type {
  EventChangeSnapshot,
  EventDetails,
  EventFieldChange,
  EventType,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import { addOptionRemovals } from '@apps/waypoint/store/actions/eventOptionActions';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import {
  ARRIVE_BY_EVENT_TYPES,
  DEFAULT_REMINDER_MINUTES_BEFORE,
  EVENT_MARK_EMOJI,
} from '@apps/waypoint/constants';
import {
  cancelEventReminder,
  type EventReminderSource,
  scheduleEventReminder,
} from '@apps/waypoint/utils/reminders';
import { settlePlaceholder } from '@apps/waypoint/utils/placeholders';
import {
  canShiftWithinDay,
  getEventDayIndex,
  moveEventFieldsToDay,
  shiftEventFields,
} from '@apps/waypoint/utils/shift';
import { getEventTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';
import {
  canUseOutings,
  getLiveOutingId,
  getOutingAttendees,
  getOutingSpan,
  normalizeLabel,
  selectOutings,
  type Outing,
} from '@apps/waypoint/utils/eventGroups';
import {
  canAddOwnEvent,
  canArchiveEvent,
  canChangeEvent,
  canCreateItem,
  canEditExistingItem,
  canJoinEvent,
  isOwnEvent,
  isTripActive,
} from '@apps/waypoint/utils/roleGuards';

interface CreateEventInput {
  uid: string;
  trip: TripSpace;
  event: EventFields & {
    eventDetails: EventDetails | null;
    eventType: EventType;
  };
}

export type EventFields = Omit<
  TimelineEvent,
  | 'id'
  | 'tripId'
  | 'createdBy'
  | 'createdAt'
  | 'lastEditedAt'
  | 'lastJoin'
  | 'keepVotes'
>;

interface UpdateEventInput {
  uid: string;
  trip: TripSpace;
  eventId: string;
  event: TimelineEvent;
  previousEvent: TimelineEvent;
  /** An idea that becomes this event in the same commit (deciding a pencilled-in spot with it). */
  ideaToMark?: string | null;
  /** Ideas sent back to undecided in the same commit (the spot became pencilled in again). */
  ideasToClear?: string[];
}

interface DeleteEventInput {
  uid: string;
  trip: TripSpace;
  eventId: string;
  /** The event as it was when the delete was asked for, for a delete written after the item was hidden. */
  event?: TimelineEvent;
}

const CONCURRENTLY_WRITTEN_EVENT_FIELDS = [
  'seenBy',
  'isArchived',
  'archivedBy',
  'archivedAt',
  'changeHistory',
  'lastJoin',
  'keepVotes',
];

const ABSOLUTE_TRACKED_FIELDS = [
  'startAt',
  'endAt',
  'locationName',
  'dayIndex',
  'endDayIndex',
] as const;
const RELATIVE_TRACKED_FIELDS = [
  'startTime',
  'endTime',
  'arriveByTime',
  'locationName',
  'dayIndex',
  'endDayIndex',
] as const;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// Clock times in two zones can't be compared as text (a flight can land at an earlier clock time than it left).
function isEndAfterStartAcrossZones(trip: TripSpace, event: EventFields) {
  const { startMs, endMs } = getEventTime(trip, event);
  return startMs === null || endMs === null || endMs > startMs;
}

/** Arriving at the start time says nothing, so an arrival has to come strictly before it, on the same day. */
function validateArriveBy(
  event: Pick<
    EventFields,
    'eventType' | 'dayIndex' | 'startTime' | 'arriveByTime' | 'arriveByNote'
  >,
) {
  const arriveByTime = event.arriveByTime ?? null;
  if (arriveByTime === null) {
    return (event.arriveByNote ?? null) === null
      ? null
      : 'Add an arrival time for that note, or remove the note.';
  }
  if (!ARRIVE_BY_EVENT_TYPES.includes(event.eventType)) {
    return 'Only dining and activities can have an arrival time.';
  }
  if (event.dayIndex === null) {
    return 'Pick a day before adding an arrival time.';
  }
  if (!TIME_PATTERN.test(arriveByTime) || event.startTime === null) {
    return 'Choose a valid arrival time.';
  }
  return arriveByTime < event.startTime
    ? null
    : 'The arrival needs to be before the start time.';
}

export function validateEventTime(trip: TripSpace, event: EventFields) {
  const message = 'Choose a valid event date and time.';
  if (!isRelativeTrip(trip)) {
    const isValid = event.startAt !== null && Number.isFinite(event.startAt);
    return isValid ? null : message;
  }

  const isDayOnly =
    event.startTime === null &&
    event.dayIndex !== null &&
    event.endTime === null;
  const hasValidStart =
    isDayOnly ||
    (event.startTime !== null && TIME_PATTERN.test(event.startTime));
  if (event.startTime !== null && (event.partOfDay ?? null) !== null) {
    return 'A part of day only stands in for a missing time.';
  }
  const hasValidEnd =
    event.endTime === null || TIME_PATTERN.test(event.endTime);
  const isRangeOrdered =
    event.dayIndex === null ||
    event.endDayIndex === null ||
    event.endDayIndex >= event.dayIndex;
  const hasOwnEndZone =
    event.endTime !== null &&
    (event.endTimezone ?? event.timezone) !== event.timezone;
  const endsAfterStart = hasOwnEndZone
    ? isEndAfterStartAcrossZones(trip, event)
    : event.endTime === null ||
      event.startTime === null ||
      (event.endDayIndex ?? event.dayIndex) !== event.dayIndex ||
      event.endTime > event.startTime;
  if (!endsAfterStart) {
    return 'The end time needs to be after the start time.';
  }
  const arriveByError = validateArriveBy(event);
  if (arriveByError) {
    return arriveByError;
  }
  return hasValidStart && hasValidEnd && isRangeOrdered ? null : message;
}

export function buildChangeSnapshot(
  trip: TripSpace,
  previousEvent: TimelineEvent,
  nextEvent: TimelineEvent,
  uid: string,
): EventChangeSnapshot | null {
  const now = Date.now();
  const trackedFields: readonly EventFieldChange['field'][] = isRelativeTrip(
    trip,
  )
    ? RELATIVE_TRACKED_FIELDS
    : ABSOLUTE_TRACKED_FIELDS;
  const changes: EventFieldChange[] = trackedFields
    .filter(
      (field) => (previousEvent[field] ?? null) !== (nextEvent[field] ?? null),
    )
    .map((field) => ({
      field,
      previousValue: previousEvent[field] ?? null,
      changedBy: uid,
      changedAt: now,
    }));

  if (changes.length === 0) {
    return null;
  }

  return { changes, latestChangedBy: uid, latestChangedAt: now };
}

export async function resolveEventReminderId(
  trip: TripSpace,
  uid: string,
  previousEvent: TimelineEvent,
  nextEvent: EventReminderSource,
): Promise<string | null> {
  const startChanged = (
    ['startAt', 'dayIndex', 'startTime', 'timezone', 'arriveByTime'] as const
  ).some(
    (field) => (previousEvent[field] ?? null) !== (nextEvent[field] ?? null),
  );
  const minutesChanged =
    previousEvent.reminderMinutesBefore !== nextEvent.reminderMinutesBefore;
  const enabledChanged =
    previousEvent.reminderEnabled !== nextEvent.reminderEnabled;

  if (
    previousEvent.reminderId &&
    (startChanged || minutesChanged || enabledChanged)
  ) {
    await cancelEventReminder(previousEvent.reminderId);
  }

  if (!nextEvent.reminderEnabled) {
    return null;
  }

  const shouldReschedule =
    startChanged ||
    minutesChanged ||
    enabledChanged ||
    !previousEvent.reminderId;
  if (!shouldReschedule) {
    return previousEvent.reminderId;
  }

  return scheduleEventReminder({ trip, uid, event: nextEvent });
}

export const createEvent = createAsyncThunk<
  TimelineEvent,
  CreateEventInput,
  { rejectValue: string }
>(
  'waypoint/events/create',
  async ({ uid, trip, event: draft }, { rejectWithValue }) => {
    const event = settlePlaceholder(draft);
    const isJustMine =
      canAddOwnEvent(trip, uid) &&
      isOwnEvent({ ...event, createdBy: uid }, uid) &&
      event.assignedMemberIds.length === 1 &&
      event.assignedMemberIds[0] === uid;
    if (!canCreateItem(trip, uid) && !isJustMine) {
      return rejectWithValue(
        'You do not have permission to add timeline events.',
      );
    }
    if (!event.title.trim()) {
      return rejectWithValue('Event title is required.');
    }
    if (event.isPlaceholder && event.dayIndex === null) {
      return rejectWithValue('Pick a day to pencil it in.');
    }
    const timeError = validateEventTime(trip, event);
    if (timeError) {
      return rejectWithValue(timeError);
    }

    const eventRef = doc(
      collection(db, 'apps', 'waypoint', 'trips', trip.id, 'events'),
    );
    const now = Date.now();
    const trimmedTitle = event.title.trim();
    const reminderId = await scheduleEventReminder({
      trip,
      uid,
      event: {
        id: eventRef.id,
        title: trimmedTitle,
        dayIndex: event.dayIndex,
        endDayIndex: event.endDayIndex,
        startAt: event.startAt,
        endAt: event.endAt,
        startTime: event.startTime,
        endTime: event.endTime,
        arriveByTime: event.arriveByTime,
        timezone: event.timezone,
        reminderMinutesBefore: event.reminderMinutesBefore,
        reminderEnabled: event.reminderEnabled && !event.isPlaceholder,
        assignedMemberIds: event.assignedMemberIds,
        outingId: event.outingId ?? null,
      },
    });
    const createdEvent: TimelineEvent = {
      ...event,
      id: eventRef.id,
      tripId: trip.id,
      title: trimmedTitle,
      locationName: event.locationName?.trim() || null,
      address: event.address?.trim() || null,
      linkUrl: event.linkUrl?.trim() || null,
      linkPreview: event.linkUrl?.trim() ? event.linkPreview : null,
      linkKind: event.linkUrl?.trim() ? event.linkKind : null,
      groupLabel: event.groupLabel?.trim() || null,
      stackLabel: event.stackLabel?.trim() || null,
      outingId: event.outingId ?? null,
      outingOrder: event.outingOrder ?? null,
      notes: null,
      changeHistory: [],
      reminderId,
      isArchived: false,
      archivedBy: null,
      archivedAt: null,
      seenBy: { [uid]: now },
      lastJoin: null,
      keepVotes: {},
      historyBatchId: null,
      historyBatchKind: null,
      historyRelatedId: null,
      createdBy: uid,
      createdAt: now,
      lastEditedAt: now,
    };

    await setDoc(eventRef, createdEvent);
    return createdEvent;
  },
);

export const updateEvent = createAsyncThunk<
  TimelineEvent,
  UpdateEventInput,
  { rejectValue: string }
>(
  'waypoint/events/update',
  async (
    {
      uid,
      trip,
      eventId,
      event: draft,
      previousEvent,
      ideaToMark = null,
      ideasToClear = [],
    },
    { getState, rejectWithValue },
  ) => {
    const settled = settlePlaceholder(draft);
    const tripEvents = readTripEvents(getState() as RootState, trip.id);
    const isLeavingOuting =
      getLiveOutingId(previousEvent, tripEvents) !== null &&
      settled.dayIndex !== previousEvent.dayIndex;
    const outingFields = isLeavingOuting
      ? { outingId: null, outingOrder: null }
      : {
          outingId: previousEvent.outingId ?? null,
          outingOrder: previousEvent.outingOrder ?? null,
        };
    const event = { ...settled, ...outingFields };
    if (!canChangeEvent(trip, uid, previousEvent)) {
      return rejectWithValue(
        'You do not have permission to edit timeline events.',
      );
    }
    if (!event.title.trim()) {
      return rejectWithValue('Event title is required.');
    }
    const timeError = validateEventTime(trip, event);
    if (timeError) {
      return rejectWithValue(timeError);
    }

    const eventRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'events',
      eventId,
    );
    const newSnapshot = isTripActive(trip)
      ? buildChangeSnapshot(trip, previousEvent, event, uid)
      : null;
    const trimmedTitle = event.title.trim();
    const timed = withStopTime(event, tripEvents);
    const reminderId = await resolveEventReminderId(trip, uid, previousEvent, {
      id: eventId,
      title: trimmedTitle,
      dayIndex: timed.dayIndex,
      endDayIndex: event.endDayIndex,
      startAt: event.startAt,
      endAt: event.endAt,
      startTime: timed.startTime,
      endTime: event.endTime,
      arriveByTime: event.arriveByTime,
      timezone: event.timezone,
      reminderMinutesBefore: event.reminderMinutesBefore,
      reminderEnabled: event.reminderEnabled && !event.isPlaceholder,
      assignedMemberIds: event.assignedMemberIds,
      outingId: isLeavingOuting
        ? null
        : getLiveOutingId(previousEvent, tripEvents),
    });
    const trimmedFields = {
      id: eventId,
      tripId: trip.id,
      title: trimmedTitle,
      locationName: event.locationName?.trim() || null,
      address: event.address?.trim() || null,
      linkUrl: event.linkUrl?.trim() || null,
      linkPreview: event.linkUrl?.trim() ? event.linkPreview : null,
      linkKind: event.linkUrl?.trim() ? event.linkKind : null,
      groupLabel: event.groupLabel?.trim() || null,
      stackLabel: event.stackLabel?.trim() || null,
      reminderId,
      historyBatchId: null,
      historyBatchKind: null,
      historyRelatedId: null,
      lastEditedAt: Date.now(),
    };
    // `seenBy`, the archive fields, and `changeHistory` change independently of this form,
    // so the cached copies are never written back — history is appended server-side instead.
    // An author outside the plan's stewards leaves who is in to the people themselves.
    // People join and leave on their own, so a save that didn't touch who's on it leaves the list alone.
    const isSamePeople =
      event.attendeeTargetType === previousEvent.attendeeTargetType &&
      event.assignedMemberIds.length ===
        (previousEvent.assignedMemberIds ?? []).length &&
      event.assignedMemberIds.every((id) =>
        (previousEvent.assignedMemberIds ?? []).includes(id),
      );
    // Membership of an outing changes only through the outing thunks, never from the form's opening snapshot.
    const outingKeys = ['outingId', 'outingOrder'];
    const fixedFields = canEditExistingItem(trip, uid)
      ? [
          ...CONCURRENTLY_WRITTEN_EVENT_FIELDS,
          ...outingKeys,
          ...(isSamePeople ? ['assignedMemberIds'] : []),
        ]
      : [
          ...CONCURRENTLY_WRITTEN_EVENT_FIELDS,
          ...outingKeys,
          'attendeeTargetType',
          'assignedMemberIds',
          'eventType',
        ];
    const editableFields = Object.fromEntries(
      Object.entries(event).filter(([key]) => !fixedFields.includes(key)),
    );

    const ideaRef = (ideaId: string) =>
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'ideas', ideaId);
    const batch = writeBatch(db);
    batch.update(eventRef, {
      ...getMissingEventFields(previousEvent),
      ...editableFields,
      ...trimmedFields,
      ...(isLeavingOuting ? outingFields : {}),
      ...(newSnapshot ? { changeHistory: arrayUnion(newSnapshot) } : {}),
    });
    if (canEditExistingItem(trip, uid)) {
      writeParentAttendees(
        batch,
        trip.id,
        getParentAttendeeUpdates(trip, tripEvents, {
          [eventId]: isLeavingOuting
            ? null
            : { ...previousEvent, ...event, ...trimmedFields },
        }),
      );
    }
    if (ideaToMark) {
      batch.update(ideaRef(ideaToMark), { convertedToEntityId: eventId });
    }
    ideasToClear.forEach((ideaId) =>
      batch.update(ideaRef(ideaId), { convertedToEntityId: null }),
    );
    await batch.commit().catch(async (error: unknown) => {
      if (reminderId && reminderId !== previousEvent.reminderId) {
        await cancelEventReminder(reminderId).catch(() => undefined);
      }
      throw error;
    });

    const updatedEvent: TimelineEvent = {
      ...event,
      ...trimmedFields,
      changeHistory: [
        ...(previousEvent.changeHistory ?? []),
        ...(newSnapshot ? [newSnapshot] : []),
      ],
    };
    return updatedEvent;
  },
);

interface ShiftEventsInput {
  uid: string;
  trip: TripSpace;
  /** The event the person is changing first, then the later events that move with it. */
  events: TimelineEvent[];
  minutes: number;
  /** Events the person picked by hand, rather than one event and the ones after it. */
  isSelection?: boolean;
}

export interface ShiftEventsResult {
  batchId: string;
  previous: TimelineEvent[];
  next: TimelineEvent[];
}

interface BatchStamp {
  kind: 'SHIFT' | 'SELECTION';
  /** A write to one event is a single change and carries no stamp. */
  isStamped: boolean;
}

/**
 * Writes each event's changed fields in one batch with replacement reminders: the new ones are scheduled first and
 * the old ones cancelled only once the batch lands.
 */
async function commitRescheduledEvents({
  uid,
  trip,
  events,
  next,
  getFields,
  stamp,
  tripEvents,
}: {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
  next: TimelineEvent[];
  getFields: (event: TimelineEvent) => Partial<TimelineEvent>;
  stamp: BatchStamp;
  tripEvents: TimelineEvent[];
}): Promise<ShiftEventsResult> {
  const batchId = generateUuid();
  const stampFields = stamp.isStamped
    ? {
        historyBatchId: batchId,
        historyBatchKind: stamp.kind,
        historyRelatedId: null,
      }
    : { historyBatchId: null, historyBatchKind: null, historyRelatedId: null };
  const isLive = isTripActive(trip);
  const after = tripEvents.map(
    (event) => next.find((moved) => moved.id === event.id) ?? event,
  );
  const scheduled = await Promise.allSettled(
    next.map((event) =>
      event.reminderEnabled && !event.isPlaceholder
        ? scheduleEventReminder({
            trip,
            uid,
            event: {
              ...withStopTime(event, after),
              outingId: getLiveOutingId(event, after),
            },
          })
        : Promise.resolve(null),
    ),
  );
  const reminderIds = scheduled.map((outcome) =>
    outcome.status === 'fulfilled' ? outcome.value : null,
  );
  const cancelNew = () =>
    Promise.allSettled(
      reminderIds.flatMap((reminderId) =>
        reminderId ? [cancelEventReminder(reminderId)] : [],
      ),
    );
  const failedSchedule = scheduled.find(
    (outcome): outcome is PromiseRejectedResult =>
      outcome.status === 'rejected',
  );
  if (failedSchedule) {
    await cancelNew();
    throw failedSchedule.reason;
  }
  const batch = writeBatch(db);
  const written = events.map((event, index) => {
    const snapshot = isLive
      ? buildChangeSnapshot(trip, event, next[index], uid)
      : null;
    const changes = {
      ...getMissingEventFields(event),
      ...getFields(event),
      reminderId: reminderIds[index],
      ...(snapshot ? { changeHistory: arrayUnion(snapshot) } : {}),
      ...stampFields,
      lastEditedAt: Date.now(),
    };
    batch.update(
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
      changes,
    );
    return { ...next[index], reminderId: reminderIds[index], ...stampFields };
  });
  if (canEditExistingItem(trip, uid)) {
    writeParentAttendees(
      batch,
      trip.id,
      getParentAttendeeUpdates(
        trip,
        tripEvents,
        Object.fromEntries(next.map((event) => [event.id, event])),
      ),
    );
  }
  await batch.commit().catch(async (error: unknown) => {
    await cancelNew();
    throw error;
  });
  await Promise.allSettled(
    events.flatMap((event) =>
      event.reminderId ? [cancelEventReminder(event.reminderId)] : [],
    ),
  );
  return { batchId, previous: events, next: written };
}

/** Moves each event by the same minutes in one batch, so History shows one row and Undo moves them all back. */
export const shiftEvents = createAsyncThunk<
  ShiftEventsResult,
  ShiftEventsInput,
  { rejectValue: string }
>(
  'waypoint/events/shift',
  async (
    { uid, trip, events, minutes, isSelection = false },
    { getState, rejectWithValue },
  ) => {
    const blocked = events.find((event) => !canChangeEvent(trip, uid, event));
    if (blocked) {
      return rejectWithValue(`You can't change ${blocked.title}.`);
    }
    const stuck = events.find((event) => !canShiftWithinDay(event, minutes));
    if (stuck) {
      return rejectWithValue(
        `${stuck.title} would run past midnight. Move it to another day instead.`,
      );
    }
    const next = events.map((event) => ({
      ...event,
      ...shiftEventFields(event, minutes),
    }));
    const timeError = next
      .map((event) => validateEventTime(trip, event))
      .find((message) => message !== null);
    if (timeError) {
      return rejectWithValue(timeError);
    }
    // A shift always moves the start, so every reminder is replaced.
    return commitRescheduledEvents({
      uid,
      trip,
      events,
      next,
      getFields: (event) => shiftEventFields(event, minutes),
      stamp: { kind: isSelection ? 'SELECTION' : 'SHIFT', isStamped: true },
      tripEvents: readTripEvents(getState() as RootState, trip.id),
    });
  },
);

interface MoveEventsToDayInput {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
  dayIndex: number;
}

/**
 * Moves each event to a trip day and keeps its clock time, in one batch: a selection is one History row and one Undo.
 * Events already on that day stay out of the batch. A moved outing takes its stops along; a stop moved without its
 * outing leaves it.
 */
export const moveEventsToDay = createAsyncThunk<
  ShiftEventsResult,
  MoveEventsToDayInput,
  { rejectValue: string }
>(
  'waypoint/events/moveToDay',
  async ({ uid, trip, events, dayIndex }, { getState, rejectWithValue }) => {
    const dayCount = getDayCount(trip.startDate, trip.endDate);
    if (dayIndex < 0 || dayIndex >= dayCount) {
      return rejectWithValue('Choose a day within the trip.');
    }
    const tripEvents = readTripEvents(getState() as RootState, trip.id);
    const picked = events.filter(
      (event) => getEventDayIndex(trip, event) !== dayIndex,
    );
    if (picked.length === 0) {
      return rejectWithValue('That is already on that day.');
    }
    const movingParents = new Map(
      picked
        .filter((event) => event.eventType === 'OUTING')
        .map((event) => [event.id, event]),
    );
    const pickedIds = new Set(picked.map((event) => event.id));
    const followers = tripEvents.filter(
      (stop) =>
        !pickedIds.has(stop.id) && movingParents.has(stop.outingId ?? ''),
    );
    const moving = [...picked, ...followers];
    const blocked = [...events, ...followers].find(
      (event) => !canChangeEvent(trip, uid, event),
    );
    if (blocked) {
      return rejectWithValue(`You can't change ${blocked.title}.`);
    }
    const isLeaving = (event: TimelineEvent) =>
      pickedIds.has(event.id) &&
      getLiveOutingId(event, tripEvents) !== null &&
      !movingParents.has(event.outingId ?? '');
    const dayOf = (event: TimelineEvent) => {
      const parent = movingParents.get(event.outingId ?? '');
      const parentDay =
        parent === undefined || pickedIds.has(event.id)
          ? null
          : getEventDayIndex(trip, parent);
      const ownDay = getEventDayIndex(trip, event);
      return parentDay === null || ownDay === null
        ? dayIndex
        : ownDay + (dayIndex - parentDay);
    };
    const getFields = (event: TimelineEvent): Partial<TimelineEvent> => ({
      ...moveEventFieldsToDay(trip, event, dayOf(event)),
      ...(isLeaving(event) ? { outingId: null, outingOrder: null } : {}),
    });
    const next = moving.map((event) => ({ ...event, ...getFields(event) }));
    const endDayOf = (event: TimelineEvent) =>
      isRelativeTrip(trip)
        ? (event.endDayIndex ?? event.dayIndex ?? 0)
        : event.endAt === null
          ? 0
          : getLocalDayIndex(trip.startDate, event.endAt);
    const overrun = next.find((event) => endDayOf(event) >= dayCount);
    if (overrun) {
      return rejectWithValue(
        `${overrun.title} would end after the trip's last day.`,
      );
    }
    const timeError = next
      .map((event) => validateEventTime(trip, event))
      .find((message) => message !== null);
    if (timeError) {
      return rejectWithValue(timeError);
    }
    return commitRescheduledEvents({
      uid,
      trip,
      events: moving,
      next,
      getFields,
      stamp: { kind: 'SELECTION', isStamped: moving.length > 1 },
      tripEvents,
    });
  },
);

// The rule validates the whole merged document, so an event saved before these
// fields existed needs them written alongside any partial update.
export function getMissingEventFields(
  event: TimelineEvent,
): Partial<TimelineEvent> {
  const defaults: Partial<TimelineEvent> = {
    endDayIndex: event.dayIndex ?? null,
    startAt: null,
    endAt: null,
    startTime: null,
    partOfDay: null,
    endTime: null,
    timezone: null,
    endTimezone: null,
    eventDetails: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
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
    lastJoin: null,
    keepVotes: null,
    isPlaceholder: null,
    placeholderArea: null,
    markEmoji: null,
    showPhotoOnRoute: null,
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
  };
  const missing = Object.fromEntries(
    Object.entries(defaults).filter(([key]) => !(key in event)),
  ) as Partial<TimelineEvent>;
  return missing;
}

interface UpdateEventNotesInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  notes: string;
}

export const updateEventNotes = createAsyncThunk<
  TimelineEvent,
  UpdateEventNotesInput,
  { rejectValue: string }
>(
  'waypoint/events/updateNotes',
  async ({ uid, trip, event, notes }, { rejectWithValue }) => {
    if (!canChangeEvent(trip, uid, event)) {
      return rejectWithValue('You do not have permission to edit this event.');
    }

    const changes = {
      ...getMissingEventFields(event),
      notes: notes.trim() || null,
      lastEditedAt: Date.now(),
    };
    await updateDoc(
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
      changes,
    );
    return { ...event, ...changes };
  },
);

interface SetEventMarkInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  change: { markEmoji: string | null } | { showPhotoOnRoute: boolean | null };
}

export const setEventMark = createAsyncThunk<
  TimelineEvent,
  SetEventMarkInput,
  { rejectValue: string }
>(
  'waypoint/events/setMark',
  async ({ uid, trip, event, change }, { rejectWithValue }) => {
    if (!canChangeEvent(trip, uid, event)) {
      return rejectWithValue('You do not have permission to edit this event.');
    }
    const isKnownMark = (mark: string) =>
      mark === event.markEmoji ||
      EVENT_MARK_EMOJI.some(({ emojis }) =>
        (emojis as readonly string[]).includes(mark),
      );
    if (
      'markEmoji' in change &&
      change.markEmoji !== null &&
      !isKnownMark(change.markEmoji)
    ) {
      return rejectWithValue('Choose a mark from the list.');
    }

    const changes = {
      ...getMissingEventFields(event),
      ...change,
      lastEditedAt: Date.now(),
    };
    await updateDoc(
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
      changes,
    );
    return { ...event, ...changes };
  },
);

const OUTINGS_UNAVAILABLE = 'Outings work on trips planned by day.';
const EVENTS_CHANGED = 'Something changed in those events. Try again.';

const eventRefOf = (tripId: string, eventId: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId, 'events', eventId);

const readTripEvents = (state: RootState, tripId: string) =>
  state.waypoint.events.tripId === tripId ? state.waypoint.events.items : [];

export function getParentAttendeeUpdates(
  trip: TripSpace,
  all: TimelineEvent[],
  changes: Record<string, TimelineEvent | null>,
) {
  const after = all.flatMap((event) => {
    const change = changes[event.id];
    return change === undefined ? [event] : change === null ? [] : [change];
  });
  const parentIds = new Set(
    all.flatMap((event) =>
      event.id in changes ? (getLiveOutingId(event, all) ?? []) : [],
    ),
  );
  return all
    .filter((event) => parentIds.has(event.id) && !(event.id in changes))
    .flatMap((parent) => {
      const fields = getOutingAttendees(
        after.filter(
          (stop) =>
            !stop.isArchived && getLiveOutingId(stop, after) === parent.id,
        ),
        Object.keys(trip.members),
      );
      const current = parent.assignedMemberIds ?? [];
      const isSame =
        parent.attendeeTargetType === fields.attendeeTargetType &&
        current.length === fields.assignedMemberIds.length &&
        fields.assignedMemberIds.every((id) => current.includes(id));
      return isSame ? [] : [{ parent, fields }];
    });
}

export function writeParentAttendees(
  batch: {
    update: (
      ref: ReturnType<typeof eventRefOf>,
      data: Record<string, unknown>,
    ) => unknown;
  },
  tripId: string,
  updates: ReturnType<typeof getParentAttendeeUpdates>,
) {
  const now = Date.now();
  updates.forEach(({ parent, fields }) =>
    batch.update(eventRefOf(tripId, parent.id), {
      ...getMissingEventFields(parent),
      ...fields,
      lastEditedAt: now,
    }),
  );
}

/** A parent with no clock time of its own reminds at its earliest stop's start. */
export const withStopTime = <
  T extends Pick<TimelineEvent, 'id' | 'eventType' | 'dayIndex' | 'startTime'>,
>(
  event: T,
  events: TimelineEvent[],
): T => {
  if (event.eventType !== 'OUTING' || event.startTime !== null) {
    return event;
  }
  const span = getOutingSpan(
    events.filter(
      (stop) => !stop.isArchived && getLiveOutingId(stop, events) === event.id,
    ),
  );
  return {
    ...event,
    dayIndex: event.dayIndex ?? span.dayIndex,
    startTime: span.startTime,
  };
};

/** The events with the stops of any outing among them; a restore takes back only the stops archived together with their outing. */
const withOutingStops = (
  events: TimelineEvent[],
  all: TimelineEvent[],
  isArchiving = true,
) => {
  const parents = new Map(
    events
      .filter((event) => event.eventType === 'OUTING')
      .map((event) => [event.id, event]),
  );
  const ids = new Set(events.map((event) => event.id));
  return [
    ...events,
    ...all.filter((event) => {
      const parent = parents.get(event.outingId ?? '');
      return (
        !ids.has(event.id) &&
        parent !== undefined &&
        (isArchiving ||
          (parent.archivedAt ?? null) === (event.archivedAt ?? null))
      );
    }),
  ];
};

type OutingContext =
  | { error: string }
  | { error: null; uid: string; trip: TripSpace; events: TimelineEvent[] };

function readOutingContext(state: RootState, tripId: string): OutingContext {
  const uid = state.user.currentUser?.uid ?? null;
  const trip =
    state.waypoint.trip.items.find((item) => item.id === tripId) ?? null;
  if (!uid || !trip) {
    return { error: 'Open the trip to change its outings.' };
  }
  if (!canUseOutings(trip)) {
    return { error: OUTINGS_UNAVAILABLE };
  }
  if (!canEditExistingItem(trip, uid)) {
    return { error: 'You do not have permission to edit timeline events.' };
  }
  const { events } = state.waypoint;
  return {
    error: null,
    uid,
    trip,
    events: events.tripId === tripId ? events.items : [],
  };
}

const toReminderSource = (
  event: EventFields & { id: string },
  stops: TimelineEvent[] = [],
): EventReminderSource => ({
  id: event.id,
  title: event.title,
  dayIndex: event.dayIndex ?? getOutingSpan(stops).dayIndex,
  endDayIndex: event.endDayIndex,
  startAt: event.startAt,
  endAt: event.endAt,
  startTime: event.startTime ?? getOutingSpan(stops).startTime,
  endTime: event.endTime,
  arriveByTime: event.arriveByTime,
  timezone: event.timezone,
  reminderMinutesBefore: event.reminderMinutesBefore,
  reminderEnabled: event.reminderEnabled && !event.isPlaceholder,
  assignedMemberIds: event.assignedMemberIds,
  outingId: null,
});

function buildEventFields(
  fields: Pick<
    EventFields,
    | 'eventType'
    | 'title'
    | 'dayIndex'
    | 'startTime'
    | 'endTime'
    | 'attendeeTargetType'
    | 'assignedMemberIds'
    | 'reminderEnabled'
    | 'outingId'
    | 'outingOrder'
  >,
): EventFields {
  return {
    customTypeLabel: null,
    endDayIndex: fields.dayIndex,
    startAt: null,
    endAt: null,
    partOfDay: null,
    timezone: null,
    endTimezone: null,
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: null,
    notes: null,
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: null,
    stackLabel: null,
    reminderMinutesBefore: DEFAULT_REMINDER_MINUTES_BEFORE,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    isPlaceholder: false,
    placeholderArea: null,
    markEmoji: null,
    showPhotoOnRoute: null,
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
    ...fields,
  };
}

interface MakeOutingInput {
  tripId: string;
  name: string;
  dayIndex: number | null;
  startTime: string | null;
  endTime: string | null;
  /** The stops in order; may be empty. */
  stopIds: string[];
}

type OutingResult = { error: string } | { error: null; parentId: string };

async function commitOuting(
  state: RootState,
  input: MakeOutingInput,
): Promise<OutingResult> {
  const context = readOutingContext(state, input.tripId);
  if (context.error !== null) {
    return { error: context.error };
  }
  const { uid, trip, events } = context;
  if (!canCreateItem(trip, uid)) {
    return {
      error: 'Only an Admin can add to the plan once the trip has started.',
    };
  }
  const name = input.name.trim();
  if (!name) {
    return { error: 'Give the outing a name.' };
  }
  const stops = input.stopIds.flatMap(
    (id) => events.find((event) => event.id === id) ?? [],
  );
  if (stops.length !== input.stopIds.length) {
    return { error: 'One of those events was removed.' };
  }
  if (
    stops.some(
      (stop) => stop.eventType === 'TRAVEL' || stop.eventType === 'OUTING',
    )
  ) {
    return { error: 'Travel and outings cannot be stops of an outing.' };
  }
  if (stops.some((stop) => getLiveOutingId(stop, events) !== null)) {
    return { error: 'One of those events is already in an outing.' };
  }

  const memberIds = Object.keys(trip.members);
  const fields = buildEventFields({
    eventType: 'OUTING',
    title: name,
    dayIndex: input.dayIndex,
    startTime: input.startTime,
    endTime: input.endTime,
    ...getOutingAttendees(stops, memberIds),
    reminderEnabled: true,
    outingId: null,
    outingOrder: null,
  });
  const timeError = validateEventTime(trip, fields);
  if (timeError) {
    return { error: timeError };
  }

  const parentRef = doc(
    collection(db, 'apps', 'waypoint', 'trips', trip.id, 'events'),
  );
  const now = Date.now();
  const reminderId = await scheduleEventReminder({
    trip,
    uid,
    event: toReminderSource({ ...fields, id: parentRef.id }, stops),
  });
  const outcome = await runHeldTransaction(trip.id, async (transaction) => {
    const snapshots = await Promise.all(
      stops.map((stop) => transaction.get(eventRefOf(trip.id, stop.id))),
    );
    const isStale = snapshots.some(
      (snapshot, index) =>
        !snapshot.exists() ||
        snapshot.data()?.isArchived === true ||
        (snapshot.data()?.outingId ?? null) !== (stops[index].outingId ?? null),
    );
    if (isStale) {
      return EVENTS_CHANGED;
    }
    const current = snapshots.map(
      (snapshot) => ({ ...snapshot.data(), id: snapshot.id }) as TimelineEvent,
    );
    const parent: TimelineEvent = {
      ...fields,
      ...getOutingAttendees(current, memberIds),
      id: parentRef.id,
      tripId: trip.id,
      reminderId,
      seenBy: { [uid]: now },
      lastJoin: null,
      keepVotes: {},
      createdBy: uid,
      createdAt: now,
      lastEditedAt: now,
    };
    transaction.set(parentRef, parent);
    snapshots.forEach((snapshot, index) =>
      transaction.update(snapshot.ref, {
        ...getMissingEventFields(current[index]),
        outingId: parentRef.id,
        outingOrder: index,
        groupLabel: null,
        stackLabel: null,
        reminderId: null,
        lastEditedAt: now,
      }),
    );
    return null;
  }).catch(async (error: unknown) => {
    await cancelEventReminder(reminderId).catch(() => undefined);
    throw error;
  });
  if (outcome !== null) {
    await cancelEventReminder(reminderId).catch(() => undefined);
    return { error: outcome };
  }
  await Promise.allSettled(
    stops.map((stop) => cancelEventReminder(stop.reminderId ?? null)),
  );
  return { error: null, parentId: parentRef.id };
}

async function commitAddToOuting(
  state: RootState,
  tripId: string,
  outing: Outing,
  added: TimelineEvent[],
) {
  const context = readOutingParent(state, tripId, outing.key);
  if (context.error !== null) {
    throw new Error(context.error);
  }
  const { trip, events, parent } = context;
  const stops = context.stops.filter((stop) => !stop.isArchived);
  const picked = added.flatMap(
    (event) => events.find((other) => other.id === event.id) ?? [],
  );
  if (picked.length !== added.length) {
    throw new Error('One of those events was removed.');
  }
  const joining = picked.filter((event) => event.outingId !== parent.id);
  if (
    joining.some(
      (event) => event.eventType === 'TRAVEL' || event.eventType === 'OUTING',
    )
  ) {
    throw new Error('Travel and outings cannot be stops of an outing.');
  }
  if (joining.some((event) => getLiveOutingId(event, events) !== null)) {
    throw new Error('One of those events is already in an outing.');
  }
  if (joining.length === 0) {
    return;
  }
  const first = Math.max(-1, ...stops.map((stop) => stop.outingOrder ?? 0)) + 1;
  const now = Date.now();
  const outcome = await runHeldTransaction(tripId, async (transaction) => {
    const [parentSnapshot, ...snapshots] = await Promise.all(
      [
        eventRefOf(tripId, parent.id),
        ...joining.map((event) => eventRefOf(tripId, event.id)),
      ].map((ref) => transaction.get(ref)),
    );
    if (
      !parentSnapshot.exists() ||
      parentSnapshot.data()?.isArchived === true
    ) {
      return 'This outing was removed.';
    }
    const isStale = snapshots.some(
      (snapshot, index) =>
        !snapshot.exists() ||
        snapshot.data()?.isArchived === true ||
        (snapshot.data()?.outingId ?? null) !==
          (joining[index].outingId ?? null),
    );
    if (isStale) {
      return EVENTS_CHANGED;
    }
    const current = snapshots.map(
      (snapshot) => ({ ...snapshot.data(), id: snapshot.id }) as TimelineEvent,
    );
    transaction.update(parentSnapshot.ref, {
      ...getMissingEventFields(parent),
      ...getOutingAttendees([...stops, ...current], Object.keys(trip.members)),
      lastEditedAt: now,
    });
    snapshots.forEach((snapshot, index) =>
      transaction.update(snapshot.ref, {
        ...getMissingEventFields(current[index]),
        outingId: parent.id,
        outingOrder: first + index,
        groupLabel: null,
        stackLabel: null,
        reminderId: null,
        lastEditedAt: now,
      }),
    );
    return null;
  });
  if (outcome !== null) {
    throw new Error(outcome);
  }
  await Promise.allSettled(
    joining.map((event) => cancelEventReminder(event.reminderId ?? null)),
  );
}

export const makeOuting = createAsyncThunk<
  string,
  MakeOutingInput,
  { rejectValue: string }
>(
  'waypoint/events/makeOuting',
  async (input, { getState, rejectWithValue }) => {
    const result = await commitOuting(getState() as RootState, input);
    return result.error === null
      ? result.parentId
      : rejectWithValue(result.error);
  },
);

/** Turns a legacy group, read as an outing, into a real one before its first edit. */
export const convertLegacyOuting = createAsyncThunk<
  string,
  { tripId: string; outing: Outing },
  { rejectValue: string }
>(
  'waypoint/events/convertLegacyOuting',
  async ({ tripId, outing }, { getState, rejectWithValue }) => {
    const result = await commitOuting(getState() as RootState, {
      tripId,
      name: outing.name,
      dayIndex: outing.dayIndex,
      startTime: outing.startTime,
      endTime: outing.endTime,
      stopIds: outing.stops.map((stop) => stop.id),
    });
    return result.error === null
      ? result.parentId
      : rejectWithValue(result.error);
  },
);

interface OutingParentContext {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
  parent: TimelineEvent;
  stops: TimelineEvent[];
}

function readOutingParent(
  state: RootState,
  tripId: string,
  outingId: string,
): { error: string } | ({ error: null } & OutingParentContext) {
  const context = readOutingContext(state, tripId);
  if (context.error !== null) {
    return { error: context.error };
  }
  const parent = context.events.find(
    (event) =>
      event.id === outingId &&
      event.eventType === 'OUTING' &&
      !event.isArchived,
  );
  if (!parent) {
    return { error: 'This outing was removed.' };
  }
  const stops = context.events
    .filter((event) => (event.outingId ?? null) === outingId)
    .sort(
      (first, second) => (first.outingOrder ?? 0) - (second.outingOrder ?? 0),
    );
  return { ...context, error: null, parent, stops };
}

export const addOutingStop = createAsyncThunk<
  TimelineEvent,
  { tripId: string; outingId: string; title: string; startTime: string | null },
  { rejectValue: string }
>(
  'waypoint/events/addOutingStop',
  async (
    { tripId, outingId, title, startTime },
    { dispatch, getState, rejectWithValue },
  ) => {
    const context = readOutingParent(getState() as RootState, tripId, outingId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const { uid, trip, parent, stops } = context;
    const created = await dispatch(
      createEvent({
        uid,
        trip,
        event: {
          ...buildEventFields({
            eventType: 'ACTIVITY',
            title,
            dayIndex: parent.dayIndex,
            startTime,
            endTime: null,
            attendeeTargetType: parent.attendeeTargetType,
            assignedMemberIds: parent.assignedMemberIds,
            reminderEnabled: false,
            outingId,
            outingOrder:
              Math.max(-1, ...stops.map((stop) => stop.outingOrder ?? 0)) + 1,
          }),
          eventDetails: { settings: [] },
          eventType: 'ACTIVITY',
        },
      }),
    );
    return createEvent.rejected.match(created)
      ? rejectWithValue(created.payload ?? 'Unable to add that stop.')
      : created.payload;
  },
);

export const reorderOutingStops = createAsyncThunk<
  void,
  { tripId: string; outingId: string; stopIds: string[] },
  { rejectValue: string }
>(
  'waypoint/events/reorderOutingStops',
  async ({ tripId, outingId, stopIds }, { getState, rejectWithValue }) => {
    const context = readOutingParent(getState() as RootState, tripId, outingId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const liveStopIds = context.stops
      .filter((stop) => !stop.isArchived)
      .map((stop) => stop.id);
    if (
      stopIds.length !== liveStopIds.length ||
      liveStopIds.some((id) => !stopIds.includes(id))
    ) {
      return rejectWithValue('The stops changed. Try again.');
    }
    const outcome = await runHeldTransaction(tripId, async (transaction) => {
      const snapshots = await Promise.all(
        stopIds.map((id) => transaction.get(eventRefOf(tripId, id))),
      );
      if (
        snapshots.some(
          (snapshot) =>
            !snapshot.exists() || snapshot.data()?.outingId !== outingId,
        )
      ) {
        return 'One of those stops was moved or removed.';
      }
      const now = Date.now();
      snapshots.forEach((snapshot, index) => {
        if (snapshot.data()?.outingOrder !== index) {
          transaction.update(snapshot.ref, {
            outingOrder: index,
            lastEditedAt: now,
          });
        }
      });
      return null;
    });
    return outcome ? rejectWithValue(outcome) : undefined;
  },
);

export const renameOuting = createAsyncThunk<
  void,
  { tripId: string; outingId: string; name: string },
  { rejectValue: string }
>(
  'waypoint/events/renameOuting',
  async ({ tripId, outingId, name }, { getState, rejectWithValue }) => {
    const context = readOutingParent(getState() as RootState, tripId, outingId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    if (!name.trim()) {
      return rejectWithValue('Give the outing a name.');
    }
    await updateDoc(eventRefOf(tripId, outingId), {
      ...getMissingEventFields(context.parent),
      title: name.trim(),
      lastEditedAt: Date.now(),
    });
  },
);

/** Moving the span to another day moves every stop by the same number of days. */
export const setOutingSpan = createAsyncThunk<
  void,
  {
    tripId: string;
    outingId: string;
    dayIndex: number | null;
    startTime: string | null;
    endTime: string | null;
  },
  { rejectValue: string }
>(
  'waypoint/events/setOutingSpan',
  async (
    { tripId, outingId, dayIndex, startTime, endTime },
    { getState, rejectWithValue },
  ) => {
    const context = readOutingParent(getState() as RootState, tripId, outingId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const { uid, trip, parent, stops } = context;
    const next: TimelineEvent = {
      ...parent,
      dayIndex,
      endDayIndex: dayIndex,
      startTime,
      endTime,
    };
    const timeError = validateEventTime(trip, next);
    if (timeError) {
      return rejectWithValue(timeError);
    }
    const reminderId = await resolveEventReminderId(
      trip,
      uid,
      parent,
      toReminderSource(
        next,
        stops.filter((stop) => !stop.isArchived),
      ),
    );
    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(eventRefOf(tripId, outingId), {
      ...getMissingEventFields(parent),
      dayIndex,
      endDayIndex: dayIndex,
      startTime,
      endTime,
      reminderId,
      lastEditedAt: now,
    });
    const dayDelta =
      dayIndex !== null && parent.dayIndex !== null
        ? dayIndex - parent.dayIndex
        : 0;
    if (dayDelta !== 0) {
      stops.forEach((stop) => {
        const stopDay = getEventDayIndex(trip, stop);
        batch.update(eventRefOf(tripId, stop.id), {
          ...getMissingEventFields(stop),
          ...(stopDay === null
            ? {}
            : moveEventFieldsToDay(trip, stop, stopDay + dayDelta)),
          lastEditedAt: now,
        });
      });
    }
    await batch.commit().catch(async (error: unknown) => {
      if (reminderId && reminderId !== parent.reminderId) {
        await cancelEventReminder(reminderId).catch(() => undefined);
      }
      throw error;
    });
  },
);

/** Dissolves the outing: its stops stay on the plan, each with its own people and no outing. */
export const splitOuting = createAsyncThunk<
  void,
  {
    tripId: string;
    outingId: string;
    restoreLabels?: Record<
      string,
      { groupLabel: string | null; stackLabel: string | null }
    >;
  },
  { rejectValue: string }
>(
  'waypoint/events/splitOuting',
  async (
    { tripId, outingId, restoreLabels },
    { getState, rejectWithValue },
  ) => {
    const context = readOutingParent(getState() as RootState, tripId, outingId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const { parent, stops } = context;
    const scheduled = await Promise.allSettled(
      stops.map((stop) =>
        stop.reminderEnabled && !stop.isPlaceholder && !stop.isArchived
          ? scheduleEventReminder({
              trip: context.trip,
              uid: context.uid,
              event: { ...stop, outingId: null },
            })
          : Promise.resolve(null),
      ),
    );
    const reminderIds = scheduled.map((outcome) =>
      outcome.status === 'fulfilled' ? outcome.value : null,
    );
    const cancelNew = () =>
      Promise.allSettled(
        reminderIds.flatMap((reminderId) =>
          reminderId ? [cancelEventReminder(reminderId)] : [],
        ),
      );
    if (scheduled.some((outcome) => outcome.status === 'rejected')) {
      await cancelNew();
      return rejectWithValue(
        "Couldn't set up the reminders for those stops. Try again.",
      );
    }
    const now = Date.now();
    const batch = writeBatch(db);
    batch.delete(eventRefOf(tripId, outingId));
    stops.forEach((stop, index) =>
      batch.update(eventRefOf(tripId, stop.id), {
        ...getMissingEventFields(stop),
        outingId: null,
        outingOrder: null,
        reminderId: reminderIds[index],
        ...(restoreLabels?.[stop.id] ?? {}),
        lastEditedAt: now,
      }),
    );
    const failure = await batch.commit().then(
      () => null,
      async (error: unknown) => {
        await cancelNew();
        return error;
      },
    );
    if (failure) {
      throw failure;
    }
    await cancelEventReminder(parent.reminderId ?? null);
  },
);

/** Ungroups a legacy group read as an outing: its events stay, with no group or stack label. */
export const splitLegacyOuting = createAsyncThunk<
  void,
  { tripId: string; outing: Outing },
  { rejectValue: string }
>(
  'waypoint/events/splitLegacyOuting',
  async ({ tripId, outing }, { getState, rejectWithValue }) => {
    const context = readOutingContext(getState() as RootState, tripId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const current = outing.stops.flatMap(
      (stop) => context.events.find((event) => event.id === stop.id) ?? [],
    );
    if (current.length !== outing.stops.length) {
      return rejectWithValue('One of those events was removed.');
    }
    const now = Date.now();
    const batch = writeBatch(db);
    current.forEach((stop) =>
      batch.update(eventRefOf(tripId, stop.id), {
        ...getMissingEventFields(stop),
        groupLabel: null,
        stackLabel: null,
        lastEditedAt: now,
      }),
    );
    await batch.commit();
  },
);

/** Deletes every event of a legacy group read as an outing. */
export const deleteLegacyOuting = createAsyncThunk<
  string[],
  { tripId: string; outing: Outing },
  { rejectValue: string }
>(
  'waypoint/events/deleteLegacyOuting',
  async ({ tripId, outing }, { dispatch, getState, rejectWithValue }) => {
    const context = readOutingContext(getState() as RootState, tripId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const deleted = await dispatch(
      deleteEvents({
        uid: context.uid,
        trip: context.trip,
        events: outing.stops,
      }),
    );
    return deleteEvents.rejected.match(deleted)
      ? rejectWithValue(deleted.payload ?? 'Unable to delete those events.')
      : deleted.payload;
  },
);

export const deleteOuting = createAsyncThunk<
  string[],
  { tripId: string; outingId: string },
  { rejectValue: string }
>(
  'waypoint/events/deleteOuting',
  async ({ tripId, outingId }, { dispatch, getState, rejectWithValue }) => {
    const context = readOutingParent(getState() as RootState, tripId, outingId);
    if (context.error !== null) {
      return rejectWithValue(context.error);
    }
    const deleted = await dispatch(
      deleteEvents({
        uid: context.uid,
        trip: context.trip,
        events: [context.parent, ...context.stops],
      }),
    );
    return deleteEvents.rejected.match(deleted)
      ? rejectWithValue(deleted.payload ?? 'Unable to delete that outing.')
      : deleted.payload;
  },
);

async function groupIntoDayOuting(
  state: RootState,
  tripId: string,
  name: string,
  events: TimelineEvent[],
) {
  const ordered = [...events].sort((first, second) =>
    (first.startTime ?? '99:99').localeCompare(second.startTime ?? '99:99'),
  );
  const { events: all } = state.waypoint;
  const existing = selectOutings(all.tripId === tripId ? all.items : [], {
    readsLegacyOutings: false,
  }).find(
    (outing) =>
      outing.parent !== null &&
      normalizeLabel(outing.name) === normalizeLabel(name) &&
      outing.dayIndex === (ordered[0].dayIndex ?? null),
  );
  if (existing) {
    return commitAddToOuting(state, tripId, existing, ordered);
  }
  const result = await commitOuting(state, {
    tripId,
    name,
    ...getOutingSpan(ordered),
    stopIds: ordered.map((event) => event.id),
  });
  if (result.error !== null) {
    throw new Error(result.error);
  }
}

/** An outing is one day, so events on several days become one outing per day. */
async function groupIntoOuting(
  state: RootState,
  tripId: string,
  name: string,
  events: TimelineEvent[],
) {
  const byDay = events.reduce<Map<number | null, TimelineEvent[]>>(
    (found, event) =>
      found.set(event.dayIndex ?? null, [
        ...(found.get(event.dayIndex ?? null) ?? []),
        event,
      ]),
    new Map(),
  );
  await Array.from(byDay.values()).reduce(
    (done, dayEvents) =>
      done.then(() => groupIntoDayOuting(state, tripId, name, dayEvents)),
    Promise.resolve(),
  );
}

interface SetEventsStackInput {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
  /** The stack's name, or `null` to take the events out of any stack. */
  stackName: string | null;
}

// Each event's stack label is its own field, so these are independent writes; on a trip planned by day, non-travel events become an outing.
export const setEventsStack = createAsyncThunk<
  void,
  SetEventsStackInput,
  { rejectValue: string }
>(
  'waypoint/events/setStack',
  async (
    { uid, trip, events: chosen, stackName },
    { getState, rejectWithValue },
  ) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to edit timeline events.',
      );
    }

    const name = stackName?.trim() || null;
    const toOuting =
      name === null || !canUseOutings(trip)
        ? []
        : chosen.filter((event) => event.eventType !== 'TRAVEL');
    const events = chosen.filter((event) => !toOuting.includes(event));
    if (name !== null && toOuting.length > 0) {
      const failure = await groupIntoOuting(
        getState() as RootState,
        trip.id,
        name,
        toOuting,
      ).then(
        () => null,
        (error: unknown) =>
          error instanceof Error
            ? error.message
            : 'Unable to make that outing.',
      );
      if (failure) {
        return rejectWithValue(failure);
      }
    }
    const batch = writeBatch(db);
    events.forEach((event) => {
      batch.update(
        doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
        {
          ...getMissingEventFields(event),
          stackLabel: name,
          lastEditedAt: Date.now(),
        },
      );
    });
    await batch.commit();
  },
);

interface SetEventsGroupInput {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
  /** The group's name, or `null` to take the events out of any group. */
  groupName: string | null;
}

export const setEventsGroup = createAsyncThunk<
  void,
  SetEventsGroupInput,
  { rejectValue: string }
>(
  'waypoint/events/setGroup',
  async (
    { uid, trip, events: chosen, groupName },
    { getState, rejectWithValue },
  ) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to edit timeline events.',
      );
    }

    const name = groupName?.trim() || null;
    const toOuting =
      name === null || !canUseOutings(trip)
        ? []
        : chosen.filter((event) => event.eventType !== 'TRAVEL');
    const events = chosen.filter((event) => !toOuting.includes(event));
    if (name !== null && toOuting.length > 0) {
      const failure = await groupIntoOuting(
        getState() as RootState,
        trip.id,
        name,
        toOuting,
      ).then(
        () => null,
        (error: unknown) =>
          error instanceof Error
            ? error.message
            : 'Unable to make that outing.',
      );
      if (failure) {
        return rejectWithValue(failure);
      }
    }
    const batch = writeBatch(db);
    events.forEach((event) => {
      batch.update(
        doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
        {
          ...getMissingEventFields(event),
          groupLabel: name,
          lastEditedAt: Date.now(),
        },
      );
    });
    await batch.commit();
  },
);

interface SetEventArchivedInput {
  uid: string;
  trip: TripSpace;
  event: TimelineEvent;
  isArchived: boolean;
}

export const setEventArchived = createAsyncThunk<
  { eventId: string; isArchived: boolean },
  SetEventArchivedInput,
  { rejectValue: string }
>(
  'waypoint/events/setArchived',
  async ({ uid, trip, event, isArchived }, { getState, rejectWithValue }) => {
    if (!canArchiveEvent(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to archive this event.',
      );
    }

    const tripEvents = readTripEvents(getState() as RootState, trip.id);
    const changing = withOutingStops([event], tripEvents, isArchived).filter(
      (other) => other.id === event.id || other.isArchived !== isArchived,
    );
    const archivedAt = isArchived ? Date.now() : null;
    const batch = writeBatch(db);
    changing.forEach((other) =>
      batch.update(
        doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', other.id),
        {
          ...getMissingEventFields(other),
          isArchived,
          archivedBy: isArchived ? uid : null,
          archivedAt,
          historyBatchId: null,
          historyBatchKind: null,
          historyRelatedId: null,
          lastEditedAt: Date.now(),
        },
      ),
    );
    if (canEditExistingItem(trip, uid)) {
      writeParentAttendees(
        batch,
        trip.id,
        getParentAttendeeUpdates(
          trip,
          tripEvents,
          Object.fromEntries(
            changing.map((other) => [other.id, { ...other, isArchived }]),
          ),
        ),
      );
    }
    await batch.commit();
    return { eventId: event.id, isArchived };
  },
);

interface SetEventsArchivedInput {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
  isArchived: boolean;
}

/** Archives or restores several events in one batch: one History row (a stamp only when more than one) and one Undo. */
export const setEventsArchived = createAsyncThunk<
  ShiftEventsResult,
  SetEventsArchivedInput,
  { rejectValue: string }
>(
  'waypoint/events/setManyArchived',
  async (
    { uid, trip, events: picked, isArchived },
    { getState, rejectWithValue },
  ) => {
    if (!canArchiveEvent(trip, uid)) {
      return rejectWithValue('You do not have permission to archive events.');
    }
    const tripEvents = readTripEvents(getState() as RootState, trip.id);
    const events = withOutingStops(picked, tripEvents, isArchived);
    const blocked = events.find((event) => !canChangeEvent(trip, uid, event));
    if (blocked) {
      return rejectWithValue(`You can't change ${blocked.title}.`);
    }
    const changing = events.filter((event) => event.isArchived !== isArchived);
    const batchId = generateUuid();
    const stampFields =
      changing.length > 1
        ? {
            historyBatchId: batchId,
            historyBatchKind: 'SELECTION' as const,
            historyRelatedId: null,
          }
        : {
            historyBatchId: null,
            historyBatchKind: null,
            historyRelatedId: null,
          };
    const archiveFields = {
      isArchived,
      archivedBy: isArchived ? uid : null,
      archivedAt: isArchived ? Date.now() : null,
    };
    const batch = writeBatch(db);
    changing.forEach((event) =>
      batch.update(
        doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
        {
          ...getMissingEventFields(event),
          ...archiveFields,
          ...stampFields,
          lastEditedAt: Date.now(),
        },
      ),
    );
    if (canEditExistingItem(trip, uid)) {
      writeParentAttendees(
        batch,
        trip.id,
        getParentAttendeeUpdates(
          trip,
          tripEvents,
          Object.fromEntries(
            changing.map((event) => [event.id, { ...event, isArchived }]),
          ),
        ),
      );
    }
    await batch.commit();
    return {
      batchId,
      previous: changing,
      next: changing.map((event) => ({
        ...event,
        ...archiveFields,
        ...stampFields,
      })),
    };
  },
);

interface MarkEventSeenInput {
  uid: string;
  trip: TripSpace;
  eventId: string;
}

// Written by every trip member independently (each to their own key), so — unlike a plain
// updateDoc — this must read-modify-write inside a transaction to avoid one member's mark
// clobbering another's concurrent one.
export const markEventSeen = createAsyncThunk<
  void,
  MarkEventSeenInput,
  { rejectValue: string }
>('waypoint/events/markSeen', async ({ uid, trip, eventId }) => {
  const eventRef = doc(
    db,
    'apps',
    'waypoint',
    'trips',
    trip.id,
    'events',
    eventId,
  );
  await runHeldTransaction(trip.id, async (transaction) => {
    const snapshot = await transaction.get(eventRef);
    if (!snapshot.exists()) {
      return;
    }
    const seenBy = (snapshot.data().seenBy ?? {}) as Record<string, number>;
    transaction.update(eventRef, { seenBy: { ...seenBy, [uid]: Date.now() } });
  });
});

export const deleteEvent = createAsyncThunk<
  string,
  DeleteEventInput,
  { rejectValue: string }
>(
  'waypoint/events/delete',
  async ({ uid, trip, eventId, event }, { getState, rejectWithValue }) => {
    const current =
      event ??
      (getState() as RootState).waypoint.events.items.find(
        (candidate) => candidate.id === eventId,
      );
    if (!current || !canChangeEvent(trip, uid, current)) {
      return rejectWithValue(
        'You do not have permission to delete timeline events.',
      );
    }

    const eventRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'events',
      eventId,
    );
    const batch = writeBatch(db);
    batch.delete(eventRef);
    addOptionRemovals(batch, getState() as RootState, trip, uid, [eventId]);
    await batch.commit();
    const ideasRef = collection(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'ideas',
    );
    // The event is gone either way; an idea that can't be cleared still reads as off the itinerary.
    await getDocs(query(ideasRef, where('convertedToEntityId', '==', eventId)))
      .then((snapshot) =>
        Promise.allSettled(
          snapshot.docs.map((ideaDoc) =>
            updateDoc(ideaDoc.ref, { convertedToEntityId: null }),
          ),
        ),
      )
      .catch(() => undefined);
    await cancelEventReminder(current?.reminderId ?? null);
    return eventId;
  },
);

interface DeleteEventsInput {
  uid: string;
  trip: TripSpace;
  events: TimelineEvent[];
}

/** Deletes several events in one batch, with what a single delete does for each: its ideas go back to undecided and its reminder is cancelled. */
export const deleteEvents = createAsyncThunk<
  string[],
  DeleteEventsInput,
  { rejectValue: string }
>(
  'waypoint/events/deleteMany',
  async ({ uid, trip, events: picked }, { getState, rejectWithValue }) => {
    const tripEvents = readTripEvents(getState() as RootState, trip.id);
    const events = withOutingStops(picked, tripEvents);
    if (events.some((event) => !canChangeEvent(trip, uid, event))) {
      return rejectWithValue(
        'You do not have permission to delete timeline events.',
      );
    }
    const batch = writeBatch(db);
    events.forEach((event) =>
      batch.delete(
        doc(db, 'apps', 'waypoint', 'trips', trip.id, 'events', event.id),
      ),
    );
    if (canEditExistingItem(trip, uid)) {
      writeParentAttendees(
        batch,
        trip.id,
        getParentAttendeeUpdates(
          trip,
          tripEvents,
          Object.fromEntries(events.map((event) => [event.id, null])),
        ),
      );
    }
    addOptionRemovals(
      batch,
      getState() as RootState,
      trip,
      uid,
      events.map((event) => event.id),
    );
    await batch.commit();
    const ideasRef = collection(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'ideas',
    );
    // The events are gone either way; an idea that can't be cleared still reads as off the itinerary.
    await Promise.allSettled(
      events.map((event) =>
        getDocs(
          query(ideasRef, where('convertedToEntityId', '==', event.id)),
        ).then((snapshot) =>
          Promise.allSettled(
            snapshot.docs.map((ideaDoc) =>
              updateDoc(ideaDoc.ref, { convertedToEntityId: null }),
            ),
          ),
        ),
      ),
    );
    await Promise.allSettled(
      events.map((event) => cancelEventReminder(event.reminderId ?? null)),
    );
    return events.map((event) => event.id);
  },
);

interface SetEventAttendanceInput {
  uid: string;
  trip: TripSpace;
  eventId: string;
  isIn: boolean;
}

/** "I'm in" or "I'm out": adds or removes only the tapping member, and stamps a join for the author to see. */
export const setEventAttendance = createAsyncThunk<
  void,
  SetEventAttendanceInput,
  { rejectValue: string }
>(
  'waypoint/events/setAttendance',
  async ({ uid, trip, eventId, isIn }, { rejectWithValue }) => {
    const eventRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'events',
      eventId,
    );
    const outcome = await runHeldTransaction(trip.id, async (transaction) => {
      const snapshot = await transaction.get(eventRef);
      if (!snapshot.exists()) {
        return 'This event was removed.';
      }
      const current = snapshot.data() as TimelineEvent;
      if (!canJoinEvent(trip, uid, current)) {
        return 'This event is for everyone already.';
      }
      const ids = current.assignedMemberIds ?? [];
      if (ids.includes(uid) === isIn) {
        return null;
      }
      const nextIds = isIn ? [...ids, uid] : ids.filter((id) => id !== uid);
      if (nextIds.length === 0) {
        return 'Someone has to stay on it. Remove the event instead.';
      }
      const now = Date.now();
      const previousJoin = current.lastJoin ?? null;
      const lastJoin = isIn
        ? { uid, at: now }
        : previousJoin?.uid === uid
          ? null
          : previousJoin;
      const isBatchStamped =
        (current.historyBatchId ?? null) !== null ||
        (current.historyBatchKind ?? null) !== null ||
        (current.historyRelatedId ?? null) !== null;
      transaction.update(eventRef, {
        assignedMemberIds: nextIds,
        ...(isBatchStamped
          ? {
              historyBatchId: null,
              historyBatchKind: null,
              historyRelatedId: null,
            }
          : {}),
        lastEditedAt: now,
        lastJoin,
      });
      return null;
    });
    if (outcome) {
      return rejectWithValue(outcome);
    }
  },
);
