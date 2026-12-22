import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  getDatabase,
  type DataSnapshot,
  type Reference,
} from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { pruneOldPoints, type RetentionStore } from './pointRetention.js';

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
  const credential = getApp().options.credential;
  if (!credential) throw new Error('waybi prune: no Admin credential');
  const { access_token: token } = await credential.getAccessToken();
  // `root.toString()` is the database's URL, with `?ns=` on the emulator; keep that and swap in the path.
  const url = new URL(root.toString());
  url.pathname = `/${path}.json`;
  url.searchParams.set('shallow', 'true');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok)
    throw new Error(`waybi prune: shallow read answered ${response.status}`);
  return Object.keys(
    ((await response.json()) as Record<string, unknown> | null) ?? {},
  );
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

/** Removes kept points 30 days old or more, once a day, so a person's path is removed within a day of turning 30 days old. */
export const pruneWaybiPoints = onSchedule(
  {
    schedule: '50 4 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: TIMEOUT_SECONDS,
  },
  async () => {
    const startedAt = Date.now();
    const result = await pruneOldPoints(store(), startedAt, {
      deadlineMs: startedAt + TIMEOUT_SECONDS * 1000 - DEADLINE_MARGIN_MS,
    });
    if (result.stoppedAt !== null)
      logger.warn('waybi.points.pruneStopped', result);
    else logger.info('waybi.points.pruned', result);
  },
);
