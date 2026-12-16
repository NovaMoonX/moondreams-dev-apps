import type { RootState } from '@/store';
import { DEFAULT_REMINDER_MINUTES_BEFORE, TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import { formatClockTime } from '@/utils/formatUtils';
import type { EventFields } from '@apps/waypoint/store/actions/eventActions';
import type { EventDetails, EventType, MealType, TimeBlock, TimelineEvent, TripSpace } from '@apps/waypoint/types';

type PlaceholderFields = Pick<
  TimelineEvent,
  'isPlaceholder' | 'placeholderArea' | 'place' | 'locationName' | 'address' | 'latitude' | 'longitude'
>;

export const isPencilledIn = (event: Partial<Pick<TimelineEvent, 'isPlaceholder'>>) => event.isPlaceholder === true;

/** Every save writes a placeholder with no place, and a place on a placeholder decides it, whichever form saved it. */
export function settlePlaceholder<T extends PlaceholderFields>(event: T): T {
  const hasPlace =
    event.place !== null ||
    Boolean(event.locationName?.trim()) ||
    Boolean(event.address?.trim()) ||
    event.latitude !== null;
  const isPlaceholder = event.isPlaceholder === true && !hasPlace;
  return { ...event, isPlaceholder, placeholderArea: isPlaceholder ? (event.placeholderArea ?? null) : null };
}

export interface PlaceholderDraft {
  title: string;
  eventType: EventType;
  mealType: MealType | null;
  dayIndex: number;
  startTime: string | null;
  partOfDay: TimeBlock | null;
  area: string | null;
  isJustMe: boolean;
}

const getDetails = (draft: PlaceholderDraft): EventDetails => {
  if (draft.eventType === 'DINING') return { mealType: draft.mealType ?? 'SNACK', cuisines: [] };
  if (draft.eventType === 'ACTIVITY') return { settings: [] };
  return {};
};

/** A new pencilled-in spot: a day and a time, part of day or meal, and no place. */
export function buildPlaceholderEvent(
  draft: PlaceholderDraft,
  uid: string,
): EventFields & { eventDetails: EventDetails; eventType: EventType } {
  return {
    isPlaceholder: true,
    placeholderArea: draft.area ? { label: draft.area, latitude: null, longitude: null } : null,
    markEmoji: null,
    showPhotoOnRoute: null,
    travelFromPrevious: null,
    viaStayMinutes: null,
    attire: null,
    eventType: draft.eventType,
    customTypeLabel: null,
    dayIndex: draft.dayIndex,
    endDayIndex: draft.dayIndex,
    title: draft.title,
    startAt: null,
    endAt: null,
    startTime: draft.startTime,
    endTime: null,
    partOfDay: draft.startTime === null ? draft.partOfDay : null,
    timezone: null,
    endTimezone: null,
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: getDetails(draft),
    notes: null,
    attendeeTargetType: draft.isJustMe ? 'SPECIFIC_MEMBERS' : 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: draft.isJustMe ? [uid] : [],
    venueOpenTime: null,
    venueCloseTime: null,
    hoursSource: null,
    hoursWeekday: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    links: [],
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
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
  };
}

/** The toast after pencilling a spot in: "Pencilled in Dinner for Sat evening". */
export function formatPencilledIn(
  trip: Pick<TripSpace, 'startDate'>,
  event: Pick<TimelineEvent, 'title' | 'dayIndex' | 'partOfDay' | 'startTime'>,
) {
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(trip.startDate + (event.dayIndex ?? 0) * 86_400_000),
  );
  const when = event.startTime
    ? ` at ${formatClockTime(event.startTime)}`
    : event.partOfDay
      ? ` ${TIME_BLOCK_LABELS[event.partOfDay].toLowerCase()}`
      : '';
  return `Pencilled in ${event.title} for ${weekday}${when}`;
}

/** Whether a pencilled-in spot is still undecided in the open trip's events, so an Undo never removes someone's decision. */
export const isStillPencilledIn = (state: RootState, tripId: string, eventId: string) => {
  const { events } = state.waypoint;
  return events.tripId !== tripId || events.items.find((item) => item.id === eventId)?.isPlaceholder !== false;
};
