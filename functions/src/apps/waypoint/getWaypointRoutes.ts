import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { assertGateOpen } from '../../gates/assertGateOpen.js';
import {
  computeRouteLegs,
  RoutesFailure,
  type RouteLegResult,
  type RouteMode,
  type RoutePoint,
} from '../../googleMaps/routes.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import type { FetchLike } from '../../imageSearch/types.js';
import { readCap } from '../../imageSearch/usage.js';
import { releaseUsage, reserveUsage } from '../../usage/reserveUsage.js';
import { getMemberUids } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const KEY_NAME = 'GOOGLE_MAPS_SERVER_KEY';
const MAX_LEGS = 12;
const MAX_KEY_LENGTH = 120;
const MAX_CHAIN_LEGS = 11;
const MODES: RouteMode[] = ['DRIVE', 'WALK', 'BICYCLE', 'TRANSIT'];
const KM_PER_HOUR: Record<RouteMode, number> = {
  DRIVE: 40,
  WALK: 4.8,
  BICYCLE: 15,
  TRANSIT: 22,
};

export interface WaypointRoutesLeg {
  key: string;
  mode: RouteMode;
  from: RoutePoint;
  to: RoutePoint;
  departAt: number | null;
}

export interface WaypointRoutesFromHere {
  mode: RouteMode;
  from: Pick<RoutePoint, 'latitude' | 'longitude'>;
  to: RoutePoint;
}

export interface WaypointRoutesInput {
  tripId: string;
  legs: WaypointRoutesLeg[];
  fromHere: WaypointRoutesFromHere | null;
}

export type WaypointRoutesSkipped =
  'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'FAILED';

export interface WaypointRoutesResult {
  legs: Record<string, RouteLegResult>;
  skipped: WaypointRoutesSkipped | null;
}

interface Call {
  mode: RouteMode;
  legs: WaypointRoutesLeg[];
}

interface Outcome {
  call: Call;
  results: Awaited<ReturnType<typeof computeRouteLegs>> | null;
  isFailed: boolean;
}

let hasLoggedNoKey = false;

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });

const invalid = () =>
  new HttpsError(
    'invalid-argument',
    "We couldn't tell which trips between stops to measure. Please try again.",
  );

const toPoint = (value: unknown): RoutePoint => {
  const { placeId, latitude, longitude } = (value ?? {}) as Record<
    string,
    unknown
  >;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    (placeId !== null && (typeof placeId !== 'string' || placeId.length > 300))
  ) {
    throw invalid();
  }
  return {
    placeId:
      typeof placeId === 'string' && placeId.trim() !== '' ? placeId : null,
    latitude,
    longitude,
  };
};

const toLeg = (value: unknown): WaypointRoutesLeg => {
  const { key, mode, from, to, departAt } = (value ?? {}) as Record<
    string,
    unknown
  >;
  if (
    typeof key !== 'string' ||
    key === '' ||
    key.length > MAX_KEY_LENGTH ||
    !MODES.includes(mode as RouteMode) ||
    (departAt !== null &&
      (typeof departAt !== 'number' || !Number.isFinite(departAt)))
  ) {
    throw invalid();
  }
  return {
    key,
    mode: mode as RouteMode,
    from: toPoint(from),
    to: toPoint(to),
    departAt: departAt as number | null,
  };
};

const toFromHere = (value: unknown): WaypointRoutesFromHere => {
  const { mode, from, to } = (value ?? {}) as Record<string, unknown>;
  if (!MODES.includes(mode as RouteMode)) {
    throw invalid();
  }
  const { latitude, longitude } = toPoint({
    ...(from as Record<string, unknown>),
    placeId: null,
  });
  return {
    mode: mode as RouteMode,
    from: { latitude, longitude },
    to: toPoint(to),
  };
};

function parseInput(data: unknown): WaypointRoutesInput {
  const { tripId, legs, fromHere } = (data ?? {}) as Record<string, unknown>;
  if (
    typeof tripId !== 'string' ||
    tripId.trim() === '' ||
    !Array.isArray(legs) ||
    legs.length > MAX_LEGS
  ) {
    throw invalid();
  }
  const parsed = legs.map(toLeg);
  if (new Set(parsed.map((leg) => leg.key)).size !== parsed.length) {
    throw invalid();
  }
  if (fromHere === undefined || fromHere === null) {
    return { tripId: tripId.trim(), legs: parsed, fromHere: null };
  }
  if (parsed.length > 0) {
    throw invalid();
  }
  return { tripId: tripId.trim(), legs: parsed, fromHere: toFromHere(fromHere) };
}

const isSamePlace = (a: RoutePoint, b: RoutePoint) =>
  a.latitude === b.latitude && a.longitude === b.longitude;

