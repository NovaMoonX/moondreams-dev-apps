// Pure and import-free, so its check script runs under plain Node.

export interface BatteryRow {
  atMs: number;
  levelPct: number;
  chargeUah: number | null;
  charging: boolean;
  reason?: string | null;
  mode?: string | null;
  profile?: string | null;
  plugged?: string | null;
}

export interface PointRow {
  atMs: number;
  lat: number;
  lon: number;
  accuracyM: number;
  source?: string;
  reason?: string | null;
  uploaded?: boolean;
}

/** What Start trip and End trip keep: the counters and the battery at that moment. */
export interface TripMark {
  atMs: number;
  counters: Record<string, number>;
  countersSinceMs: number | null;
  battery: BatteryRow | null;
}

/** A line the person typed during a trip ("stopping for gas"), kept with when they typed it. */
export interface TripNote {
  atMs: number;
  text: string;
}

/** The longest note kept; longer ones are cut there. */
export const MAX_NOTE_LENGTH = 280;

/** A note as kept: trimmed, spaces folded, at most [MAX_NOTE_LENGTH]; null when nothing is left. */
export function cleanNote(text: string): string | null {
  const clean = text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NOTE_LENGTH)
    .trim();
  return clean === '' ? null : clean;
}

/** `trips` with `text` added to the trip `id` at `atMs`; unchanged when the note is empty or the trip isn't there. */
export function withTripNote(
  trips: Trip[],
  id: string,
  text: string,
  atMs: number,
): Trip[] {
  const clean = cleanNote(text);
  if (clean === null) return trips;
  return trips.map((t) =>
    t.id === id
      ? { ...t, notes: [...(t.notes ?? []), { atMs, text: clean }] }
      : t,
  );
}

export interface Trip {
  id: string;
  start: TripMark;
  end: TripMark | null;
  /** What the person noted during the trip, oldest first; the first is often the one typed at Start trip. */
  notes?: TripNote[];
  /** Worked out once at End trip from the trip's own points, since the newest points move on and a clear deletes them. */
  distanceM?: number | null;
}

const HOUR_MS = 3_600_000;
/** Rates over less than this read as noise, so none is given. */
export const MIN_RATE_MS = 10 * 60_000;

/** The sum of every counter under `prefix` (`kept.` adds kept.moving, kept.stop, …). */
export const sumCounters = (counters: Record<string, number>, prefix: string) =>
  Object.entries(counters)
    .filter(([name]) => name.startsWith(prefix))
    .reduce((total, [, value]) => total + value, 0);

export interface BatteryDrain {
  /** On a charger at the newest reading: no drain is given. */
  chargingNow: boolean;
  /** A charge happened since `sinceMs`: the drain covers only the time since the phone came off the charger. */
  chargedInBetween: boolean;
  fromMs: number | null;
  toMs: number | null;
  pctUsed: number | null;
  pctPerHour: number | null;
  uahUsed: number | null;
  uahPerHour: number | null;
}

/**
 * Battery used per hour over the newest stretch on battery power since `sinceMs`: a charge in between restarts it,
 * since a level that went up says nothing about tracking. Needs two readings at least [MIN_RATE_MS] apart.
 */
export function batteryDrain(
  rows: BatteryRow[],
  sinceMs: number,
): BatteryDrain {
  const ordered = rows
    .filter((r) => r.atMs >= sinceMs)
    .sort((a, b) => a.atMs - b.atMs);
  const newest = ordered.at(-1);
  const none = {
    fromMs: null,
    toMs: null,
    pctUsed: null,
    pctPerHour: null,
    uahUsed: null,
    uahPerHour: null,
  };
  if (!newest) return { chargingNow: false, chargedInBetween: false, ...none };
  if (newest.charging)
    return { chargingNow: true, chargedInBetween: false, ...none };
  const lastCharging = ordered.findLastIndex((r) => r.charging);
  const stretch = ordered.slice(lastCharging + 1);
  const first = stretch[0];
  const chargedInBetween = lastCharging >= 0;
  const spanMs = newest.atMs - first.atMs;
  if (spanMs < MIN_RATE_MS)
    return {
      chargingNow: false,
      chargedInBetween,
      ...none,
      fromMs: first.atMs,
      toMs: newest.atMs,
    };
  const hours = spanMs / HOUR_MS;
  const pctUsed = first.levelPct - newest.levelPct;
  const uahUsed =
    first.chargeUah != null && newest.chargeUah != null
      ? first.chargeUah - newest.chargeUah
      : null;
  return {
    chargingNow: false,
    chargedInBetween,
    fromMs: first.atMs,
    toMs: newest.atMs,
    pctUsed,
    pctPerHour: pctUsed / hours,
    uahUsed,
    uahPerHour: uahUsed == null ? null : uahUsed / hours,
  };
}

