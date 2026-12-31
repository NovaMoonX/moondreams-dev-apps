import {
  type ClockStyle,
  phoneClockStyle,
  zoneClockTime,
} from '../data/clock.ts';
import type { DayEntry, RoutePoint, Stop, Trip, Unknown } from './dayHistory';

// What the History tab shows of one stored day (`waybi/history/{uid}/days/{key}`, written by the server's
// historyDays.ts): the day picker's days and labels, and the day as rows of stops, trips and time that isn't known,
// with times in the day's own zone and the phone's clock style. Pure, with type imports only, so
// scripts/checkDayRows.mjs runs it on a fixed clock (npm run -s day:check). The shared rule (src/history/dayHistory.ts)
// is passed in as `rule`, so how long a spot stays known and how a trip reads are decided in that one place.

export type { ClockStyle };

/**
 * A day as the server stores it. A stop's `toMs: null` ("here now") comes back missing, since the database keeps no
 * nulls. `throughKey` is the newest point the day was worked out from (the time the person was last known), or null
 * for a day stored without one.
 */
export type StoredDay = {
  zone: string;
  entries: ShownEntry[];
  computedAt: number;
  throughKey: number | null;
};

/**
 * What someone else's copy of a day can hold besides stops and trips (the server's historyShare.ts): at Arrive & leave
 * a time at one of the circle's places and "Away from" the rest, and a break or Hidden time, each with no where at all.
 */
export type AtPlace = {
  kind: 'atPlace';
  place: string;
  fromMs: number;
  toMs: number | null;
};
export type Faded =
  | { kind: 'away'; circle: string; fromMs: number; toMs: number }
  | { kind: 'break'; fromMs: number; toMs: number }
  | { kind: 'hidden'; fromMs: number; toMs: number };
export type ShownEntry = DayEntry | AtPlace | Faded;

/** The words a faded stretch reads as. */
export function fadedTitle(e: Faded | Unknown): string {
  if (e.kind === 'away') return `Away from ${e.circle}'s places`;
  if (e.kind === 'break') return 'Took a break';
  if (e.kind === 'hidden') return 'Hidden';
  return 'Not known';
}

/** What the History tab takes from the shared rule: pass `import * as dayRule from '@/history/dayHistory'`. */
export type DayRule = {
  GAP_MS: number;
  MOVING_SILENCE_MS: number;
  tripSummary: (trip: Trip) => { mode: 'walked' | 'drove'; miles: number };
};

/** A saved place a stop can take its name from: the person's own or one of their circles'. */
export type NamedPlace = {
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
};

export type DayRow =
  | {
      kind: 'stop';
      key: string;
      title: string;
      isNamed: boolean;
      time: string;
      isHereNow: boolean;
      /** Where a stop that isn't a saved place was, so it can be saved as one; none at Arrive & leave. */
      spot?: { lat: number; lon: number };
    }
  | { kind: 'trip'; key: string; mode: 'walked' | 'drove'; line: string }
  | { kind: 'unknown'; key: string; time: string; title: string };

export type PickerDay = { key: string; label: string };

/** Days the History tab offers: today and 30 days back, the days the server keeps. */
export const DAYS_OFFERED = 31;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** A zone the runtime knows, or UTC, as the server falls back. */
export function zoneOrUtc(zone: unknown): string {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64)
    return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}

export { phoneClockStyle };

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(ms: number, zone: string): Record<string, number> {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(zone, f);
  }
  const out: Record<string, number> = {};
  for (const p of f.formatToParts(ms))
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  // Some runtimes write midnight as 24 under h23.
  if (out.hour === 24) out.hour = 0;
  return out;
}

