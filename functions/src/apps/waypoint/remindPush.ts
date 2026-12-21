import type { DocumentData } from 'firebase-admin/firestore';

import { clip, getLocalClock } from './tripPushes.js';

const DAY_MS = 86_400_000;

/** A to-do counts as waiting once it is overdue or due within this many days. */
export const REMIND_WINDOW_DAYS = 7;

export type RemindFrom = 'PEOPLE' | 'DUES' | 'TODO';

export interface WaitingThing {
  kind: 'THERE' | 'HOME' | 'TODO';
  title: string;
}

export interface WaitingTodo {
  id: string;
  title: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const readIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];

/** Days from the trip's first day to today on the trip's own clock; negative before it starts. */
export function getTripToday(trip: DocumentData, now: number): number {
  const { date } = getLocalClock(
    now,
    typeof trip.timezone === 'string' ? trip.timezone : null,
  );
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Number(trip.startDate)) / DAY_MS,
  );
}

/** The target's missing way there and way home, read exactly as the app asks each person for them. */
export function getMissingLegs(
  trip: DocumentData,
  events: DocumentData[],
  uid: string,
  now: number,
): ('THERE' | 'HOME')[] {
  const role =
    isRecord(trip.members) && isRecord(trip.members[uid])
      ? trip.members[uid].role
      : null;
  const today = getTripToday(trip, now);
  const dayCount =
    Math.floor((Number(trip.endDate) - Number(trip.startDate)) / DAY_MS) + 1;
  const hasStarted = now >= Number(trip.startDate);
  const mayAdd = hasStarted
    ? role === 'ADMIN'
    : role === 'ADMIN' || role === 'EDITOR';
  if (
    trip.timeModel !== 'RELATIVE' ||
    trip.isArchived === true ||
    !mayAdd ||
    today >= dayCount
  ) {
    return [];
  }
  const memberIds = isRecord(trip.members) ? Object.keys(trip.members) : [];
  const travel = events.filter(
    (event) =>
      event.isArchived !== true &&
      event.eventType === 'TRAVEL' &&
      (event.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE'
        ? memberIds
        : readIds(event.assignedMemberIds)
      ).includes(uid),
  );
  const dayOf = (event: DocumentData) =>
    typeof event.dayIndex === 'number' ? event.dayIndex : null;
  const endDayOf = (event: DocumentData) =>
    typeof event.endDayIndex === 'number' ? event.endDayIndex : dayOf(event);
  const hasThere =
    today > 1 ||
    travel.some((event) => (endDayOf(event) ?? Number.POSITIVE_INFINITY) <= 1);
  const hasHome = travel.some((event) => (dayOf(event) ?? -1) >= dayCount - 2);
  return [
    ...(hasThere ? [] : (['THERE'] as const)),
    ...(hasHome ? [] : (['HOME'] as const)),
  ];
}

/** Open shared to-dos picked for exactly this person that are overdue or due within a week, soonest first. */
export function getWaitingTodos(
  items: { id: string; data: DocumentData }[],
  uid: string,
  todayIndex: number,
): WaitingTodo[] {
  return items
    .flatMap(({ id, data }) =>
      data.isCompleted !== true &&
      typeof data.completeByDayIndex === 'number' &&
      data.completeByDayIndex - todayIndex <= REMIND_WINDOW_DAYS &&
      readIds(data.assignedToUids).includes(uid)
        ? [
            {
              id,
              title: String(data.title ?? 'A to-do'),
              due: data.completeByDayIndex as number,
            },
          ]
        : [],
    )
    .sort((a, b) => a.due - b.due)
    .map(({ id, title }) => ({ id, title }));
}

export function formatRemindAmount(
  cents: number,
  currency: string | null,
): string {
  const format = (code: string) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  try {
    return format(currency ?? 'USD');
  } catch {
    return format('USD');
  }
}

/** "Alex Rivera" reads "Alex R."; a single name stays as it is. */
export function toShortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

const THING_NAMES = {
  THERE: 'your trip there',
  HOME: 'your trip home',
} as const;

interface RemindPushInput {
  senderName: string;
  tripTitle: unknown;
  from: RemindFrom;
  things: WaitingThing[];
  owedCents: number;
  currency: string | null;
}

/** What the reminder says: the first thing waiting, then how many more, or the amount owed from a Dues sheet. */
export function getRemindPush({
  senderName,
  tripTitle,
  from,
  things,
  owedCents,
  currency,
}: RemindPushInput) {
  const place =
    typeof tripTitle === 'string' && tripTitle.trim()
      ? ` for ${clip(tripTitle, 60)}`
      : '';
  if (from === 'DUES') {
    return {
      title: 'A reminder',
      body: `${senderName} is waiting on ${formatRemindAmount(owedCents, currency)}${place}`,
    };
  }
  const [first, ...rest] = things;
  const named =
    first.kind === 'TODO'
      ? `“${clip(first.title, 60)}”`
      : THING_NAMES[first.kind];
  const more =
    rest.length === 0
      ? ''
      : ` and ${rest.length} more ${rest.length === 1 ? 'thing' : 'things'}`;
  return {
    title: 'A reminder',
    body: `${senderName} is waiting on ${named}${more}${place}`,
  };
}
