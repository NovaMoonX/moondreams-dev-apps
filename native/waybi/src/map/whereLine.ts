// The line under a person's name on the map's list: where they are, in words (#1791; owner's picks Dec 23, 4:29 PM).
// The first that applies: at one of the circle's places ("At Home"), moving along a road ("On I-35, Round Rock · 62 mph", speed after the town, on
// Live only), or near a street or a named spot ("Near 2nd Street", "At Zilker Park"), worded from where the viewer is:
// "Near you" up close, the town only when it isn't the viewer's, and "· 3.2 mi away" only past 1 mile and not at a
// place. Names come from the map data around the spot at one fixed zoom, so they depend only on the spot
// (`namesFromTiles` below, src/map/useWhereNames.ts).
// Pure, with type imports only, so scripts/checkWhereLine.mjs runs it with Node.

import type { Freshness } from '../data/freshness';

/** A spot less sure than this (meters) is rough: "Around Elm Street", never "At" a shop it may not be at. */
export const ROUGH_M = 100;
/** About 0.2 miles: closer than this reads "Near you". */
export const NEAR_YOU_M = 322;
/** "· 3.2 mi away" shows only past 1 mile (owner's pick). */
export const SHOW_DISTANCE_M = 1609.344;
/** Faster than a brisk walk (about 5 mph) counts as moving, even when the Live record doesn't say so. */
export const WALKING_MPS = 2.2;
/** A road this close to the spot is the one they're on or near. */
export const ROAD_NEAR_M = 60;
/** A shop or landmark this close to the spot is where they are. */
export const SPOT_NEAR_M = 40;
/** A town label this far away is too far to name the town they're in. */
export const TOWN_NEAR_M = 20000;

export type LatLon = { lat: number; lon: number };

/** What the map or the server could name at a spot; null where nothing was found. */
export type WhereNames = {
  road: string | null;
  spot: string | null;
  town: string | null;
  /** The neighborhood or district it's in, for "Near Park Slope" when no street is close (#1801's order). */
  area?: string | null;
};

/** A place the circle can see, as `CirclePlace` in src/places/placeModel.ts holds it. */
export type WherePlace = { name: string; lat: number; lng: number; radiusM: number };

/** How much of a person the viewer may see on this line, from their level (`memberShows`). */
export type WhereAccess = 'street' | 'places' | 'none';

export type WhereInput = {
  access: WhereAccess;
  /** Their spot, for `street` access. */
  spot: LatLon | null;
  freshness: Freshness;
  /** The Live record says they're moving. */
  moving: boolean | null;
  /** Meters a second from the Live record; shown only while **Live** shows. */
  speedMps: number | null;
  /**
   * How far off their spot may be, in meters. Past 100 m it is a rough spot (the first after their phone was quiet
   * for a while, #1853) and the line says **Around** rather than At or Near.
   */
  accuracyM?: number | null;
  /** Names at their spot, or null while the lookup is on its way. */
  names: WhereNames | null;
  /** The places of the circle on show. Optional, so a screen without them still words the rest. */
  places?: readonly WherePlace[];
  /**
   * For Arrive & leave viewers: the shared place they're at now, once the app can read that (it can't yet on main;
   * the visits work in #1707 holds it). Ignored for `street` access, which matches `places` against the spot.
   */
  atPlaceName?: string | null;
  viewer: { spot: LatLon | null; town: string | null };
  /** What to say while the names are on their way, such as Live's "Staying put"; otherwise the plain line (how far, or "Their spot is on the map"). */
  waiting?: string | null;
  units: 'imperial' | 'metric';
  /** "3.2 mi" for meters, as src/lib/units.ts words it. */
  distance: (meters: number) => string | null;
};

