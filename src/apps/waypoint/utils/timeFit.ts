import { formatClockTime } from '@/utils/formatUtils';
import { formatTimezoneAbbreviation } from '@/utils/timezoneUtils';
import { BOOKED_LEG_AFTER_MINUTES, BOOKED_LEG_LEAD_MINUTES } from '@apps/waypoint/constants';
import type { EventType, OpeningPeriod, TimelineEvent, TripSpace } from '@apps/waypoint/types';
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

export type FitLineKind = 'OVERLAP' | 'SHORT' | 'TRAVEL' | 'PAST' | 'CLOSED';

export interface FitLine {
  kind: FitLineKind;
  text: string;
}

/** A flight or boat booked between two stops, as the fit checks read it. */
export interface FitBooking {
  fromId: string;
  toId: string;
  mode: 'FLIGHT' | 'BOAT';
  departMs: number | null;
  arriveMs: number | null;
  departLabel: string | null;
  arriveLabel: string | null;
}

/** The trip into a stop from the stop before it, in words ("a 25 min drive") and minutes. */
export interface FitTravel {
  fromId: string;
  minutes: number;
  phrase: string;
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

const formatHoursMinutes = (ms: number) => {
  const total = Math.max(0, Math.round(ms / MINUTE_MS));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours > 0 ? `${hours} h` : null, rest > 0 || hours === 0 ? `${rest} min` : null]
    .filter((part): part is string => part !== null)
    .join(' ');
};

const BOOKED_NOUNS = { FLIGHT: { noun: 'flight', wants: 'airports' }, BOAT: { noun: 'boat', wants: 'ferries' } } as const;

export interface BookingFitProblem {
  end: 'LEAVES' | 'LANDS';
  isClash: boolean;
  text: string;
  short: string;
}

/** What a booked flight or boat's times leave wrong around the two stops it sits between: the stop before ends too close to leaving, the stop after starts too soon after getting in. */
export function readBookingFit(booking: FitBooking | null, before: FitStop | undefined, after: FitStop | undefined): BookingFitProblem[] {
  if (booking === null) return [];
  const { noun, wants } = BOOKED_NOUNS[booking.mode];
  const leadMinutes = BOOKED_LEG_LEAD_MINUTES[booking.mode];
  const leaves: BookingFitProblem[] = [];
  if (before !== undefined && booking.departMs !== null && booking.departLabel !== null) {
    const endMs = getCountedEndMs(before);
    const gapMs = booking.departMs - endMs;
    const head = `Your ${noun} leaves at ${booking.departLabel}`;
    if (gapMs < 0) {
      leaves.push({
        end: 'LEAVES',
        isClash: true,
        text: `${head}, before ${before.title} ${before.endLabel === null ? 'is likely over' : `ends at ${before.endLabel}`}`,
        short: `Leaves before ${before.title} ends`,
      });
    } else if (gapMs < leadMinutes * MINUTE_MS) {
      const only = gapMs < MINUTE_MS ? 'right when' : `only ${formatHoursMinutes(gapMs)} after`;
      leaves.push({
        end: 'LEAVES',
        isClash: false,
        text: `${head}, ${only} ${before.title} ends (${wants} want about ${leadMinutes})`,
        short: `Leaves ${only} ${before.title} ends`,
      });
    }
  }
  const lands: BookingFitProblem[] = [];
  if (after !== undefined && booking.arriveMs !== null && booking.arriveLabel !== null) {
    const gapMs = after.startMs - booking.arriveMs;
    const head = `Your ${noun} lands at ${booking.arriveLabel}`;
    if (gapMs < 0) {
      lands.push({
        end: 'LANDS',
        isClash: true,
        text: `${head}, after ${after.title} starts at ${after.startLabel}`,
        short: `Lands after ${after.title} starts`,
      });
    } else if (gapMs < BOOKED_LEG_AFTER_MINUTES * MINUTE_MS) {
      const only = gapMs < MINUTE_MS ? 'right when' : `only ${formatHoursMinutes(gapMs)} before`;
      lands.push({ end: 'LANDS', isClash: false, text: `${head}, ${only} ${after.title} starts`, short: `Lands ${only} ${after.title} starts` });
    }
  }
  return [...leaves, ...lands];
}

const checkBooking = (booking: FitBooking | null, stops: FitStop[]): FitLine[] =>
  readBookingFit(
    booking,
    stops.find((candidate) => candidate.id === booking?.fromId),
    stops.find((candidate) => candidate.id === booking?.toId),
  ).map(({ text }) => ({ kind: 'TRAVEL', text }));

/**
 * The amber lines for one stop at its chosen time, overlap first: other stops sharing one of its people that it
 * runs into, too little time there before the next, and a time already past (pass `now` only when that applies).
 */
