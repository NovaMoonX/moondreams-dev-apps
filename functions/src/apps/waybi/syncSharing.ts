import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import {
  syncDirectShare,
  syncMember,
  type SharingStore,
} from './sharingSync.js';

if (getApps().length === 0) {
  initializeApp();
}

// A v2 database trigger runs in its instance's region: the project's default instance (firebaseio.com) is us-central1.
const TRIGGER_OPTIONS = {
  region: 'us-central1',
  maxInstances: 10,
  timeoutSeconds: 60,
} as const;

// The event's own instance, so the sync reads and writes the database that changed.
const rtdbStore = (root: Reference): SharingStore => ({
  read: async (path) => (await root.child(path).get()).val(),
  write: async (path, value) => {
    await (value === null
      ? root.child(path).remove()
      : root.child(path).set(value));
  },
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
    );
    if (written > 0) logger.info('waybi.sharing.grantsWritten', { written });
  },
);

/** Keeps the viewer's list of direct shares to them in step with the owner's share. */
export const syncWaybiDirectShare = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/direct/{owner}/{viewer}' },
  async (event) => {
    const { owner, viewer } = event.params;
    await syncDirectShare(rtdbStore(event.data.after.ref.root), owner, viewer);
  },
);
