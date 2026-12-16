import { getLocalDayIndex } from '@/utils/dateRangeUtils';
import { formatClockTime, formatNearDayUTC } from '@/utils/formatUtils';
import { TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import type { ChecklistItem, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getLiveLink } from '@apps/waypoint/utils/bookingItems';
import {
  getEventArriveByMs,
  getEventTime,
  isRelativeTrip,
  toTripDayTime,
  toTripMoment,
} from '@apps/waypoint/utils/tripTime';

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/** "Alex R." from a display name; null for a blank name or an email-shaped one. */
export function getShortName(
  displayName: string | null | undefined,
): string | null {
  const name = displayName?.trim() ?? '';
  if (name === '' || name.includes('@')) {
    return null;
  }
  const [first, ...rest] = name.split(/\s+/);
  const surname = rest
    .reverse()
    .find((word) => /^\p{L}/u.test(word) && !/^(jr|sr|ii|iii|iv)\.?$/i.test(word));
  return surname ? `${first} ${Array.from(surname)[0].toLocaleUpperCase()}.` : first;
}

export interface DueInfo {
  isOverdue: boolean;
  /** "today", "tomorrow", "in 3 days", "Oct 12" or "2 days ago"; reads after "Due" or "first due". */
  when: string;
  /** "Due today", "Due in 3 days", "Overdue 2 days". */
  label: string;
}

/** A due day is an offset from the trip's UTC-midnight start; today is the viewer's local calendar day. */
export function getDueInfo(
  tripStartDate: number,
  dueDayIndex: number | null,
  now: number,
): DueInfo | null {
  if (dueDayIndex === null) {
    return null;
  }
  const daysAway = dueDayIndex - getLocalDayIndex(tripStartDate, now);
  if (daysAway < 0) {
    return {
      isOverdue: true,
      when: formatNearDayUTC(
        tripStartDate + dueDayIndex * 86_400_000,
        tripStartDate + (dueDayIndex - daysAway) * 86_400_000,
        (day) => dateFormatter.format(day),
      ),
      label: `Overdue ${plural(-daysAway, 'day')}`,
    };
  }
  const dueMs = tripStartDate + dueDayIndex * 86_400_000;
  const when = formatNearDayUTC(
    dueMs,
    tripStartDate + (dueDayIndex - daysAway) * 86_400_000,
    (day) => dateFormatter.format(day),
  );
  return { isOverdue: false, when, label: `Due ${when}` };
}

/** An item with nobody picked belongs to the whole group: one person ticking it finishes it. */
const isAnyoneItem = (item: ChecklistItem) => item.assignedToUids.length === 0;

/** The viewer's own to-dos: their private ones, ones picked for them, and Anyone's. */
export const isMineItem = (item: ChecklistItem, uid: string, isPrivate: boolean) =>
  isPrivate || isAnyoneItem(item) || item.assignedToUids.includes(uid);

/** Soonest first: overdue, today, then later days, undated last; ties keep the order they were added. */
export const compareByDue = (a: ChecklistItem, b: ChecklistItem) =>
  (a.completeByDayIndex ?? Infinity) - (b.completeByDayIndex ?? Infinity) ||
  a.createdAt - b.createdAt;

const DAY_MS = 86_400_000;
const LONG_TRIP_MS = 7 * DAY_MS;

export interface EventDue {
  event: TimelineEvent;
  /** The instant the to-do is due: the event's arrive-by, else its start, else the start of its day. */
  dueAt: number | null;
  /** "Sat 7:45 AM", or "Sat" when the event has no time; a date instead of the weekday on a long trip. */
  when: string;
  /** "Before ATV tour · Sat 7:45 AM". */
  label: string;
}

/** Where an event sits for a to-do due before it: its trip day, the due instant and the words for both. `null` when it has no day. */
export function describeEventDue(
  trip: TripSpace,
  event: TimelineEvent,
): { dayIndex: number; dueAt: number | null; when: string } | null {
  const time = getEventTime(trip, event);
  const dayIndex =
    time.dayIndex ??
    (time.startMs === null ? null : toTripDayTime(trip, time.startMs).dayIndex);
  if (dayIndex === null) {
    return null;
  }
  const clock = isRelativeTrip(trip)
    ? (event.arriveByTime ?? time.startTime)
    : time.startTime;
  const dueAt =
    getEventArriveByMs(trip, event) ??
    time.startMs ??
    (isRelativeTrip(trip)
      ? toTripMoment(trip, dayIndex, '00:00', time.timezone)
      : null);
  const dayMs = trip.startDate + dayIndex * DAY_MS;
  const day =
    trip.endDate - trip.startDate >= LONG_TRIP_MS
      ? dateFormatter.format(dayMs)
      : weekdayFormatter.format(dayMs);
  return {
    dayIndex,
    dueAt,
    when: clock ? `${day} ${formatClockTime(clock)}` : time.partOfDay ? `${day} ${TIME_BLOCK_LABELS[time.partOfDay].toLowerCase()}` : day,
  };
}

/** The event a to-do is due before, when it still counts: `null` for a day to-do, a removed or archived event, or one with no day. */
export function getEventDue(
  item: ChecklistItem,
  eventsById: ReadonlyMap<string, TimelineEvent>,
  trip: TripSpace,
): EventDue | null {
  if (item.dueRule !== 'BEFORE_EVENT' || (item.eventRemovedAt ?? null) !== null) {
    return null;
  }
  const link = getLiveLink(item, eventsById);
  const event = link?.kind === 'EVENT' ? eventsById.get(link.id) : undefined;
  const described = event && !event.isArchived ? describeEventDue(trip, event) : null;
  return event && described
    ? {
        event,
        dueAt: described.dueAt,
        when: described.when,
        label: `Before ${event.title} · ${described.when}`,
      }
    : null;
}

const isBeforeEventItem = (item: ChecklistItem) => item.dueRule === 'BEFORE_EVENT';

/** The row line for a to-do due before an event: "Before ATV tour · Sat 7:45 AM", or "Event removed · Due Sat" once its event is gone.
 * `null` for a day to-do. Urgent within 24 hours of the due time, or once the removed event's day has passed. */
export function getEventDueLine(
  item: ChecklistItem,
  eventsById: ReadonlyMap<string, TimelineEvent>,
  trip: TripSpace,
  now: number,
): { label: string; isUrgent: boolean } | null {
  const eventDue = getEventDue(item, eventsById, trip);
  if (eventDue) {
    return {
      label: eventDue.label,
      isUrgent: eventDue.dueAt !== null && eventDue.dueAt - now <= DAY_MS,
    };
  }
  const removed = getDueInfo(trip.startDate, item.completeByDayIndex, now);
  return isBeforeEventItem(item) && (item.eventRemovedAt ?? null) !== null && removed
    ? { label: `Event removed · ${removed.label}`, isUrgent: removed.isOverdue }
    : null;
}

/** Overdue, due today, due before an event (soonest first), later days, undated; a removed event's to-do sorts as its day. */
export function createDueComparator(
  trip: TripSpace,
  eventsById: ReadonlyMap<string, TimelineEvent>,
  now: number,
) {
  const today = getLocalDayIndex(trip.startDate, now);
  const read = (item: ChecklistItem) => {
    const eventDue = getEventDue(item, eventsById, trip);
    const day = item.completeByDayIndex;
    const rank =
      day === null
        ? 4
        : eventDue
          ? eventDue.dueAt !== null && eventDue.dueAt < now
            ? 0
            : 2
          : day < today
            ? 0
            : day === today
              ? 1
              : 3;
    return { rank, day: day ?? Infinity, dueAt: eventDue?.dueAt ?? Infinity };
  };
  return (a: ChecklistItem, b: ChecklistItem) => {
    const first = read(a);
    const second = read(b);
    return (
      first.rank - second.rank ||
      (first.rank === 2 ? first.dueAt - second.dueAt : first.day - second.day) ||
      a.createdAt - b.createdAt
    );
  };
}

/** "You", "Alex R.", "You + 2", "Alex R. + 1" or "Anyone". */
export function getWhoLabel(
  item: ChecklistItem,
  uid: string,
  isPrivate: boolean,
  getName: (uid: string) => string | null,
) {
  if (isPrivate) {
    return 'You';
  }
  if (isAnyoneItem(item)) {
    return 'Anyone';
  }
  const others = item.assignedToUids.filter((assigned) => assigned !== uid);
  if (others.length < item.assignedToUids.length) {
    return others.length === 0 ? 'You' : `You + ${others.length}`;
  }
  const first = getName(others[0]) ?? 'Trip member';
  return others.length === 1 ? first : `${first} + ${others.length - 1}`;
}

/** The one personal line for the section and the Overview card, so they never disagree. Counts the
 * viewer's open items: picked for them, their private ones, and Anyone items. */
export function getChecklistSummary(
  items: ChecklistItem[],
  uid: string,
  tripStartDate: number,
  now: number,
  isPrivate: (item: ChecklistItem) => boolean,
): string {
  const mine = items.filter(
    (item) => !item.isCompleted && isMineItem(item, uid, isPrivate(item)),
  );
  if (mine.length === 0) {
    return "You're all set";
  }
  const dated = mine
    .flatMap((item) =>
      item.completeByDayIndex === null ? [] : [item.completeByDayIndex],
    )
    .sort((a, b) => a - b)
    .map((dayIndex) => getDueInfo(tripStartDate, dayIndex, now));
  const overdue = dated.filter((due) => due?.isOverdue).length;
  const head = `You have ${plural(mine.length, 'thing')} to do`;
  if (overdue > 0) {
    return `${head} · ${overdue} overdue`;
  }
  return dated[0] ? `${head} · first due ${dated[0].when}` : head;
}