const EARTH_M = 6371000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Meters between two spots. */
export function metersBetween(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The square a spot's names are kept under. */

/** "I 35" as people say it, "I-35"; a list of refs ("US 290;TX 71") gives its first. */
export function roadRef(ref: string): string {
  const first = ref.split(';')[0].trim();
  // A bare number ("20", "101A") reads as "Near 20", so it says what it is: "Route 20" (seen on CI's Fold, Dec 27).
  if (/^\d+[A-Z]?$/.test(first)) return `Route ${first}`;
  return first.replace(/^I\s+(\d)/, 'I-$1');
}

/** The place the spot is in, the nearest one when two overlap. */
export function placeAt<T extends WherePlace>(spot: LatLon, places: readonly T[]): T | null {
  let best: { place: T; meters: number } | null = null;
  for (const place of places) {
    const meters = metersBetween(spot, { lat: place.lat, lon: place.lng });
    if (meters <= place.radiusM && (best === null || meters < best.meters)) best = { place, meters };
  }
  return best?.place ?? null;
}

/** Whether to word them as moving: only while the spot is new, so an old spot never reads as "On I-35". */
export function isMoving({ freshness, moving, speedMps }: Pick<WhereInput, 'freshness' | 'moving' | 'speedMps'>) {
  if (freshness !== 'live' && freshness !== 'recent') return false;
  return moving === true || (speedMps !== null && speedMps > WALKING_MPS);
}

/** "62 mph" or "100 km/h". */
export function formatSpeed(mps: number, units: 'imperial' | 'metric'): string {
  return units === 'metric' ? `${Math.round(mps * 3.6)} km/h` : `${Math.round(mps * 2.236936)} mph`;
}

/**
 * The line, or null when this viewer sees nothing here beyond what the row already says (Hidden, or Arrive & leave
 * away from a shared place): the row then keeps its own line.
 */
export function whereLine(input: WhereInput): string | null {
  const { access, spot, names, viewer, units } = input;
  if (access === 'none') return null;
  if (access === 'places') return input.atPlaceName ? `At ${input.atPlaceName}` : null;
  if (spot === null) return null;

  // Past RECENT_MS the spot is only where their phone last was (src/data/freshness.ts).
  const lastSeen = input.freshness === 'lastKnown' || input.freshness === 'gettingOld';
  const rough = (input.accuracyM ?? 0) > ROUGH_M;
  const around = (words: string) => (rough ? words.replace(/^(At|Near|In) /, 'Around ') : words);
  const lead = (words: string) =>
    lastSeen ? `Last seen ${around(words)[0].toLowerCase()}${around(words).slice(1)}` : around(words);

  const place = placeAt(spot, input.places ?? []);
  if (place) return lead(`At ${place.name}`);

  const away = viewer.spot ? metersBetween(viewer.spot, spot) : null;
  const town = names?.town ?? null;
  const townPart = town && town !== viewer.town ? `, ${town}` : '';
  const awayText = away !== null && away > SHOW_DISTANCE_M ? input.distance(away) : null;
  const awayPart = awayText ? ` · ${awayText} away` : '';

  if (isMoving(input)) {
    const speed = input.freshness === 'live' && input.speedMps !== null ? ` · ${formatSpeed(input.speedMps, units)}` : '';
    // A rough spot can be a street away, so it names no road (Dec 29, with the page's own exactness line gone).
    const road = rough ? null : (names?.road ?? null);
    return `${road ? `On ${road}` : 'On the move'}${townPart}${speed}${awayPart}`;
  }

  if (away !== null && away <= NEAR_YOU_M) return lead('Near you');
  // Names not here yet (no signal, or the map data still on its way): say only what's true either way, since the pin
  // already shows where they are. With no signal this can stay for a long time, so it never says it's still looking.
  if (names === null && input.waiting) return input.waiting;
  if (names?.spot) return lead(`At ${names.spot}${townPart}${awayPart}`);
  if (names?.road) return lead(`Near ${names.road}${townPart}${awayPart}`);
  if (names?.area) return lead(`Near ${names.area}${townPart}${awayPart}`);
  if (town) return lead(`In ${town}${awayPart}`);
  const plainAway = away !== null ? input.distance(away) : null;
  return plainAway ? lead(`${plainAway} away`) : 'Their spot is on the map';
}

// Reading the map's own features (MapLibre's queryRenderedFeatures, as GeoJSON) into names.

type Position = number[];
/** The parts of a GeoJSON feature this reads. */
export type MapFeature = {
  properties?: Record<string, unknown> | null;
  geometry?: { type: string; coordinates?: unknown } | null;
};

const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** Meters from a spot to a line segment, on a flat map around the spot (fine at street scale). */
function toSegmentM(spot: LatLon, a: Position, b: Position): number {
  const kx = Math.cos(rad(spot.lat)) * ((EARTH_M * Math.PI) / 180);
  const ky = (EARTH_M * Math.PI) / 180;
  const ax = (a[0] - spot.lon) * kx;
  const ay = (a[1] - spot.lat) * ky;
  const bx = (b[0] - spot.lon) * kx;
  const by = (b[1] - spot.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

const isPosition = (value: unknown): value is Position =>
  Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number';
const lines = (geometry: MapFeature['geometry']): Position[][] => {
  const coordinates = geometry?.coordinates;
  if (!Array.isArray(coordinates)) return [];
  if (geometry?.type === 'LineString') return [coordinates.filter(isPosition)];
  if (geometry?.type === 'MultiLineString' || geometry?.type === 'Polygon')
    return coordinates.map((line) => (Array.isArray(line) ? line.filter(isPosition) : []));
  if (geometry?.type === 'MultiPolygon')
    return coordinates.flatMap((poly) =>
      Array.isArray(poly) ? poly.map((line) => (Array.isArray(line) ? line.filter(isPosition) : [])) : [],
    );
  return [];
};
const pointOf = (geometry: MapFeature['geometry']): LatLon | null => {
  const coordinates = geometry?.coordinates;
  return geometry?.type === 'Point' && isPosition(coordinates) ? { lat: coordinates[1], lon: coordinates[0] } : null;
};

/** Meters from a spot to a feature's line or outline. */
function toLineM(spot: LatLon, geometry: MapFeature['geometry']): number {
  let best = Infinity;
  for (const line of lines(geometry)) {
    for (let i = 1; i < line.length; i += 1) best = Math.min(best, toSegmentM(spot, line[i - 1], line[i]));
    if (line.length === 1) best = Math.min(best, toSegmentM(spot, line[0], line[0]));
  }
  return best;
}

/** Whether a spot is inside a polygon's outer ring (ray casting). */
function inside(spot: LatLon, geometry: MapFeature['geometry']): boolean {
  const coordinates = geometry?.coordinates;
  if (!Array.isArray(coordinates)) return false;
  const polygons = geometry?.type === 'Polygon' ? [coordinates] : geometry?.type === 'MultiPolygon' ? coordinates : [];
  return polygons.some((polygon: unknown) => {
    const ring = Array.isArray(polygon) && Array.isArray(polygon[0]) ? (polygon[0] as unknown[]).filter(isPosition) : [];
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > spot.lat !== yj > spot.lat && spot.lon < ((xj - xi) * (spot.lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  });
}

/** A road's name as people say it: a highway's number ("I-35") over its long name, else its name. */
export function roadName(properties: MapFeature['properties']): string | null {
  const name = text(properties?.name);
  const ref = text(properties?.ref);
  const highway = ['motorway', 'trunk'].includes(String(properties?.class ?? ''));
  if (ref && (highway || name === null)) return roadRef(ref);
  return name;
}

const TOWN_CLASSES = ['city', 'town', 'village', 'hamlet'];

/**
 * Names at a spot from the map's features, by kind: roads (`transportation_name`), shops and landmarks (`poi`),
 * parks (`park`) and town labels (`place`). Null for a kind with nothing close enough.
 */
export function namesFromFeatures(
  spot: LatLon,
  features: { roads: MapFeature[]; spots: MapFeature[]; parks: MapFeature[]; towns: MapFeature[] },
): WhereNames {
  const nearest = <T>(items: { value: T; meters: number }[], limit: number) =>
    items.filter((item) => item.meters <= limit).sort((a, b) => a.meters - b.meters)[0]?.value ?? null;
  const road = nearest(
    features.roads.flatMap((f) => {
      const name = roadName(f.properties);
      return name ? [{ value: name, meters: toLineM(spot, f.geometry) }] : [];
    }),
    ROAD_NEAR_M,
  );
  const poi = nearest(
    features.spots.flatMap((f) => {
      const name = text(f.properties?.name);
      const at = pointOf(f.geometry);
      return name && at ? [{ value: name, meters: metersBetween(spot, at) }] : [];
    }),
    SPOT_NEAR_M,
  );
  const park = features.parks.find((f) => text(f.properties?.name) && inside(spot, f.geometry));
  const town = nearest(
    features.towns.flatMap((f) => {
      const name = text(f.properties?.name);
      const at = pointOf(f.geometry);
      return name && at && TOWN_CLASSES.includes(String(f.properties?.class ?? ''))
        ? [{ value: name, meters: metersBetween(spot, at) }]
        : [];
    }),
    TOWN_NEAR_M,
  );
  return { road, spot: poi ?? (park ? text(park.properties?.name) : null), town };
}

// Which map tiles name a spot (src/map/useWhereNames.ts). The names depend only on the spot: they're read from the map
// data at one fixed zoom and measured in meters, never from what the viewer's map happens to draw at its zoom and size
// (#1791 read the drawn map, so one spot read "At BP" on one phone and "Near Atlantic Avenue" on another).

/** The zoom the names are read at: OpenMapTiles' last zoom, where every road, shop and park is in the data. */
export const NAME_ZOOM = 14;
/** A coarser zoom for the town, when the spot's own tiles hold no town, village or hamlet. */
export const TOWN_ZOOM = 10;
/** A spot this close to a tile's edge needs the tile next door too, or names past the line would be missed. */
export const EDGE_M = 60;
/** A neighborhood or district label this close names the area a spot is near ("Near Park Slope"). */
export const AREA_NEAR_M = 1500;

const EARTH_CIRCUMFERENCE_M = 40075016.686;
const AREA_CLASSES = ['suburb', 'neighbourhood', 'quarter'];

export type TileId = { z: number; x: number; y: number };
export const tileKey = ({ z, x, y }: TileId) => `${z}/${x}/${y}`;

/** The tile a spot is in at a zoom, and where in it (0 to 1 from the left and the top). */
export function tileAt(spot: LatLon, z: number): TileId & { fx: number; fy: number } {
  const n = 2 ** z;
  const lat = (Math.max(-85.0511, Math.min(85.0511, spot.lat)) * Math.PI) / 180;
  const tx = ((spot.lon + 180) / 360) * n;
  const ty = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
  const x = Math.min(n - 1, Math.floor(tx));
  const y = Math.min(n - 1, Math.max(0, Math.floor(ty)));
  return { z, x, y, fx: tx - x, fy: ty - y };
}

/**
 * The tiles that name a spot: its own, plus the one next door on each side it's within EDGE_M of (up to four), so a
 * spot just across a tile's edge from a road still finds it.
 */
export function tilesFor(spot: LatLon, z: number = NAME_ZOOM, edgeM: number = EDGE_M): TileId[] {
  const at = tileAt(spot, z);
  const n = 2 ** z;
  const tileM = (EARTH_CIRCUMFERENCE_M * Math.cos((spot.lat * Math.PI) / 180)) / n;
  const margin = edgeM / tileM;
  const dxs = [0, ...(at.fx < margin ? [-1] : []), ...(at.fx > 1 - margin ? [1] : [])];
  const dys = [0, ...(at.fy < margin ? [-1] : []), ...(at.fy > 1 - margin ? [1] : [])];
  const tiles: TileId[] = [];
  for (const dx of dxs)
    for (const dy of dys) {
      const y = at.y + dy;
      if (y < 0 || y >= n) continue;
      tiles.push({ z, x: (at.x + dx + n) % n, y });
    }
  return tiles;
}

/** A tile's features by layer, as GeoJSON (only the layers the names come from). */
export type TileFeatures = {
  roads: MapFeature[];
  spots: MapFeature[];
  parks: MapFeature[];
  places: MapFeature[];
  /** `landuse` and `aeroway` areas, for what kind of spot a long stay is at (src/places/suggestions.ts). */
  areas?: MapFeature[];
};

/**
 * What the tiles say about a spot, for place suggestions: the named spots near it with their kind, and the areas
 * around it with theirs. src/places/suggestions.ts decides from these; this only reads them.
 */
export function kindsAround(
  spot: LatLon,
  tiles: readonly TileFeatures[],
): {
  points: { lat: number; lng: number; layer: 'poi'; cls: string }[];
  areas: { layer: 'landuse' | 'aeroway'; cls: string; contains: (s: { lat: number; lng: number }) => boolean }[];
} {
  const points = tiles.flatMap((tile) =>
    tile.spots.flatMap((feature) => {
      const at = pointOf(feature.geometry);
      const cls = text(feature.properties?.class);
      return at && cls ? [{ lat: at.lat, lng: at.lon, layer: 'poi' as const, cls }] : [];
    }),
  );
  const areas = tiles.flatMap((tile) =>
    (tile.areas ?? []).flatMap((feature) => {
      const cls = text(feature.properties?.class);
      const layer = feature.properties?.layerName === 'aeroway' ? ('aeroway' as const) : ('landuse' as const);
      if (!cls || inside(spot, feature.geometry) === false) return [];
      return [{ layer, cls, contains: (s: { lat: number; lng: number }) => inside({ lat: s.lat, lon: s.lng }, feature.geometry) }];
    }),
  );
  return { points, areas };
}

const merge = (tiles: TileFeatures[]): TileFeatures => ({
  roads: tiles.flatMap((tile) => tile.roads),
  spots: tiles.flatMap((tile) => tile.spots),
  parks: tiles.flatMap((tile) => tile.parks),
  places: tiles.flatMap((tile) => tile.places),
});

const named = (feature: MapFeature) => {
  const name = feature.properties?.name;
  return typeof name === 'string' && name.trim() !== '' ? name.trim() : null;
};

/**
 * Names at a spot from its tiles at NAME_ZOOM (and, for the town only, its tile at TOWN_ZOOM when those hold none).
 * The same spot and the same map data always give the same names, whatever zoom or screen the viewer has.
 */
export function namesFromTiles(spot: LatLon, nameTiles: TileFeatures[], townTile: TileFeatures | null): WhereNames {
  const all = merge(nameTiles);
  const names = namesFromFeatures(spot, { roads: all.roads, spots: all.spots, parks: all.parks, towns: all.places });
  const town = names.town ?? (townTile ? namesFromFeatures(spot, { roads: [], spots: [], parks: [], towns: townTile.places }).town : null);
  const area =
    all.places
      .flatMap((feature) => {
        const name = named(feature);
        const at = pointOf(feature.geometry);
        return name && at && AREA_CLASSES.includes(String(feature.properties?.class ?? ''))
          ? [{ name, meters: metersBetween(spot, at) }]
          : [];
      })
      .filter((item) => item.meters <= AREA_NEAR_M)
      .sort((a, b) => a.meters - b.meters || a.name.localeCompare(b.name))[0]?.name ?? null;
  return { ...names, town, area };
}
