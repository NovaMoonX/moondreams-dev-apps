import type { DocumentData } from 'firebase-admin/firestore';

import { getLocalClock } from '../../notifications/localClock.js';
import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';
import { clip } from './tripPushes.js';

const DAY_MS = 86_400_000;

/** How many days ahead of its event the morning note starts carrying a to-do due before it. */
export const DUE_BEFORE_EVENT_MORNING_DAYS = 3;

/** The local hour of the evening-before push, in the trip's own time zone; the 18:00 and 18:30 runs both fall in it. */
export const EVENING_DUE_HOUR = 18;

export interface DueEventRead {
  id: string;
  title: string;
  isArchived: boolean;
  isPlaceholder: boolean;
  dayIndex: number | null;
  startTime: string | null;
  arriveByTime: string | null;
  /** Older trips placed events at an instant instead of a day and a clock time. */
  startAt: number | null;
  timezone: string | null;
  attendeeTargetType: string | null;
  assignedMemberIds: string[];
}

export interface DueItemRead {
  id: string;
  title: string;
  /** Empty means anyone, which for a to-do due before an event is the event's people. */
  assignedToUids: string[];
  dueRule: string | null;
  eventId: string | null;
  eventRemovedAt: number | null;
}

export interface DueTrip {
  startDate: number;
  timezone: string;
}

export interface DueLine {
  itemId: string;
  itemTitle: string;
  eventTitle: string;
  eventDayIndex: number;
  /** "HH:mm" the to-do is due by: the event's arrive-by, else its start; null for an event with no time. */
  clock: string | null;
  startsAt: number;
}

export interface TripDay {
  /** The trip's local date, which is also the claim stamp so a day is sent once. */
  date: string;
  /** Days from the trip's first day; negative before it starts. */
  dayIndex: number;
}

const isKnownZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** The trip day whose `hour` it is in the trip's own zone, or null at any other hour or for a trip with no known zone. */
export function getTripDayAtHour(trip: DocumentData, now: number, hour: number): TripDay | null {
  if (typeof trip.startDate !== 'number' || typeof trip.timezone !== 'string' || !isKnownZone(trip.timezone)) {
    return null;
  }
  const clock = getLocalClock(now, trip.timezone);
  if (clock.hour !== hour) {
    return null;
  }
  return { date: clock.date, dayIndex: Math.round((Date.parse(`${clock.date}T00:00:00Z`) - trip.startDate) / DAY_MS) };
}

/** The event a to-do is due before while that still holds; null when it reads as a plain day to-do (a day rule, a removed, archived, pencilled-in or missing event, or one with no day). */
export function getLiveDueEvent(item: DueItemRead, eventsById: ReadonlyMap<string, DueEventRead>): DueEventRead | null {
  if (item.dueRule !== 'BEFORE_EVENT' || item.eventRemovedAt !== null || item.eventId === null) {
    return null;
  }
  const event = eventsById.get(item.eventId);
  return event && !event.isArchived && !event.isPlaceholder && event.dayIndex !== null ? event : null;
}

const toTripDate = (trip: DueTrip, dayIndex: number) => new Date(trip.startDate + dayIndex * DAY_MS).toISOString().slice(0, 10);

const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const toInstant = (date: string, time: string, zone: string, fallbackZone: string) => {
  try {
    return zonedDateTimeToEpoch(date, time, isKnownZone(zone) ? zone : fallbackZone);
  } catch {
    return zonedDateTimeToEpoch(date, time, fallbackZone);
  }
};

/** When the event starts, the moment after which nothing about it is pushed: its start on its day in its zone, an older trip's instant, else the start of its day. */
export function getEventStartsAt(event: DueEventRead & { dayIndex: number }, trip: DueTrip): number {
  const date = toTripDate(trip, event.dayIndex);
  const zone = event.timezone ?? trip.timezone;
  if (event.startTime && CLOCK_PATTERN.test(event.startTime)) {
    return toInstant(date, event.startTime, zone, trip.timezone);
  }
  return event.startAt ?? toInstant(date, '00:00', zone, trip.timezone);
}

/** When an event ends, from its end day and clock in its end zone; null without a clean end time or when that is not after its start. */
export function getEventEndsAt(
  event: { dayIndex: number; endDayIndex: number | null; endTime: string | null; endTimezone: string | null; timezone: string | null },
  trip: DueTrip,
  startsAt: number,
): number | null {
  if (!event.endTime || !CLOCK_PATTERN.test(event.endTime)) {
    return null;
  }
  const endsAt = toInstant(toTripDate(trip, event.endDayIndex ?? event.dayIndex), event.endTime, event.endTimezone ?? event.timezone ?? trip.timezone, trip.timezone);
  return endsAt > startsAt ? endsAt : null;
}

/** Who hears about a to-do due before an event: the people it is assigned to, else the people the event is for. Only current members. */
export function getDueRecipients(item: DueItemRead, event: DueEventRead, memberUids: string[]): string[] {
  const eventPeople = event.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE' ? memberUids : event.assignedMemberIds;
  const people = item.assignedToUids.length > 0 ? item.assignedToUids : eventPeople;
  return memberUids.filter((uid) => people.includes(uid));
}

