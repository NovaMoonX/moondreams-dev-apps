// Works out each person's day (stops, trips and unknown time) on the server from their kept points, in their own time
// zone, and keeps it at `waybi/history/{uid}/days/{YYYY-MM-DD}` for 30 days (#1607). Pure, with a store interface,
// so scripts/checks/waybiHistoryDays.ts runs it on a fixed clock.
//
// Only the owner can read these days for now. Who else sees a day, and how much of it, waits on the owner's choices
// (docs/waybi/decisions.md, Dec 22): that is one reader rule and one filter, added later in one place, and nothing
// here depends on the answer.

import {
  finishDay,
  GAP_MS,
  MOVING_SILENCE_MS,
  pointsOfDay,
  walkOn,
  type DayEntry,
  type KeptPoint,
  type Open,
  type PointReason,
  type Walk,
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

/**
 * How far behind the newest point the kept walk stops, so every upload reads at least this much again. The phone dates
 * a STOP back to the arrival, which it knows 3 minutes later, and sends it after MOVING points that are newer, so the
 * end of nearly every trip lands behind the cursor. One dated further back (a silence first) goes up with the point
 * that showed it.
 */
export const SETTLE_MS = MOVING_SILENCE_MS;
/**
 * How long uploads carry on from the kept walk before the whole day is read once more. That picks up points that came
 * in further back without a sign (a second phone catching up). A day that has ended is always read whole.
 */
export const WHOLE_AGAIN_MS = 2 * 60 * 60 * 1000;
/** Raise it when `Walk` or what the walk means changes, so one kept by older code is never carried on. */
export const WORK_VERSION = 2;

/**
 * Where working out today's day got to, kept at `waybi/historyWork/{uid}` so an upload reads only the points after it
 * (`docs/decisions/2026-12-29-waybi-history-reads.md`). It holds places, so no client can read it; it is only ever a
 * shortcut, and without it the day is worked out whole.
 */
export type HistoryWork = {
  version: number;
  zone: string;
  day: string;
  /** Every point keyed up to here is in `walk`. */
  throughMs: number;
  /** When the whole day was last read. */
  wholeAtMs: number;
  walk: Walk;
};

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
  /** Writes the day if `replacesDay` says so, in a transaction (concurrent runs). */
  writeDay(uid: string, key: string, day: StoredDay): Promise<void>;
  /** Day keys before `beforeKey` only, so a run never downloads the days it keeps. */
  dayKeysBefore(uid: string, beforeKey: string): Promise<string[]>;
  removeDay(uid: string, key: string): Promise<void>;
  /** The kept walk as stored, or null; `readWork` says whether it can be used. */
  readWork(uid: string): Promise<unknown>;
  /** Keeps the walk if `replacesWork` says so, in a transaction (concurrent runs). */
  writeWork(uid: string, work: HistoryWork): Promise<void>;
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

/** A stored walk this code can carry on from, or null. The database drops empty lists and nulls, so both may be missing. */
export function readWork(value: unknown): HistoryWork | null {
  if (typeof value !== 'object' || value === null) return null;
  const { version, zone, day, throughMs, wholeAtMs, walk } =
    value as Partial<HistoryWork>;
  if (
    version !== WORK_VERSION ||
    typeof zone !== 'string' ||
    typeof day !== 'string' ||
    typeof throughMs !== 'number' ||
    typeof wholeAtMs !== 'number'
  )
    return null;
  const done: unknown = walk?.done ?? [];
  const open: Open | null = walk?.open ?? null;
  if (!Array.isArray(done) || (open !== null && !open.last)) return null;
  return {
    version,
    zone,
    day,
    throughMs,
    wholeAtMs,
    walk: { done: done as DayEntry[], open },
  };
}

/**
 * Whether `next` takes the stored walk's place when two runs finish at once. The later whole read wins before the later
 * point does: a run that carried on from an older walk may lack a late point the whole read found.
 */
export function replacesWork(stored: unknown, next: HistoryWork): boolean {
  const now = readWork(stored);
  if (now === null || now.zone !== next.zone) return true;
  if (now.day !== next.day) return next.day > now.day;
  return next.wholeAtMs === now.wholeAtMs
    ? next.throughMs >= now.throughMs
    : next.wholeAtMs > now.wholeAtMs;
}

export type HistoryRun = {
  days: string[];
  removed: string[];
  /** How many points the run downloaded, for the log. */
  pointsRead: number;
  /** Whether today was carried on from the kept walk rather than worked out whole. */
  carriedOn: boolean;
};

type WorkedDay = {
  entries: DayEntry[];
  throughKey: number;
  pointsRead: number;
  carriedOn: boolean;
  work: HistoryWork | null;
};

/** Kept in the walk's place when it misses points: nothing carries on from it, so the next upload reads the day whole. */
const wholeNext = (zone: string, day: string, nowMs: number): HistoryWork => ({
  version: WORK_VERSION,
  zone,
  day,
  throughMs: 0,
  wholeAtMs: nowMs,
  walk: { done: [], open: null },
});

/**
 * Whether `next` takes a stored day's place when two runs finish at once: never over newer points, nor over a run that
 * started later on the same ones (one that began before midnight would leave the day "here now" for good).
 */
export function replacesDay(
  stored: Partial<StoredDay> | null,
  next: StoredDay,
): boolean {
  if (
    stored === null ||
    stored.zone !== next.zone ||
    typeof stored.throughKey !== 'number'
  )
    return true;
  return stored.throughKey === next.throughKey
    ? (stored.computedAt ?? 0) <= next.computedAt
    : stored.throughKey < next.throughKey;
}

/** One day from its points: only those after `held` when there is one, else all of them. */
async function workOutDay(
  store: HistoryStore,
  uid: string,
  { key, zone, nowMs }: { key: string; zone: string; nowMs: number },
  held: HistoryWork | null,
): Promise<WorkedDay> {
  const [start, end] = dayBounds(key, zone);
  // The point before the day tells the walk where they were at midnight.
  const raw = await store.pointsBetween(
    uid,
    held === null ? start - GAP_MS : held.throughMs + 1,
    end - 1,
  );
  const throughKey = raw.reduce((newest, [at]) => Math.max(newest, at), -1);
  // The walk stops short of the newest point, so there is always one after it; none means the points were removed.
  if (held !== null && raw.length === 0)
    return workOutDay(store, uid, { key, zone, nowMs }, null);
  const points = pointsOfDay(toKept(raw), start, end);
  // Never past now: a point from a clock that runs ahead would otherwise put the real ones behind the walk.
  const settledMs = Math.max(
    Math.min(throughKey, nowMs) - SETTLE_MS,
    held?.throughMs ?? -1,
  );
  const walk = walkOn(
    held?.walk ?? null,
    points.filter((p) => p.atMs <= settledMs),
  );
  const rest = points.filter((p) => p.atMs > settledMs);
  return {
    entries: finishDay(walkOn(walk, rest), end, nowMs),
    throughKey,
    pointsRead: raw.length,
    carriedOn: held !== null,
    work:
      settledMs < start
        ? null
        : {
            version: WORK_VERSION,
            zone,
            day: key,
            throughMs: settledMs,
            wholeAtMs: held?.wholeAtMs ?? nowMs,
            walk,
          },
  };
}

/**
 * Works out every day that has points newer than the cursor, from that day through today, then removes days older
 * than 30 days. Today carries on from the kept walk when it can; every other day is worked out whole, so a day is always
 * read whole once it has ended. Re-running is harmless. `spotAtMs` is when the uploaded latest spot was measured: one
 * from before the kept walk means the whole batch is older than it, so the day is read whole.
 */
export async function updateHistory(
  store: HistoryStore,
  uid: string,
  nowMs: number,
  spotAtMs: number | null = null,
): Promise<HistoryRun> {
  const zone = zoneOrDefault(await store.readZone(uid));
  const today = dayKey(nowMs, zone);
  const oldestKept = dayKey(nowMs - HISTORY_DAYS_KEPT * 86_400_000, zone);
  const cursor = await store.readCursor(uid);
  const first = await store.firstPointAfter(uid, cursor ?? -1);
  const days: string[] = [];
  let pointsRead = first === null ? 0 : 1;
  let carriedOn = false;
  // A late batch with nothing newer: its points are worked in with the next newer one, which has to read them all. The
  // walk is replaced rather than removed, so a run still going can't put its own back.
  if (
    first === null &&
    cursor !== null &&
    spotAtMs !== null &&
    spotAtMs <= cursor - SETTLE_MS
  )
    await store.writeWork(uid, wholeNext(zone, today, nowMs));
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
    // No cursor (a new zone drops it) means everything is worked out again, so the walk isn't trusted either.
    const stored =
      cursor !== null && days.length === 1
        ? readWork(await store.readWork(uid))
        : null;
    const held =
      stored !== null &&
      stored.zone === zone &&
      stored.day === today &&
      stored.throughMs > 0 &&
      nowMs - stored.wholeAtMs < WHOLE_AGAIN_MS &&
      (spotAtMs === null || spotAtMs > stored.throughMs)
        ? stored
        : null;
    // The cursor moves only past points this run read, so a point written while it runs is picked up next time.
    let seen = cursor ?? -1;
    for (const key of days) {
      const worked = await workOutDay(store, uid, { key, zone, nowMs }, held);
      pointsRead += worked.pointsRead;
      carriedOn = worked.carriedOn;
      if (worked.throughKey > seen) seen = worked.throughKey;
      await store.writeDay(uid, key, {
        zone,
        entries: worked.entries,
        computedAt: nowMs,
        throughKey: worked.throughKey,
      });
      if (key === today && worked.work !== null)
        await store.writeWork(uid, worked.work);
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
  return { days, removed, pointsRead, carriedOn };
}

/** How long a kept walk stays once its phone stops uploading: only today's is ever carried on. */
export const WORK_KEPT_MS = 2 * 86_400_000;

export type WorkCleanupStore = {
  /** Everyone with a kept walk. */
  owners(): Promise<string[]>;
  /** How far their walk got (`throughMs`), or null when it can't be read as a time. */
  readThrough(uid: string): Promise<number | null>;
  remove(uid: string): Promise<void>;
};

/**
 * The daily job: removes every kept walk that ends more than `WORK_KEPT_MS` ago or has no time. Returns how many, or
 * throws once `deadlineMs` passes, so the job isn't counted as done; the next day's run finds the rest.
 */
export async function removeOldWork(
  store: WorkCleanupStore,
  nowMs: number,
  {
    deadlineMs = Number.POSITIVE_INFINITY,
    clock = Date.now,
  }: { deadlineMs?: number; clock?: () => number } = {},
): Promise<number> {
  let removed = 0;
  for (const uid of await store.owners()) {
    if (clock() >= deadlineMs) throw new Error('out of time');
    const throughMs = await store.readThrough(uid);
    if (throughMs !== null && throughMs >= nowMs - WORK_KEPT_MS) continue;
    await store.remove(uid);
    removed += 1;
  }
  return removed;
}
