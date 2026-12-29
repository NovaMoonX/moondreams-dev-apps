import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase, type Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { isRunningInEmulator } from '../../emulator.js';
import { nameForOthers } from './invites.js';
import {
  clearOver,
  lookPush,
  MAX_PEOPLE_AT_ONCE,
  recordLook,
  whoLookedPath,
  type LookCount,
  type LookCountStore,
} from './lookCount.js';
import { shallowKeys } from './prunePoints.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;

const store = (root: Reference): LookCountStore => ({
  read: async (path) => (await root.child(path).get()).val(),
  change: async (path, update) => {
    // The first pass may run on a cached null, and giving up there would leave a real record unread: "leave it"
    // returns what it was given, so the server's value decides.
    let changed = false;
    const result = await root.child(path).transaction(
      (now: LookCount | null) => {
        const next = update(now);
        changed = next !== undefined;
        return next ?? now;
      },
      undefined,
      false,
    );
    return result.committed && changed;
  },
  removeOver: async (person, viewers, isStillOver) => {
    // Each in a transaction that gives up if a look today replaced the record meanwhile.
    const results = await Promise.all(
      viewers.map((viewer) =>
        root
          .child(whoLookedPath(person, viewer))
          .transaction(
            (now: unknown) => (now === null || isStillOver(now) ? null : now),
            undefined,
            false,
          ),
      ),
    );
    return results.filter(({ snapshot }) => !snapshot.exists()).length;
  },
});

const codeOf = (error: unknown) =>
  (error as { code?: string })?.code ?? 'unknown';

/**
 * Signed in, App Check. The viewer's phone says whose spot they looked at: `people`, and `kind`, `seen` (in clear view on the
 * map) or `opened` (lookCount.ts). Counts each and notifies those who asked for it. Always answers `{ ok: true }` to a
 * well-formed call, whatever was decided, so the answer never tells of a block, a break or a level.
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
            ...(await recordLook(store(root), viewer, person, kind, nowMs)),
          };
        } catch (error) {
          logger.warn('waybi.looked.notCounted', { code: codeOf(error) });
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
        logger.warn('waybi.looked.pushFailed', { code: codeOf(error) });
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

/**
 * Deletes the counts of days that are over, every hour, so yesterday's are gone within about an hour of midnight where
 * the person looked at lives. The app shows today's only in any case. One person's that can't be read or deleted is
 * tried again the next hour, and stops nobody else's; the log says how many are left.
 */
export const clearOldWaybiLooks = onSchedule(
  {
    schedule: 'every 60 minutes',
    region: 'us-central1',
    timeoutSeconds: 540,
  },
  async () => {
    const root = getDatabase().ref();
    const nowMs = Date.now();
    const people = await shallowKeys(root, 'waybi/whoLooked');
    const { removed, failed } = await clearOver(store(root), people, nowMs, (error) =>
      logger.warn('waybi.looked.notCleared', { code: codeOf(error) }),
    );
    if (failed > 0) logger.error('waybi.looked.leftBehind', { failed });
    logger.info('waybi.looked.cleared', { people: people.length, removed });
  },
);
