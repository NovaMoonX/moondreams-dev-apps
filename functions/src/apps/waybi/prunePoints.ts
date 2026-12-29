import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  getDatabase,
  type DataSnapshot,
  type Reference,
} from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { pruneDayAsks } from './historyAsk.js';
import { dayAskRetentionStore } from './historyAskCallables.js';
import { removeOldHistoryForAll } from './historyDays.js';
import { pruneOldPoints, type RetentionStore } from './pointRetention.js';
import { historyStore } from './syncHistory.js';

if (getApps().length === 0) {
  initializeApp();
}

const TIMEOUT_SECONDS = 540;
/** New people stop being started this long before the timeout, so the run always logs and stores where it stopped. */
const DEADLINE_MARGIN_MS = 60_000;
const CURSOR_PATH = 'waybi/meta/prunePointsCursor';

// The Admin SDK has no shallow read, so the owners come from the REST API's `shallow=true`, which returns only the
// keys of `waybi/points`: everyone with kept points, including someone whose live spot is gone.
async function shallowKeys(root: Reference, path: string): Promise<string[]> {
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
const childKeys = (snapshot: DataSnapshot) => {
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

/**
 * Once a day: removes day history past keeping for everyone (days and the copy others read older than 30 days, clock
 * marks and breaks past keeping, even for a phone that stopped uploading), asks to see a day that ended 29 days ago or
 * more, and yeses between people who no longer share a circle; then kept points 30 days old or more, so a person's
 * path is removed within a day of turning 30 days old. The small jobs go first: the points carry on from a cursor.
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
    const deadlineMs = startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS;
    const root = getDatabase().ref();
    // Each step is caught on its own, so one failing never stops the others.
    try {
      const owners = (
        await Promise.all(
          [
            'waybi/history',
            'waybi/historyShared',
            'waybi/clock',
            'waybi/breaks',
          ].map((path) => shallowKeys(root, path)),
        )
      ).flat();
      const history = await removeOldHistoryForAll(
        historyStore(root),
        owners,
        startedAt,
        { deadlineMs },
      );
      logger.info('waybi.history.pruned', history);
    } catch (error) {
      logger.error('waybi.history.pruneFailed', {
        message: (error as Error)?.message ?? 'unknown',
      });
    }
    try {
      const asks = await pruneDayAsks(
        dayAskRetentionStore(root, (path) => shallowKeys(root, path)),
        startedAt,
        { deadlineMs },
      );
      logger.info('waybi.dayAsk.pruned', asks);
    } catch (error) {
      logger.error('waybi.dayAsk.pruneFailed', {
        message: (error as Error)?.message ?? 'unknown',
      });
    }
    const result = await pruneOldPoints(store(), startedAt, {
      deadlineMs,
    });
    if (result.stoppedAt !== null)
      logger.warn('waybi.points.pruneStopped', result);
    else logger.info('waybi.points.pruned', result);
  },
);
