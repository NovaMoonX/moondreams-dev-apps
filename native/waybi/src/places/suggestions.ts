// Two quiet place offers, only on this phone and never a notification (owner, Dec 28, yes to the drawings):
// 1. "You've been here a while": a long stay at a spot that is none of your places asks whether to make it one.
// 2. "You're at a new place": opening the map inside a place someone in your circle made lately says so once.
// Both are worked out here from what the phone already has (its own spots, the circle's places, the map tiles it
// already reads for street names). Nothing new is saved on the server and nobody else learns anything. Pure, so
// `npm run check:waybi-place-suggestions` runs it on Node.

/**
 * Waybi asks only when it is close to sure the spot means something (owner, Dec 28: "let's make sure that the long
 * duration period is like almost a guarantee", options 8, 12 or 24 hours; "we want to keep these suggestions to be
 * high confidence so they're not annoying"). Either one stay this long in one go, or REPEAT_VISITS visits on
 * different days within REPEAT_WINDOW_MS, each at least REPEAT_VISIT_MS. Change these only on her word.
 */
export const FIRST_STAY_MS = 12 * 60 * 60 * 1000;
export const REPEAT_VISITS = 3;
export const REPEAT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const REPEAT_VISIT_MS = 60 * 60 * 1000;
/**
 * A stay goes on across a gap in the phone's spots this long (a restart, Waybi closed, an iPhone lying still that
 * sends few spots), as long as the next spot is still there. A longer gap ends the stay, since the phone may have
 * left and come back.
 */
export const MAX_STAY_GAP_MS = 4 * 60 * 60 * 1000;
/** Ask at most this often, wherever the stays are. */
export const SUGGEST_GAP_MS = 24 * 60 * 60 * 1000;
/** A circle place counts as new for this long after it was made. */
export const NEW_PLACE_MS = 7 * 24 * 60 * 60 * 1000;
/** Spots within this distance of where the stay began count as the same stay; a phone indoors wanders this much. */
export const STAY_RADIUS_M = 120;
/** A stay this close to one of your places (past its edge) is that place, not a new one. */
export const NEAR_PLACE_M = 75;
/**
 * A "Not here" covers the whole area: a grid cell of about this size and the eight around it, so stepping a few
 * feet away never brings the question back (owner, Dec 28: "We should remember it so we don't offer suggestions
 * again"). docs/conventions/product.md, "An offer the app makes".
 */
export const AREA_CELL_M = 250;

export type Spot = { lat: number; lng: number };
export type TimedSpot = Spot & { at: number };
/** A time span when the person was Hidden or on a break: no spot in it counts, and a stay can't run across it. */
export type QuietSpan = { from: number; to: number };
/** A past stop kept on this phone for REPEAT_WINDOW_MS (suggestionsStore.ts): where, which day, how long. */
export type PastStop = Spot & {
  day: string;
  stayedMs: number;
  endedAt: number;
};
export type KnownPlace = Spot & { radiusM: number };
export type CirclePlaceSeen = KnownPlace & {
  key: string;
  createdAt: number;
  createdBy: string;
};

const EARTH_M = 6371000;
const rad = (deg: number) => (deg * Math.PI) / 180;

export function metersBetween(a: Spot, b: Spot): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The grid cell a spot is in, as "row:col". Cells are AREA_CELL_M tall and about as wide at that latitude. */
export function areaCell(spot: Spot): string {
  const latStep = (AREA_CELL_M / EARTH_M) * (180 / Math.PI);
  const lngStep = latStep / Math.max(0.01, Math.cos(rad(spot.lat)));
  return `${Math.floor(spot.lat / latStep)}:${Math.floor(spot.lng / lngStep)}`;
}

/** The cell and the eight around it: what a "Not here" covers, and what a stay is checked against. */
export function areaCells(spot: Spot): string[] {
  const [row, col] = areaCell(spot).split(':').map(Number);
  const out: string[] = [];
  for (let r = -1; r <= 1; r += 1)
    for (let c = -1; c <= 1; c += 1) out.push(`${row + r}:${col + c}`);
  return out;
}

const inQuiet = (at: number, quiet: readonly QuietSpan[]) =>
  quiet.some((span) => at >= span.from && at <= span.to);
const crossesQuiet = (a: number, b: number, quiet: readonly QuietSpan[]) =>
  quiet.some((span) => span.from <= b && span.to >= a);

/**
 * The stay that is going on now: the newest spots that all sit within STAY_RADIUS_M of the newest one, with no gap
 * longer than MAX_STAY_GAP_MS and no Hidden or break time between them. null when the phone has no spot to use.
 */
