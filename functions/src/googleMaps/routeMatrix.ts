import { fetchCapped } from '../imageSearch/fetchCapped.js';
import type { FetchLike } from '../imageSearch/types.js';

const URL =
  'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix';
const TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 256 * 1024;

export interface MatrixPoint {
  placeId: string | null;
  latitude: number;
  longitude: number;
}

export class RouteMatrixFailure extends Error {
  constructor(readonly status: number) {
    super(`route_matrix_${status}`);
  }
}

const toWaypoint = (point: MatrixPoint) => ({
  waypoint: point.placeId
    ? { placeId: point.placeId }
    : {
        location: {
          latLng: { latitude: point.latitude, longitude: point.longitude },
        },
      },
});

const toMinutes = (element: unknown): number | null => {
  const { condition, duration } = (element ?? {}) as Record<string, unknown>;
  const seconds =
    typeof duration === 'string' && /^\d+(\.\d+)?s$/.test(duration)
      ? Number.parseFloat(duration)
      : null;
  return condition === 'ROUTE_EXISTS' && seconds !== null
    ? Math.max(1, Math.round(seconds / 60))
    : null;
};

/** Driving minutes from each origin to each destination, indexed [origin][destination], null where no route exists. Throws `RouteMatrixFailure` or a provider failure when the call or its answer is unusable; the key never reaches a message. */
export async function computeDriveMatrix({
  apiKey,
  origins,
  destinations,
  fetch,
  signal,
}: {
  apiKey: string;
  origins: MatrixPoint[];
  destinations: MatrixPoint[];
  fetch: FetchLike;
  signal: AbortSignal;
}): Promise<(number | null)[][]> {
  const response = await fetchCapped({
    fetch,
    url: URL,
    init: {
      method: 'POST',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,condition',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        origins: origins.map(toWaypoint),
        destinations: destinations.map(toWaypoint),
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_UNAWARE',
      }),
    },
    signal,
    maxBytes: MAX_BODY_BYTES,
    timeoutMs: TIMEOUT_MS,
  });
  if (response.status !== 200) throw new RouteMatrixFailure(response.status);
  const elements: unknown = JSON.parse(response.text);
  if (!Array.isArray(elements)) throw new RouteMatrixFailure(200);
  const result = origins.map(() =>
    destinations.map(() => null as number | null),
  );
  elements.forEach((element: unknown) => {
    const { originIndex, destinationIndex } = (element ?? {}) as Record<
      string,
      unknown
    >;
    if (
      typeof originIndex === 'number' &&
      typeof destinationIndex === 'number' &&
      result[originIndex]?.[destinationIndex] !== undefined
    ) {
      result[originIndex][destinationIndex] = toMinutes(element);
    }
  });
  return result;
}
