import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import {
  syncDirectShare,
  syncMember,
  type SharingLog,
  type SharingStore,
} from './sharingSync.js';

if (getApps().length === 0) {
  initializeApp();
}

// A v2 database trigger must run in its database's region: the project's default instance is assumed to be in
// us-central1 (functions/README.md). `instance` is left at its default ('*', every instance): the project has one, and
// its name (`<project>` or `<project>-default-rtdb`, depending on when it was made) can't be built from the params API.
// Each run reads everything again, so a retry after a failure, or after `SharingNotSettled`, is safe.
const TRIGGER_OPTIONS = {
  region: 'us-central1',
  maxInstances: 10,
  timeoutSeconds: 60,
  retry: true,
} as const;

const sharingLog: SharingLog = {
  warn: (event, fields) => logger.warn(event, fields),
};

// The event's own instance, so the sync reads and writes the database that changed.
const rtdbStore = (root: Reference): SharingStore => ({
  read: async (path) => (await root.child(path).get()).val(),
  write: async (path, value) => {
    await (value === null
      ? root.child(path).remove()
      : root.child(path).set(value));
  },
  transaction: async (path, update) =>
    (await root.child(path).transaction(update, undefined, false)).committed,
});

/** Recomputes who sees whom through a circle whenever someone joins, leaves, is removed, or changes their level or break. */
export const syncWaybiCircleMember = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/circles/{cid}/members/{uid}' },
  async (event) => {
    const { cid, uid } = event.params;
    const written = await syncMember(
      rtdbStore(event.data.after.ref.root),
      cid,
      uid,
      {
        joined: !event.data.before.exists() && event.data.after.exists(),
        log: sharingLog,
      },
    );
    if (written > 0) logger.info('waybi.sharing.grantsWritten', { written });
  },
);

/** Keeps the viewer's list of direct shares to them in step with the owner's share, and clears ended entries. */
export const syncWaybiDirectShare = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/direct/{owner}/{viewer}' },
  async (event) => {
    const { owner, viewer } = event.params;
    await syncDirectShare(
      rtdbStore(event.data.after.ref.root),
      owner,
      viewer,
      Date.now(),
      sharingLog,
    );
  },
);
