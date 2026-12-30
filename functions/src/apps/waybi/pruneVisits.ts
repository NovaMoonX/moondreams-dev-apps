import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import {
  pruneOldPoints,
  type RetentionStore,
  VISIT_RECORDED_FLOOR,
} from './pointRetention.js';
import { pruneCheckIns } from './checkIn.js';
import { checkInCleanupStore } from './checkInCleanup.js';
import { childKeys, shallowKeys } from './prunePoints.js';
import { markJobDone } from './jobRunsDone.js';
import { stalePlaceQuietPaths, staleQuietPaths } from './visitAlerts.js';

const TIMEOUT_SECONDS = 540;
/** New people stop being started this long before the timeout, so the run always logs and stores where it stopped. */
const DEADLINE_MARGIN_MS = 60_000;
const CURSOR_PATH = 'waybi/meta/pruneVisitsCursor';

// Place arrivals and leavings (`waybi/visits/{uid}/{visitId}`, #1707) are kept 30 days, like day history, and go by
// the server's `recordedAt`: a visit's key starts with the phone's clock, which can be off.
const store = (): RetentionStore => {
  const root = getDatabase().ref();
  return {
    owners: () => shallowKeys(root, 'waybi/visits'),
    keysUpTo: async (uid, lastKey, limit) =>
      childKeys(
        await root
          .child(`waybi/visits/${uid}`)
          .orderByChild('recordedAt')
          .startAt(VISIT_RECORDED_FLOOR)
          .endAt(Number(lastKey))
          .limitToFirst(limit)
          .get(),
      ),
    remove: async (paths) => {
      await root.update(Object.fromEntries(paths.map((path) => [path, null])));
    },
    readCursor: async () => {
      const value = (await root.child(CURSOR_PATH).get()).val();
      return typeof value === 'string' ? value : null;
    },
    writeCursor: async (uid) => {
      await root.child(CURSOR_PATH).set(uid);
    },
  };
};

/**
 * Once a day: removes visits the server recorded 30 days ago or more, so none is kept more than a day past 30 days,
 * and first every check-in record whose last ask is more than a day old (`pruneCheckIns`), so none is kept past two
 * days. Each part logs its own failure and the other still runs.
 */
export const pruneWaybiVisits = onSchedule(
  {
    schedule: '20 5 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: TIMEOUT_SECONDS,
  },
  async () => {
    const startedAt = Date.now();
    const deadlineMs = startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS;
    try {
      const checkIns = await pruneCheckIns(
        checkInCleanupStore(getDatabase().ref()),
        startedAt,
        deadlineMs,
      );
      if (checkIns.stoppedAt !== null)
        logger.warn('waybi.checkIns.pruneStopped', checkIns);
      else logger.info('waybi.checkIns.pruned', checkIns);
    } catch (error) {
      logger.error('waybi.checkIns.pruneFailed', {
        code: (error as { code?: string })?.code ?? 'unknown',
      });
    }
    const result = await pruneOldPoints(store(), startedAt, {
      node: 'visits',
      byKey: false,
      deadlineMs,
    });
    if (result.stoppedAt !== null)
      logger.warn('waybi.visits.pruneStopped', result);
    else logger.info('waybi.visits.pruned', result);
    // When sharing came back on, kept for arrival alerts: no alert can use one past 3 hours (visitAlerts.ts). One
    // number per person and circle, so the whole node is read at once.
    const stale = staleQuietPaths(
      (await getDatabase().ref('waybi/visitQuiet').get()).val(),
      Date.now(),
    );
    if (stale.length > 0)
      await getDatabase()
        .ref()
        .update(Object.fromEntries(stale.map((path) => [path, null])));
    logger.info('waybi.visitQuiet.pruned', { removed: stale.length });
    // The same for each place's switch (placeQuietEnded): one number per person, circle and place.
    const stalePlaces = stalePlaceQuietPaths(
      (await getDatabase().ref('waybi/placeQuietEnded').get()).val(),
      Date.now(),
    );
    if (stalePlaces.length > 0)
      await getDatabase()
        .ref()
        .update(Object.fromEntries(stalePlaces.map((path) => [path, null])));
    logger.info('waybi.placeQuietEnded.pruned', { removed: stalePlaces.length });
    // Only a whole pass counts: one that stopped at the deadline picks up tomorrow (waybi-job-runs.yml).
    if (result.stoppedAt === null) await markJobDone('pruneWaybiVisits');
  },
);