export function checkTimeFit({
  stop,
  others,
  now,
  travel = null,
  booking = null,
  bookings = [],
}: {
  stop: FitStop;
  others: FitStop[];
  now: number | null;
  travel?: FitTravel | null;
  booking?: FitBooking | null;
  bookings?: FitBooking[];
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
  const before = shared.filter((other) => other.startMs < stop.startMs).at(-1);
  const gapMs = before === undefined ? null : stop.startMs - getCountedEndMs(before);
  const travelLines: FitLine[] =
    travel !== null && before?.id === travel.fromId && gapMs !== null && gapMs >= 0 && gapMs < travel.minutes * MINUTE_MS
      ? [{ kind: 'TRAVEL', text: `${gapMs < MINUTE_MS ? 'No time' : `Only ${formatGap(gapMs)}`} after ${before.title} for ${travel.phrase}` }]
      : [];
  const extraLines: FitLine[] = [
    ...travelLines,
    ...(next !== undefined && next.startMs < countedEnd
      ? [{ kind: 'SHORT' as const, text: `Only ${formatGap(next.startMs - stop.startMs)} at ${stop.title} before ${next.title}` }]
      : []),
    ...(now !== null && stop.startMs < now ? [{ kind: 'PAST' as const, text: 'That’s earlier than now' }] : []),
  ];
  const overlapLines = overlaps
    .slice(0, MAX_LINES - extraLines.length)
    .map((other) => ({ kind: 'OVERLAP' as const, text: `Overlaps ${other.title} (${describeSpan(other)})` }));
  const bookingLines = [...(booking === null ? [] : [booking]), ...bookings].flatMap((each) => checkBooking(each, [stop, ...others]));
  return [...bookingLines, ...overlapLines, ...extraLines];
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

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

const toMinutes = (clock: string) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours * 60 + minutes;
};

/** A weekday's short name ("Fri") from 0 (Sunday) to 6. */
export const getWeekdayLabel = (day: number) => WEEKDAY_FORMAT.format(new Date(Date.UTC(2023, 0, 1 + day)));

/** A trip day's weekday: 0 (Sunday) to 6, and its short name ("Fri"). */
export function getTripWeekday(trip: Pick<TripSpace, 'startDate'>, dayIndex: number) {
  const at = new Date(trip.startDate + dayIndex * DAY_MS);
  return { day: at.getUTCDay(), label: WEEKDAY_FORMAT.format(at) };
}

/** `nightBefore` is when the previous night's opening ends after midnight: `null` when it doesn't, absent when unknown. */
export type DayHours =
  | { kind: 'OPEN'; open: string; close: string; nightBefore?: string | null }
  | { kind: 'CLOSED'; nightBefore?: string | null };

/**
 * A place's hours on one weekday from its week, first opening to last closing, a close after midnight kept as its clock
 * time; `CLOSED` when nothing opens that day, `null` when the week is unknown or the place never closes.
 */
export function getHoursOn(periods: OpeningPeriod[], weekday: number): DayHours | null {
  if (periods.length === 0 || periods.some((period) => period.closeDay === null || period.closeTime === null)) return null;
  const today = periods.filter((period) => period.openDay === weekday);
  const nightBefore = periods
    .filter((period) => period.openDay === (weekday + 6) % 7 && period.closeDay === weekday)
    .reduce<string | null>((latest, period) => (latest === null || (period.closeTime ?? '') > latest ? period.closeTime : latest), null);
  if (today.length === 0) return { kind: 'CLOSED', nightBefore };
  const reach = (period: OpeningPeriod) =>
    toMinutes(period.closeTime ?? '00:00') + (period.closeDay === period.openDay ? 0 : 24 * 60);
  const first = today.reduce((earliest, period) => (period.openTime < earliest.openTime ? period : earliest));
  const last = today.reduce((latest, period) => (reach(period) > reach(latest) ? period : latest));
  return { kind: 'OPEN', open: first.openTime, close: last.closeTime ?? '00:00', nightBefore };
}

function getVenueStart({ rawStart, open, close, isWeekKnown, runsOn }: { rawStart: number; open: number; close: number; isWeekKnown: boolean; runsOn: boolean }) {
  if (runsOn) return Math.max(rawStart, open);
  if (!isWeekKnown && rawStart < open && rawStart + 24 * 60 < close) return rawStart + 24 * 60;
  return rawStart;
}

/** The amber line when a stop's time falls outside its venue's hours that day ("Closed by 9 PM on Fri"), else `null`. */
export function checkVenueHours({
  hours,
  startTime,
  endTime,
  eventType,
  weekdayLabel,
}: {
  hours: DayHours;
  startTime: string;
  endTime: string | null;
  eventType: EventType;
  weekdayLabel: string;
}): FitLine | null {
  const rawStart = toMinutes(startTime);
  const length =
    endTime === null
      ? (COUNTED_LENGTH_MINUTES[eventType] ?? COUNTED_LENGTH_MINUTES.default)
      : (toMinutes(endTime) - rawStart + 24 * 60) % (24 * 60);
  const nightEnd = hours.nightBefore ? toMinutes(hours.nightBefore) : 0;
  const runsOn = hours.kind === 'OPEN' && toMinutes(hours.open) <= nightEnd;
  if (rawStart < nightEnd && (rawStart + length <= nightEnd || !runsOn)) {
    return rawStart + length <= nightEnd
      ? null
      : { kind: 'CLOSED', text: `Closed by ${formatClockTime(hours.nightBefore ?? '00:00')} on ${weekdayLabel}` };
  }
  if (hours.kind === 'CLOSED') return { kind: 'CLOSED', text: `Closed all day on ${weekdayLabel}` };
  const open = toMinutes(hours.open);
  const close = toMinutes(hours.close) + (hours.close <= hours.open ? 24 * 60 : 0);
  const start = getVenueStart({ rawStart, open, close, isWeekKnown: hours.nightBefore !== undefined, runsOn });
  if (start < open) return { kind: 'CLOSED', text: `Opens at ${formatClockTime(hours.open)} on ${weekdayLabel}` };
  if (start + length > close) return { kind: 'CLOSED', text: `Closed by ${formatClockTime(hours.close)} on ${weekdayLabel}` };
  return null;
}
