// A person's day as stops and the trips between them, worked out from their kept points (`waybi/points`), the one
// copy of the rule the history screen reads (#1607; canvas board "History": "Drove 18 min · 6.2 mi", "Here now").
// Pure, with no imports, so scripts/checkDayHistory.mjs runs it on a fixed clock.
//
// The tracking core keeps a point when tracking starts, every 15 minutes while still (a heartbeat), along a trip
// (MOVING, every 25 m or minute) and when a trip ends (STOP, dated to when the phone got there). So a trip is a run
// of MOVING points, and a stop is where the phone was between trips.

export type PointReason = 'START' | 'HEARTBEAT' | 'MOVING' | 'STOP' | 'DEMAND';

export type KeptPoint = {
  atMs: number;
  lat: number;
  lon: number;
  reason: PointReason;
};

export type Stop = {
  kind: 'stop';
  lat: number;
  lon: number;
  fromMs: number;
  /** When they left, or null while they are still there ("Here now"). */
  toMs: number | null;
};

export type Trip = {
  kind: 'trip';
  fromMs: number;
  toMs: number;
  distanceM: number;
  /** Still going: the last point was on the move and nothing has ended the trip yet. */
  ongoing: boolean;
};

export type DayEntry = Stop | Trip;

/** A stop shorter than this, between two trips, is a pause (a light, a queue) and joins the trips into one. */
export const MIN_STOP_MS = 3 * 60 * 1000;

const EARTH_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance between two points in metres (haversine). */
export function distanceM(a: KeptPoint, b: KeptPoint): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Run = { moving: boolean; points: KeptPoint[] };

// Consecutive points split into runs on the move and runs in one place.
const toRuns = (points: KeptPoint[]): Run[] =>
  points.reduce<Run[]>((runs, point) => {
    const moving = point.reason === 'MOVING';
    const last = runs[runs.length - 1];
    return last && last.moving === moving
      ? [...runs.slice(0, -1), { moving, points: [...last.points, point] }]
      : [...runs, { moving, points: [point] }];
  }, []);

const pathM = (points: KeptPoint[]) =>
  points
    .slice(1)
    .reduce((sum, point, i) => sum + distanceM(points[i], point), 0);

/**
 * The day's stops and trips from `dayStartMs` to `dayEndMs` (the person's own midnights), oldest first, for a day
 * that ends at `nowMs` or earlier. A trip runs from the stop it left to the STOP point that ended it; a short stop
 * between two trips joins them; a trip still on the move at `nowMs` is ongoing, and the last stop of today is
 * "Here now". Points outside the day are ignored, except the last one before it, which says where the day began.
 */
export function readDay(
  allPoints: KeptPoint[],
  dayStartMs: number,
  dayEndMs: number,
  nowMs: number,
): DayEntry[] {
  const sorted = [...allPoints].sort((a, b) => a.atMs - b.atMs);
  const before = sorted.filter((p) => p.atMs < dayStartMs).slice(-1);
  const inDay = sorted.filter((p) => p.atMs >= dayStartMs && p.atMs < dayEndMs);
  // Where they were at midnight, moved to the day's start so the day opens there.
  const atStart = before.map((p): KeptPoint => ({ ...p, atMs: dayStartMs }));
  const points = [...atStart, ...inDay];
  if (points.length === 0) return [];
  const end = Math.min(nowMs, dayEndMs);
  const isToday = nowMs < dayEndMs;

  const entries = toRuns(points).flatMap((run, i, runs): DayEntry[] => {
    const next = runs[i + 1];
    if (run.moving) {
      const stop = next?.points[0];
      const path = stop ? [...run.points, stop] : run.points;
      const prevStill = runs[i - 1]?.points.at(-1);
      return [
        {
          kind: 'trip',
          fromMs: run.points[0].atMs,
          toMs: stop ? stop.atMs : run.points[run.points.length - 1].atMs,
          distanceM: pathM(prevStill ? [prevStill, ...path] : path),
          ongoing: !stop && isToday,
        },
      ];
    }
    const at = run.points.find((p) => p.reason === 'STOP') ?? run.points[0];
    const leftAt = next?.points[0].atMs ?? null;
    return [
      {
        kind: 'stop',
        lat: at.lat,
        lon: at.lon,
        fromMs: (at.reason === 'STOP' ? at : run.points[0]).atMs,
        toMs: leftAt ?? (isToday ? null : end),
      },
    ];
  });
  return joinShortStops(entries);
}

// A short stop between two trips (a red light, a drive-through) is part of one trip, so the day reads as it felt.
function joinShortStops(entries: DayEntry[]): DayEntry[] {
  return entries.reduce<DayEntry[]>((out, entry) => {
    const prev = out[out.length - 1];
    const prevPrev = out[out.length - 2];
    const isShortStopBetweenTrips =
      entry.kind === 'trip' &&
      prev?.kind === 'stop' &&
      prev.toMs !== null &&
      prev.toMs - prev.fromMs < MIN_STOP_MS &&
      prevPrev?.kind === 'trip';
    if (!isShortStopBetweenTrips) return [...out, entry];
    const first = prevPrev as Trip;
    const joined: Trip = {
      kind: 'trip',
      fromMs: first.fromMs,
      toMs: entry.toMs,
      distanceM: first.distanceM + entry.distanceM,
      ongoing: entry.ongoing,
    };
    return [...out.slice(0, -2), joined];
  }, []);
}

/** "Drove 18 min · 6.2 mi" style parts: how long, in minutes (at least 1), and how far, in miles to one decimal. */
export function tripSummary(trip: Trip): { minutes: number; miles: number } {
  return {
    minutes: Math.max(1, Math.round((trip.toMs - trip.fromMs) / 60_000)),
    miles: Math.round((trip.distanceM / 1609.344) * 10) / 10,
  };
}
