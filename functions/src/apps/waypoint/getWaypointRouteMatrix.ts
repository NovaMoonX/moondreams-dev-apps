import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { assertGateOpen } from '../../gates/assertGateOpen.js';
import {
  computeDriveMatrix,
  RouteMatrixFailure,
  type MatrixPoint,
} from '../../googleMaps/routeMatrix.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import { ProviderFailure, type FetchLike } from '../../imageSearch/types.js';
import { readCap } from '../../imageSearch/usage.js';
import { releaseUsage, reserveUsage } from '../../usage/reserveUsage.js';
import { getMemberUids } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const KEY_NAME = 'GOOGLE_MAPS_SERVER_KEY';
const MAX_IDEAS = 25;
const MAX_CRITERIA = 12;
const MAX_ELEMENTS = 25;
const KM_PER_MINUTE = 0.6;

export interface WaypointRouteMatrixInput {
  tripId: string;
  ideaIds: string[];
  criterionIds: string[];
}

export type WaypointRouteMatrixSkipped =
  'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'FAILED';

export interface WaypointRouteMatrixResult {
  minutes: Record<string, Record<string, number | null>>;
  skipped: WaypointRouteMatrixSkipped | null;
}

let hasLoggedNoKey = false;

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });

const invalid = () =>
  new HttpsError(
    'invalid-argument',
    "We couldn't tell which places to measure. Please try again.",
  );

function parseInput(data: unknown): WaypointRouteMatrixInput {
  const payload = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';
  const toIds = (value: unknown, max: number) => {
    if (!Array.isArray(value)) throw invalid();
    const ids = value.map(text);
    if (
      ids.length > max ||
      ids.some((id) => id === '') ||
      new Set(ids).size !== ids.length
    ) {
      throw invalid();
    }
    return ids;
  };
  const tripId = text(payload.tripId);
  const ideaIds = toIds(payload.ideaIds, MAX_IDEAS);
  const criterionIds = toIds(payload.criterionIds, MAX_CRITERIA);
  if (!tripId || ideaIds.length * criterionIds.length > MAX_ELEMENTS) {
    throw invalid();
  }
  return { tripId, ideaIds, criterionIds };
}

const toPoint = (
  value: unknown,
  placeId: unknown = null,
): MatrixPoint | null => {
  const { latitude, longitude } = (value ?? {}) as Record<string, unknown>;
  return typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude)
    ? {
        placeId:
          typeof placeId === 'string' && placeId.trim() !== '' ? placeId : null,
        latitude,
        longitude,
      }
    : null;
};

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const getKilometers = (from: MatrixPoint, to: MatrixPoint) => {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
};

const toFixtureMatrix = (origins: MatrixPoint[], destinations: MatrixPoint[]) =>
  origins.map((origin) =>
    destinations.map((destination) =>
      Math.max(
        1,
        Math.round(getKilometers(origin, destination) / KM_PER_MINUTE),
      ),
    ),
  );

const toResult = (
  originIds: string[],
  destinationIds: string[],
  matrix: (number | null)[][],
): WaypointRouteMatrixResult => ({
  minutes: Object.fromEntries(
    originIds.map((ideaId, row) => [
      ideaId,
      Object.fromEntries(
        destinationIds.map((criterionId, column) => [
          criterionId,
          matrix[row][column],
        ]),
      ),
    ]),
  ),
  skipped: null,
});

const wasRefused = (error: unknown) =>
  (error instanceof RouteMatrixFailure && error.status !== 200) ||
  (error instanceof ProviderFailure && error.reason === 'network_TypeError');

const skip = (
  skipped: WaypointRouteMatrixSkipped,
): WaypointRouteMatrixResult => ({
  minutes: {},
  skipped,
});

