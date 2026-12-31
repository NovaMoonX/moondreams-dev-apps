// The day on one map (History, Nova's Dec 23 ask): each trip's route as its own coloured line, the stops as dots,
// and one trip picked at a time, drawn on top with the others faded, so routes that overlap stay readable. Pure, with
// no imports beyond types, so scripts/checkDayMap.mjs runs it on Node.
import type { DayEntry } from './dayHistory';

/** How many route colours there are; trips take them in order and start again after the last. */
export const ROUTE_COLORS = 4;

export type TripLine = {
  /** The trip's place in the day, as text: the map's features carry it back on a tap. */
  id: string;
  fromMs: number;
  toMs: number;
  distanceM: number;
  ongoing: boolean;
  /** [lon, lat] pairs, as the map takes them. */
  coords: [number, number][];
  color: number;
};

export type StopDot = {
  lat: number;
  lon: number;
  fromMs: number;
  toMs: number | null;
};

/** The day's trips that have a route to draw (two points or more), each with its colour. */
export function tripLines(entries: DayEntry[]): TripLine[] {
  const out: TripLine[] = [];
  entries.forEach((entry, index) => {
    if (entry.kind !== 'trip' || (entry.route?.length ?? 0) < 2) return;
    out.push({
      id: String(index),
      fromMs: entry.fromMs,
      toMs: entry.toMs,
      distanceM: entry.distanceM,
      ongoing: entry.ongoing,
      coords: (entry.route ?? []).map((q) => [q.lon, q.lat]),
      color: out.length % ROUTE_COLORS,
    });
  });
  return out;
}

export const stopDots = (entries: DayEntry[]): StopDot[] =>
  entries.flatMap((entry) =>
    entry.kind === 'stop'
      ? [
          {
            lat: entry.lat,
            lon: entry.lon,
            fromMs: entry.fromMs,
            toMs: entry.toMs,
          },
        ]
      : [],
  );

/** The box around every route and stop, [west, south, east, north], or null for a day with nothing to draw. */
export function dayBox(
  lines: TripLine[],
  stops: StopDot[],
): [number, number, number, number] | null {
  const points: [number, number][] = [
    ...lines.flatMap((line) => line.coords),
    ...stops.map((s): [number, number] => [s.lon, s.lat]),
  ];
  if (points.length === 0) return null;
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];
}

/** The box around one trip's route. */
export const tripBox = (line: TripLine) => dayBox([line], []);

/**
 * The routes as map features. With a trip picked, it is drawn last and full, and the others fade, so where two
 * routes run along the same road the picked one is the one you see; with none picked, all are drawn the same.
 */
export function routeFeatures(
  lines: TripLine[],
  picked: string | null,
): GeoJSON.FeatureCollection {
  const ordered = [
    ...lines.filter((line) => line.id !== picked),
    ...lines.filter((line) => line.id === picked),
  ];
  return {
    type: 'FeatureCollection',
    features: ordered.map((line) => ({
      type: 'Feature',
      properties: {
        id: line.id,
        color: line.color,
        state:
          picked === null ? 'all' : line.id === picked ? 'picked' : 'faded',
      },
      geometry: { type: 'LineString', coordinates: line.coords },
    })),
  };
}

/** How far a tap may land from a route and still pick it, in screen points: about a fingertip. */
export const TAP_REACH_PT = 22;

/** Metres one screen point covers at `zoom` and `lat`, as the map draws it (Web Mercator, 512-point tiles). */
export const metresPerPoint = (zoom: number, lat: number) =>
  (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

/** Metres from `at` to the nearest point of a route, flat near the tap, which is plenty within a fingertip. */
function metresToLine(
  at: [number, number],
  coords: [number, number][],
): number {
  const k = Math.cos((at[1] * Math.PI) / 180);
  const toXY = ([lon, lat]: [number, number]) => [
    (lon - at[0]) * k * 111_320,
    (lat - at[1]) * 111_320,
  ];
  const points = coords.map(toXY);
  if (points.length === 0) return Infinity;
  if (points.length === 1) return Math.hypot(points[0][0], points[0][1]);
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/**
 * The trip a tap on the map picks, worked out from the routes Waybi drew, never by asking the map (#1959): the route
 * nearest the tap within `reachM`. Where routes overlap, the nearest comes first and a second tap there picks the next,
 * round again after the last. A tap near no route answers null (show every trip again).
 */
export function tripNearTap(
  lines: TripLine[],
  at: [number, number],
  reachM: number,
  picked: string | null,
): string | null {
  const near = lines
    .map((line) => ({ id: line.id, metres: metresToLine(at, line.coords) }))
    .filter((line) => line.metres <= reachM)
    .sort((a, b) => a.metres - b.metres || Number(a.id) - Number(b.id));
  if (near.length === 0) return null;
  const index = near.findIndex((line) => line.id === picked);
  return index === -1 ? near[0].id : near[(index + 1) % near.length].id;
}
