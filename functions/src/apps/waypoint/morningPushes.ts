import type { DocumentData } from 'firebase-admin/firestore';

import { getLocalClock } from '../../notifications/localClock.js';
import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';
import {
  getCloseInstant,
  getExpenseCloseDay,
  getExpenseState,
  getLinkedDayIndex,
  getTripEndInstant,
  type CloseOutExpense,
  type CloseOutLink,
  type CloseOutLinkTargets,
  type CloseOutTrip,
} from './expenseCloseOut.js';
import { clip } from './tripPushes.js';

const DAY_MS = 86_400_000;

/** The local hour of the morning note, in the trip's own time zone; the 8:00 and 8:30 runs both fall in it. */
export const MORNING_HOUR = 8;

/** How many days before the trip starts the getting-ready note goes out. */
export const GETTING_READY_DAYS = 2;

export interface MorningDay {
  /** The trip's local date, which is also the claim stamp so a morning is sent once. */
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

/** The trip day it is the morning of, or null outside the 8 AM hour or for a trip with no known zone (8 AM can't be placed for it). */
export function getMorningDay(trip: DocumentData, now: number): MorningDay | null {
  if (typeof trip.startDate !== 'number' || typeof trip.timezone !== 'string' || !isKnownZone(trip.timezone)) {
    return null;
  }
  const { date, hour } = getLocalClock(now, trip.timezone);
  if (hour !== MORNING_HOUR) {
    return null;
  }
  return { date, dayIndex: Math.round((Date.parse(`${date}T00:00:00Z`) - trip.startDate) / DAY_MS) };
}

export interface OpenChecklistItem {
  title: string;
  /** Empty means anyone: every member. */
  assignedToUids: string[];
  completeByDayIndex: number | null;
  /** Due before an event that still stands: it rides in its own line from three days out, never as a to-do due today. */
  isDueBeforeEvent?: boolean;
}

export interface MorningRecipient {
  uid: string;
  dueTitles: string[];
  openCount: number;
}

export interface ExpectedExpenseRead extends CloseOutExpense {
  createdBy: string | null;
  linkedTo: CloseOutLink | null;
}

/** The morning-after and three-days-later line asking a member to add their photos. */
export const PHOTO_ASK_LINE = 'Add your photos to the shared album';

/** How many days after the trip's last day the photo ask repeats. */
const PHOTO_ASK_REPEAT_DAYS = 3;

/** Members who haven't said they added their photos since the last day began, on the morning after the trip and three days later; nobody without a shared album. */
export function getPhotoAskUids({
  memberUids,
  photosAddedBy,
  lastDayStart,
  dayIndex,
  dayCount,
  hasAlbum,
}: {
  memberUids: string[];
  photosAddedBy: Record<string, unknown>;
  lastDayStart: number;
  dayIndex: number;
  dayCount: number;
  hasAlbum: boolean;
}): string[] {
  if (!hasAlbum || (dayIndex !== dayCount && dayIndex !== dayCount + PHOTO_ASK_REPEAT_DAYS)) {
    return [];
  }
  return memberUids.filter((uid) => {
    const markedAt = photosAddedBy[uid];
    return typeof markedAt !== 'number' || markedAt < lastDayStart;
  });
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Yesterday's 08:00 in the trip's zone, the start of the window in which an expected expense counts as having just closed. */
export function getCloseOutWindowStart(date: string, timezone: string): number {
  const yesterday = new Date(Date.parse(`${date}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  return zonedDateTimeToEpoch(yesterday, '08:00', timezone);
}

/** Expected expenses that are closed now and closed after `windowStart`: at their close instant, or at the trip's end for one put back before it. */
function getJustClosed(
  expenses: ExpectedExpenseRead[],
  targets: CloseOutLinkTargets,
  trip: CloseOutTrip,
  now: number,
  windowStart: number,
): ExpectedExpenseRead[] {
  const tripEnd = getTripEndInstant(trip);
  return expenses.filter((expense) => {
    const linkedDayIndex = getLinkedDayIndex(expense.linkedTo, targets, trip);
    if (getExpenseState(expense, { trip, linkedDayIndex }, now) !== 'CLOSED') {
      return false;
    }
    const closeDay = getExpenseCloseDay(expense, linkedDayIndex, trip);
    const ownClose = closeDay === null ? null : getCloseInstant(closeDay, trip);
    const closedAt = (expense.reopenedAt ?? null) === null ? ownClose : tripEnd;
    return closedAt !== null && closedAt > windowStart;
  });
}

/** Each person's close-out line for this morning: Admins hear every expected expense that closed since yesterday's 08:00, a member who is not an Admin only the ones they added. People with nothing to hear are left out. */
export function getCloseOutLines(
  expenses: ExpectedExpenseRead[],
  targets: CloseOutLinkTargets,
  trip: CloseOutTrip,
  now: number,
  windowStart: number,
  adminUids: string[],
  memberUids: string[],
): Map<string, string> {
  const closed = getJustClosed(expenses, targets, trip, now, windowStart);
  return new Map(
    memberUids.flatMap((uid): [string, string][] => {
      if (adminUids.includes(uid)) {
        return closed.length === 0
          ? []
          : [[uid, `Closed ${plural(closed.length, 'expected expense', 'expected expenses')} from yesterday: enter what ${closed.length === 1 ? 'it' : 'they'} cost`]];
      }
      const mine = closed.filter((expense) => expense.createdBy === uid).length;
      return mine === 0 ? [] : [[uid, `${mine} you added closed yesterday: what did ${mine === 1 ? 'it' : 'they'} cost?`]];
    }),
  );
}

/** Who gets a morning note and what is theirs: items due today for the people they are assigned to (everyone when nobody is), plus every open item they own on the getting-ready morning, when everyone gets one. */
export function getMorningRecipients(
  items: OpenChecklistItem[],
  memberUids: string[],
  dayIndex: number,
  isGettingReady: boolean,
): MorningRecipient[] {
  return memberUids
    .map((uid) => {
      const mine = items.filter((item) => item.assignedToUids.length === 0 || item.assignedToUids.includes(uid));
      return {
        uid,
        dueTitles: mine.filter((item) => item.completeByDayIndex === dayIndex && item.isDueBeforeEvent !== true).map((item) => item.title),
        openCount: mine.length,
      };
    })
    .filter((person) => isGettingReady || person.dueTitles.length > 0);
}

export interface DayForecastReading {
  weatherCode: number | null;
  tempMax: number | null;
  tempMin: number | null;
  precipChance: number | null;
}

// Mirrors the groups in src/lib/weather/weatherCodes.ts, which this package can't import.
const WEATHER_WORDS: { codes: number[]; words: string }[] = [
  { codes: [0], words: 'clear skies' },
  { codes: [1, 2], words: 'partly sunny' },
  { codes: [3], words: 'overcast' },
  { codes: [45, 48], words: 'foggy' },
  { codes: [51, 53, 55, 56, 57], words: 'drizzle' },
  { codes: [61, 63, 80, 81], words: 'rain' },
  { codes: [65, 66, 67, 82], words: 'heavy rain' },
  { codes: [71, 73, 75, 77, 85, 86], words: 'snow' },
  { codes: [95, 96, 99], words: 'thunderstorms' },
];

const NO_FORECAST = 'Check the forecast and pack for it.';

export function getWeatherNudge(forecast: DayForecastReading | null): string {
  if (!forecast || forecast.tempMax === null || forecast.tempMin === null) {
    return NO_FORECAST;
  }
  const words = WEATHER_WORDS.find((entry) => forecast.weatherCode !== null && entry.codes.includes(forecast.weatherCode))?.words;
  const range = `${Math.round(forecast.tempMax)}°/${Math.round(forecast.tempMin)}°F`;
  return `Day one: ${words ? `${words}, ` : ''}${range}. Pack for it.`;
}

export interface GettingReadyDetails {
  forecast: DayForecastReading | null;
  firstPlanTitle: string | null;
}

const asSentence = (line: string) => (/[.?!]$/.test(line) ? line : `${line}.`);

const listTitles = (titles: string[]) => {
  const [first, second] = titles.map((title) => clip(title, 40));
  return titles.length === 1
    ? first
    : titles.length === 2
      ? `${first}, ${second}`
      : `${first}, ${second}, +${titles.length - 2} more`;
};

/** "Still to decide today: Dinner and Drinks" from the titles of today's pencilled-in events; null when there are none. */
export function getDecideLine(titles: string[]): string | null {
  const named = titles.map((title) => clip(title.trim(), 40)).filter(Boolean);
  if (named.length === 0) {
    return null;
  }
  const shown = named.slice(0, 3);
  const more = named.length - shown.length;
  const list =
    more > 0
      ? `${shown.join(', ')} and ${more} more`
      : shown.length === 1
        ? shown[0]
        : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return `Still to decide today: ${list}`;
}

const getOpenLine = (openCount: number, hasDueLine: boolean) => {
  if (openCount > 0) {
    return `${plural(openCount, 'to-do is', 'to-dos are')} still open for you.`;
  }
  return hasDueLine ? null : 'Your to-do list is all clear.';
};

/** One note per person: what is due today, the to-dos due before an event in the next three days, and on the getting-ready morning (`ready` set) the open to-dos, the forecast and the first plan folded into the same note. */
export function getMorningPush(
  person: Pick<MorningRecipient, 'dueTitles' | 'openCount'>,
  tripTitle: unknown,
  ready: GettingReadyDetails | null,
  closeOutLine: string | null = null,
  dueLine: string | null = null,
  decideLine: string | null = null,
  photoLine: string | null = null,
) {
  const place = typeof tripTitle === 'string' && tripTitle ? clip(tripTitle, 50) : 'your trip';
  const due = person.dueTitles.length;
  const extras = [dueLine, closeOutLine, decideLine, photoLine].filter((line): line is string => line !== null);
  if (!ready) {
    if (due === 0) {
      if (photoLine !== null && closeOutLine === null && dueLine === null && decideLine === null) {
        return {
          title: `Add your photos from ${place}`,
          body: 'Everyone’s trip photos in one place. Tap “I’ve added my photos” once yours are in.',
        };
      }
      return dueLine === null && decideLine === null && photoLine === null
        ? { title: `Expenses closed for ${place}`, body: clip(closeOutLine ?? '') }
        : { title: `Coming up on ${place}`, body: clip(extras.map(asSentence).join(' '), 120 + extras.length * 60) };
    }
    const titles = listTitles(person.dueTitles);
    return {
      title: `${plural(due, 'thing', 'things')} to do today for ${place}`,
      body:
        extras.length === 0
          ? clip(titles)
          : clip([`${titles}.`, ...extras.map(asSentence)].join(' '), 120 + extras.length * 60),
    };
  }
  const parts = [
    due > 0 ? `${plural(due, 'thing', 'things')} to do today: ${listTitles(person.dueTitles)}.` : null,
    dueLine ? asSentence(dueLine) : null,
    getOpenLine(person.openCount, dueLine !== null),
    closeOutLine ? asSentence(closeOutLine) : null,
    photoLine ? asSentence(photoLine) : null,
    getWeatherNudge(ready.forecast),
    ready.firstPlanTitle ? `First up: ${clip(ready.firstPlanTitle, 50)}.` : null,
  ];
  return {
    title: `${place} starts in ${GETTING_READY_DAYS} days`,
    body: clip(parts.filter((part) => part !== null).join(' '), 180 + extras.length * 60),
  };
}
