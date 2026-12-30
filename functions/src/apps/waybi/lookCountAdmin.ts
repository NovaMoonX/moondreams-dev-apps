import { getDatabase, type Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';

import {
  clearOver,
  whoLookedPath,
  type LookCount,
  type LookCountStore,
} from './lookCount.js';
import { shallowKeys } from './prunePoints.js';

export const lookStore = (root: Reference): LookCountStore => ({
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

export const errorCode = (error: unknown) =>
  (error as { code?: string })?.code ?? 'unknown';

/**
 * Deletes the counts of days that are over (#1771), as a step of the hourly `deleteDueWaybiAccounts`, so yesterday's
 * are gone within about an hour of midnight where the person looked at lives. The app shows today's only in any case.
 * Never throws: one person's that can't be read or deleted is tried again the next hour and stops nobody else's, and
 * `failed` keeps the run from counting as done, so waybi-job-runs.yml opens an issue if it goes on for a day.
 */
export async function clearOldLooks(): Promise<{ failed: number }> {
  try {
    const root = getDatabase().ref();
    const people = await shallowKeys(root, 'waybi/whoLooked');
    const { removed, failed } = await clearOver(
      lookStore(root),
      people,
      Date.now(),
      (error) =>
        logger.warn('waybi.looked.notCleared', { code: errorCode(error) }),
    );
    if (failed > 0) logger.error('waybi.looked.leftBehind', { failed });
    logger.info('waybi.looked.cleared', { people: people.length, removed });
    return { failed };
  } catch (error) {
    logger.error('waybi.looked.notCleared', { code: errorCode(error) });
    return { failed: 1 };
  }
}
