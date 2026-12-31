// Generated from native/waybi/src/history/dayHistory.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
// A person's day as stops and the trips between them, worked out from their kept points (`waybi/points`), the one
// copy of the rule the history screen reads (#1607; canvas board "History": "Drove 18 min · 6.2 mi", "Here now").
// Pure, with no imports, so scripts/checkDayHistory.mjs runs it on a fixed clock.
//
// How the tracking core keeps points (modules/waybi-tracking/core): START when tracking starts, a HEARTBEAT every
// 15 minutes while still, MOVING along a trip (every 25 m or minute) and STOP when a trip ends. A STOP is dated back
// to when the phone got there, which is only known 3 minutes later, so MOVING points can follow it inside the same
// 60 m circle: those belong to the stop. A STOP with no trip before it is a short walk the core noticed late.
// Nothing is kept while tracking is off, so a long silence is shown as not known, never as being somewhere.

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
  /** When they left, or null while they are there now ("Here now"). */
  toMs: number | null;
};

export type Trip = {
  kind: 'trip';
  fromMs: number;
  toMs: number;
  distanceM: number;
  /** Still going: on the move now, with a point in the last few minutes. */
  ongoing: boolean;
  /**
   * The way they went, from where they left to where they got, thinned to at most ROUTE_MAX_POINTS (routeOf). A
   * viewer's copy keeps it only for times they could see the person at Live or On the map (historyShare.ts).
   */
  route?: RoutePoint[];
};

/** One point of a trip's route: where, and when, so the map can show the time along it. */
export type RoutePoint = { lat: number; lon: number; atMs: number };

/** Time with no points (tracking off, the phone off or out of signal): where they were isn't known. */
export type Unknown = { kind: 'unknown'; fromMs: number; toMs: number };

export type DayEntry = Stop | Trip | Unknown;

/** A stop shorter than this, between two trips, is a pause (a light, a queue) and joins the trips into one. */
export const MIN_STOP_MS = 3 * 60 * 1000;
/** Points within this of a stop are still that stop (the core's stop circle). */
export const STOP_RADIUS_M = 60;
/** A still point this far from the stop means they moved (the core's leave radius). */
export const LEAVE_RADIUS_M = 100;
/** No point for this long (two heartbeats) and the time between isn't known. */
export const GAP_MS = 30 * 60 * 1000;
/** A trip with no point for this long is no longer ongoing (the core's silence rule). */
export const MOVING_SILENCE_MS = 10 * 60 * 1000;
/** A route keeps a point only where leaving it out would move the line more than this (about a street's width). */
export const ROUTE_TOLERANCE_M = 15;
/** The most points one trip's route keeps, so a long drive stays small to store, download and draw. */
export const ROUTE_MAX_POINTS = 150;

