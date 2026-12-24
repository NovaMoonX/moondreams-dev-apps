import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import {
  cancelDeletion,
  requestDeletion,
  type PlacesChoice,
} from './accountDeletion.js';
import { adminStore } from './deletionAdmin.js';

const CALLABLE_OPTIONS = {
  region: 'us-central1',
  timeoutSeconds: 30,
  // A dev build's debug App Check token is unknown to production, so the emulators skip the check; deployed, it holds.
  enforceAppCheck: !isRunningInEmulator(),
} as const;

function signedIn(auth: { uid: string } | undefined): string {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  return auth.uid;
}

/** `{ places }` as the app sends it: `leave` or `take`; anything else (sent only when the person has places in a circle) counts as `take`. */
export function placesChoiceOf(data: unknown): PlacesChoice {
  const places =
    typeof data === 'object' && data !== null
      ? (data as Record<string, unknown>).places
      : undefined;
  return places === 'leave' ? 'leave' : 'take';
}

/**
 * Asks for the caller's Waybi account to be deleted in 14 days (or returns the request already standing), with what
 * happens to their places in their circles.
 */
export const requestWaybiAccountDeletion = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const uid = signedIn(request.auth);
    try {
      const record = await requestDeletion(
        adminStore(),
        uid,
        Date.now(),
        placesChoiceOf(request.data),
      );
      logger.info('waybi.deletion.requested', { uid: uid.slice(0, 4) });
      return { requestedAt: record.requestedAt, deleteAt: record.deleteAt };
    } catch (error) {
      logger.error('waybi.deletion.requestFailed', {
        name: error instanceof Error ? error.name : 'unknown',
      });
      throw new HttpsError(
        'internal',
        'The deletion request could not be saved.',
      );
    }
  },
);

/** Takes the caller's deletion request back, until the sweep has started deleting. */
export const cancelWaybiAccountDeletion = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const uid = signedIn(request.auth);
    const outcome = await cancelDeletion(adminStore(), uid).catch(
      (error: unknown) => {
        logger.error('waybi.deletion.cancelFailed', {
          name: error instanceof Error ? error.name : 'unknown',
        });
        throw new HttpsError(
          'internal',
          'The deletion request could not be cancelled.',
        );
      },
    );
    if (outcome === 'started')
      throw new HttpsError(
        'failed-precondition',
        'Deleting has already started.',
        { reason: 'already-deleting' },
      );
    logger.info('waybi.deletion.cancelled', { uid: uid.slice(0, 4), outcome });
    return { cancelled: true };
  },
);
