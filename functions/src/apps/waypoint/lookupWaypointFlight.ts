import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { aeroApiProvider } from '../../flights/aeroApi.js';
import { fixtureFlightProvider } from '../../flights/fixtureFlights.js';
import {
  releaseFlightSpend,
  reserveFlightSpend,
} from '../../flights/flightBudget.js';
import {
  FlightFailure,
  MAX_FLIGHTS,
  readFlightIdent,
  wasFlightCallRefused,
  type FlightProvider,
  type FoundFlight,
} from '../../flights/flightProvider.js';
import { assertGateOpen } from '../../gates/assertGateOpen.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import type { FetchLike } from '../../imageSearch/types.js';
import { getMemberUids } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const KEY_NAME = 'AEROAPI_KEY';
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface WaypointFlightLookupInput {
  airlineIata: string;
  flightNumber: string;
  date: string;
}

export type WaypointFlightLookupSkipped =
  'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'TOO_FAR' | 'FAILED';

export interface WaypointFlightLookupResult {
  flights: FoundFlight[];
  skipped: WaypointFlightLookupSkipped | null;
}

const loggedOnce = new Set<string>();

const logOnce = (key: string, level: 'info' | 'warn') => {
  if (loggedOnce.has(key)) return;
  loggedOnce.add(key);
  logger[level](key);
};

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });

const invalid = () =>
  new HttpsError(
    'invalid-argument',
    "We couldn't read that flight. Check the airline and number and try again.",
  );

const isRealDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);

/** Reads and cleans the airline, flight number and day; anything else is refused. */
export function parseFlightInput(data: unknown): WaypointFlightLookupInput & {
  tripId: string;
} {
  const payload = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';
  const tripId = text(payload.tripId);
  const ident = readFlightIdent(payload.airlineIata, payload.flightNumber);
  const date = text(payload.date);
  if (!tripId || ident === null || !isRealDate(date)) {
    throw invalid();
  }
  return { tripId, ...ident, date };
}

const getLocalDate = (epoch: number, zone: string) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(epoch));
  } catch {
    return null;
  }
};

const departsOn = (
  flight: FoundFlight,
  date: string,
  fallbackZone: string | null,
) => {
  const zone = flight.origin?.zone ?? fallbackZone;
  return (
    zone === null ||
    flight.scheduledDepartAt === null ||
    (getLocalDate(flight.scheduledDepartAt, zone) ?? date) === date
  );
};

interface LookupDeps {
  firestore: Firestore;
  readKey: () => Promise<string | null>;
  forgetKey?: () => void;
  provider: FlightProvider;
  now: number;
  uid: string;
  tripZone: string | null;
  input: WaypointFlightLookupInput;
}

const skip = (
  skipped: WaypointFlightLookupSkipped,
): WaypointFlightLookupResult => ({
  flights: [],
  skipped,
});

/** Looks one flight up for a day and settles what the budget allows; stores nothing but the usage counters, and with no key asks nobody and reserves nothing. */
export async function lookupFlight({
  firestore,
  readKey,
  forgetKey,
  provider,
  now,
  uid,
  tripZone,
  input,
}: LookupDeps): Promise<WaypointFlightLookupResult> {
  const dayStart = Date.parse(`${input.date}T00:00:00Z`);
  const windowStart = dayStart - 14 * HOUR_MS;
  const windowEnd = dayStart + DAY_MS + 12 * HOUR_MS;
  const plan = provider.planQuery(windowStart, windowEnd, now);
  if (plan === null) return skip('TOO_FAR');

  const apiKey = await readKey();
  if (apiKey === null) {
    logOnce('waypoint.flightLookup.noKey', 'warn');
    return skip('NO_KEY');
  }

  const spend = { costMills: plan.costMills, uid, now };
  const reservation = await reserveFlightSpend(firestore, spend).catch(
    (error: unknown) => {
      logger.warn('waypoint.flightLookup.reserveFailed', {
        name: (error as Error)?.name ?? 'Error',
      });
      return null;
    },
  );
  if (reservation === null) return skip('FAILED');
  if (!reservation.allowed) {
    logOnce(`waypoint.flightLookup.${reservation.reason}`, 'info');
    return skip(reservation.reason === 'MONTH' ? 'MONTH_CAP' : 'PERSON_CAP');
  }

  try {
    const found = await provider.findFlights(
      {
        airlineIata: input.airlineIata,
        flightNumber: input.flightNumber,
        date: input.date,
        windowStart,
        windowEnd,
      },
      plan.endpoint,
      apiKey,
      AbortSignal.timeout(8_000),
    );
    return {
      flights: found
        .filter((flight) => departsOn(flight, input.date, tripZone))
        .slice(0, MAX_FLIGHTS),
      skipped: null,
    };
  } catch (error) {
    const status = error instanceof FlightFailure ? error.status : null;
    if (status === 401 || status === 403) forgetKey?.();
    logger.warn('waypoint.flightLookup.failed', {
      name: (error as Error)?.name ?? 'Error',
      status,
    });
    if (wasFlightCallRefused(error)) {
      await releaseFlightSpend(firestore, spend).catch(() => {
        logger.warn('waypoint.flightLookup.releaseFailed');
      });
    }
    return skip('FAILED');
  }
}

/** Looks up one flight on a day for a signed-in trip member. Nothing is stored: only the usage counters are written. */
export const lookupWaypointFlight = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request): Promise<WaypointFlightLookupResult> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to look up a flight.',
      );
    }
    const { tripId, ...input } = parseFlightInput(request.data);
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
        "You can't look up flights for this trip.",
      );
    }

    const isEmulator = isRunningInEmulator();
    return lookupFlight({
      firestore,
      readKey: isEmulator
        ? async () => 'emulator'
        : () => readSecret(KEY_NAME, AbortSignal.timeout(4_000)),
      forgetKey: () => readSecret.forget(KEY_NAME),
      provider: isEmulator ? fixtureFlightProvider : aeroApiProvider,
      now: Date.now(),
      uid,
      tripZone:
        typeof trip.timezone === 'string' && trip.timezone !== ''
          ? trip.timezone
          : null,
      input,
    });
  },
);

export default lookupWaypointFlight;
