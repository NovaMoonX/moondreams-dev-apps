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
const MINUTE_MS = 60_000;
const ATTIRE_LEAD_MS = 3 * HOUR_MS;
const BACK_SPARE_MINUTES = 30;
const UNKNOWN_DRIVE_ROUND_TRIP_MINUTES = 120;
export const HEADS_UP_TOMORROW_HOUR = 20;
export const HEADS_UP_EVE_OF_TRIP_HOUR = 18;
export const HEADS_UP_SHOWN = 3;

/** One of the viewer's events, as instants; `zone` is where its clock is read, `null` for the trip's. */
export interface HeadsUpEvent {
  id: string;
  title: string;
  dayIndex: number;
  startsAt: number;
  endsAt: number | null;
  isIndoor: boolean;
  zone: string | null;
  /** What to wear, as typed; `null` when not set. */
  attire: string | null;
}

/** One of the viewer's open to-dos due before an event; `dueAt` is the arrive-by time, else the start. */
export interface HeadsUpToDo {
  id: string;
  title: string;
  eventId: string;
  dueAt: number | null;
  isPacking: boolean;
}

/** One of the viewer's events on the day, as the route sees it. */
export interface HeadsUpStop {
  eventId: string;
  /** Where they are due: the arrive-by time, else the start. */
  arriveAt: number;
  /** Minutes of the trip into it from the stop before, or from the stay for the first; `null` when not known. */
  legMinutes: number | null;
  /** The trip into it starts at tonight's stay. */
  isFromStay: boolean;
  /** Getting there goes by the stay (a stop at the stay first) or it is at the stay's own place. */
  passesStay: boolean;
}

/** What "won't be back at the stay" reads: the stay the viewer sleeps at tonight and their day's stops. */
export interface HeadsUpRoute {
  stayName: string;
  /** When tonight's stay opens, when that is on this day. */
  checkInAt: number | null;
  stops: HeadsUpStop[];
}

export interface HeadsUpHour {
  startsAt: number;
  zone: string | null;
  temp: number | null;
  precipChance: number | null;
  weatherCode: number | null;
}

export type HeadsUpKind =
  | 'TODO_BEFORE_EVENT'
  | 'NOT_BACK_AT_STAY'
  | 'STORM'
  | 'RAIN'
  | 'SHOWER'
  | 'COLD'
  | 'HOT'
  | 'ATTIRE';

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
  hourAt: number | null;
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

/** Today from now to the viewer's last end; with nothing left, from 20:00 tomorrow's first event to noon (from 18:00, all of Day 1). */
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

const formatHour = (at: number, zone: string) => formatClock(at, zone).replace(':00 ', ' ');

const toLine = (line: Omit<HeadsUpLine, 'text'>): HeadsUpLine => ({
  ...line,
  text: line.detail ? `${line.title}: ${line.detail.charAt(0).toLowerCase()}${line.detail.slice(1)}` : line.title,
});

/** The day's first leave-by: the first stop with a known trip, else the first start; never later than the first start. */
export function getFirstLeaveByAt(dayEvents: HeadsUpEvent[], route: HeadsUpRoute) {
  const first = dayEvents[0];
  if (first === undefined) {
    return null;
  }
  const withLeg = dayEvents
    .map((event) => route.stops.find((stop) => stop.eventId === event.id))
    .find((stop) => stop !== undefined && stop.legMinutes !== null);
  const leaveBy = withLeg ? withLeg.arriveAt - (withLeg.legMinutes ?? 0) * MINUTE_MS : first.startsAt;
  return Math.min(leaveBy, first.startsAt);
}

