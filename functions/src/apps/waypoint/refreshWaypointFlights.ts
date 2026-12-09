import { getApps, initializeApp } from 'firebase-admin/app';
import {
  getFirestore,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { isRunningInEmulator } from '../../emulator.js';
import { aeroApiProvider } from '../../flights/aeroApi.js';
import {
  REFRESH_UID,
  releaseFlightSpend,
  reserveFlightSpend,
} from '../../flights/flightBudget.js';
import { fixtureFlightProvider } from '../../flights/fixtureFlights.js';
import {
  FlightFailure,
  wasFlightCallRefused,
  type FlightProvider,
  type FlightStatusWord,
} from '../../flights/flightProvider.js';
import {
  getNextFlightCheckAt,
  pickClosestFlight,
} from '../../flights/refreshSchedule.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import type { FetchLike } from '../../imageSearch/types.js';
import { getFlightLegs } from './flightLegs.js';

if (getApps().length === 0) {
  initializeApp();
}

const KEY_NAME = 'AEROAPI_KEY';
const BATCH_SIZE = 8;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });
const loggedOnce = new Set<string>();

const logOnce = (key: string, level: 'info' | 'warn') => {
  if (loggedOnce.has(key)) return;
  loggedOnce.add(key);
  logger[level](key);
};

const num = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const isOurPath = (path: string) => {
  const parts = path.split('/');
  return (
    parts.length === 6 &&
    parts[0] === 'apps' &&
    parts[1] === 'waypoint' &&
    parts[2] === 'trips' &&
    parts[4] === 'flights'
  );
};

interface RefreshDeps {
  firestore: Firestore;
  readKey: () => Promise<string | null>;
  provider: FlightProvider;
  now: number;
}

type Outcome = 'DONE' | 'STOP';

const refreshOne = async (
  { firestore, provider, now }: RefreshDeps,
  apiKey: string,
  snapshot: QueryDocumentSnapshot,
): Promise<Outcome> => {
  const data: DocumentData = snapshot.data();
  const tripId = snapshot.ref.path.split('/')[3];
  const trip = (
    await firestore.doc(`apps/waypoint/trips/${tripId}`).get()
  ).data();
  const travel = trip
    ? await firestore
        .collection(`apps/waypoint/trips/${tripId}/travelInfo`)
        .get()
    : null;
  const isUsed =
    trip !== undefined &&
    travel !== null &&
    travel.docs.some((doc) =>
      getFlightLegs(trip, doc.data()).some((leg) => leg.id === snapshot.id),
    );
  if (!isUsed) {
    await snapshot.ref.delete();
    return 'DONE';
  }

  const legDepartAt = num(data.legDepartAt);
  const legArriveAt = num(data.legArriveAt);
  const checks = num(data.checks) ?? 0;
  const previousStatus = (data.status ?? null) as FlightStatusWord | null;
  const anchor = legDepartAt ?? legArriveAt;
  const finish = (fields: DocumentData, nextStatus: FlightStatusWord | null) =>
    snapshot.ref.update({
      ...fields,
      checkedAt: now,
      checks: checks + 1,
      nextRefreshAt: getNextFlightCheckAt({
        departAt: (fields.departAt ?? data.departAt ?? legDepartAt) as
          number | null,
        arriveAt: (fields.arriveAt ?? data.arriveAt ?? legArriveAt) as
          number | null,
        checks: checks + 1,
        status: nextStatus,
        now,
      }),
      updatedAt: now,
    });

  const windowStart =
    anchor === null
      ? null
      : Math.max(anchor - 12 * HOUR_MS, now - 10 * DAY_MS + 5 * MINUTE_MS);
  const windowEnd =
    anchor === null
      ? null
      : Math.min(anchor + 12 * HOUR_MS, now + 48 * HOUR_MS - 5 * MINUTE_MS);
  const plan =
    windowStart !== null && windowEnd !== null && windowEnd > windowStart
      ? provider.planQuery(windowStart, windowEnd, now)
      : null;
  if (
    plan === null ||
    plan.endpoint !== 'LIVE' ||
    windowStart === null ||
    windowEnd === null
  ) {
    await finish({}, previousStatus);
    return 'DONE';
  }

  const spend = { costMills: plan.costMills, uid: REFRESH_UID, now };
  const reservation = await reserveFlightSpend(firestore, spend);
  if (!reservation.allowed) {
    logOnce('waypoint.flightRefresh.capReached', 'info');
    return 'STOP';
  }

  try {
    const flights = await provider.findFlights(
      {
        airlineIata: String(data.airlineIata ?? ''),
        flightNumber: String(data.flightNumber ?? ''),
        date: String(data.date ?? ''),
        windowStart,
        windowEnd,
      },
      plan.endpoint,
      apiKey,
      AbortSignal.timeout(8_000),
    );
    const found = pickClosestFlight(flights, legDepartAt, legArriveAt);
    if (found === null) {
      await finish({}, previousStatus);
      return 'DONE';
    }
    const departAt =
      found.actualDepartAt ??
      found.estimatedDepartAt ??
      found.scheduledDepartAt;
    const arriveAt =
      found.actualArriveAt ??
      found.estimatedArriveAt ??
      found.scheduledArriveAt;
    await finish(
      {
        status: found.status,
        departAt: departAt ?? num(data.departAt),
        arriveAt: arriveAt ?? num(data.arriveAt),
        departDelayMinutes: found.departDelayMinutes,
        arriveDelayMinutes: found.arriveDelayMinutes,
      },
      found.status,
    );
  } catch (error) {
    logger.warn('waypoint.flightRefresh.failed', {
      name: (error as Error)?.name ?? 'Error',
      status: error instanceof FlightFailure ? error.status : null,
    });
    if (wasFlightCallRefused(error)) {
      await releaseFlightSpend(firestore, spend).catch(() => {
        logger.warn('waypoint.flightRefresh.releaseFailed');
      });
    }
    await finish({}, previousStatus);
  }
  return 'DONE';
};

