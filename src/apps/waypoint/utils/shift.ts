import { toLocalTimeInputValue } from '@/utils/dateInputUtils';
import { getLocalDayIndex } from '@/utils/dateRangeUtils';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';

const DAY_MINUTES = 1440;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const NOW_STEP_MINUTES = 5;
const NOW_WINDOW_MS = 2 * HOUR_MS;

type ShiftFields = Pick<
  TimelineEvent,
  'dayIndex' | 'startTime' | 'endTime' | 'arriveByTime' | 'startAt' | 'endAt'
>;

export const toMinutes = (hhmm: string) => {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return hours * 60 + minutes;
};

export const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const clockOf = (
  time: string | null | undefined,
  at: number | null | undefined,
) =>
  time ??
  (at === null || at === undefined ? null : toLocalTimeInputValue(at) || null);

/** The start as minutes into its day (local for an absolute trip's instant), or `null` without a clock start. */
export const getStartMinutes = (event: ShiftFields) => {
  const clock = clockOf(event.startTime, event.startAt);
  return clock === null ? null : toMinutes(clock);
};

const getEndMinutes = (event: ShiftFields) => {
  const clock = clockOf(event.endTime, event.endAt);
  return clock === null ? null : toMinutes(clock);
};

const getDayKey = (event: ShiftFields) =>
  event.dayIndex ??
  (event.startAt === null ? null : new Date(event.startAt).toDateString());

/** "25 min later", "1 hr earlier", "1 hr 5 min later": the wording History uses for a shift. */
export function formatShift(minutes: number) {
  const size = Math.abs(minutes);
  const hours = Math.floor(size / 60);
  const rest = size % 60;
  const amount = [
    hours > 0 ? `${hours} hr` : null,
    rest > 0 ? `${rest} min` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' ');
  return `${amount} ${minutes > 0 ? 'later' : 'earlier'}`;
}

/** A shift never carries an event across midnight of its day: start, end and arrive-by all stay between 00:00 and 23:59. */
export function canShiftWithinDay(event: ShiftFields, minutes: number) {
  const points = [
    getStartMinutes(event),
    getEndMinutes(event),
    event.arriveByTime === null || event.arriveByTime === undefined
      ? null
      : toMinutes(event.arriveByTime),
  ].filter((point): point is number => point !== null);
  return (
    getStartMinutes(event) !== null &&
    points.every(
      (point) => point + minutes >= 0 && point + minutes < DAY_MINUTES,
    )
  );
}

/** The fields a shift writes: the end and the arrive-by keep their lead over the start. */
export function shiftEventFields(
  event: ShiftFields,
  minutes: number,
): Partial<ShiftFields> {
  if (event.startTime !== null) {
    return {
      startTime: toClock(toMinutes(event.startTime) + minutes),
      endTime:
        event.endTime === null
          ? null
          : toClock(toMinutes(event.endTime) + minutes),
      arriveByTime:
        event.arriveByTime === null || event.arriveByTime === undefined
          ? null
          : toClock(toMinutes(event.arriveByTime) + minutes),
    };
  }
  const moveBy = (at: number | null) =>
    at === null ? null : at + minutes * MINUTE_MS;
  return { startAt: moveBy(event.startAt), endAt: moveBy(event.endAt) };
}

/** The day an event is on: its own day offset on a relative trip, the local day of its start on an absolute one; `null` without either. */
export function getEventDayIndex(trip: TripSpace, event: TimelineEvent) {
  if (isRelativeTrip(trip)) return event.dayIndex ?? null;
  return event.startAt === null ? null : getLocalDayIndex(trip.startDate, event.startAt);
}

/**
 * The fields that carry an event to another trip day and keep its clock time: the day offsets (start and end by the
 * same delta, so a span keeps its length) on a relative trip, the instants by whole local days on an absolute one.
 */