/** True when, from `now` to `event`, the viewer's day never passes the stay: no stop by it, no check-in, no gap long enough to go back. */
export function wontBeBackAtStay(input: { now: number; dayEvents: HeadsUpEvent[]; event: HeadsUpEvent; route: HeadsUpRoute }) {
  const { now, dayEvents, event, route } = input;
  const index = dayEvents.findIndex((other) => other.id === event.id);
  if (index <= 0) {
    return false;
  }
  const stopOf = (id: string) => route.stops.find((stop) => stop.eventId === id);
  const upTo = dayEvents.slice(0, index + 1);
  const isStopAtStay = upTo.some((other) => getEnd(other) > now && stopOf(other.id)?.passesStay === true);
  const isCheckIn = route.checkInAt !== null && route.checkInAt > now && route.checkInAt <= event.startsAt;
  const firstStop = stopOf(dayEvents[0].id);
  const firstMinutes = firstStop?.isFromStay === true ? firstStop.legMinutes : null;
  const hasLongGap = upTo.slice(1).some((next, at) => {
    if (next.startsAt <= now) {
      return false;
    }
    const gapMinutes = (next.startsAt - Math.max(getEnd(dayEvents[at]), now)) / MINUTE_MS;
    const needed =
      at === 0 && firstMinutes !== null
        ? 2 * firstMinutes + BACK_SPARE_MINUTES
        : UNKNOWN_DRIVE_ROUND_TRIP_MINUTES;
    return gapMinutes >= needed;
  });
  return !isStopAtStay && !isCheckIn && !hasLongGap;
}

const joinWords = (parts: string[]) =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

const lowerFirst = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

const DRESS_CODES = ['casual', 'smart casual', 'dressy', 'formal', 'active'];

const toWornPhrase = (attire: string) => {
  const worn = attire.toLowerCase();
  return DRESS_CODES.includes(worn) ? `${worn} clothes` : worn;
};

const NEEDS_BY_KIND: Partial<Record<HeadsUpKind, string>> = {
  COLD: 'a jacket',
  HOT: 'water and sunscreen',
  RAIN: 'an umbrella',
  SHOWER: 'an umbrella',
};

