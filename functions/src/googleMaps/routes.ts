import { fetchCapped } from '../imageSearch/fetchCapped.js';
import type { FetchLike } from '../imageSearch/types.js';

const URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 256 * 1024;
const DAY_MS = 86_400_000;

export type RouteMode = 'DRIVE' | 'WALK' | 'BICYCLE' | 'TRANSIT';

export interface RoutePoint {
  placeId: string | null;
  latitude: number;
  longitude: number;
}

export interface RouteLegResult {
  minutes: number | null;
  meters: number | null;
}

export class RoutesFailure extends Error {
  constructor(readonly status: number) {
    super(`routes_${status}`);
  }
}

const toWaypoint = (point: RoutePoint) =>
  point.placeId
    ? { placeId: point.placeId }
    : {
        location: {
          latLng: { latitude: point.latitude, longitude: point.longitude },
        },
      };

const toLegResult = (leg: unknown): RouteLegResult => {
  const { duration, distanceMeters } = (leg ?? {}) as Record<string, unknown>;
  const seconds =
    typeof duration === 'string' && /^\d+(\.\d+)?s$/.test(duration)
      ? Number.parseFloat(duration)
      : null;
  return {
    minutes: seconds === null ? null : Math.max(1, Math.round(seconds / 60)),
    meters:
      typeof distanceMeters === 'number' && Number.isFinite(distanceMeters)
        ? Math.round(distanceMeters)
        : null,
  };
};

const toDepartureTime = (departAt: number | null, now: number) =>
  departAt !== null &&
  departAt >= now - 7 * DAY_MS &&
  departAt <= now + 100 * DAY_MS
    ? new Date(departAt).toISOString()
    : null;

/** Minutes and metres for each leg between consecutive points (one Google call), null where no route exists. Throws `RoutesFailure` or a provider failure when the call or its answer is unusable; the key never reaches a message. */
export async function computeRouteLegs({
  apiKey,
  mode,
  points,
  departAt,
  avoidTolls,
  avoidHighways,
  isTrafficAware = false,
  fetch,
  signal,
}: {
  apiKey: string;
  mode: RouteMode;
  points: RoutePoint[];
  departAt: number | null;
  avoidTolls: boolean;
  avoidHighways: boolean;
  /** Drives take today's traffic into account and transit leaves now. */
  isTrafficAware?: boolean;
  fetch: FetchLike;
  signal: AbortSignal;
}): Promise<RouteLegResult[]> {
  const departureTime =
    mode === 'TRANSIT' && !isTrafficAware
      ? toDepartureTime(departAt, Date.now())
      : null;
  const response = await fetchCapped({
    fetch,
    url: URL,
    init: {
      method: 'POST',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.legs.duration,routes.legs.distanceMeters',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        origin: toWaypoint(points[0]),
        destination: toWaypoint(points[points.length - 1]),
        ...(points.length > 2
          ? { intermediates: points.slice(1, -1).map(toWaypoint) }
          : {}),
        travelMode: mode,
        ...(mode === 'DRIVE'
          ? {
              routingPreference: isTrafficAware
                ? 'TRAFFIC_AWARE'
                : 'TRAFFIC_UNAWARE',
              routeModifiers: { avoidTolls, avoidHighways },
            }
          : {}),
        ...(departureTime ? { departureTime } : {}),
      }),
    },
    signal,
    maxBytes: MAX_BODY_BYTES,
    timeoutMs: TIMEOUT_MS,
  });
  if (response.status !== 200) throw new RoutesFailure(response.status);
  const { routes } = (JSON.parse(response.text) ?? {}) as { routes?: unknown };
  const legs: unknown =
    Array.isArray(routes) && routes.length > 0
      ? (routes[0] as Record<string, unknown>)?.legs
      : null;
  const results = Array.isArray(legs) ? legs.map(toLegResult) : [];
  return points
    .slice(1)
    .map((_, index) => results[index] ?? { minutes: null, meters: null });
}
