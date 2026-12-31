import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase, type Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { nameForOthers } from './invites.js';
import {
  addPlaceFromSpot,
  placeAddedPush,
  type SpotPlaceStore,
} from './placeFromSpot.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const store = (root: Reference): SpotPlaceStore => ({
  read: async (path) => (await root.child(path).get()).val(),
  update: async (values) => {
    await root.update(values);
  },
  create: async (path, value) => {
    let isFirst = false;
    await root.child(path).transaction(
      (now: unknown) => {
        isFirst = now === null;
        return now === null ? value : now;
      },
      undefined,
      false,
    );
    return isFirst;
  },
});

/**
 * Signed in, App Check. `{ cid, pid, uid, place }` → `{ name }`: adds the caller's place to one circle from where `uid`
 * is now, and notifies `uid` once (placeFromSpot.ts). Refused with `failed-precondition` and a `reason`.
 */
export const addWaybiPlaceFromSpot = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 30,
    enforceAppCheck: !isRunningInEmulator(),
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const root = getDatabase().ref();
    // From their account, not the token, whose name can be an old one (inviteCallables.ts).
    const adder = {
      uid,
      name: nameForOthers((await getAuth().getUser(uid)).displayName),
    };
    const input = (request.data ?? {}) as Record<
      'cid' | 'pid' | 'uid' | 'place',
      unknown
    >;
    const result = await addPlaceFromSpot(
      store(root),
      adder,
      input,
      Date.now(),
    );
    if (!result.ok) {
      logger.info('waybi.placeFromSpot.refused', { reason: result.reason });
      throw new HttpsError('failed-precondition', 'Not added.', {
        reason: result.reason,
      });
    }
    if (result.isNew) {
      try {
        const push = placeAddedPush(
          adder,
          String(input.pid),
          result.placeName,
          result.circleName,
        );
        const { sent } = await pushToWaybi(root, [String(input.uid)], push);
        logger.info('waybi.placeFromSpot.added', { sent });
      } catch (error) {
        // The place is in. The card on their map still tells them the next time they're there with Waybi open.
        logger.warn('waybi.placeFromSpot.pushFailed', {
          code: (error as { code?: string })?.code ?? 'unknown',
        });
      }
    }
    return { name: result.placeName };
  },
);