export interface RunRates {
  elapsedMs: number;
  keptPerHour: number | null;
  requestedPerHour: number | null;
  passivePerHour: number | null;
}

/** Points kept and fixes asked for per hour since the counters began; none over less than [MIN_RATE_MS]. */
export function runRates(
  counters: Record<string, number>,
  sinceMs: number,
  nowMs: number,
): RunRates {
  const elapsedMs = Math.max(0, nowMs - sinceMs);
  const perHour = (n: number) =>
    elapsedMs < MIN_RATE_MS ? null : n / (elapsedMs / HOUR_MS);
  return {
    elapsedMs,
    keptPerHour: perHour(sumCounters(counters, 'kept.')),
    requestedPerHour: perHour(counters['samples.requested'] ?? 0),
    passivePerHour: perHour(counters['samples.passive'] ?? 0),
  };
}

const EARTH_RADIUS_M = 6_371_000;

const metresBetween = (a: PointRow, b: PointRow) => {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Points worse than this are left out of a trip's distance: a 1 km circle zigzags a path. */
export const DISTANCE_MAX_ACCURACY_M = 100;

/** The path through the kept points between two times, in metres; null with fewer than two usable points. */
export function pathDistanceM(
  points: PointRow[],
  fromMs: number,
  toMs: number,
): number | null {
  const path = points
    .filter(
      (p) =>
        p.atMs >= fromMs &&
        p.atMs <= toMs &&
        p.accuracyM <= DISTANCE_MAX_ACCURACY_M,
    )
    .sort((a, b) => a.atMs - b.atMs);
  if (path.length < 2) return null;
  return path
    .slice(1)
    .reduce((total, p, i) => total + metresBetween(path[i], p), 0);
}

export interface TripDiff {
  durationMs: number;
  distanceM: number | null;
  /** The counters were cleared during the trip: their differences can't be told, so they are null. */
  clearedDuring: boolean;
  pointsKept: number | null;
  requested: number | null;
  passive: number | null;
  highAccuracyMin: number | null;
  balancedMin: number | null;
  batteryPct: number | null;
  batteryUah: number | null;
  /** On a charger at the start or the end, or the level went up: the battery figures don't measure the trip. */
  chargedDuring: boolean;
}

/** What changed between a trip's start and end; `distanceM` is the one kept at End trip. */
export function tripDiff(
  start: TripMark,
  end: TripMark,
  distanceM: number | null,
): TripDiff {
  const clearedDuring = start.countersSinceMs !== end.countersSinceMs;
  const diff = (read: (c: Record<string, number>) => number) =>
    clearedDuring ? null : read(end.counters) - read(start.counters);
  const minutes = (name: string) => {
    const ms = diff((c) => c[name] ?? 0);
    return ms == null ? null : ms / 60_000;
  };
  const b0 = start.battery;
  const b1 = end.battery;
  const chargedDuring = !!(
    b0?.charging ||
    b1?.charging ||
    (b0 && b1 && b1.levelPct > b0.levelPct)
  );
  return {
    durationMs: end.atMs - start.atMs,
    distanceM,
    clearedDuring,
    pointsKept: diff((c) => sumCounters(c, 'kept.')),
    requested: diff((c) => c['samples.requested'] ?? 0),
    passive: diff((c) => c['samples.passive'] ?? 0),
    highAccuracyMin: minutes('profileMs.high_accuracy'),
    balancedMin: minutes('profileMs.balanced'),
    batteryPct: b0 && b1 ? b0.levelPct - b1.levelPct : null,
    batteryUah:
      b0?.chargeUah != null && b1?.chargeUah != null
        ? b0.chargeUah - b1.chargeUah
        : null,
    chargedDuring,
  };
}

/** "2 h 05 min", "6 min", "40 s". */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

/** Spots in the shared file are rounded to 3 decimals, about 100 m: a trip still reads, and so does where the phone sleeps. */
export const roundCoord = (x: number) => Math.round(x * 1000) / 1000;

export interface RunExportInput {
  exportedAtMs: number;
  app: { version: string | null; build: string | null; platform: string };
  status: {
    mode: string;
    profile: string;
    freshness: string;
    keptPoints: number;
    waitingPoints: number;
    counters: Record<string, number>;
    countersSinceMs: number | null;
    battery: BatteryRow | null;
    serviceRunning?: boolean;
    powerSave?: boolean;
    locationAccess?: string;
  };
  batteryLog: BatteryRow[];
  trips: Trip[];
  points: PointRow[];
}

/**
 * What the battery log's `reason` says, written into the file so whoever reads it needn't look in the code. The `gap.`
 * rows (Dec 31) follow each fresh-spot window Waybi asks for after 20 min with no spot while closed: they hold no
 * coordinates, only the time, the battery, the mode and the profile.
 */
export const BATTERY_LOG_REASONS = {
  mode: 'the mode changed (still, checking, moving)',
  profile: 'how Waybi asks the phone for location changed',
  interval: 'every few minutes while tracking',
  'gap.asked':
    'a fresh-spot window started after 20 min with no spot (Wi-Fi and cell first, then GPS)',
  'gap.turnedAway.<why>':
    'a spot came in that window and was turned away, once per reason (too old, inaccurate, out of order, a jump)',
  'gap.fix': 'that window ended with a good spot',
  'gap.nothing': 'that window ended with no good spot',
  ':saver': 'added to a gap row while power saving was on',
};

/** The file Share sends: counters, battery log, trips with their differences, and points with rounded spots. */
export function buildRunExport(input: RunExportInput) {
  const iso = (ms: number | null) =>
    ms == null ? null : new Date(ms).toISOString();
  const { status } = input;
  return {
    kind: 'waybi-tracking-run',
    version: 1,
    batteryLogReasons: BATTERY_LOG_REASONS,
    exportedAt: iso(input.exportedAtMs),
    app: input.app,
    countersSince: iso(status.countersSinceMs),
    now: {
      mode: status.mode,
      profile: status.profile,
      freshness: status.freshness,
      keptPoints: status.keptPoints,
      waitingPoints: status.waitingPoints,
      battery: status.battery,
      // Dec 24: a log of a 17-hour gap couldn't say whether the service ran, power saving was on or location allowed.
      serviceRunning: status.serviceRunning ?? null,
      powerSave: status.powerSave ?? null,
      locationAccess: status.locationAccess ?? null,
    },
    rates:
      status.countersSinceMs == null
        ? null
        : {
            ...runRates(
              status.counters,
              status.countersSinceMs,
              input.exportedAtMs,
            ),
            battery: batteryDrain(
              status.battery
                ? [status.battery, ...input.batteryLog]
                : input.batteryLog,
              status.countersSinceMs,
            ),
          },
    counters: status.counters,
    trips: input.trips.map((t) => ({
      id: t.id,
      start: t.start,
      end: t.end,
      notes: [...(t.notes ?? [])]
        .sort((a, b) => a.atMs - b.atMs)
        .map((n) => ({ at: iso(n.atMs), atMs: n.atMs, text: n.text })),
      diff: t.end ? tripDiff(t.start, t.end, t.distanceM ?? null) : null,
    })),
    batteryLog: [...input.batteryLog].sort((a, b) => a.atMs - b.atMs),
    points: [...input.points]
      .sort((a, b) => a.atMs - b.atMs)
      .map((p) => ({
        at: iso(p.atMs),
        atMs: p.atMs,
        lat: roundCoord(p.lat),
        lon: roundCoord(p.lon),
        accuracyM: Math.round(p.accuracyM),
        source: p.source ?? null,
        reason: p.reason ?? null,
        uploaded: p.uploaded ?? null,
      })),
  };
}