/** The calendar day of `ms` in `zone`, as YYYY-MM-DD (the server's day keys). */
export function dayKeyIn(ms: number, zone: string): string {
  const p = partsIn(ms, zone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

const keyToUtc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const utcToKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (key: string, days: number) =>
  utcToKey(keyToUtc(key) + days * 86_400_000);

/** When local midnight starts `key` in `zone` (the server's dayStartMs, so a row never runs past the day). */
export function dayStartIn(key: string, zone: string): number {
  const local = keyToUtc(key);
  const offset = (ms: number) => {
    const p = partsIn(ms, zone);
    return (
      Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) -
      Math.floor(ms / 1000) * 1000
    );
  };
  const g1 = local - offset(local);
  const g2 = local - offset(g1);
  const onDay = [g1, g2].filter(
    (g) => dayKeyIn(g, zone) === key && dayKeyIn(g - 1, zone) !== key,
  );
  if (onDay.length > 0) return Math.min(...onDay);
  let t = Math.min(g1, g2);
  while (dayKeyIn(t, zone) !== key) t += 60_000;
  return t;
}

/** Today and the 30 days before it in `zone`, oldest first, so the picker ends on Today as the board draws it. */
export function pickerDays(nowMs: number, zone: string): PickerDay[] {
  const today = dayKeyIn(nowMs, zone);
  return Array.from({ length: DAYS_OFFERED }, (_, i) => {
    const key = addDays(today, i - DAYS_OFFERED + 1);
    return { key, label: dayLabel(key, today) };
  });
}

/** "Today", "Yesterday", then "Sat, Dec 20". */
export function dayLabel(key: string, today: string): string {
  if (key === today) return 'Today';
  if (key === addDays(today, -1)) return 'Yesterday';
  const at = new Date(keyToUtc(key));
  return `${WEEKDAYS[at.getUTCDay()]}, ${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function readRoute(value: unknown): RoutePoint[] | undefined {
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.values(value)
      : null;
  if (!raw) return undefined;
  const points = raw.flatMap((p): RoutePoint[] => {
    const r = (p ?? {}) as Record<string, unknown>;
    const lat = num(r.lat);
    const lon = num(r.lon);
    const atMs = num(r.atMs);
    return lat === null || lon === null || atMs === null
      ? []
      : [{ lat, lon, atMs }];
  });
  return points.length > 0 ? points : undefined;
}

function readEntry(value: unknown): ShownEntry | null {
  if (!value || typeof value !== 'object') return null;
  const e = value as Record<string, unknown>;
  const fromMs = num(e.fromMs);
  if (fromMs === null) return null;
  if (e.kind === 'atPlace')
    return typeof e.place === 'string'
      ? { kind: 'atPlace', place: e.place, fromMs, toMs: num(e.toMs) }
      : null;
  if (e.kind === 'stop') {
    const lat = num(e.lat);
    const lon = num(e.lon);
    if (lat === null || lon === null) return null;
    return { kind: 'stop', lat, lon, fromMs, toMs: num(e.toMs) };
  }
  const toMs = num(e.toMs);
  if (toMs === null) return null;
  if (e.kind === 'trip') {
    const route = readRoute(e.route);
    return {
      kind: 'trip',
      fromMs,
      toMs,
      distanceM: num(e.distanceM) ?? 0,
      ongoing: e.ongoing === true,
      ...(route ? { route } : {}),
    };
  }
  if (e.kind === 'unknown') return { kind: 'unknown', fromMs, toMs };
  if (e.kind === 'away')
    return {
      kind: 'away',
      circle: typeof e.circle === 'string' ? e.circle : 'the circle',
      fromMs,
      toMs,
    };
  if (e.kind === 'break' || e.kind === 'hidden')
    return { kind: e.kind, fromMs, toMs };
  return null;
}

/** A stored day as the server writes it, or null; entries the reader doesn't know are left out, in time order. */
export function readStoredDay(value: unknown): StoredDay | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const computedAt = num(v.computedAt);
  if (computedAt === null) return null;
  // The database hands back an array, or an object keyed "0", "1"… when a slot is missing.
  const raw = Array.isArray(v.entries)
    ? v.entries
    : v.entries && typeof v.entries === 'object'
      ? Object.entries(v.entries as Record<string, unknown>)
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([, e]) => e)
      : [];
  const entries = raw.map(readEntry).filter((e): e is DayEntry => e !== null);
  entries.sort((a, b) => a.fromMs - b.fromMs);
  const throughKey = num(v.throughKey);
  return {
    zone: zoneOrUtc(v.zone),
    entries,
    computedAt,
    throughKey: throughKey !== null && throughKey >= 0 ? throughKey : null,
  };
}

/** A clock time in `zone`: "7:10 AM" or "19:10" (src/data/clock.ts writes it). */
export const clockTime = (
  ms: number,
  zone: string,
  clock: ClockStyle,
): string => zoneClockTime(ms, zone, clock);

/** "7:10 to 8:02 AM" (one AM or PM when both share it, as the board writes it), "8:20 AM to 3:05 PM" or "07:10 to 08:02". */
export function timeRange(
  fromMs: number,
  toMs: number,
  zone: string,
  clock: ClockStyle,
): string {
  const from = clockTime(fromMs, zone, clock);
  const to = clockTime(toMs, zone, clock);
  if (clock === '12h' && from.slice(-2) === to.slice(-2))
    return `${from.slice(0, -3)} to ${to}`;
  return `${from} to ${to}`;
}

/** "12 min", "1 hr 5 min", "2 hr". */
export function minutesLine(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

/**
 * A trip's line. The shared rule's tripSummary decides the mode and the distance (miles to one decimal, as the board's
 * "6.2 mi"), so the History tab and the server never read a trip two ways.
 */
function tripLine(trip: Trip, nowMs: number, rule: DayRule): string {
  const { mode, miles } = rule.tripSummary(trip);
  const distance = miles < 0.1 ? 'under 0.1 mi' : `${miles.toFixed(1)} mi`;
  if (trip.ongoing)
    return `${mode === 'walked' ? 'Walking' : 'Driving'} now · ${minutesLine(nowMs - trip.fromMs)} so far · ${distance}`;
  return `${mode === 'walked' ? 'Walked' : 'Drove'} ${minutesLine(trip.toMs - trip.fromMs)} · ${distance}`;
}

const EARTH_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;
function metersBetween(
  a: { lat: number; lon: number },
  b: { lat: number; lng: number },
): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lng - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The saved place a stop is inside, the nearest centre first, or null. */
export function placeFor(
  stop: { lat: number; lon: number },
  places: NamedPlace[],
): NamedPlace | null {
  let best: { place: NamedPlace; meters: number } | null = null;
  for (const place of places) {
    const meters = metersBetween(stop, place);
    if (meters <= place.radiusM && (best === null || meters < best.meters))
      best = { place, meters };
  }
  return best?.place ?? null;
}

/** A stop with no saved place around it, and no street known near it yet. */
export const UNNAMED_STOP = 'Unnamed spot';

/**
 * A stop with no saved place takes the street it's near (owner, Dec 29: "Near Halsey Street"), the way the map's line
 * reads it; '' or null when no street is known, and the stop keeps UNNAMED_STOP.
 */
export function nearStreetTitle(
  road: string | null | undefined,
): string | null {
  const name = road?.trim() ?? '';
  return name ? `Near ${name}` : null;
}

/**
 * The day's entries as of `nowMs`, judged as the rule's readDay judges its last entry: from when the person was last
 * known (the day's newest point, never when it was worked out), a stop is "here now" only within GAP_MS of it and a
 * trip on the move only within MOVING_SILENCE_MS. Past that, a stop closes where it was last known, never later, and a
 * trip where its points end, each followed by time that isn't known: a stale day never shows someone still somewhere.
 */
export function settleEntries(
  day: StoredDay,
  dayEndMs: number,
  nowMs: number,
  rule: DayRule,
): ShownEntry[] {
  const out: ShownEntry[] = [];
  const end = Math.min(nowMs, dayEndMs);
  const isToday = nowMs < dayEndMs;
  const lastKnown = Math.min(day.throughKey ?? day.computedAt, dayEndMs);
  const silentMs = end - lastKnown;
  for (const entry of day.entries) {
    const isOpen =
      ((entry.kind === 'stop' || entry.kind === 'atPlace') &&
        entry.toMs === null) ||
      (entry.kind === 'trip' && entry.ongoing);
    if (
      !isOpen ||
      (entry.kind !== 'stop' &&
        entry.kind !== 'trip' &&
        entry.kind !== 'atPlace')
    ) {
      out.push(entry);
      continue;
    }
    const recent =
      entry.kind === 'trip'
        ? silentMs < rule.MOVING_SILENCE_MS
        : silentMs <= rule.GAP_MS;
    if (recent && isToday) {
      out.push(entry);
      continue;
    }
    // A day that ended with the person still known (a point just before midnight) runs to its end, as the rule does.
    if (recent) {
      out.push(
        entry.kind === 'trip'
          ? ({ ...entry, toMs: end, ongoing: false } as Trip)
          : ({ ...entry, toMs: end } as Stop | AtPlace),
      );
      continue;
    }
    const from =
      entry.kind === 'trip' ? entry.toMs : Math.max(entry.fromMs, lastKnown);
    out.push(
      entry.kind === 'trip'
        ? ({ ...entry, ongoing: false } as Trip)
        : ({ ...entry, toMs: from } as Stop | AtPlace),
    );
    if (end > from)
      out.push({ kind: 'unknown', fromMs: from, toMs: end } as Unknown);
  }
  return out;
}

/** The words for a stretch of the day, with the day's own midnights read as "Until" and "From". */
function stretch(
  fromMs: number,
  toMs: number,
  dayStartMs: number,
  dayEndMs: number,
  zone: string,
  clock: ClockStyle,
) {
  const fromStart = fromMs <= dayStartMs;
  const toEnd = toMs >= dayEndMs;
  if (fromStart && toEnd) return 'All day';
  if (fromStart) return `Until ${clockTime(toMs, zone, clock)}`;
  if (toEnd) return `From ${clockTime(fromMs, zone, clock)}`;
  return timeRange(fromMs, toMs, zone, clock);
}

/** One day as the History tab's rows, oldest first. */
export function dayRows(input: {
  day: StoredDay;
  dayKey: string;
  places: NamedPlace[];
  nowMs: number;
  clock: ClockStyle;
  rule: DayRule;
  /** The street a stop with no saved place is near, once known (useStopStreets); none leaves it UNNAMED_STOP. */
  streetAt?: (stop: { lat: number; lon: number }) => string | null;
}): DayRow[] {
  const { day, dayKey, places, nowMs, clock, rule, streetAt } = input;
  const zone = day.zone;
  const start = dayStartIn(dayKey, zone);
  const end = dayStartIn(addDays(dayKey, 1), zone);
  return settleEntries(day, end, nowMs, rule).map((entry, i): DayRow => {
    const key = `${entry.kind}-${entry.fromMs}-${i}`;
    if (entry.kind === 'trip')
      return {
        kind: 'trip',
        key,
        mode: rule.tripSummary(entry).mode,
        line: tripLine(entry, nowMs, rule),
      };
    if (
      entry.kind === 'unknown' ||
      entry.kind === 'away' ||
      entry.kind === 'break' ||
      entry.kind === 'hidden'
    )
      return {
        kind: 'unknown',
        key,
        title: fadedTitle(entry),
        time: stretch(entry.fromMs, entry.toMs, start, end, zone, clock),
      };
    const place =
      entry.kind === 'atPlace'
        ? { name: entry.place }
        : placeFor(entry, places);
    const isHereNow = entry.toMs === null;
    return {
      kind: 'stop',
      key,
      title:
        place?.name ??
        (entry.kind === 'stop' ? nearStreetTitle(streetAt?.(entry)) : null) ??
        UNNAMED_STOP,
      isNamed: place !== null,
      ...(entry.kind === 'stop' && place === null
        ? { spot: { lat: entry.lat, lon: entry.lon } }
        : {}),
      time: isHereNow
        ? entry.fromMs <= start
          ? 'Since midnight'
          : `Since ${clockTime(entry.fromMs, zone, clock)}`
        : stretch(entry.fromMs, entry.toMs ?? end, start, end, zone, clock),
      isHereNow,
    };
  });
}

export const isDayKey = (key: string) => DAY_KEY.test(key);

/** A trip row's place in the day, from its key (`trip-<fromMs>-<index>`), as the map names trips (dayMap.ts). */
export const tripId = (row: DayRow) => row.key.split('-').pop() ?? '';
