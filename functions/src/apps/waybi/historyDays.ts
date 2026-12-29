// Works out each person's day (stops, trips and unknown time) on the server from their kept points, in their own time
// zone, and keeps it at `waybi/history/{uid}/days/{YYYY-MM-DD}` for 30 days (#1607). Pure, with a store interface,
// so scripts/checks/waybiHistoryDays.ts runs it on a fixed clock.
//
// The owner reads these days whole. Everyone else who may see a day (owner, Dec 22: everyone in a circle with them
// but where they share Nothing, never through a circle they are on a break from, and not who they turned it off for)
// reads a copy at `waybi/historyShared/{uid}/days/{YYYY-MM-DD}` with every break left out as time not known
// (`cutBreaks`), written beside each day here and again when a break starts, moves or ends (`reshareAfterBreak`).
// A break from any one circle is cut for every viewer: one copy serves them all, so the rule is the safe one.

import {
  GAP_MS,
  readDay,
  type DayEntry,
  type KeptPoint,
  type PointReason,
} from './dayHistory.js';
import { BREAKS_KEPT_MS, type BreakInterval } from './breakIntervals.js';
import {
  CLOCK_KEPT_MS,
  type ClockMark,
  toServerTime,
  widenBreaks,
  widestOffsetMs,
} from './phoneClock.js';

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
  /**
   * How unsure the server is of this day's times (phoneClock.ts): every break is widened by this on both sides in
   * the copy others read. Missing or 0 when the phone's clock was measured and steady.
   */
  clockDoubtMs?: number;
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
  /** How far off the phone's clock was at each upload (`waybi/clock/{uid}`), oldest first. */
  readClock(uid: string): Promise<ClockMark[]>;
  /** Removes clock marks for points keyed before `beforeMs`. */
  removeClockBefore(uid: string, beforeMs: number): Promise<void>;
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
  /** A day as `writeDay` kept it, or null. */
  readStoredDay(uid: string, key: string): Promise<StoredDay | null>;
  /** Every break kept for the person (`waybi/breaks/{uid}`), from any circle. */
  readBreaks(uid: string): Promise<BreakInterval[]>;
  removeBreak(uid: string, cid: string, startMs: number): Promise<void>;
  /** Writes the copy others read, under the same newer-points guard as `writeDay`. */
  writeSharedDay(uid: string, key: string, day: StoredDay): Promise<void>;
  sharedDayKeysBefore(uid: string, beforeKey: string): Promise<string[]>;
  removeSharedDay(uid: string, key: string): Promise<void>;
  /**
   * The day the person first said yes to sharing their day (`waybi/historyStart/{uid}`), or null while they haven't.
   * Nothing is shared before it, so days before the yes stay private (owner, Dec 25).
   */
  readShareStart(uid: string): Promise<string | null>;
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

