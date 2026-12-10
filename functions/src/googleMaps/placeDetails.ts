import { fetchCapped } from '../imageSearch/fetchCapped.js';
import type { FetchLike } from '../imageSearch/types.js';

const URL_BASE = 'https://places.googleapis.com/v1/places/';
const TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_PERIODS = 28;
const MAX_WEBSITE_LENGTH = 2000;

export interface OpeningPeriod {
  openDay: number;
  openTime: string;
  closeDay: number | null;
  closeTime: string | null;
}

export interface PlaceDetails {
  websiteUri: string | null;
  periods: OpeningPeriod[] | null;
}

export class PlaceDetailsFailure extends Error {
  constructor(readonly status: number) {
    super(`place_details_${status}`);
  }
}

export const isPlaceId = (value: string) =>
  /^[A-Za-z0-9_-]{1,300}$/.test(value);

const toWebsite = (value: unknown): string | null =>
  typeof value === 'string' &&
  value.length <= MAX_WEBSITE_LENGTH &&
  /^https?:\/\//.test(value)
    ? value
    : null;

const toPoint = (value: unknown) => {
  const { day, hour, minute } = (value ?? {}) as Record<string, unknown>;
  return Number.isInteger(day) &&
    Number.isInteger(hour) &&
    Number.isInteger(minute) &&
    (day as number) >= 0 &&
    (day as number) <= 6 &&
    (hour as number) >= 0 &&
    (hour as number) <= 24 &&
    (minute as number) >= 0 &&
    (minute as number) <= 59
    ? { day: day as number, hour: hour as number, minute: minute as number }
    : null;
};

const toTime = (hour: number, minute: number) =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

const toPeriod = (value: unknown): OpeningPeriod | null => {
  const { open, close } = (value ?? {}) as Record<string, unknown>;
  const start = toPoint(open);
  if (!start || start.hour > 23) return null;
  const openDay = start.day;
  const openTime = toTime(start.hour, start.minute);
  if (close === undefined || close === null) {
    return { openDay, openTime, closeDay: null, closeTime: null };
  }
  const end = toPoint(close);
  if (!end) return null;
  if (end.hour === 24) {
    return end.minute === 0
      ? {
          openDay,
          openTime,
          closeDay: (end.day + 1) % 7,
          closeTime: '00:00',
        }
      : null;
  }
  return {
    openDay,
    openTime,
    closeDay: end.day,
    closeTime: toTime(end.hour, end.minute),
  };
};

const toPeriods = (body: Record<string, unknown>): OpeningPeriod[] | null => {
  const { periods } = (body.regularOpeningHours ?? {}) as Record<
    string,
    unknown
  >;
  return Array.isArray(periods)
    ? periods.slice(0, MAX_PERIODS).flatMap((period) => {
        const parsed = toPeriod(period);
        return parsed ? [parsed] : [];
      })
    : null;
};

/** A place's website and weekly opening periods as Google lists them; nothing is stored, and the key never reaches an error message. */
export async function fetchPlaceDetails({
  apiKey,
  placeId,
  fetch,
  signal,
}: {
  apiKey: string;
  placeId: string;
  fetch: FetchLike;
  signal: AbortSignal;
}): Promise<PlaceDetails> {
  const response = await fetchCapped({
    fetch,
    url: `${URL_BASE}${encodeURIComponent(placeId)}`,
    init: {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'websiteUri,regularOpeningHours',
      },
    },
    signal,
    maxBytes: MAX_BODY_BYTES,
    timeoutMs: TIMEOUT_MS,
  });
  if (response.status !== 200) throw new PlaceDetailsFailure(response.status);
  const body: unknown = (() => {
    try {
      return JSON.parse(response.text);
    } catch {
      throw new PlaceDetailsFailure(200);
    }
  })();
  if (typeof body !== 'object' || body === null) {
    throw new PlaceDetailsFailure(200);
  }
  const fields = body as Record<string, unknown>;
  return {
    websiteUri: toWebsite(fields.websiteUri),
    periods: toPeriods(fields),
  };
}