/** Drive minutes from a trip's stay ideas to the places on its "time to" criteria, for a signed-in trip member. Nothing is stored: only the usage counters are written. */
export const getWaypointRouteMatrix = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request): Promise<WaypointRouteMatrixResult> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to measure drive times.',
      );
    }
    const { tripId, ideaIds, criterionIds } = parseInput(request.data);
    await assertGateOpen(
      request,
      'waypoint',
      'easier-planning',
      'testing',
      'The new planning screens are not turned on for you yet.',
    );

    const firestore = getFirestore();
    const tripSnapshot = await firestore
      .doc(`apps/waypoint/trips/${tripId}`)
      .get();
    const trip = tripSnapshot.data();
    if (!trip) {
      throw new HttpsError('not-found', "We couldn't find this trip.");
    }
    if (!getMemberUids(trip).includes(uid)) {
      throw new HttpsError(
        'permission-denied',
        "You can't measure drive times for this trip.",
      );
    }

    const ideaSnapshots = await Promise.all(
      ideaIds.map((id) =>
        firestore.doc(`apps/waypoint/trips/${tripId}/ideas/${id}`).get(),
      ),
    );
    const origins = ideaSnapshots.flatMap((snapshot) => {
      const point =
        snapshot.get('ideaType') === 'STAY'
          ? toPoint(snapshot.get('stay.candidate.location'))
          : null;
      return point ? [{ id: snapshot.id, point }] : [];
    });
    const criteria: unknown[] = Array.isArray(trip.stayCriteria)
      ? trip.stayCriteria
      : [];
    const destinations = criteria.flatMap((criterion) => {
      const { id, kind, place } = (criterion ?? {}) as Record<string, unknown>;
      const point =
        kind === 'TIME_TO' &&
        typeof id === 'string' &&
        criterionIds.includes(id)
          ? toPoint(place, (place as Record<string, unknown>)?.placeId)
          : null;
      return point ? [{ id, point }] : [];
    });

    const elements = origins.length * destinations.length;
    if (elements === 0) return { minutes: {}, skipped: null };
    const originIds = origins.map((origin) => origin.id);
    const destinationIds = destinations.map(
      (destination) => destination.id as string,
    );
    const originPoints = origins.map((origin) => origin.point);
    const destinationPoints = destinations.map(
      (destination) => destination.point,
    );

    if (isRunningInEmulator()) {
      return toResult(
        originIds,
        destinationIds,
        toFixtureMatrix(originPoints, destinationPoints),
      );
    }

    const apiKey = await readSecret(KEY_NAME, AbortSignal.timeout(4_000));
    if (apiKey === null) {
      if (!hasLoggedNoKey) {
        hasLoggedNoKey = true;
        logger.warn('waypoint.routeMatrix.noKey');
      }
      return skip('NO_KEY');
    }

    const usage = {
      service: 'googleMaps',
      sku: 'routeMatrixEssentials',
      units: elements,
      uid,
      now: Date.now(),
    };
    const reservation = await reserveUsage(firestore, {
      ...usage,
      monthlyCap: readCap(process.env.WAYPOINT_ROUTE_MATRIX_MONTHLY_CAP, 9500),
      dailyPersonCap: readCap(
        process.env.WAYPOINT_ROUTE_MATRIX_DAILY_PERSON_CAP,
        300,
      ),
    }).catch((error: unknown) => {
      logger.warn('waypoint.routeMatrix.reserveFailed', {
        name: (error as Error)?.name ?? 'Error',
      });
      return null;
    });
    if (reservation === null) return skip('FAILED');
    if (!reservation.allowed) {
      return skip(reservation.reason === 'MONTH' ? 'MONTH_CAP' : 'PERSON_CAP');
    }

    try {
      const matrix = await computeDriveMatrix({
        apiKey,
        origins: originPoints,
        destinations: destinationPoints,
        fetch: fetchLike,
        signal: AbortSignal.timeout(12_000),
      });
      return toResult(originIds, destinationIds, matrix);
    } catch (error) {
      if (
        error instanceof RouteMatrixFailure &&
        (error.status === 401 || error.status === 403)
      ) {
        readSecret.forget(KEY_NAME);
      }
      logger.warn('waypoint.routeMatrix.failed', {
        name: (error as Error)?.name ?? 'Error',
        status: error instanceof RouteMatrixFailure ? error.status : null,
      });
      if (wasRefused(error)) {
        await releaseUsage(firestore, usage).catch(() => {
          logger.warn('waypoint.routeMatrix.releaseFailed');
        });
      }
      return skip('FAILED');
    }
  },
);

export default getWaypointRouteMatrix;
