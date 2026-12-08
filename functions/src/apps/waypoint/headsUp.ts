// Generated from src/apps/waypoint/utils/headsUp.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  HOT_HIGH,
  JACKET_DROP,
  JACKET_TEMP,
  LIKELY_RAIN_CHANCE,
  POSSIBLE_SHOWER_CHANCE,
  STORM_CODES,
} from './weatherThresholds.js';

const HOUR_MS = 3_600_000;
export const HEADS_UP_TOMORROW_HOUR = 20;
export const HEADS_UP_EVE_OF_TRIP_HOUR = 18;
export const HEADS_UP_SHOWN = 3;

/** One of the viewer's events, as an instant. */
export interface HeadsUpEvent {
  id: string;
  title: string;
  dayIndex: number;
  startsAt: number;
  endsAt: number | null;
  isIndoor: boolean;
}

/** One of the viewer's open to-dos due before an event; `dueAt` is the arrive-by time, else the start. */
export interface HeadsUpToDo {
  id: string;
  title: string;
  eventId: string;
  dueAt: number | null;
}

export interface HeadsUpHour {
  startsAt: number;
  temp: number | null;
  precipChance: number | null;
  weatherCode: number | null;
}

export type HeadsUpKind = 'TODO_BEFORE_EVENT' | 'STORM' | 'RAIN' | 'SHOWER' | 'COLD' | 'HOT';

export interface HeadsUpLine {
  key: string;
  kind: HeadsUpKind;
  isUrgent: boolean;
  title: string;
  detail: string | null;
  /** The whole line as one sentence, for a push. */
  text: string;
  todoId: string | null;
  eventId: string | null;
}

export interface HeadsUpWindow {
  isTomorrow: boolean;
  dayIndex: number;
  from: number;
  to: number;
}

export interface HeadsUpWeight {
  position: 'LEAD' | 'BELOW';
  tone: 'WARNING' | 'SECONDARY' | 'MUTED';
}

const getEnd = (event: HeadsUpEvent) => event.endsAt ?? event.startsAt + HOUR_MS;

/** What the block covers: from now to the end of the viewer's last event today, or from 20:00 with nothing left today (18:00 the evening before Day 1), tomorrow from its first event to noon (all of Day 1). */
export function getHeadsUpWindow(input: {
  now: number;
  hour: number;
  todayIndex: number;
  dayCount: number;
  events: HeadsUpEvent[];
  tomorrowNoonAt: number;
}): HeadsUpWindow | null {
  const { now, hour, todayIndex, dayCount, events, tomorrowNoonAt } = input;
  const onDay = (dayIndex: number) => events.filter((event) => event.dayIndex === dayIndex);
  const getTomorrow = (to: (dayEvents: HeadsUpEvent[]) => number): HeadsUpWindow | null => {
    const dayEvents = onDay(todayIndex + 1);
    if (dayEvents.length === 0) {
      return null;
    }
    const from = Math.min(...dayEvents.map((event) => event.startsAt));
    const end = to(dayEvents);
    return end > from ? { isTomorrow: true, dayIndex: todayIndex + 1, from, to: end } : null;
  };
  if (todayIndex === -1) {
    return hour >= HEADS_UP_EVE_OF_TRIP_HOUR ? getTomorrow((dayEvents) => Math.max(...dayEvents.map(getEnd))) : null;
  }
  if (todayIndex < 0 || todayIndex >= dayCount) {
    return null;
  }
  const left = onDay(todayIndex).filter((event) => getEnd(event) > now);
  if (left.length === 0) {
    return hour >= HEADS_UP_TOMORROW_HOUR && todayIndex + 1 < dayCount ? getTomorrow(() => tomorrowNoonAt) : null;
  }
  return { isTomorrow: false, dayIndex: todayIndex, from: now, to: Math.max(...left.map(getEnd)) };
}

const formatClock = (at: number, zone: string) => {
  try {
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(at);
  } catch {
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(at);
  }
};

/** "3 PM" on the hour, "3:30 PM" otherwise. */
const formatHour = (at: number, zone: string) => formatClock(at, zone).replace(':00 ', ' ');

const toLine = (line: Omit<HeadsUpLine, 'text'>): HeadsUpLine => ({
  ...line,
  text: line.detail ? `${line.title}: ${line.detail.charAt(0).toLowerCase()}${line.detail.slice(1)}` : line.title,
});

