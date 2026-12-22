import { getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { pruneOldPoints, type RetentionStore } from './pointRetention.js';

if (getApps().length === 0) {
  initializeApp();
}

const store = (): RetentionStore => {
  const root = getDatabase().ref();
  return {
    // A shallow read would be lighter, but the Admin SDK has none; each live record is one small spot.
    owners: async () =>
      Object.keys((await root.child('waybi/live').get()).val() ?? {}).sort(),
    keysUpTo: async (uid, lastKey, limit) =>
      Object.keys(
        (
          await root
            .child(`waybi/points/${uid}`)
            .orderByKey()
            .endAt(lastKey)
            .limitToFirst(limit)
            .get()
        ).val() ?? {},
      ).sort(),
    remove: async (paths) => {
      await root.update(Object.fromEntries(paths.map((path) => [path, null])));
    },
  };
};

/** Removes kept points 30 days old or more, once a day, so a person's path is never kept past the 30 days of day history. */
export const pruneWaybiPoints = onSchedule(
  {
    schedule: '50 4 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 540,
  },
  async () => {
    const result = await pruneOldPoints(store(), Date.now());
    if (result.stoppedAtLimit)
      logger.warn('waybi.points.pruneStoppedAtLimit', result);
    else logger.info('waybi.points.pruned', result);
  },
);
