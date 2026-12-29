import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { nameForOthers } from './invites.js';
import { lookPush, MAX_PEOPLE_AT_ONCE, recordLook } from './lookCount.js';
import { errorCode, lookStore } from './lookCountAdmin.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Signed in, App Check. The viewer's phone says whose spot they looked at: `people`, and `kind`, `seen` (in clear view
 * on the map) or `opened` (lookCount.ts). Counts each and notifies those who asked for it. Always answers
 * `{ ok: true }` to a well-formed call, whatever was decided, so the answer never tells of a block, a break or a level.
 */
export const noteWaybiLooks = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 30,
    enforceAppCheck: !isRunningInEmulator(),
  },
  async (request) => {
    const viewer = request.auth?.uid;
    if (!viewer) throw new HttpsError('unauthenticated', 'Sign in first.');
    const { people, kind } = (request.data ?? {}) as Record<string, unknown>;
    if (
      !Array.isArray(people) ||
      people.length === 0 ||
      people.length > MAX_PEOPLE_AT_ONCE ||
      !people.every((uid): uid is string => typeof uid === 'string' && UID.test(uid)) ||
      (kind !== 'seen' && kind !== 'opened')
    )
      throw new HttpsError('invalid-argument', 'Who was looked at is missing.');
    const root = getDatabase().ref();
    const nowMs = Date.now();
    const results = await Promise.all(
      [...new Set(people)].map(async (person) => {
        try {
          return {
            person,
            ...(await recordLook(lookStore(root), viewer, person, kind, nowMs)),
          };
        } catch (error) {
          logger.warn('waybi.looked.notCounted', { code: errorCode(error) });
          return { person, counted: false, notify: false };
        }
      }),
    );
    const toNotify = results.filter(({ notify }) => notify);
    if (toNotify.length > 0) {
      try {
        const { displayName } = await getAuth().getUser(viewer);
        await pushToWaybi(
          root,
          toNotify.map(({ person }) => person),
          lookPush(nameForOthers(displayName) ?? '', viewer),
        );
      } catch (error) {
        logger.warn('waybi.looked.pushFailed', { code: errorCode(error) });
      }
    }
    logger.info('waybi.looked', {
      kind,
      counted: results.filter(({ counted }) => counted).length,
      notified: toNotify.length,
    });
    return { ok: true };
  },
);