/** Overlapping or touching breaks as one sorted list of [start, end). */
function mergeBreaks(breaks: ReadonlyArray<readonly [number, number]>) {
  const sorted = breaks
    .filter(([a, b]) => b > a)
    .map(([a, b]) => [a, b] as [number, number])
    .sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * A day as others see it: every moment inside a break becomes time not known, the way the app shows tracking that
 * was off, so nothing says where the person was or that they moved. A stop or trip that runs into a break is cut at
 * its start and picks up again at its end (a trip's distance in proportion to the time kept); a stop still going
 * ("Here now") stays open after a break that has ended, and ends at the break when the break runs on, with the time
 * not known up to `nowMs`. Touching not-known pieces are joined.
 */
export function cutBreaks(
  entries: DayEntry[],
  breaks: ReadonlyArray<readonly [number, number]>,
  nowMs: number,
): DayEntry[] {
  const cuts = mergeBreaks(breaks);
  const out: DayEntry[] = [];
  const push = (entry: DayEntry) => {
    const last = out[out.length - 1];
    if (
      entry.kind === 'unknown' &&
      last?.kind === 'unknown' &&
      entry.fromMs <= last.toMs
    )
      last.toMs = Math.max(last.toMs, entry.toMs);
    else out.push(entry);
  };
  for (const entry of entries) {
    const from = entry.fromMs;
    const open = entry.kind === 'stop' && typeof entry.toMs !== 'number';
    const to = open ? Infinity : (entry.toMs as number);
    // The pieces of [from, to) outside every break, and the cut-out parts between them.
    let at = from;
    const piece = (a: number, b: number) => {
      if (b <= a) return;
      if (entry.kind === 'stop')
        push({ ...entry, fromMs: a, toMs: b === Infinity ? null : b });
      else if (entry.kind === 'trip')
        push({
          ...entry,
          fromMs: a,
          toMs: b,
          distanceM:
            to > from
              ? Math.round((entry.distanceM * (b - a)) / (to - from))
              : entry.distanceM,
          ongoing: entry.ongoing && b === to,
        });
      else push({ kind: 'unknown', fromMs: a, toMs: b });
    };
    for (const [a, b] of cuts) {
      if (b <= at || a >= to) continue;
      piece(at, Math.max(at, a));
      const gapFrom = Math.max(at, a);
      const gapTo = Math.min(to, b, open ? Math.max(nowMs, gapFrom) : Infinity);
      if (gapTo > gapFrom)
        push({ kind: 'unknown', fromMs: gapFrom, toMs: gapTo });
      at = Math.min(to, b);
      if (open && b > nowMs) at = Infinity;
    }
    if (at < to) piece(at, to);
  }
  return out;
}

const breakSpans = (breaks: BreakInterval[]) =>
  breaks.map(({ startMs, endMs }) => [startMs, endMs] as const);

const sameBreaks = (a: BreakInterval[], b: BreakInterval[]) => {
  const key = (list: BreakInterval[]) =>
    list
      .map(({ cid, startMs, endMs }) => `${cid}/${startMs}/${endMs}`)
      .sort()
      .join(',');
  return key(a) === key(b);
};

/**
 * Writes the copy others read of each of `keys` from the owner's kept day, cut at every break, leaving out every day
 * before the owner first said yes to sharing (none at all until they do); reads the breaks again
 * after writing and cuts once more when one moved meanwhile, so a break written mid-run is never left out.
 */
export async function shareDays(
  store: HistoryStore,
  uid: string,
  keys: string[],
  nowMs: number,
): Promise<void> {
  const start = await store.readShareStart(uid);
  if (start === null) return;
  const shared = keys.filter((key) => key >= start);
  if (shared.length === 0) return;
  let breaks = await store.readBreaks(uid);
  for (let round = 0; round < 3; round += 1) {
    for (const key of shared) {
      const day = await store.readStoredDay(uid, key);
      if (day === null) continue;
      await store.writeSharedDay(uid, key, {
        ...day,
        entries: cutBreaks(
          day.entries,
          widenBreaks(breakSpans(breaks), day.clockDoubtMs ?? 0),
          nowMs,
        ),
      });
    }
    const again = await store.readBreaks(uid);
    if (sameBreaks(breaks, again)) return;
    breaks = again;
  }
}

/**
 * After a break started, moved or ended (`waybi/breaks/{uid}/{cid}/{startMs}` written): cuts again the shared copy of
 * every kept day the break's span touches, up to today, in the owner's zone.
 */
export async function reshareAfterBreak(
  store: HistoryStore,
  uid: string,
  fromMs: number,
  toMs: number,
  nowMs: number,
): Promise<string[]> {
  const zone = zoneOrDefault(await store.readZone(uid));
  const oldestKept = dayKey(nowMs - HISTORY_DAYS_KEPT * 86_400_000, zone);
  const today = dayKey(nowMs, zone);
  let key = dayKey(Math.min(fromMs, nowMs), zone);
  if (key < oldestKept) key = oldestKept;
  const last = dayKey(Math.min(toMs, nowMs), zone);
  const keys: string[] = [];
  while (key <= last && key <= today) {
    keys.push(key);
    key = nextDayKey(key);
  }
  await shareDays(store, uid, keys, nowMs);
  return keys;
}

/**
 * After the owner first says yes to sharing their day, or takes it back (`waybi/historyStart/{uid}` written): shares
 * every kept day from that day on, or removes the whole shared copy once there is no yes. Returns the days shared.
 */
export async function reshareFromStart(
  store: HistoryStore,
  uid: string,
  nowMs: number,
): Promise<string[]> {
  const start = await store.readShareStart(uid);
  if (start === null) {
    const shared = await store.sharedDayKeysBefore(uid, '9999-12-31');
    await Promise.all(shared.map((key) => store.removeSharedDay(uid, key)));
    return [];
  }
  const kept = (await store.dayKeysBefore(uid, '9999-12-31')).filter(
    (key) => key >= start,
  );
  // Days the owner had before saying yes were never shared; one written by a run racing the yes goes too.
  const early = await store.sharedDayKeysBefore(uid, start);
  await Promise.all(early.map((key) => store.removeSharedDay(uid, key)));
  await shareDays(store, uid, kept, nowMs);
  return kept;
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
    // Points are keyed by the phone's clock and dated here by the server's (phoneClock.ts), so a day's points are read
    // from keys as far outside its bounds as the phone's clock was ever off.
    const marks = await store.readClock(uid);
    const wide = widestOffsetMs(marks);
    for (const key of days) {
      const [start, end] = dayBounds(key, zone);
      // The point before the day tells readDay where they were at midnight.
      const raw = await store.pointsBetween(
        uid,
        start - GAP_MS - wide,
        end - 1 + wide,
      );
      let throughKey = -1;
      for (const [at] of raw) if (at > throughKey) throughKey = at;
      if (throughKey > seen) seen = throughKey;
      const dated = toServerTime(marks, raw);
      const inDay = dated.points.filter(
        ([at]) => at >= start - GAP_MS && at <= end - 1,
      );
      const entries = readDay(toKept(inDay), start, end, nowMs);
      await store.writeDay(uid, key, {
        zone,
        entries,
        computedAt: nowMs,
        throughKey,
        ...(dated.doubtMs > 0 ? { clockDoubtMs: dated.doubtMs } : {}),
      });
    }
    if (seen > (cursor ?? -1)) await store.writeCursor(uid, seen);
    await shareDays(store, uid, days, nowMs);
  }
  const removed = await removeOldHistory(store, uid, nowMs, zone);
  return { days, removed };
}

/** What removing old history needs: the daily job runs it for everyone without the rest of the store. */
export type HistoryCleanupStore = Pick<
  HistoryStore,
  | 'readZone'
  | 'dayKeysBefore'
  | 'removeDay'
  | 'sharedDayKeysBefore'
  | 'removeSharedDay'
  | 'removeClockBefore'
  | 'readBreaks'
  | 'removeBreak'
>;

/**
 * Removes a person's days older than 30 days (theirs and the copy others read), their clock marks past keeping and
 * their breaks that ended more than 30 days ago. Run on every upload (updateHistory) and once a day for everyone
 * (pruneWaybiPoints), so a phone that stops uploading still has its old history removed. Returns the days removed.
 */
export async function removeOldHistory(
  store: HistoryCleanupStore,
  uid: string,
  nowMs: number,
  knownZone?: string,
): Promise<string[]> {
  const zone = knownZone ?? zoneOrDefault(await store.readZone(uid));
  const oldestKept = dayKey(nowMs - HISTORY_DAYS_KEPT * 86_400_000, zone);
  const removed: string[] = [];
  // Only updateHistory writes days (rules), so every key is a day: the pattern is a guard.
  for (const key of await store.dayKeysBefore(uid, oldestKept)) {
    if (!DAY_KEY.test(key) || key < oldestKept) {
      await store.removeDay(uid, key);
      removed.push(key);
    }
  }
  for (const key of await store.sharedDayKeysBefore(uid, oldestKept))
    if (!DAY_KEY.test(key) || key < oldestKept)
      await store.removeSharedDay(uid, key);
  await store.removeClockBefore(uid, nowMs - CLOCK_KEPT_MS);
  // Breaks are kept as long as the days they cut.
  for (const { cid, startMs, endMs } of await store.readBreaks(uid))
    if (endMs < nowMs - BREAKS_KEPT_MS)
      await store.removeBreak(uid, cid, startMs);
  return removed;
}

export type HistoryCleanupResult = {
  people: number;
  days: number;
  /** True when the run stopped at its deadline; the next day's run carries on. */
  stopped: boolean;
};

/** The daily job: removeOldHistory for everyone with any day history, clock marks or breaks kept. */
export async function removeOldHistoryForAll(
  store: HistoryCleanupStore,
  owners: string[],
  nowMs: number,
  {
    deadlineMs = Number.POSITIVE_INFINITY,
    clock = Date.now,
  }: { deadlineMs?: number; clock?: () => number } = {},
): Promise<HistoryCleanupResult> {
  let people = 0;
  let days = 0;
  for (const uid of [...new Set(owners)].sort()) {
    if (clock() >= deadlineMs) return { people, days, stopped: true };
    days += (await removeOldHistory(store, uid, nowMs)).length;
    people += 1;
  }
  return { people, days, stopped: false };
}
