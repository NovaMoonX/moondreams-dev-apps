// Works out each person's day (stops, trips and unknown time) on the server from their kept points, in their own time
// zone, and keeps it at `waybi/history/{uid}/days/{YYYY-MM-DD}` for 30 days (#1607). Pure, with a store interface,
// so scripts/checks/waybiHistoryDays.ts runs it on a fixed clock.
//
// Only the owner can read these days for now. Who else sees a day, and how much of it, waits on the owner's choices
// (docs/waybi/decisions.md, Dec 22): that is one reader rule and one filter, added later in one place, and nothing
// here depends on the answer.

import {
  GAP_MS,
  readDay,
  type DayEntry,
  type KeptPoint,
  type PointReason,
} from './dayHistory.js';

export const HISTORY_DAYS_KEPT = 30;
export const DEFAULT_ZONE = 'UTC';

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export type StoredDay = {
  zone: string;
  entries: DayEntry[];
  /**
   * When this was worked out. A stop with `toMs: null` was still going then, and a day stays as it was until a newer
   * point arrives, so readers judge "here now" against this time.
   */
  computedAt: number;
  /** The newest point key this day was worked out from: an older run never overwrites a newer one. */
  throughKey: number;
};

export type RawPoint = {
  lat?: unknown;
  lon?: unknown;
  reason?: unknown;
  accuracyM?: unknown;
};

/**
 * The phone keeps the first spot after a long gap even when rough (up to 2 km, TrackingConfig.roughAccuracyM), so the
 * map isn't left on a spot hours old. A spot that rough is no stop or trip: the next good one takes its place.
 */
export const ROUGH_ACCURACY_M = 100;

export type HistoryStore = {
  /** The owner's IANA time zone, as their phone last wrote it, or null. */
  readZone(uid: string): Promise<string | null>;
  /** The newest point key already worked into a day, or null. */
  readCursor(uid: string): Promise<number | null>;
  /** Moves the cursor forward only (concurrent runs). */
  writeCursor(uid: string, atMs: number): Promise<void>;
  /** The oldest kept point after `afterMs`, or null. */
  firstPointAfter(uid: string, afterMs: number): Promise<number | null>;
  /** Kept points with keys in [fromMs, toMs], oldest first. */
  pointsBetween(
    uid: string,
    fromMs: number,
    toMs: number,
  ): Promise<Array<[number, RawPoint]>>;
  /** Writes the day unless one in the same zone was worked out from newer points (concurrent runs). */
  writeDay(uid: string, key: string, day: StoredDay): Promise<void>;
  /** Day keys before `beforeKey` only, so a run never downloads the days it keeps. */
  dayKeysBefore(uid: string, beforeKey: string): Promise<string[]>;
  removeDay(uid: string, key: string): Promise<void>;
};

/** A zone the runtime knows, or UTC: a bad or missing zone never stops the day from being worked out. */
export function zoneOrDefault(zone: unknown): string {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64)
    return DEFAULT_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return DEFAULT_ZONE;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function parts(ms: number, zone: string): Record<string, number> {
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
  return out;
}

/** The local calendar day of `ms` in `zone`, as YYYY-MM-DD. */
export function dayKey(ms: number, zone: string): string {
  const p = parts(ms, zone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** How far `zone` is ahead of UTC at `ms`. */
function offsetMs(ms: number, zone: string): number {
  const p = parts(ms, zone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * When local midnight starts `key` in `zone`. Both guesses are tried and the earliest that falls on `key` wins, so a
 * zone whose DST change is at midnight itself (Santiago, Havana: the day starts at 01:00) still gets the right start.
 */
export function dayStartMs(key: string, zone: string): number {
  const [y, m, d] = key.split('-').map(Number);
  const local = Date.UTC(y, m - 1, d);
  const g1 = local - offsetMs(local, zone);
  const g2 = local - offsetMs(g1, zone);
  const onDay = [g1, g2].filter(
    (g) => dayKey(g, zone) === key && dayKey(g - 1, zone) !== key,
  );
  if (onDay.length > 0) return Math.min(...onDay);
  // A skipped midnight: the day starts at the first local moment on it, found within the hour after the guesses.
  let t = Math.min(g1, g2);
  while (dayKey(t, zone) !== key) t += 60_000;
  return t;
}

export function nextDayKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** [start, end) of the local day `key`: 23, 24 or 25 hours long. */
export function dayBounds(key: string, zone: string): [number, number] {
  return [dayStartMs(key, zone), dayStartMs(nextDayKey(key), zone)];
}

const REASONS: ReadonlySet<string> = new Set([
  'START',
  'HEARTBEAT',
  'MOVING',
  'STOP',
  'DEMAND',
]);

export function toKept(raw: Array<[number, RawPoint]>): KeptPoint[] {
  const out: KeptPoint[] = [];
  for (const [atMs, p] of raw) {
    if (
      typeof p?.lat !== 'number' ||
      typeof p?.lon !== 'number' ||
      typeof p?.reason !== 'string'
    )
      continue;
    if (!REASONS.has(p.reason)) continue;
    if (typeof p.accuracyM === 'number' && p.accuracyM > ROUGH_ACCURACY_M)
      continue;
    out.push({ atMs, lat: p.lat, lon: p.lon, reason: p.reason as PointReason });
  }
  return out;
}

export type HistoryRun = { days: string[]; removed: string[] };

/**
 * Works out every day that has points newer than the cursor, from that day through today, then removes days older
 * than 30 days. Re-running is harmless: a day is always worked out whole from its points.
 */
export async function updateHistory(
  store: HistoryStore,
  uid: string,
  nowMs: number,
): Promise<HistoryRun> {
  const zone = zoneOrDefault(await store.readZone(uid));
  const today = dayKey(nowMs, zone);
  const oldestKept = dayKey(nowMs - HISTORY_DAYS_KEPT * 86_400_000, zone);
  const cursor = await store.readCursor(uid);
  const first = await store.firstPointAfter(uid, cursor ?? -1);
  const days: string[] = [];
  if (first !== null) {
    // From the day of the last point already worked in: that day may have ended "here now", and the days since may
    // have no points at all (phone off), so each is worked out again up to today.
    let key = dayKey(cursor !== null && cursor < first ? cursor : first, zone);
    if (key < oldestKept) key = oldestKept;
    // Points keyed in the future (a wrong phone clock) are never chased past today. At most 31 days, since the start
    // is never before the oldest day kept.
    while (key <= today) {
      days.push(key);
      key = nextDayKey(key);
    }
    // The cursor moves only past points this run read, so a point written while it runs is picked up next time.
    let seen = cursor ?? -1;
    for (const key of days) {
      const [start, end] = dayBounds(key, zone);
      // The point before the day tells readDay where they were at midnight.
      const raw = await store.pointsBetween(uid, start - GAP_MS, end - 1);
      let throughKey = -1;
      for (const [at] of raw) if (at > throughKey) throughKey = at;
      if (throughKey > seen) seen = throughKey;
      const entries = readDay(toKept(raw), start, end, nowMs);
      await store.writeDay(uid, key, {
        zone,
        entries,
        computedAt: nowMs,
        throughKey,
      });
    }
    if (seen > (cursor ?? -1)) await store.writeCursor(uid, seen);
  }
  const removed: string[] = [];
  // Only this function writes days (rules), so every key is a day: the pattern is a guard.
  for (const key of await store.dayKeysBefore(uid, oldestKept)) {
    if (!DAY_KEY.test(key) || key < oldestKept) {
      await store.removeDay(uid, key);
      removed.push(key);
    }
  }
  return { days, removed };
}
