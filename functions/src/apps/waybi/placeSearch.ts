import { isForcedFixture, isRunningInEmulator } from '../../emulator.js';
import { fetchCapped } from '../../imageSearch/fetchCapped.js';
import { type FetchLike, ProviderFailure } from '../../imageSearch/types.js';

export const GEOAPIFY_KEY_NAME = 'GEOAPIFY_API_KEY';
export const QUERY_MIN = 3;
export const QUERY_CAP = 120;
export const RESULT_LIMIT = 5;
const MAX_BODY_BYTES = 64 * 1024;
const AUTOCOMPLETE_URL = 'https://api.geoapify.com/v1/geocode/autocomplete';
const REVERSE_URL = 'https://api.geoapify.com/v1/geocode/reverse';

/** One address a search found: a display name, the line under it, and its spot. */
export interface FoundPlace {
  id: string;
  name: string;
  detail: string;
  lat: number;
  lng: number;
  /**
   * For a street lookup: the road's name with no house number, and the town, each only when Geoapify gave one. The
   * map's list uses them for "Near 2nd Street, Round Rock" (#1791), where a house number would say too much.
   */
  street?: string;
  town?: string;
  /**
   * For a street lookup with no street, the next names out, so a spot on a trail or a lake still reads as somewhere
   * (owner, Dec 23: "Fallback to the next largest key element... near a neighborhood, an area or the city"): the
   * neighborhood, then the named park, lake or trail it's on, or else the district or county.
   */
  neighborhood?: string;
  area?: string;
  /**
   * What kind of place a named result is, as Geoapify words it (`commercial.supermarket`, `leisure.park`), so the app
   * can pick its picture. Only on named places, never on a plain street address.
   */
  category?: string;
}

/** Why nothing came back: no key, the day's budget used up, or the service failed. Null when it answered. */
export type PlaceSearchSkip = 'noKey' | 'capped' | 'failed';

export interface PlaceSearchResult {
  places: FoundPlace[];
  skipped: PlaceSearchSkip | null;
  /** What went wrong, for the server's log only (a status, an error's name): never the address, which holds the key. */
  cause?: string;
}

export type PlaceSearchRequest =
  | { kind: 'search'; query: string; near: { lat: number; lng: number } | null }
  | { kind: 'street'; lat: number; lng: number };

export interface PlaceSearchDeps {
  fetch: FetchLike;
  readSecret: (name: string, signal: AbortSignal) => Promise<string | null>;
  /** Takes one request from the day's budget; false once it is used up. */
  reserve: () => Promise<boolean>;
}

const isCoordinate = (value: unknown, limit: number): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  Math.abs(value) <= limit;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** A tenth of a degree, about 11 km: the area a search leans towards, never the person's spot. */
export const roundToArea = (value: number) => Math.round(value * 10) / 10;

/** Three decimals, about 110 m: close enough to name the street, never where the person stands. */
export const roundToStreet = (value: number) => Math.round(value * 1000) / 1000;

const toQuery = (value: string) =>
  value.replace(/\s+/g, ' ').trim().slice(0, QUERY_CAP).trim();

/** The caller's data as one request, or null when it is not one. */
export function readPlaceSearchRequest(
  data: unknown,
): PlaceSearchRequest | null {
  const record = asRecord(data);
  if (record.kind === 'street') {
    return isCoordinate(record.lat, 90) && isCoordinate(record.lng, 180)
      ? { kind: 'street', lat: record.lat, lng: record.lng }
      : null;
  }
  if (record.kind !== 'search' || typeof record.query !== 'string') return null;
  const near = asRecord(record.near);
  return {
    kind: 'search',
    query: toQuery(record.query),
    near:
      isCoordinate(near.lat, 90) && isCoordinate(near.lng, 180)
        ? { lat: near.lat, lng: near.lng }
        : null,
  };
}

/** The address Geoapify is asked, built from rounded numbers and the typed text only. */
export function buildRequestUrl(
  request: PlaceSearchRequest,
  key: string,
): string {
  const params = new URLSearchParams({ format: 'json', apiKey: key });
  if (request.kind === 'street') {
    params.set('lat', String(roundToStreet(request.lat)));
    params.set('lon', String(roundToStreet(request.lng)));
    params.set('limit', '1');
    return `${REVERSE_URL}?${params}`;
  }
  params.set('text', request.query);
  params.set('limit', String(RESULT_LIMIT));
  if (request.near) {
    params.set(
      'bias',
      `proximity:${roundToArea(request.near.lng)},${roundToArea(request.near.lat)}`,
    );
  }
  return `${AUTOCOMPLETE_URL}?${params}`;
}