/** The block's lines in the product's order: to-dos due before an event (soonest event first), storms, then rain and temperature. Plain code from the trip's facts. */
export function buildHeadsUp(input: {
  now: number;
  zone: string;
  window: HeadsUpWindow | null;
  events: HeadsUpEvent[];
  todos: HeadsUpToDo[];
  hours: HeadsUpHour[];
}): HeadsUpLine[] {
  const { now, zone, window, events, todos, hours } = input;
  if (window === null) {
    return [];
  }
  const inWindow = events
    .filter((event) => getEnd(event) > Math.max(now, window.from) && event.startsAt <= window.to)
    .sort((a, b) => a.startsAt - b.startsAt);
  const ahead = inWindow.filter((event) => event.startsAt > now);
  const eventsById = new Map(ahead.map((event) => [event.id, event]));

  const todoLines = todos
    .flatMap((todo) => {
      const event = eventsById.get(todo.eventId);
      return event ? [{ todo, event }] : [];
    })
    .sort((a, b) => a.event.startsAt - b.event.startsAt || (a.todo.dueAt ?? 0) - (b.todo.dueAt ?? 0))
    .map(({ todo, event }) =>
      toLine({
        key: `todo:${todo.id}`,
        kind: 'TODO_BEFORE_EVENT',
        isUrgent: true,
        title: todo.title,
        detail: `Before ${event.title} · by ${formatClock(todo.dueAt ?? event.startsAt, zone)}`,
        todoId: todo.id,
        eventId: event.id,
      }),
    );

  const firstStart = inWindow[0]?.startsAt ?? null;
  const lastEnd = inWindow.length > 0 ? Math.max(...inWindow.map(getEnd)) : null;
  const isOutAt = (hour: HeadsUpHour) => {
    const covering = inWindow.filter((event) => event.startsAt < hour.startsAt + HOUR_MS && getEnd(event) > hour.startsAt);
    if (covering.length > 0) {
      return covering.some((event) => !event.isIndoor);
    }
    return firstStart !== null && lastEnd !== null && hour.startsAt >= firstStart && hour.startsAt < lastEnd;
  };
  const outHours = hours
    .filter((hour) => hour.startsAt + HOUR_MS > Math.max(now, window.from) && hour.startsAt < window.to)
    .sort((a, b) => a.startsAt - b.startsAt)
    .filter(isOutAt);
  const storm = outHours.find((hour) => hour.weatherCode !== null && STORM_CODES.includes(hour.weatherCode));
  const rain = outHours.find((hour) => (hour.precipChance ?? 0) >= LIKELY_RAIN_CHANCE);
  const shower = outHours.find((hour) => (hour.precipChance ?? 0) >= POSSIBLE_SHOWER_CHANCE);
  const getRainLine = (): HeadsUpLine | null => {
    if (storm) {
      return null;
    }
    if (rain) {
      return toLine({
        key: 'rain',
        kind: 'RAIN',
        isUrgent: false,
        title: `Rain likely around ${formatHour(rain.startsAt, zone)}`,
        detail: 'Bring an umbrella',
        todoId: null,
        eventId: null,
      });
    }
    return shower
      ? toLine({
          key: 'shower',
          kind: 'SHOWER',
          isUrgent: false,
          title: `A shower is possible around ${formatHour(shower.startsAt, zone)}`,
          detail: "An umbrella won't hurt",
          todoId: null,
          eventId: null,
        })
      : null;
  };
  const stormLine = storm
    ? toLine({
        key: 'storm',
        kind: 'STORM',
        isUrgent: true,
        title: `Storms possible around ${formatHour(storm.startsAt, zone)}`,
        detail: null,
        todoId: null,
        eventId: null,
      })
    : null;

  const hourAt = (at: number) => hours.find((hour) => hour.startsAt <= at && at < hour.startsAt + HOUR_MS) ?? null;
  const nowTemp = hourAt(now)?.temp ?? null;
  const cold = ahead
    .map((event) => ({ event, temp: hourAt(event.startsAt)?.temp ?? null }))
    .find(
      ({ temp }) => temp !== null && (temp <= JACKET_TEMP || (nowTemp !== null && nowTemp - temp >= JACKET_DROP)),
    );
  const hot = inWindow
    .filter((event) => !event.isIndoor)
    .flatMap((event) => {
      const peak = hours
        .filter((hour) => hour.temp !== null && hour.startsAt < getEnd(event) && hour.startsAt + HOUR_MS > Math.max(now, event.startsAt))
        .reduce<HeadsUpHour | null>((best, hour) => (best === null || (hour.temp ?? 0) > (best.temp ?? 0) ? hour : best), null);
      return peak && (peak.temp ?? 0) >= HOT_HIGH ? [{ event, peak }] : [];
    })[0];
  const coldLine = cold
    ? toLine({
        key: `cold:${cold.event.id}`,
        kind: 'COLD',
        isUrgent: false,
        title: `Down to ${Math.round(cold.temp ?? 0)}° by ${cold.event.title}`,
        detail: 'Bring a jacket',
        todoId: null,
        eventId: cold.event.id,
      })
    : null;
  const hotLine = hot
    ? toLine({
        key: `hot:${hot.event.id}`,
        kind: 'HOT',
        isUrgent: false,
        title: `${Math.round(hot.peak.temp ?? 0)}° at ${hot.event.title} at ${formatHour(Math.max(hot.peak.startsAt, hot.event.startsAt), zone)}`,
        detail: 'Bring water and sunscreen',
        todoId: null,
        eventId: hot.event.id,
      })
    : null;

  return [...todoLines, stormLine, getRainLine(), coldLine, hotLine].filter((line): line is HeadsUpLine => line !== null);
}

/** Where the block sits and its tint: it leads until the day's first event starts, then steps down muted; any urgent line makes it warning while it leads. "For tomorrow" leads only with an urgent line. No lines, no block. */
export function getHeadsUpWeight(
  lines: HeadsUpLine[],
  window: Pick<HeadsUpWindow, 'isTomorrow'> | null,
  firstEventStart: number | null,
  now: number,
): HeadsUpWeight | null {
  if (lines.length === 0 || window === null) {
    return null;
  }
  const isUrgent = lines.some((line) => line.isUrgent);
  if (window.isTomorrow) {
    return isUrgent ? { position: 'LEAD', tone: 'WARNING' } : { position: 'BELOW', tone: 'SECONDARY' };
  }
  if (firstEventStart !== null && firstEventStart <= now) {
    return { position: 'BELOW', tone: 'MUTED' };
  }
  return { position: 'LEAD', tone: isUrgent ? 'WARNING' : 'SECONDARY' };
}

/** "2 more", or "2 more · 1 urgent" when some of the folded lines are urgent. */
export function getHeadsUpMoreLabel(lines: HeadsUpLine[]) {
  const hidden = lines.slice(HEADS_UP_SHOWN);
  const urgent = hidden.filter((line) => line.isUrgent).length;
  if (hidden.length === 0) {
    return null;
  }
  return urgent > 0 ? `${hidden.length} more · ${urgent} urgent` : `${hidden.length} more`;
}
