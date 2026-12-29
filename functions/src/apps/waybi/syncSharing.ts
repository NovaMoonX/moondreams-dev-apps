import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import {
  endWaybiLooksFor,
  forgetWaybiLookChoicesFor,
} from './lookCallables.js';
import {
  syncDirectShare,
  syncMember,
  type SharingLog,
  type SharingStore,
} from './sharingSync.js';
import { syncLiveWanted } from './liveWanted.js';

if (getApps().length === 0) {
  initializeApp();
}

// A v2 database trigger must run in its database's region: the project's default instance is assumed to be in
// us-central1 (functions/README.md). `instance` is left at its default ('*', every instance): the project has one, and
// its name (`<project>` or `<project>-default-rtdb`, depending on when it was made) can't be built from the params API.
// No `retry`: the merge workflow deploys without `--force`, and the CLI refuses a new failure policy without it, which
// failed the whole deploy. A failed or unsettled run is healed by the next write to the same person or circle, and the
// live-spot rule re-checks every grant at read time, so a missed run can only refuse a read, never widen one.
const TRIGGER_OPTIONS = {
  region: 'us-central1',
  maxInstances: 10,
  timeoutSeconds: 60,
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

/**
 * Recomputes who sees whom through a circle whenever someone joins, leaves, is removed, or changes their level or
 * break, ends any Look that the change took off the map, and on leaving forgets Looking choices with people they no
 * longer share a circle with.
 */
export const syncWaybiCircleMember = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/circles/{cid}/members/{uid}' },
  async (event) => {
    const { cid, uid } = event.params;
    // A break, a new level, leaving or being removed can end a Look now (#1784); it runs whatever the sync does.
    await endWaybiLooksFor(event.data.after.ref.root, uid);
    // Leaving or being removed: an Always allow or Never between them and anyone they no longer share a circle with
    // goes, so coming back together means being asked again.
    if (!event.data.after.exists())
      await forgetWaybiLookChoicesFor(event.data.after.ref.root, cid, uid);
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
    // The person's own phone reads this to keep Live going with Waybi closed (liveWanted.ts). From the record as it
    // is now, never the event's value: runs can finish out of order, and the newest choice must win.
    await syncLiveWanted(rtdbStore(event.data.after.ref.root), cid, uid, sharingLog);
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