/** The block's lines in order: to-dos due before an event (soonest event first), "won't be back at the stay", storms, rain, cold, heat, then what to wear. */
export function buildHeadsUp(input: {
  now: number;
  zone: string;
  window: HeadsUpWindow | null;
  events: HeadsUpEvent[];
  todos: HeadsUpToDo[];
  hours: HeadsUpHour[];
  /** `null` without a stay tonight or without the legs (the server): no "won't be back" line, and what to wear shows as it always did. */
  route: HeadsUpRoute | null;
}): HeadsUpLine[] {
  const { now, zone, window, events, todos, hours, route } = input;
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
        detail: `Before ${event.title} · by ${formatClock(todo.dueAt ?? event.startsAt, event.zone ?? zone)}`,
        todoId: todo.id,
        eventId: event.id,
        hourAt: null,
      }),
    );

  const firstStart = inWindow[0]?.startsAt ?? null;
  const lastEnd = inWindow.length > 0 ? Math.max(...inWindow.map(getEnd)) : null;
  const coveringAt = (hour: HeadsUpHour) =>
    inWindow.filter((event) => event.startsAt < hour.startsAt + HOUR_MS && getEnd(event) > hour.startsAt);
  const outdoorAt = (hour: HeadsUpHour) => coveringAt(hour).find((event) => !event.isIndoor)?.id ?? null;
  const isOutAt = (hour: HeadsUpHour) => {
    const covering = coveringAt(hour);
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
        title: `Rain likely around ${formatHour(rain.startsAt, rain.zone ?? zone)}`,
        detail: 'Bring an umbrella',
        todoId: null,
        eventId: outdoorAt(rain),
        hourAt: rain.startsAt,
      });
    }
    return shower
      ? toLine({
          key: 'shower',
          kind: 'SHOWER',
          isUrgent: false,
          title: `A shower is possible around ${formatHour(shower.startsAt, shower.zone ?? zone)}`,
          detail: "An umbrella won't hurt",
          todoId: null,
          eventId: outdoorAt(shower),
          hourAt: shower.startsAt,
        })
      : null;
  };
  const stormLine = storm
    ? toLine({
        key: 'storm',
        kind: 'STORM',
        isUrgent: true,
        title: `Storms possible around ${formatHour(storm.startsAt, storm.zone ?? zone)}`,
        detail: null,
        todoId: null,
        eventId: outdoorAt(storm),
        hourAt: storm.startsAt,
      })
    : null;

  const hourCovering = (at: number) => hours.find((hour) => hour.startsAt <= at && at < hour.startsAt + HOUR_MS) ?? null;
  const nowTemp = hourCovering(now)?.temp ?? null;
  const cold = ahead
    .map((event) => ({ event, temp: hourCovering(event.startsAt)?.temp ?? null }))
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
        hourAt: null,
      })
    : null;
  const hotLine = hot
    ? toLine({
        key: `hot:${hot.event.id}`,
        kind: 'HOT',
        isUrgent: false,
        title: `${Math.round(hot.peak.temp ?? 0)}° at ${hot.event.title} at ${formatHour(Math.max(hot.peak.startsAt, hot.event.startsAt), hot.event.zone ?? zone)}`,
        detail: 'Bring water and sunscreen',
        todoId: null,
        eventId: hot.event.id,
        hourAt: null,
      })
    : null;

  const attireLines = ahead.flatMap((event) => {
    const attire = event.attire?.trim() ?? '';
    return attire === '' || attire.toLowerCase() === 'casual'
      ? []
      : [
          toLine({
            key: `attire:${event.id}`,
            kind: 'ATTIRE',
            isUrgent: false,
            title: `${attire.charAt(0).toUpperCase()}${attire.slice(1)} for ${event.title}, ${formatClock(event.startsAt, event.zone ?? zone)}`,
            detail: null,
            todoId: null,
            eventId: event.id,
            hourAt: null,
          }),
        ];
  });

  const dayEvents = route === null ? [] : events.filter((event) => event.dayIndex === window.dayIndex).sort((a, b) => a.startsAt - b.startsAt);
  const leaveByAt = route === null ? null : getFirstLeaveByAt(dayEvents, route);
  const notBackEvents = route === null ? [] : ahead.filter((event) => wontBeBackAtStay({ now, dayEvents, event, route }));
  const otherLines = [stormLine, getRainLine(), coldLine, hotLine, ...attireLines].filter((line): line is HeadsUpLine => line !== null);
  const needsFor = (event: HeadsUpEvent) => ({
    lines: otherLines
      .filter((line) => line.eventId === event.id && (line.kind === 'ATTIRE' || line.kind in NEEDS_BY_KIND))
      .sort((a, b) => Number(b.kind === 'ATTIRE') - Number(a.kind === 'ATTIRE')),
    todos: todoLines.filter((line) => line.eventId === event.id && todos.some((todo) => todo.id === line.todoId && todo.isPacking)),
  });
  const notBack =
    leaveByAt !== null && now < leaveByAt
      ? notBackEvents
          .map((event) => ({ event, needs: needsFor(event) }))
          .find(({ needs }) => needs.lines.length > 0 || needs.todos.length > 0)
      : undefined;
  const wornFor = (line: HeadsUpLine) => (line.kind === 'ATTIRE' ? events.find((event) => event.id === line.eventId)?.attire?.trim() : null);
  const notBackLine =
    notBack && route
      ? toLine({
          key: `notback:${notBack.event.id}`,
          kind: 'NOT_BACK_AT_STAY',
          isUrgent: true,
          title: `You won't be back at ${route.stayName} before ${notBack.event.title}`,
          detail: `Bring ${joinWords([
            ...notBack.needs.lines.map((line) => {
              const attire = wornFor(line);
              return attire ? toWornPhrase(attire) : (NEEDS_BY_KIND[line.kind] ?? '');
            }),
            ...notBack.needs.todos.map((line) => lowerFirst(line.title.replace(/^bring\s+/i, ''))),
          ])} for it, ${formatClock(notBack.event.startsAt, notBack.event.zone ?? zone)}`,
          todoId: null,
          eventId: notBack.event.id,
          hourAt: null,
        })
      : null;
  const folded = new Set([...(notBack?.needs.lines ?? []), ...(notBack?.needs.todos ?? [])].map((line) => line.key));
  const isTooEarlyForAttire = (line: HeadsUpLine) => {
    const event = line.kind === 'ATTIRE' ? ahead.find((other) => other.id === line.eventId) : undefined;
    return (
      route !== null &&
      !window.isTomorrow &&
      event !== undefined &&
      event.startsAt - now > ATTIRE_LEAD_MS &&
      !notBackEvents.includes(event)
    );
  };

  return [...todoLines, notBackLine, ...otherLines].filter(
    (line): line is HeadsUpLine => line !== null && !folded.has(line.key) && !isTooEarlyForAttire(line),
  );
}

/** Leads until today's first event starts, then muted below; urgent lines make it warning, and "For tomorrow" leads only with one. */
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