/** Each person's open to-dos due before an event on a day from `fromDay` to `toDay` that has not started by `now`, soonest event first. */
export function getDueLinesByPerson(
  items: DueItemRead[],
  eventsById: ReadonlyMap<string, DueEventRead>,
  trip: DueTrip,
  memberUids: string[],
  now: number,
  fromDay: number,
  toDay: number,
): Map<string, DueLine[]> {
  const entries = items.flatMap((item) => {
    const event = getLiveDueEvent(item, eventsById);
    if (event === null || event.dayIndex === null || event.dayIndex < fromDay || event.dayIndex > toDay) {
      return [];
    }
    const startsAt = getEventStartsAt({ ...event, dayIndex: event.dayIndex }, trip);
    if (startsAt <= now) {
      return [];
    }
    const line: DueLine = {
      itemId: item.id,
      itemTitle: item.title,
      eventTitle: event.title,
      eventDayIndex: event.dayIndex,
      clock: [event.arriveByTime, event.startTime].find((time) => time !== null && CLOCK_PATTERN.test(time)) ?? null,
      startsAt,
    };
    return getDueRecipients(item, event, memberUids).map((uid) => ({ uid, line }));
  });
  return new Map(
    memberUids.flatMap((uid): [string, DueLine[]][] => {
      const lines = entries
        .filter((entry) => entry.uid === uid)
        .map((entry) => entry.line)
        .sort((first, second) => first.startsAt - second.startsAt);
      return lines.length === 0 ? [] : [[uid, lines]];
    }),
  );
}

/** "7:45 AM" from "07:45". */
export function formatPushClock(hhmm: string): string {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

const getDayWord = (trip: DueTrip, dayIndex: number, todayIndex: number) =>
  dayIndex === todayIndex ? 'today' : dayIndex === todayIndex + 1 ? 'tomorrow' : weekday.format(trip.startDate + dayIndex * DAY_MS);

const listTitles = (titles: string[]) => {
  const [first, second] = titles.map((title) => clip(title, 40));
  return titles.length === 1 ? first : titles.length === 2 ? `${first}, ${second}` : `${first}, ${second}, +${titles.length - 2} more`;
};

/** The morning note's line: "Before ATV tour on Sat: Sign the ATV waiver", or several folded into "2 things to do before Sat's events: …". */
export function getMorningDueLine(lines: DueLine[], trip: DueTrip, todayIndex: number): string | null {
  if (lines.length === 0) {
    return null;
  }
  const days = Array.from(new Set(lines.map((line) => line.eventDayIndex)));
  const dayWord = getDayWord(trip, days[0], todayIndex);
  if (lines.length === 1) {
    const [line] = lines;
    const when = dayWord === 'today' || dayWord === 'tomorrow' ? dayWord : `on ${dayWord}`;
    return `Before ${clip(line.eventTitle, 50)} ${when}: ${clip(line.itemTitle, 60)}`;
  }
  const whose = days.length === 1 ? `${dayWord}'s events` : 'upcoming events';
  return `${lines.length} things to do before ${whose}: ${listTitles(lines.map((line) => line.itemTitle))}`;
}

/** The evening-before push: "Sign the ATV waiver before ATV tour tomorrow, 7:45 AM", or "2 things to do before tomorrow's events: …". */
export function getEveningDuePush(lines: DueLine[], tripTitle: unknown) {
  const place = typeof tripTitle === 'string' && tripTitle ? clip(tripTitle, 50) : 'your trip';
  const title = `Tomorrow on ${place}`;
  if (lines.length === 1) {
    const [line] = lines;
    const at = line.clock ? `, ${formatPushClock(line.clock)}` : '';
    return { title, body: clip(`${clip(line.itemTitle, 60)} before ${clip(line.eventTitle, 50)} tomorrow${at}`) };
  }
  return { title, body: clip(`${lines.length} things to do before tomorrow's events: ${listTitles(lines.map((line) => line.itemTitle))}`) };
}

const readString = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

const readStrings = (value: unknown) => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);

/** A checklist document as the due pushes read it; older documents lack the due fields and read as day to-dos. */
export function readDueItem(id: string, data: DocumentData): DueItemRead {
  const link = (data.linkedTo ?? {}) as { kind?: unknown; id?: unknown };
  return {
    id,
    title: readString(data.title) ?? 'A to-do',
    assignedToUids: readStrings(data.assignedToUids),
    dueRule: readString(data.dueRule),
    eventId: link.kind === 'EVENT' ? readString(link.id) : null,
    eventRemovedAt: typeof data.eventRemovedAt === 'number' ? data.eventRemovedAt : null,
  };
}

/** An event as the due pushes read it; a field missing from a field-masked read is null. */
export function readDueEvent(id: string, data: DocumentData): DueEventRead {
  return {
    id,
    title: readString(data.title) ?? 'your event',
    isArchived: data.isArchived === true,
    isPlaceholder: data.isPlaceholder === true,
    dayIndex: typeof data.dayIndex === 'number' ? data.dayIndex : null,
    startTime: readString(data.startTime),
    arriveByTime: readString(data.arriveByTime),
    startAt: typeof data.startAt === 'number' ? data.startAt : null,
    timezone: readString(data.timezone),
    attendeeTargetType: readString(data.attendeeTargetType),
    assignedMemberIds: readStrings(data.assignedMemberIds),
  };
}

export const DUE_EVENT_FIELDS = [
  'title',
  'isArchived',
  'isPlaceholder',
  'dayIndex',
  'startTime',
  'arriveByTime',
  'startAt',
  'timezone',
  'attendeeTargetType',
  'assignedMemberIds',
];
