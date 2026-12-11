import { getDayIndex } from '@/utils/dateRangeUtils';
import type {
  EventOption,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import { settlePlaceholder } from '@apps/waypoint/utils/placeholders';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';
import { isRelativeTrip } from '@apps/waypoint/utils/tripTime';

type OptionTime = Pick<
  EventOption,
  'dayIndex' | 'startTime' | 'endTime' | 'startAt' | 'endAt'
>;
type EventTime = Pick<
  TimelineEvent,
  | 'dayIndex'
  | 'endDayIndex'
  | 'startAt'
  | 'endAt'
  | 'startTime'
  | 'endTime'
  | 'partOfDay'
>;

const TIME_KEYS = [
  'dayIndex',
  'endDayIndex',
  'startAt',
  'endAt',
  'startTime',
  'endTime',
] as const;

/** A moved start can land at or before the old arrival, which then no longer means anything. */
export function getKeptArriveBy(
  source: Pick<TimelineEvent, 'arriveByTime' | 'arriveByNote'>,
  newStartTime: string | null,
) {
  const arriveByTime = source.arriveByTime ?? null;
  const isStillEarlier =
    arriveByTime !== null &&
    newStartTime !== null &&
    arriveByTime < newStartTime;
  return isStillEarlier
    ? { arriveByTime, arriveByNote: source.arriveByNote ?? null }
    : { arriveByTime: null, arriveByNote: null };
}

/** Whether the option names a time of its own; otherwise it keeps the event's. */
export const hasOptionTime = (trip: TripSpace, option: OptionTime) =>
  isRelativeTrip(trip)
    ? option.dayIndex !== null || option.startTime !== null
    : option.startAt !== null;

/** The event's time once the option is swapped in: a day alone moves the event's own times to that day. */
export function getSwappedEventTime(
  trip: TripSpace,
  event: TimelineEvent,
  option: OptionTime,
): EventTime {
  const kept: EventTime = {
    dayIndex: event.dayIndex,
    endDayIndex: event.endDayIndex,
    startAt: event.startAt,
    endAt: event.endAt,
    startTime: event.startTime,
    endTime: event.endTime,
    partOfDay: event.partOfDay ?? null,
  };
  if (!hasOptionTime(trip, option)) {
    return kept;
  }
  if (isRelativeTrip(trip)) {
    const dayIndex = option.dayIndex ?? event.dayIndex;
    if (option.startTime === null) {
      const span =
        event.dayIndex !== null && event.endDayIndex !== null
          ? event.endDayIndex - event.dayIndex
          : 0;
      return {
        ...kept,
        dayIndex,
        endDayIndex: dayIndex === null ? null : dayIndex + span,
      };
    }
    return {
      dayIndex,
      endDayIndex: dayIndex,
      startAt: null,
      endAt: null,
      startTime: option.startTime,
      endTime: option.endTime,
      partOfDay: null,
    };
  }
  const dayIndex =
    option.startAt === null
      ? null
      : getDayIndex(trip.startDate, option.startAt);
  return {
    dayIndex,
    endDayIndex:
      option.endAt === null
        ? dayIndex
        : getDayIndex(trip.startDate, option.endAt),
    startAt: option.startAt,
    endAt: option.endAt,
    startTime: null,
    endTime: null,
    partOfDay: null,
  };
}

/** The event's own time written as an option's, for when the option took the event's place. */
const getOptionTimeFromEvent = (
  trip: TripSpace,
  event: TimelineEvent,
): OptionTime =>
  isRelativeTrip(trip)
    ? {
        dayIndex: event.dayIndex,
        startTime: event.startTime,
        endTime: event.endTime,
        startAt: null,
        endAt: null,
      }
    : {
        dayIndex: null,
        startTime: null,
        endTime: null,
        startAt: event.startAt,
        endAt: event.endAt,
      };

const NO_TIME: OptionTime = {
  dayIndex: null,
  startTime: null,
  endTime: null,
  startAt: null,
  endAt: null,
};

export type SwappedOutRestore = Pick<EventOption, 'createdBy' | 'note' | 'ideaId'>;

export interface OptionSwapPlan {
  /** The event's new fields, ready to write; everything else on the event stays. */
  eventUpdates: Pick<
    TimelineEvent,
    | 'title'
    | 'locationName'
    | 'address'
    | 'latitude'
    | 'longitude'
    | 'place'
    | 'isPlaceholder'
    | 'placeholderArea'
    | 'keepVotes'
    | 'arriveByTime'
    | 'arriveByNote'
    | 'partOfDay'
    | 'dayIndex'
    | 'endDayIndex'
    | 'startAt'
    | 'endAt'
    | 'startTime'
    | 'endTime'
  >;
  event: TimelineEvent;
  /** The event as it was, now an option; `null` for a placeholder, which has nothing to keep. */
  swappedOut: EventOption | null;
  isTimeChanged: boolean;
}

/** What swapping an option into an event writes: the event takes its words, place and time and its votes, and the event as it was takes the option's place. */
export function planOptionSwap({
  trip,
  event,
  option,
  swappedOutId,
  now,
  restored = null,
}: {
  trip: TripSpace;
  event: TimelineEvent;
  option: OptionView;
  swappedOutId: string;
  now: number;
  /** Undoing a swap: the option that was swapped in gets back what only it held. */
  restored?: SwappedOutRestore | null;
}): OptionSwapPlan {
  const time = getSwappedEventTime(trip, event, option);
  const settled = settlePlaceholder({
    ...event,
    ...time,
    title: option.title,
    locationName: option.locationName,
    address: option.address,
    latitude: option.latitude,
    longitude: option.longitude,
    place: option.place,
  });
  const eventUpdates: OptionSwapPlan['eventUpdates'] = {
    title: settled.title,
    locationName: settled.locationName,
    address: settled.address,
    latitude: settled.latitude,
    longitude: settled.longitude,
    place: settled.place,
    isPlaceholder: settled.isPlaceholder,
    placeholderArea: settled.placeholderArea,
    keepVotes: option.votes,
    ...getKeptArriveBy(event, time.startTime),
    partOfDay: time.partOfDay,
    dayIndex: time.dayIndex,
    endDayIndex: time.endDayIndex,
    startAt: time.startAt,
    endAt: time.endAt,
    startTime: time.startTime,
    endTime: time.endTime,
  };
  const swappedOut: EventOption | null =
    event.isPlaceholder === true
      ? null
      : {
          id: swappedOutId,
          tripId: option.tripId,
          eventId: event.id,
          title: event.title,
          locationName: event.locationName,
          address: event.address,
          latitude: event.latitude,
          longitude: event.longitude,
          place: event.place,
          ...(hasOptionTime(trip, option)
            ? getOptionTimeFromEvent(trip, event)
            : NO_TIME),
          note: restored?.note ?? null,
          votes: event.keepVotes ?? {},
          ideaId: restored?.ideaId ?? null,
          createdBy: restored?.createdBy ?? event.createdBy,
          createdAt: option.suggestionId === null ? option.createdAt : now,
          lastEditedAt: now,
        };
  return {
    eventUpdates,
    event: { ...event, ...eventUpdates },
    swappedOut,
    isTimeChanged: TIME_KEYS.some(
      (key) => (event[key] ?? null) !== (eventUpdates[key] ?? null),
    ),
  };
}