/** One sweep over the flights due for a look, oldest first; each failure still counts as a check so nothing loops. */
export async function runFlightRefresh(deps: RefreshDeps) {
  const { firestore, readKey, now } = deps;
  const apiKey = await readKey();
  if (apiKey === null) {
    logOnce('waypoint.flightRefresh.noKey', 'warn');
    return { checked: 0 };
  }
  const due = await firestore
    .collectionGroup('flights')
    .where('nextRefreshAt', '<=', now)
    .orderBy('nextRefreshAt')
    .limit(BATCH_SIZE)
    .get();
  const ours = due.docs.filter((doc) => isOurPath(doc.ref.path));

  const run = async (index: number, checked: number): Promise<number> => {
    if (index >= ours.length) return checked;
    const outcome = await refreshOne(deps, apiKey, ours[index]).catch(
      (error: unknown): Outcome => {
        logger.warn('waypoint.flightRefresh.itemFailed', {
          name: (error as Error)?.name ?? 'Error',
        });
        return 'DONE';
      },
    );
    return outcome === 'STOP' ? checked : run(index + 1, checked + 1);
  };
  return { checked: await run(0, 0) };
}

/** Looks up the flights a trip's journeys name as their time comes near, so a delay shows without anyone asking. */
export const refreshWaypointFlights = onSchedule(
  { schedule: 'every 10 minutes', region: 'us-central1', timeoutSeconds: 120 },
  async () => {
    const isEmulator = isRunningInEmulator();
    const result = await runFlightRefresh({
      firestore: getFirestore(),
      readKey: isEmulator
        ? async () => 'emulator'
        : () => readSecret(KEY_NAME, AbortSignal.timeout(4_000)),
      provider: isEmulator ? fixtureFlightProvider : aeroApiProvider,
      now: Date.now(),
    });
    logger.info('waypoint.flightRefresh', result);
  },
);

export default refreshWaypointFlights;