const EARTH_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance between two points in metres (haversine). */
export function distanceM(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// While walking the points: the entry being built, with its last point, and the finished ones.
export type Open =
  | { kind: 'stop'; place: KeptPoint; fromMs: number; last: KeptPoint }
  | {
      kind: 'trip';
      fromMs: number;
      distanceM: number;
      last: KeptPoint;
      /** The trip's points so far, thinned as it grows (keptPath), so the kept walk stays small to read back. */
      path: RoutePoint[];
    };
export type Walk = { done: DayEntry[]; open: Open | null };

const openFor = (p: KeptPoint): Open =>
  p.reason === 'MOVING'
    ? { kind: 'trip', fromMs: p.atMs, distanceM: 0, last: p, path: [at(p)] }
    : { kind: 'stop', place: p, fromMs: p.atMs, last: p };

const close = (open: Open, toMs: number): DayEntry =>
  open.kind === 'stop'
    ? {
        kind: 'stop',
        lat: open.place.lat,
        lon: open.place.lon,
        fromMs: open.fromMs,
        toMs,
      }
    : {
        kind: 'trip',
        fromMs: open.fromMs,
        toMs,
        distanceM: open.distanceM,
        ongoing: false,
        route: routeOf(open.path),
      };

function step(walk: Walk, p: KeptPoint): Walk {
  const { done, open } = walk;
  if (open === null) return { done, open: openFor(p) };
  // A long silence: what happened between isn't known.
  if (p.atMs - open.last.atMs > GAP_MS) {
    done.push(close(open, open.last.atMs), {
      kind: 'unknown',
      fromMs: open.last.atMs,
      toMs: p.atMs,
    });
    return { done, open: openFor(p) };
  }
  if (open.kind === 'trip') {
    const distance = open.distanceM + distanceM(open.last, p);
    const path = keptPath([...(open.path ?? []), at(p)]);
    if (p.reason === 'MOVING')
      return { done, open: { ...open, distanceM: distance, last: p, path } };
    // A STOP ends the trip where they got there; any other still point means the trip ended unrecorded there.
    done.push(close({ ...open, distanceM: distance, path }, p.atMs));
    return { done, open: { kind: 'stop', place: p, fromMs: p.atMs, last: p } };
  }
  const away = distanceM(open.place, p);
  if (p.reason === 'MOVING') {
    if (away <= STOP_RADIUS_M) return { done, open: { ...open, last: p } };
    done.push(close(open, p.atMs));
    return {
      done,
      // The route starts where they left from.
      open: {
        kind: 'trip',
        fromMs: p.atMs,
        distanceM: away,
        last: p,
        path: [{ ...at(open.place), atMs: open.last.atMs }, at(p)],
      },
    };
  }
  // A STOP or a fresh START somewhere else: they moved without a recorded trip (a short walk, tracking restarted).
  const movedElsewhere =
    (p.reason === 'STOP' || p.reason === 'START' || away > LEAVE_RADIUS_M) &&
    away > STOP_RADIUS_M;
  if (movedElsewhere) {
    done.push(close(open, p.atMs));
    return { done, open: { kind: 'stop', place: p, fromMs: p.atMs, last: p } };
  }
  return { done, open: { ...open, last: p } };
}

// A short stop between two trips (a red light, a drive-through) is part of one trip, so the day reads as it felt.
const joinShortStops = (entries: DayEntry[]): DayEntry[] =>
  entries.reduce<DayEntry[]>((out, entry) => {
    const prev = out[out.length - 1];
    const prevPrev = out[out.length - 2];
    if (
      entry.kind !== 'trip' ||
      prev?.kind !== 'stop' ||
      prev.toMs === null ||
      prev.toMs - prev.fromMs >= MIN_STOP_MS ||
      prevPrev?.kind !== 'trip'
    )
      return [...out, entry];
    const joined: Trip = {
      kind: 'trip',
      fromMs: prevPrev.fromMs,
      toMs: entry.toMs,
      distanceM: prevPrev.distanceM + entry.distanceM,
      ongoing: entry.ongoing,
      route: routeOf([...(prevPrev.route ?? []), ...(entry.route ?? [])]),
    };
    return [...out.slice(0, -2), joined];
  }, []);

/**
 * The points a day is read from: its own, after the one just before midnight, which says where the day began if it is
 * recent (a heartbeat before midnight); an older one is ignored.
 */
export function pointsOfDay(
  allPoints: KeptPoint[],
  dayStartMs: number,
  dayEndMs: number,
): KeptPoint[] {
  const sorted = [...allPoints].sort((a, b) => a.atMs - b.atMs);
  const before = sorted.filter((p) => p.atMs < dayStartMs).slice(-1);
  const recentBefore = before
    .filter((p) => dayStartMs - p.atMs <= GAP_MS)
    .map((p): KeptPoint => ({ ...p, atMs: dayStartMs }));
  return [
    ...recentBefore,
    ...sorted.filter((p) => p.atMs >= dayStartMs && p.atMs < dayEndMs),
  ];
}

/**
 * Carries a walk on over the next points, oldest first, leaving `from` as it was. Walking a day in parts gives the
 * same walk as walking it at once, which is what lets the server keep one and read only the points after it.
 */
export function walkOn(from: Walk | null, points: KeptPoint[]): Walk {
  const { done, open } = points.reduce<Walk>(step, {
    done: [...(from?.done ?? [])],
    open: from?.open ?? null,
  });
  return { done: joinShortStops(done), open };
}

/**
 * The walked day as of `nowMs`. Today's last stop is "Here now" only while its points are recent, and a trip is ongoing
 * only while points keep coming.
 */
export function finishDay(
  { done, open }: Walk,
  dayEndMs: number,
  nowMs: number,
): DayEntry[] {
  if (open === null) return [];
  const end = Math.min(nowMs, dayEndMs);
  const isToday = nowMs < dayEndMs;
  const silentMs = end - open.last.atMs;
  const recent =
    open.kind === 'trip' ? silentMs < MOVING_SILENCE_MS : silentMs <= GAP_MS;
  const last: DayEntry[] =
    recent && isToday
      ? [
          open.kind === 'trip'
            ? { ...(close(open, open.last.atMs) as Trip), ongoing: true }
            : { ...(close(open, 0) as Stop), toMs: null },
        ]
      : recent
        ? [close(open, end)]
        : [
            close(open, open.last.atMs),
            { kind: 'unknown', fromMs: open.last.atMs, toMs: end },
          ];
  return joinShortStops([...done, ...last]);
}

/**
 * The day's stops, trips and unknown stretches from `dayStartMs` to `dayEndMs` (the person's own midnights), oldest
 * first, as of `nowMs`. The caller passes the day's points and the one point before the day.
 */
export function readDay(
  allPoints: KeptPoint[],
  dayStartMs: number,
  dayEndMs: number,
  nowMs: number,
): DayEntry[] {
  return finishDay(
    walkOn(null, pointsOfDay(allPoints, dayStartMs, dayEndMs)),
    dayEndMs,
    nowMs,
  );
}

const at = (p: { lat: number; lon: number; atMs: number }): RoutePoint => ({
  lat: p.lat,
  lon: p.lon,
  atMs: p.atMs,
});

// How far `p` is from the line a to b, in metres, on a flat map around a (fine at a trip's scale).
function offLineM(
  p: { lat: number; lon: number },
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const k = Math.cos(rad(a.lat));
  const x = (q: { lon: number }) => rad(q.lon - a.lon) * k * EARTH_M;
  const y = (q: { lat: number }) => rad(q.lat - a.lat) * EARTH_M;
  const [bx, by, px, py] = [x(b), y(b), x(p), y(p)];
  const len2 = bx * bx + by * by;
  const t =
    len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return Math.hypot(px - t * bx, py - t * by);
}

// Douglas-Peucker: keeps the first and last points, and any point the line would miss by more than `toleranceM`.
function thin<T extends { lat: number; lon: number }>(
  points: T[],
  toleranceM: number,
): T[] {
  if (points.length <= 2) return points;
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const spans: [number, number][] = [[0, points.length - 1]];
  while (spans.length > 0) {
    const [from, to] = spans.pop()!;
    let far = -1;
    let farM = toleranceM;
    for (let i = from + 1; i < to; i++) {
      const m = offLineM(points[i], points[from], points[to]);
      if (m > farM) [far, farM] = [i, m];
    }
    if (far !== -1) {
      keep[far] = true;
      spans.push([from, far], [far, to]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * A trip's route from its points: lines thinned to a street's width, then more if it's still over ROUTE_MAX_POINTS,
 * with places to 5 decimals (about a metre).
 */
export function routeOf(points: RoutePoint[]): RoutePoint[] {
  let tolerance = ROUTE_TOLERANCE_M;
  let route = thin(points, tolerance);
  while (route.length > ROUTE_MAX_POINTS) {
    tolerance *= 2;
    route = thin(points, tolerance);
  }
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return route.map((q) => ({
    lat: round(q.lat),
    lon: round(q.lon),
    atMs: q.atMs,
  }));
}

/**
 * The path an ongoing trip keeps in the walk: once it reaches twice ROUTE_MAX_POINTS it is thinned to a route, so the
 * walk read back on each upload stays a few kilobytes even on a long drive (#2042 cut those reads).
 */
export function keptPath(path: RoutePoint[]): RoutePoint[] {
  return path.length >= 2 * ROUTE_MAX_POINTS ? routeOf(path) : path;
}

/**
 * A trip's line: minutes (at least 1), miles to one decimal, and whether it reads as a walk or a drive from its average
 * speed (kept points carry no activity), so a walk is never "Drove".
 */
export function tripSummary(trip: Trip): {
  minutes: number;
  miles: number;
  mode: 'walked' | 'drove';
} {
  const ms = Math.max(1, trip.toMs - trip.fromMs);
  return {
    minutes: Math.max(1, Math.round(ms / 60_000)),
    miles: Math.round((trip.distanceM / 1609.344) * 10) / 10,
    mode: trip.distanceM / (ms / 1000) < 2.5 ? 'walked' : 'drove',
  };
}