/** Consecutive drives that end where the next one starts share one Google call; every other leg is its own call. */
const toCalls = (legs: WaypointRoutesLeg[]): Call[] =>
  legs.reduce<Call[]>((calls, leg) => {
    const last = calls[calls.length - 1];
    const previous = last?.legs[last.legs.length - 1];
    if (
      last &&
      previous &&
      leg.mode === 'DRIVE' &&
      last.mode === 'DRIVE' &&
      last.legs.length < MAX_CHAIN_LEGS &&
      isSamePlace(previous.to, leg.from)
    ) {
      return [...calls.slice(0, -1), { ...last, legs: [...last.legs, leg] }];
    }
    return [...calls, { mode: leg.mode, legs: [leg] }];
  }, []);

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const getKilometers = (from: RoutePoint, to: RoutePoint) => {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
};

const toFixtureLeg = (leg: WaypointRoutesLeg): RouteLegResult => {
  const kilometers = getKilometers(leg.from, leg.to) * 1.3;
  return {
    minutes: Math.max(1, Math.round((kilometers / KM_PER_HOUR[leg.mode]) * 60)),
    meters: Math.round(kilometers * 1000),
  };
};

const skip = (skipped: WaypointRoutesSkipped): WaypointRoutesResult => ({
  legs: {},
  skipped,
});

const getRouteFromHere = async ({
  firestore,
  uid,
  apiKey,
  fromHere,
  settings,
}: {
  firestore: Firestore;
  uid: string;
  apiKey: string;
  fromHere: WaypointRoutesFromHere;
  settings: Record<string, unknown>;
}): Promise<WaypointRoutesResult> => {
  const usage = {
    service: 'googleMaps',
    sku: 'routesPro',
    uid,
    now: Date.now(),
  };
  const reservation = await reserveUsage(firestore, {
    ...usage,
    units: 1,
    monthlyCap: readCap(process.env.WAYPOINT_ROUTES_PRO_MONTHLY_CAP, 4500),
    dailyPersonCap: readCap(
      process.env.WAYPOINT_ROUTES_PRO_DAILY_PERSON_CAP,
      30,
    ),
  }).catch((error: unknown) => {
    logger.warn('waypoint.routes.reserveFailed', {
      name: (error as Error)?.name ?? 'Error',
    });
    return null;
  });
  if (reservation === null) return skip('FAILED');
  if (!reservation.allowed) {
    return skip(reservation.reason === 'MONTH' ? 'MONTH_CAP' : 'PERSON_CAP');
  }
  try {
    const [result] = await computeRouteLegs({
      apiKey,
      mode: fromHere.mode,
      points: [{ placeId: null, ...fromHere.from }, fromHere.to],
      departAt: null,
      avoidTolls: settings.avoidTolls === true,
      avoidHighways: settings.avoidHighways === true,
      isTrafficAware: true,
      fetch: fetchLike,
      signal: AbortSignal.timeout(12_000),
    });
    return { legs: { here: result }, skipped: null };
  } catch (error) {
    if (
      error instanceof RoutesFailure &&
      (error.status === 401 || error.status === 403)
    ) {
      readSecret.forget(KEY_NAME);
    }
    logger.warn('waypoint.routes.failed', {
      name: (error as Error)?.name ?? 'Error',
      status: error instanceof RoutesFailure ? error.status : null,
    });
    await releaseUsage(firestore, { ...usage, units: 1 }).catch(() => {
      logger.warn('waypoint.routes.releaseFailed');
    });
    return skip('FAILED');
  }
};

