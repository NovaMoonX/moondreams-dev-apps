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

/** The trip a tap picked: the picked trip where it is under the finger, else the top one (MapLibre lists the top first). */
export function tripFromTap(
  features: { properties?: Record<string, unknown> | null }[],
  picked: string | null,
): string | null {
  const ids = features.flatMap((feature) => {
    const id = feature.properties?.id;
    return typeof id === 'string' ? [id] : [];
  });
  if (ids.length === 0) return null;
  return picked !== null && ids.includes(picked) ? picked : ids[0];
}