export function moveEventFieldsToDay(
  trip: TripSpace,
  event: TimelineEvent,
  dayIndex: number,
): Partial<TimelineEvent> {
  const current = getEventDayIndex(trip, event);
  const delta = current === null ? 0 : dayIndex - current;
  if (isRelativeTrip(trip)) {
    return current === null
      ? { dayIndex, endDayIndex: dayIndex }
      : { dayIndex: current + delta, endDayIndex: (event.endDayIndex ?? current) + delta };
  }
  const moveBy = (at: number | null) => {
    if (at === null) return null;
    const moved = new Date(at);
    moved.setDate(moved.getDate() + delta);
    return moved.getTime();
  };
  return {
    startAt: moveBy(event.startAt),
    endAt: moveBy(event.endAt),
    ...(typeof event.dayIndex === 'number' ? { dayIndex: event.dayIndex + delta } : {}),
    ...(typeof event.endDayIndex === 'number' ? { endDayIndex: event.endDayIndex + delta } : {}),
  };
}

/** The later events that day that share a person with this one and sit at a clock time; travel, archived and part-of-day spots stay. */
export function selectShiftFollowers(
  events: TimelineEvent[],
  eventId: string,
  uidsOf: (event: TimelineEvent) => string[],
) {
  const anchor = events.find((event) => event.id === eventId);
  const anchorStart = anchor === undefined ? null : getStartMinutes(anchor);
  if (
    anchor === undefined ||
    anchorStart === null ||
    getDayKey(anchor) === null
  ) {
    return [];
  }
  const anchorPeople = uidsOf(anchor);
  return events
    .filter((event) => {
      const start = getStartMinutes(event);
      return (
        event.id !== anchor.id &&
        !event.isArchived &&
        event.eventType !== 'TRAVEL' &&
        getDayKey(event) === getDayKey(anchor) &&
        start !== null &&
        start > anchorStart &&
        uidsOf(event).some((uid) => anchorPeople.includes(uid))
      );
    })
    .sort((a, b) => (getStartMinutes(a) ?? 0) - (getStartMinutes(b) ?? 0));
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

const getZoneFormat = (timeZone: string | undefined) => {
  const key = timeZone ?? '';
  const known = zoneFormats.get(key);
  if (known) return known;
  const made = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  zoneFormats.set(key, made);
  return made;
};

const zoneParts = (ms: number, zone: string | null) => {
  const format = (timeZone: string | undefined) => getZoneFormat(timeZone).formatToParts(ms);
  const getParts = () => {
    try {
      return format(zone ?? undefined);
    } catch {
      return format(undefined);
    }
  };
  const parts = getParts();
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? '00';
  return {
    day: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  };
};

/** Whether two instants fall on the same calendar day in a zone (the device's when `null`). */
export const isSameDayIn = (first: number, second: number, zone: string | null) =>
  zoneParts(first, zone).day === zoneParts(second, zone).day;

export interface StartingNow {
  startTime: string;
  minutes: number;
}

/** On a live trip, today's current or next event whose start is within 2 hours of now either way can start now, to the nearest 5 minutes in its own zone. */
export function startingNow(
  trip: TripSpace,
  event: TimelineEvent,
  now: number,
  events: TimelineEvent[] = [],
): StartingNow | null {
  const isLive = now >= trip.startDate && now < trip.endDate + DAY_MS;
  const { startMs, endMs, startTime, timezone } = getEventTime(trip, event);
  const isOver = startMs !== null && (endMs ?? startMs) <= now && startMs < now;
  const isBehindAnother =
    startMs !== null &&
    startMs > now &&
    events.some((other) => {
      const otherStart =
        other.isArchived || other.id === event.id
          ? null
          : getEventTime(trip, other).startMs;
      return otherStart !== null && otherStart > now && otherStart < startMs;
    });
  const start = startTime === null ? null : toMinutes(startTime);
  if (!isLive || event.isArchived || startMs === null || start === null) {
    return null;
  }
  const zone = isRelativeTrip(trip) ? timezone : null;
  const today = zoneParts(now, zone);
  const rounded =
    Math.round(today.minutes / NOW_STEP_MINUTES) * NOW_STEP_MINUTES;
  const minutes = rounded - start;
  const isOffered =
    !isOver &&
    !isBehindAnother &&
    Math.abs(startMs - now) <= NOW_WINDOW_MS &&
    zoneParts(startMs, zone).day === today.day &&
    rounded < DAY_MINUTES &&
    minutes !== 0 &&
    canShiftWithinDay(event, minutes);
  return isOffered ? { startTime: toClock(rounded), minutes } : null;
}