/** Minutes and metres for legs between a trip's stops, or from where the person is now with today's traffic, for a signed-in trip member. The points come from the client. Nothing is stored: only the usage counters are written. */
export const getWaypointRoutes = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request): Promise<WaypointRoutesResult> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to measure travel times.',
      );
    }
    const { tripId, legs, fromHere } = parseInput(request.data);
    await assertGateOpen(
      request,
      'waypoint',
      'easier-planning',
      'testing',
      'The new planning screens are not turned on for you yet.',
    );

    const firestore = getFirestore();
    const trip = (
      await firestore.doc(`apps/waypoint/trips/${tripId}`).get()
    ).data();
    if (!trip) {
      throw new HttpsError('not-found', "We couldn't find this trip.");
    }
    if (!getMemberUids(trip).includes(uid)) {
      throw new HttpsError(
        'permission-denied',
        "You can't measure travel times for this trip.",
      );
    }
    if (legs.length === 0 && fromHere === null) {
      return { legs: {}, skipped: null };
    }

    if (isRunningInEmulator()) {
      if (fromHere !== null) {
        return {
          legs: {
            here: toFixtureLeg({
              key: 'here',
              mode: fromHere.mode,
              from: { placeId: null, ...fromHere.from },
              to: fromHere.to,
              departAt: null,
            }),
          },
          skipped: null,
        };
      }
      return {
        legs: Object.fromEntries(
          legs.map((leg) => [leg.key, toFixtureLeg(leg)]),
        ),
        skipped: null,
      };
    }

    const apiKey = await readSecret(KEY_NAME, AbortSignal.timeout(4_000));
    if (apiKey === null) {
      if (!hasLoggedNoKey) {
        hasLoggedNoKey = true;
        logger.warn('waypoint.routes.noKey');
      }
      return skip('NO_KEY');
    }

    if (fromHere !== null) {
      return getRouteFromHere({
        firestore,
        uid,
        apiKey,
        fromHere,
        settings: (trip.routeSettings ?? {}) as Record<string, unknown>,
      });
    }

    const settings = (trip.routeSettings ?? {}) as Record<string, unknown>;
    const avoidTolls = settings.avoidTolls === true;
    const avoidHighways = settings.avoidHighways === true;
    const calls = toCalls(legs);

    const usage = {
      service: 'googleMaps',
      sku: 'routesEssentials',
      uid,
      now: Date.now(),
    };
    const reserve = (units: number) =>
      reserveUsage(firestore, {
        ...usage,
        units,
        monthlyCap: readCap(process.env.WAYPOINT_ROUTES_MONTHLY_CAP, 9500),
        dailyPersonCap: readCap(
          process.env.WAYPOINT_ROUTES_DAILY_PERSON_CAP,
          400,
        ),
      }).catch((error: unknown) => {
        logger.warn('waypoint.routes.reserveFailed', {
          name: (error as Error)?.name ?? 'Error',
        });
        return null;
      });
    const reservation = await reserve(calls.length);
    if (reservation === null) return skip('FAILED');
    if (!reservation.allowed) {
      return skip(reservation.reason === 'MONTH' ? 'MONTH_CAP' : 'PERSON_CAP');
    }

    const runCall = async (call: Call) => {
      try {
        const results = await computeRouteLegs({
          apiKey,
          mode: call.mode,
          points: [call.legs[0].from, ...call.legs.map((leg) => leg.to)],
          departAt: call.legs[0].departAt,
          avoidTolls,
          avoidHighways,
          fetch: fetchLike,
          signal: AbortSignal.timeout(12_000),
        });
        return { call, results, isFailed: false };
      } catch (error) {
        if (
          error instanceof RoutesFailure &&
          (error.status === 401 || error.status === 403)
        ) {
          readSecret.forget(KEY_NAME);
        }
        logger.warn('waypoint.routes.failed', {
          name: (error as Error)?.name ?? 'Error',
          status: error instanceof RoutesFailure ? error.status : null,
        });
        return { call, results: null, isFailed: true };
      }
    };
    const runAll = async (list: Call[]) => {
      const outcomes = await Promise.all(list.map(runCall));
      const failed = outcomes.filter((outcome) => outcome.isFailed).length;
      if (failed > 0) {
        await releaseUsage(firestore, { ...usage, units: failed }).catch(() => {
          logger.warn('waypoint.routes.releaseFailed');
        });
      }
      return outcomes;
    };
    // Google answers a chain with no route at all when any one of its legs has none, so those legs are asked one by one.
    const isNoRouteChain = ({ call, results }: Outcome) =>
      results !== null &&
      call.legs.length > 1 &&
      call.legs.every((_, index) => (results[index]?.minutes ?? null) === null);
    const askSingly = async (chains: Outcome[]): Promise<Outcome[]> => {
      const singles = chains.flatMap(({ call }) =>
        call.legs.map((leg) => ({ mode: call.mode, legs: [leg] })),
      );
      if (singles.length === 0) return [];
      const extra = await reserve(singles.length);
      if (extra === null || !extra.allowed) {
        return singles.map((call) => ({ call, results: null, isFailed: true }));
      }
      return runAll(singles);
    };
    const firstPass = await runAll(calls);
    const outcomes = [
      ...firstPass.filter((outcome) => !isNoRouteChain(outcome)),
      ...(await askSingly(firstPass.filter(isNoRouteChain))),
    ];
    if (outcomes.every((outcome) => outcome.isFailed)) return skip('FAILED');

    return {
      legs: Object.fromEntries(
        outcomes.flatMap(({ call, results }) =>
          results === null
            ? []
            : call.legs.map((leg, index) => [
                leg.key,
                results[index] ?? { minutes: null, meters: null },
              ]),
        ),
      ),
      skipped: null,
    };
  },
);

export default getWaypointRoutes;
