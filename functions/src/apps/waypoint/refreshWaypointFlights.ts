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
  type FoundFlight,
} from '../../flights/flightProvider.js';
import {
  getNextFlightCheckAt,
  pickClosestFlight,
} from '../../flights/refreshSchedule.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import type { FetchLike } from '../../imageSearch/types.js';
import { getTripFlightLegs } from './flightLegs.js';
import {
  ensureTripFlightDocs,
  removeFlightDocIfUnused,
} from './trackWaypointFlights.js';

if (getApps().length === 0) {
  initializeApp();
}

const KEY_NAME = 'AEROAPI_KEY';
const BATCH_SIZE = 8;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const RETRY_MS = 10 * MINUTE_MS;
const MAX_FAILURES = 6;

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
  forgetKey?: () => void;
  provider: FlightProvider;
  now: number;
}

type Outcome = 'DONE' | 'STOP';

const isGone = (error: unknown) => (error as { code?: unknown })?.code === 5;

const describeFailure = (error: unknown) =>
  error instanceof FlightFailure
    ? { kind: error.kind as string, status: error.status || null }
    : { kind: 'ERROR', status: null };

const refreshOne = async (
  { firestore, provider, forgetKey, now }: RefreshDeps,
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
  const legs =
    trip && travel
      ? getTripFlightLegs(
          trip,
          travel.docs.map((doc) => doc.data()),
        )
      : [];
  if (!legs.some((leg) => leg.id === snapshot.id)) {
    if (legs.length > 0)
      await ensureTripFlightDocs(firestore, tripId, legs, now);
    await removeFlightDocIfUnused(firestore, tripId, snapshot.id);
    return 'DONE';
  }

  const legDepartAt = num(data.legDepartAt);
  const legArriveAt = num(data.legArriveAt);
  const checks = num(data.checks) ?? 0;
  const failures = num(data.failures) ?? 0;
  const previousStatus = (data.status ?? null) as FlightStatusWord | null;
  const anchor = legDepartAt ?? legArriveAt;
  const getNext = (
    fields: DocumentData,
    nextChecks: number,
    nextStatus: FlightStatusWord | null,
  ) =>
    getNextFlightCheckAt({
      departAt: (fields.departAt ?? data.departAt ?? legDepartAt) as
        number | null,
      arriveAt: (fields.arriveAt ?? data.arriveAt ?? legArriveAt) as
        number | null,
      checks: nextChecks,
      status: nextStatus,
      now,
    });
  const finish = (fields: DocumentData, nextStatus: FlightStatusWord | null) =>
    snapshot.ref.update({
      ...fields,
      checkedAt: now,
      checks: checks + 1,
      failures: 0,
      lastFailure: null,
      nextRefreshAt: getNext(fields, checks + 1, nextStatus),
      updatedAt: now,
    });
  const fail = (kind: string, status: number | null) => {
    const retryAt = getNext({}, checks, previousStatus);
    return snapshot.ref.update({
      failures: failures + 1,
      lastFailure: { kind, status, at: now },
      nextRefreshAt:
        failures + 1 >= MAX_FAILURES || retryAt === null
          ? null
          : Math.max(retryAt, now + RETRY_MS),
      updatedAt: now,
    });
  };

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

  const result = await provider
    .findFlights(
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
    )
    .then(
      (flights) => ({ flights, error: null }),
      (error: unknown) => ({ flights: [] as FoundFlight[], error }),
    );
  const isRefused = result.error !== null && wasFlightCallRefused(result.error);
  const release = () =>
    releaseFlightSpend(firestore, spend).catch(() => {
      logger.warn('waypoint.flightRefresh.releaseFailed');
    });

  const settle = async (): Promise<Outcome> => {
    if (result.error !== null) {
      const { kind, status } = describeFailure(result.error);
      logger.warn('waypoint.flightRefresh.failed', {
        name: (result.error as Error)?.name ?? 'Error',
        status,
      });
      if (isRefused) await release();
      if (status === 401 || status === 403 || status === 429) {
        if (status !== 429) forgetKey?.();
        return 'STOP';
      }
      await fail(kind, status);
      return 'DONE';
    }
    const found = pickClosestFlight(result.flights, legDepartAt, legArriveAt);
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
    return 'DONE';
  };
  return settle().catch((error: unknown): Outcome => {
    if (!isGone(error)) throw error;
    return 'DONE';
  });
};

const deferBroken = (snapshot: QueryDocumentSnapshot, now: number) => {
  const failures = (num(snapshot.get('failures')) ?? 0) + 1;
  return snapshot.ref
    .update({
      failures,
      lastFailure: { kind: 'ERROR', status: null, at: now },
      nextRefreshAt: failures >= MAX_FAILURES ? null : now + HOUR_MS,
      updatedAt: now,
    })
    .catch((error: unknown) => {
      if (!isGone(error)) logger.warn('waypoint.flightRefresh.deferFailed');
    });
};

/** One sweep over the flights due for a look, oldest first; a failed look moves only that flight's next look on, and a missing or refused key, a rate limit or a spent budget leaves every flight waiting. */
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
      async (error: unknown): Promise<Outcome> => {
        logger.warn('waypoint.flightRefresh.itemFailed', {
          name: (error as Error)?.name ?? 'Error',
        });
        await deferBroken(ours[index], now);
        return 'DONE';
      },
    );
    if (outcome === 'STOP') {
      logger.warn('waypoint.flightRefresh.stopped', {
        dueLeft: ours.length - index,
      });
      return checked;
    }
    return run(index + 1, checked + 1);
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
      forgetKey: () => readSecret.forget(KEY_NAME),
      provider: isEmulator ? fixtureFlightProvider : aeroApiProvider,
      now: Date.now(),
    });
    logger.info('waypoint.flightRefresh', result);
  },
);

export default refreshWaypointFlights;