export function currentStay(
  spots: readonly TimedSpot[],
  quiet: readonly QuietSpan[] = [],
): { spot: Spot; since: number; until: number } | null {
  const sorted = spots
    .filter((s) => !inQuiet(s.at, quiet))
    .sort((a, b) => a.at - b.at);
  const last = sorted.at(-1);
  if (!last) return null;
  let since = last.at;
  for (let i = sorted.length - 2; i >= 0; i -= 1) {
    const spot = sorted[i];
    if (metersBetween(spot, last) > STAY_RADIUS_M) break;
    if (
      since - spot.at > MAX_STAY_GAP_MS ||
      crossesQuiet(spot.at, since, quiet)
    )
      break;
    since = spot.at;
  }
  return { spot: { lat: last.lat, lng: last.lng }, since, until: last.at };
}

/** The local day a time falls on, as YYYY-MM-DD, so three visits mean three different days. */
export function dayOf(at: number, offsetMinutes: number): string {
  return new Date(at - offsetMinutes * 60 * 1000).toISOString().slice(0, 10);
}

/** How many different days, the current stay's included, someone stayed REPEAT_VISIT_MS or more near this spot. */
export function visitDays(
  spot: Spot,
  past: readonly PastStop[],
  now: number,
  today: string,
  stayedMs: number,
): number {
  const days = new Set(
    past
      .filter(
        (stop) =>
          now - stop.endedAt <= REPEAT_WINDOW_MS &&
          stop.stayedMs >= REPEAT_VISIT_MS &&
          metersBetween(stop, spot) <= STAY_RADIUS_M,
      )
      .map((stop) => stop.day),
  );
  if (stayedMs >= REPEAT_VISIT_MS) days.add(today);
  return days.size;
}

/** Kinds of spot where a long stay is ordinary and the question would only annoy (owner, Dec 28). */
export type SpotKind = 'skip' | 'unknown';

export type StayInput = {
  now: number;
  spots: readonly TimedSpot[];
  places: readonly KnownPlace[];
  /** Cells someone said "Not here" to, kept on this phone. */
  declinedCells: ReadonlySet<string>;
  /** When this phone last asked, or null. */
  lastAskedAt: number | null;
  /** What the map tiles say is at the spot; 'unknown' when they say nothing or haven't loaded. */
  kind: SpotKind;
  /** Hidden and break times: never part of a stay. */
  quiet: readonly QuietSpan[];
  /** Long stops this phone kept from the last REPEAT_WINDOW_MS. */
  past: readonly PastStop[];
  /** The phone's offset from UTC now, in minutes (as Date.getTimezoneOffset gives it). */
  offsetMinutes: number;
};

export type StayAnswer =
  | {
      ask: true;
      spot: Spot;
      stayedMs: number;
      why: 'long-stay' | 'repeat-visits';
    }
  | {
      ask: false;
      why:
        | 'no-spot'
        | 'too-soon'
        | 'asked-lately'
        | 'a-place'
        | 'declined'
        | 'ordinary-stop'
        | 'stale';
    };

/** Whether to show "You've been here a while", and for which spot. */
export function shouldSuggestPlace(input: StayInput): StayAnswer {
  const stay = currentStay(input.spots, input.quiet);
  if (!stay) return { ask: false, why: 'no-spot' };
  // The newest spot has to be recent, or the phone may have left long ago without a new spot.
  if (
    input.now - stay.until > MAX_STAY_GAP_MS ||
    inQuiet(input.now, input.quiet)
  )
    return { ask: false, why: 'stale' };
  const stayedMs = stay.until - stay.since;
  const long = stayedMs >= FIRST_STAY_MS;
  const repeat =
    visitDays(
      stay.spot,
      input.past,
      input.now,
      dayOf(input.now, input.offsetMinutes),
      stayedMs,
    ) >= REPEAT_VISITS;
  if (!long && !repeat) return { ask: false, why: 'too-soon' };
  if (
    input.lastAskedAt !== null &&
    input.now - input.lastAskedAt < SUGGEST_GAP_MS
  )
    return { ask: false, why: 'asked-lately' };
  if (
    input.places.some(
      (place) =>
        metersBetween(place, stay.spot) <= place.radiusM + NEAR_PLACE_M,
    )
  )
    return { ask: false, why: 'a-place' };
  if (areaCells(stay.spot).some((cell) => input.declinedCells.has(cell)))
    return { ask: false, why: 'declined' };
  if (input.kind === 'skip') return { ask: false, why: 'ordinary-stop' };
  return {
    ask: true,
    spot: stay.spot,
    stayedMs,
    why: long ? 'long-stay' : 'repeat-visits',
  };
}

