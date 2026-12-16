import { formatClockTime } from '@/utils/formatUtils';
import { formatTimezoneAbbreviation } from '@/utils/timezoneUtils';
import type { EventType, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { isSameDayIn } from '@apps/waypoint/utils/shift';
import { getEventTime, isRelativeTrip, type EventTimeSource } from '@apps/waypoint/utils/tripTime';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_LINES = 3;

/** How long an event with no end is taken to last for every fit check: an hour, an errand half that. */
export const COUNTED_LENGTH_MINUTES: { default: number } & Partial<Record<EventType, number>> = {
  default: 60,
  ERRAND: 30,
};

/** One timed stop as the fit checks see it: its instants, its people, and the clock words shown for it. */
export interface FitStop {
  id: string;
  title: string;
  eventType: EventType;
  startMs: number;
  endMs: number | null;
  uids: string[];
  startLabel: string;
  endLabel: string | null;
}

export type FitLineKind = 'OVERLAP' | 'SHORT' | 'PAST';

export interface FitLine {
  kind: FitLineKind;
  text: string;
}

export const getCountedEndMs = (stop: Pick<FitStop, 'startMs' | 'endMs' | 'eventType'>) =>
  stop.endMs ?? stop.startMs + (COUNTED_LENGTH_MINUTES[stop.eventType] ?? COUNTED_LENGTH_MINUTES.default) * MINUTE_MS;

const formatGap = (ms: number) => {
  const total = Math.max(0, Math.round(ms / MINUTE_MS));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours > 0 ? `${hours} hr` : null, rest > 0 || hours === 0 ? `${rest} min` : null]
    .filter((part): part is string => part !== null)
    .join(' ');
};

const describeSpan = (stop: FitStop) =>
  stop.endLabel === null ? stop.startLabel : `${stop.startLabel} to ${stop.endLabel}`;

/**
 * The amber lines for one stop at its chosen time, overlap first: other stops sharing one of its people that it
 * runs into, too little time there before the next, and a time already past (pass `now` only when that applies).
 */
export function checkTimeFit({
  stop,
  others,
  now,
}: {
  stop: FitStop;
  others: FitStop[];
  now: number | null;
}): FitLine[] {
  const countedEnd = getCountedEndMs(stop);
  const shared = others
    .filter((other) => other.id !== stop.id && other.uids.some((uid) => stop.uids.includes(uid)))
    .sort((first, second) => first.startMs - second.startMs);
  const overlaps = shared.filter((other) =>
    other.startMs <= stop.startMs
      ? getCountedEndMs(other) > stop.startMs
      : stop.endMs !== null && other.startMs < stop.endMs,
  );
  const next = stop.endMs === null ? shared.find((other) => other.startMs > stop.startMs) : undefined;
  const extraLines: FitLine[] = [
    ...(next !== undefined && next.startMs < countedEnd
      ? [{ kind: 'SHORT' as const, text: `Only ${formatGap(next.startMs - stop.startMs)} at ${stop.title} before ${next.title}` }]
      : []),
    ...(now !== null && stop.startMs < now ? [{ kind: 'PAST' as const, text: 'That’s earlier than now' }] : []),
  ];
  const overlapLines = overlaps
    .slice(0, MAX_LINES - extraLines.length)
    .map((other) => ({ kind: 'OVERLAP' as const, text: `Overlaps ${other.title} (${describeSpan(other)})` }));
  return [...overlapLines, ...extraLines];
}

/** A clock time with its zone's abbreviation when the zone isn't the trip's own. */
export const withZone = (trip: TripSpace, clock: string, zone: string | null, at: number) =>
  zone && trip.timezone && zone !== trip.timezone ? `${clock} ${formatTimezoneAbbreviation(zone, at)}` : clock;

/** A saved or draft event as a fit stop; `null` when it has no clock time on a day, is free time or is archived. */
export function toFitStop(
  trip: TripSpace,
  event: EventTimeSource &
    Pick<TimelineEvent, 'id' | 'eventType' | 'attendeeTargetType' | 'assignedMemberIds'> &
    Partial<Pick<TimelineEvent, 'isArchived' | 'title' | 'isPlaceholder'>>,
  memberIds: string[],
  title?: string,
): FitStop | null {
  if (event.isArchived === true || event.eventType === 'FREE_TIME') return null;
  const time = getEventTime(trip, event);
  if (time.startMs === null || time.startTime === null) return null;
  return {
    id: event.id,
    title: title ?? formatEventTitle({ title: event.title ?? '', isPlaceholder: event.isPlaceholder }),
    eventType: event.eventType,
    startMs: time.startMs,
    endMs: time.endMs,
    uids: getEventAttendeeIds(event, memberIds),
    startLabel: withZone(trip, formatClockTime(time.startTime), time.timezone, time.startMs),
    endLabel:
      time.endTime === null ? null : withZone(trip, formatClockTime(time.endTime), time.endTimezone, time.endMs ?? time.startMs),
  };
}

/** The other stops on the same day as `atMs` (in the stop's zone) that a stop is checked against: timed, not free time, not archived, not itself, and never an outing's own row (its stops are the ones that count). */
export function getDayFitStops(trip: TripSpace, events: TimelineEvent[], atMs: number, zone: string | null, ownIds: string[]) {
  const memberIds = Object.keys(trip.members);
  const dayZone = isRelativeTrip(trip) ? zone : null;
  return events
    .filter((event) => {
      if (ownIds.includes(event.id) || event.isArchived || event.eventType === 'FREE_TIME' || event.eventType === 'OUTING') return false;
      const { startMs } = getEventTime(trip, event);
      return startMs !== null && isSameDayIn(startMs, atMs, dayZone);
    })
    .map((event) => toFitStop(trip, event, memberIds))
    .filter((stop): stop is FitStop => stop !== null)
    .sort((first, second) => first.startMs - second.startMs);
}

/** `now` when a stop on this day could be in the past (a live trip, and the stop's day is today in its zone), else `null`. */
export function getPastCheckNow(trip: TripSpace, startMs: number, zone: string | null, now: number) {
  const isLive = now >= trip.startDate && now < trip.endDate + DAY_MS;
  return isLive && isSameDayIn(startMs, now, isRelativeTrip(trip) ? zone : null) ? now : null;
}
