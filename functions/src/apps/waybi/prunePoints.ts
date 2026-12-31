import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  getDatabase,
  type DataSnapshot,
  type Reference,
} from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { removeOldWork, type WorkCleanupStore } from './historyDays.js';
import { pruneOldPoints, type RetentionStore } from './pointRetention.js';
import { markJobDone } from './jobRunsDone.js';
import { runPointsCleanup } from './pointsCleanup.js';
import { pruneDaySharing } from './syncDaySharing.js';
import { pruneDayAsks } from './historyAsk.js';
import { dayAskRetentionStore } from './historyAskCallables.js';

if (getApps().length === 0) {
  initializeApp();
}

const TIMEOUT_SECONDS = 540;
/** New people stop being started this long before the timeout, so the run always logs and stores where it stopped. */
const DEADLINE_MARGIN_MS = 60_000;
const CURSOR_PATH = 'waybi/meta/prunePointsCursor';

// The Admin SDK has no shallow read, so the owners come from the REST API's `shallow=true`, which returns only the
// keys of `waybi/points`: everyone with kept points, including someone whose live spot is gone.
export async function shallowKeys(root: Reference, path: string): Promise<string[]> {
  const url = new URL(root.toString());
  url.pathname = `/${path}.json`;
  url.searchParams.set('shallow', 'true');
  const emulator = Boolean(process.env.FIREBASE_DATABASE_EMULATOR_HOST);
  // On the emulator `root.toString()` drops the `?ns=` that picks the database, and the emulator then answers for
  // an empty one, so the run would find nobody; the namespace comes from the configured URL, as the SDK's does.
  if (emulator) url.searchParams.set('ns', emulatorNamespace());
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${await accessToken(emulator)}` },
  });
  if (!response.ok)
    throw new Error(`waybi prune: shallow read answered ${response.status}`);
  return Object.keys(
    ((await response.json()) as Record<string, unknown> | null) ?? {},
  );
}

const emulatorNamespace = () => {
  const { databaseURL, projectId } = getApp().options;
  if (!databaseURL)
    return `${projectId ?? process.env.GCLOUD_PROJECT}-default-rtdb`;
  const configured = new URL(databaseURL);
  return configured.searchParams.get('ns') ?? configured.hostname.split('.')[0];
};

// The emulator takes `owner` as the admin, like the SDK's own emulator connection.
async function accessToken(emulator: boolean): Promise<string> {
  if (emulator) return 'owner';
  const credential = getApp().options.credential;
  if (!credential) throw new Error('waybi prune: no Admin credential');
  return (await credential.getAccessToken()).access_token;
}

// Keys from `forEach`, not from `val()`, so a point's body isn't read and a list of keys is never turned into an array.
export const childKeys = (snapshot: DataSnapshot) => {
  const keys: string[] = [];
  snapshot.forEach((child) => {
    if (child.key !== null) keys.push(child.key);
  });
  return keys;
};

const store = (): RetentionStore => {
  const root = getDatabase().ref();
  return {
    owners: () => shallowKeys(root, 'waybi/points'),
    keysUpTo: async (uid, lastKey, limit) =>
      childKeys(
        await root
          .child(`waybi/points/${uid}`)
          .orderByKey()
          .endAt(lastKey)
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

const workStore = (): WorkCleanupStore => {
  const root = getDatabase().ref();
  return {
    owners: () => shallowKeys(root, 'waybi/historyWork'),
    readThrough: async (uid) => {
      const value = (
        await root.child(`waybi/historyWork/${uid}/throughMs`).get()
      ).val();
      return typeof value === 'number' ? value : null;
    },
    remove: async (uid) => {
      await root.child(`waybi/historyWork/${uid}`).remove();
    },
  };
};

/**
 * Removes kept points 30 days old or more, once a day, so a person's path is removed within a day of turning 30 days
 * old. Then it removes what working out a day left behind for a phone that stopped uploading (`waybi/historyWork`).
 */
export const pruneWaybiPoints = onSchedule(
  {
    schedule: '50 4 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: TIMEOUT_SECONDS,
  },
  async () => {
    const startedAt = Date.now();
    // The points go first and the working copies in the time left, so neither holds the other up; the job counts as
    // done only if both were finished (pointsCleanup.ts), else the stopped-job issue opens (waybi-job-runs.yml).
    const run = await runPointsCleanup({
      prunePoints: () =>
        pruneOldPoints(store(), startedAt, {
          deadlineMs: startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS,
        }),
      removeOldWork: () =>
        removeOldWork(workStore(), startedAt, {
          deadlineMs:
            startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS / 2,
        }),
      markDone: () => markJobDone('pruneWaybiPoints'),
    });
    if (run.points.stoppedAt !== null)
      logger.warn('waybi.points.pruneStopped', run.points);
    else logger.info('waybi.points.pruned', run.points);
    if (run.workError !== null)
      logger.error('waybi.historyWork.pruneFailed', { message: run.workError });
    else logger.info('waybi.historyWork.pruned', { removed: run.workRemoved });
    // Asks to see someone's day: ended ones after 29 days, and yeses between people who no longer share a circle.
    try {
      const asks = await pruneDayAsks(
        dayAskRetentionStore(getDatabase().ref(), (path) => shallowKeys(getDatabase().ref(), path)),
        startedAt,
        { deadlineMs: startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS / 4 },
      );
      logger.info('waybi.dayAsk.pruned', asks);
    } catch (error) {
      logger.error('waybi.dayAsk.pruneFailed', { message: String(error).slice(0, 200) });
    }
    // Each viewer's copies of a day, and the server-only level and block records, past their 30 and 31 days
    // (historyShare.ts). Uploads remove them too; this catches someone whose phone stopped.
    try {
      const removed = await pruneDaySharing(
        getDatabase().ref(),
        startedAt,
        startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS / 4,
        shallowKeys,
      );
      logger.info('waybi.historyShared.pruned', { removed });
    } catch (error) {
      logger.error('waybi.historyShared.pruneFailed', { message: String(error).slice(0, 200) });
    }
  },
);