export type NewPlaceInput = {
  now: number;
  me: string;
  here: Spot | null;
  places: readonly CirclePlaceSeen[];
  /** Places this phone already told about (or that were closed), by key. */
  shownKeys: ReadonlySet<string>;
  /** Who this person blocked: Waybi never brings them up, here either. */
  blocked: ReadonlySet<string>;
};

/** The newest place someone else in a circle made in the last NEW_PLACE_MS that this phone stands inside, or null. */
/** How far ahead of this phone's clock a place's making time may read and still count as just made. */
const CLOCK_GRACE_MS = 5 * 60 * 1000;

export function newPlaceHere(input: NewPlaceInput): CirclePlaceSeen | null {
  if (!input.here) return null;
  const here = input.here;
  const fresh = input.places
    .filter(
      (place) =>
        place.createdBy !== input.me &&
        !input.blocked.has(place.createdBy) &&
        !input.shownKeys.has(place.key) &&
        // A few minutes' grace: the map's clock moves by the minute and a phone's clock can run behind, so a place made
        // a moment ago can read as from the future (three-button, #2026's run: the card never came in 30 s).
        input.now - place.createdAt >= -CLOCK_GRACE_MS &&
        input.now - place.createdAt <= NEW_PLACE_MS &&
        metersBetween(place, here) <= place.radiusM,
    )
    .sort((a, b) => b.createdAt - a.createdAt);
  return fresh[0] ?? null;
}

/**
 * OpenMapTiles `poi` classes where a long stay is ordinary (shops, malls, places to eat, films and shows, travel and
 * hotels) or private (hospitals and clinics, places of worship). A proposal waiting on the owner (Dec 28); a spot
 * the tiles say nothing about goes by time alone. `class` falls back to the OSM value when the schema has no wider
 * class, so `restaurant`, `cinema` and `place_of_worship` arrive as they are.
 */
export const SKIP_POI_CLASSES: ReadonlySet<string> = new Set([
  'shop',
  'grocery',
  'clothing_store',
  'alcohol_shop',
  'restaurant',
  'fast_food',
  'cafe',
  'bar',
  'beer',
  'ice_cream',
  'cinema',
  'theatre',
  'lodging',
  'hospital',
  'clinic',
  'doctors',
  'dentist',
  'place_of_worship',
]);
/** `landuse` areas that mean shops or a mall all around, even where no single shop is named. */
export const SKIP_LANDUSE_CLASSES: ReadonlySet<string> = new Set([
  'retail',
  'commercial',
  'hospital',
]);
/** `aeroway` areas: an airport. */
export const SKIP_AEROWAY_CLASSES: ReadonlySet<string> = new Set(['aerodrome']);
/** A named spot this close to the stay counts as where the person is; indoors a phone is often 20 to 60 m off. */
export const POI_MATCH_M = 40;

export type TilePoint = Spot & { layer: 'poi'; cls: string };
export type TileArea = {
  layer: 'landuse' | 'aeroway';
  cls: string;
  contains: (spot: Spot) => boolean;
};

/** What the map tiles say about a spot: 'skip' when it is a kind of place where Waybi never asks. */
export function spotKind(
  spot: Spot,
  points: readonly TilePoint[],
  areas: readonly TileArea[],
): SpotKind {
  if (
    points.some(
      (p) =>
        SKIP_POI_CLASSES.has(p.cls) && metersBetween(p, spot) <= POI_MATCH_M,
    )
  )
    return 'skip';
  const skipArea = (a: TileArea) =>
    (a.layer === 'landuse' ? SKIP_LANDUSE_CLASSES : SKIP_AEROWAY_CLASSES).has(
      a.cls,
    ) && a.contains(spot);
  if (areas.some(skipArea)) return 'skip';
  return 'unknown';
}

/**
 * The current stay as a stop to keep on this phone, once it has lasted REPEAT_VISIT_MS; null before. Kept by when
 * it began, so the same stay is updated, not counted twice. Kept spots are never Hidden or break time.
 */
export function stopToKeep(
  stay: { spot: Spot; since: number; until: number } | null,
  offsetMinutes: number,
): (PastStop & { since: number }) | null {
  if (!stay || stay.until - stay.since < REPEAT_VISIT_MS) return null;
  return {
    ...stay.spot,
    since: stay.since,
    day: dayOf(stay.since, offsetMinutes),
    stayedMs: stay.until - stay.since,
    endedAt: stay.until,
  };
}

/** Kept stops that are still inside REPEAT_WINDOW_MS; the rest are removed. */
export const keepRecentStops = <T extends PastStop>(
  stops: readonly T[],
  now: number,
): T[] => stops.filter((stop) => now - stop.endedAt <= REPEAT_WINDOW_MS);
