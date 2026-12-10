import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { assertGateOpen } from '../../gates/assertGateOpen.js';
import {
  fetchPlaceDetails,
  isPlaceId,
  PlaceDetailsFailure,
  type OpeningPeriod,
} from '../../googleMaps/placeDetails.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import { ProviderFailure, type FetchLike } from '../../imageSearch/types.js';
import { readCap } from '../../imageSearch/usage.js';
import { releaseUsage, reserveUsage } from '../../usage/reserveUsage.js';
import { getMemberUids } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const KEY_NAME = 'GOOGLE_MAPS_SERVER_KEY';

export interface WaypointPlaceDetailsInput {
  tripId: string;
  placeId: string;
}

export type WaypointPlaceDetailsSkipped =
  'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'FAILED';

export interface WaypointPlaceDetailsResult {
  website: string | null;
  periods: OpeningPeriod[];
  skipped: WaypointPlaceDetailsSkipped | null;
}

let hasLoggedNoKey = false;

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });

const invalid = () =>
  new HttpsError(
    'invalid-argument',
    "We couldn't tell which place to look up. Please try again.",
  );

function parseInput(data: unknown): WaypointPlaceDetailsInput {
  const payload = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';
  const tripId = text(payload.tripId);
  const placeId = text(payload.placeId);
  if (!tripId || !isPlaceId(placeId)) throw invalid();
  return { tripId, placeId };
}

const EMULATOR_PERIODS: OpeningPeriod[] = [
  ...[1, 2, 3, 4, 5, 6].map((day) => ({
    openDay: day,
    openTime: '11:00',
    closeDay: day,
    closeTime: '21:00',
  })),
  { openDay: 0, openTime: '12:00', closeDay: 0, closeTime: '18:00' },
];

const wasRefused = (error: unknown) =>
  (error instanceof PlaceDetailsFailure && error.status !== 200) ||
  (error instanceof ProviderFailure && error.reason === 'network_TypeError');

const skip = (
  skipped: WaypointPlaceDetailsSkipped,
): WaypointPlaceDetailsResult => ({ website: null, periods: [], skipped });

/** A place's website and opening hours for a signed-in trip member. Nothing is stored: only the usage counters are written. */
export const getWaypointPlaceDetails = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request): Promise<WaypointPlaceDetailsResult> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to look up a place.',
      );
    }
    const { tripId, placeId } = parseInput(request.data);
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
        "You can't look up places for this trip.",
      );
    }

    if (isRunningInEmulator()) {
      return {
        website: 'https://www.example.com/',
        periods: EMULATOR_PERIODS,
        skipped: null,
      };
    }

    const apiKey = await readSecret(KEY_NAME, AbortSignal.timeout(4_000));
    if (apiKey === null) {
      if (!hasLoggedNoKey) {
        hasLoggedNoKey = true;
        logger.warn('waypoint.placeDetails.noKey');
      }
      return skip('NO_KEY');
    }

    const usage = {
      service: 'googleMaps',
      sku: 'placeDetailsEnterprise',
      units: 1,
      uid,
      now: Date.now(),
    };
    const reservation = await reserveUsage(firestore, {
      ...usage,
      monthlyCap: readCap(process.env.WAYPOINT_PLACE_DETAILS_MONTHLY_CAP, 950),
      dailyPersonCap: readCap(
        process.env.WAYPOINT_PLACE_DETAILS_DAILY_PERSON_CAP,
        60,
      ),
    }).catch((error: unknown) => {
      logger.warn('waypoint.placeDetails.reserveFailed', {
        name: (error as Error)?.name ?? 'Error',
      });
      return null;
    });
    if (reservation === null) return skip('FAILED');
    if (!reservation.allowed) {
      return skip(reservation.reason === 'MONTH' ? 'MONTH_CAP' : 'PERSON_CAP');
    }

    try {
      const details = await fetchPlaceDetails({
        apiKey,
        placeId,
        fetch: fetchLike,
        signal: AbortSignal.timeout(12_000),
      });
      return {
        website: details.websiteUri,
        periods: details.periods ?? [],
        skipped: null,
      };
    } catch (error) {
      if (
        error instanceof PlaceDetailsFailure &&
        (error.status === 401 || error.status === 403)
      ) {
        readSecret.forget(KEY_NAME);
      }
      logger.warn('waypoint.placeDetails.failed', {
        name: (error as Error)?.name ?? 'Error',
        status: error instanceof PlaceDetailsFailure ? error.status : null,
      });
      if (wasRefused(error)) {
        await releaseUsage(firestore, usage).catch(() => {
          logger.warn('waypoint.placeDetails.releaseFailed');
        });
      }
      return skip('FAILED');
    }
  },
);

export default getWaypointPlaceDetails;