const cleanText = (value: unknown, cap: number) =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, cap)
    : '';

/** Geoapify's `results` as places; a row without a name or a spot is left out. */
export function readGeoapifyResults(body: string): FoundPlace[] {
  const results = asRecord(JSON.parse(body)).results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((value) => {
    const row = asRecord(value);
    const name = cleanText(row.address_line1, 120);
    const detail = cleanText(row.address_line2, 160);
    if (
      name === '' ||
      !isCoordinate(row.lat, 90) ||
      !isCoordinate(row.lon, 180)
    )
      return [];
    const id = cleanText(row.place_id, 200) || `${row.lat},${row.lon}`;
    const street = cleanText(row.street, 120);
    const town =
      cleanText(row.city, 120) ||
      cleanText(row.town, 120) ||
      cleanText(row.village, 120);
    const neighborhood =
      cleanText(row.neighbourhood, 120) ||
      cleanText(row.suburb, 120) ||
      cleanText(row.quarter, 120);
    // A named feature (a park, a lake, a trail) is Geoapify's `name` on a result that isn't a street address.
    const feature =
      row.result_type === 'amenity' || row.result_type === 'unknown'
        ? cleanText(row.name, 120)
        : '';
    const area =
      feature || cleanText(row.district, 120) || cleanText(row.county, 120);
    const category = /^[a-z_]+(\.[a-z_]+)*$/.test(cleanText(row.category, 80))
      ? cleanText(row.category, 80)
      : '';
    return [
      {
        id,
        name,
        detail,
        lat: row.lat,
        lng: row.lon,
        ...(street ? { street } : {}),
        ...(town ? { town } : {}),
        ...(neighborhood ? { neighborhood } : {}),
        ...(area ? { area } : {}),
        ...(category ? { category } : {}),
      },
    ];
  });
}

/** Three made-up addresses, so the emulator shows the whole flow with no key. */
export const toFixturePlaces = (request: PlaceSearchRequest): FoundPlace[] => {
  if (request.kind === 'street') {
    return [
      {
        id: 'fixture-street',
        name: 'Maple Ave and 4th St',
        detail: 'Sample street',
        lat: request.lat,
        lng: request.lng,
        street: 'Maple Avenue',
        town: 'Sample town',
      },
    ];
  }
  const base = request.near ?? { lat: 40.7128, lng: -74.006 };
  return ['Avenue', 'Street', 'Court'].map((road, index) => ({
    id: `fixture-${index}`,
    name: `${request.query} ${road}`.slice(0, 120),
    detail: 'Sample town',
    lat: base.lat + index * 0.01,
    lng: base.lng + index * 0.01,
  }));
};

/** Addresses for typed text, or the street at a spot. Never throws, and sends Geoapify no person or exact spot. */
export async function searchPlaces(
  request: PlaceSearchRequest,
  deps: PlaceSearchDeps,
  signal: AbortSignal,
): Promise<PlaceSearchResult> {
  if (request.kind === 'search' && request.query.length < QUERY_MIN)
    return { places: [], skipped: null };
  if (isForcedFixture('geoapify'))
    return { places: toFixturePlaces(request), skipped: null };
  try {
    const key = await deps.readSecret(GEOAPIFY_KEY_NAME, signal);
    if (key === null) {
      return isRunningInEmulator()
        ? { places: toFixturePlaces(request), skipped: null }
        : { places: [], skipped: 'noKey' };
    }
    if (!(await deps.reserve())) return { places: [], skipped: 'capped' };
    const response = await fetchCapped({
      fetch: deps.fetch,
      url: buildRequestUrl(request, key),
      init: { headers: { Accept: 'application/json' }, redirect: 'error' },
      signal,
      maxBytes: MAX_BODY_BYTES,
    });
    if (response.status !== 200)
      return {
        places: [],
        skipped: 'failed',
        cause: `status_${response.status}`,
      };
    return { places: readGeoapifyResults(response.text), skipped: null };
  } catch (error) {
    const cause =
      error instanceof ProviderFailure
        ? error.reason
        : signal.aborted
          ? 'deadline'
          : error instanceof SyntaxError
            ? 'unreadable_answer'
            : `error_${error instanceof Error ? error.name : 'unknown'}`;
    return { places: [], skipped: 'failed', cause };
  }
}
