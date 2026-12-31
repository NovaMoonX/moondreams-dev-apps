import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import {
  syncBlock,
  syncDirectShare,
  syncMember,
  type SharingLog,
  type SharingStore,
} from './sharingSync.js';
import { syncLiveWanted } from './liveWanted.js';
import { onBlockChanged, onMemberChanged } from './syncDaySharing.js';
import { forgetWaybiDayYesesFor } from './historyAskCallables.js';
import { placeQuietEndedAt, quietEndedAt } from './visitAlerts.js';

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

/** Recomputes who sees whom through a circle whenever someone joins, leaves, is removed, or changes their level or break. */
export const syncWaybiCircleMember = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/circles/{cid}/members/{uid}' },
  async (event) => {
    const { cid, uid } = event.params;
    // Leaving or being removed: coming back together means being asked again (owner, Dec 29). Before the copies are
    // refreshed below, so they go without that yes.
    if (!event.data.after.exists())
      await forgetWaybiDayYesesFor(event.data.after.ref.root, cid, uid);
    // Kept for cutting each viewer's copy of a day (historyShare.ts); a join or leave refreshes the copies both ways.
    await onMemberChanged(
      event.data.after.ref.root,
      cid,
      uid,
      event.data.before.val(),
      event.data.after.val(),
      Date.now(),
    );
    // Hidden turned off or a break ended early: kept first, so a visit from the quiet time that uploads right after
    // finds it (sendVisitAlerts). Server-only, with no rule, so no phone reads or writes it.
    const quietEnded = quietEndedAt(
      event.data.before.val(),
      event.data.after.val(),
      Date.now(),
    );
    if (quietEnded !== null)
      await event.data.after.ref.root
        .child(`waybi/visitQuiet/${uid}/${cid}`)
        .set(quietEnded);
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

/** Ends or brings back what someone shows a person, in every circle, when they block or unblock them. */
export const syncWaybiBlock = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/blocks/{owner}/{person}' },
  async (event) => {
    const { owner, person } = event.params;
    await onBlockChanged(
      event.data.after.ref.root,
      owner,
      person,
      event.data.after.exists(),
      Date.now(),
    );
    await syncBlock(
      rtdbStore(event.data.after.ref.root),
      owner,
      person,
      sharingLog,
    );
  },
);

/** Keeps the viewer's list of direct shares to them in step with the owner's share, and clears ended entries. */
/**
 * "People can hear when I'm here" turned back on for a place: kept, so a visit from while it was off that uploads late
 * stays quiet (sendVisitAlerts). Server-only, like `waybi/visitQuiet`.
 */
export const markWaybiPlaceHeard = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/placeQuiet/{uid}/{cid}/{pid}' },
  async (event) => {
    const { uid, cid, pid } = event.params;
    const at = placeQuietEndedAt(event.data.before.val(), event.data.after.val(), Date.now());
    if (at !== null)
      await event.data.after.ref.root.child(`waybi/placeQuietEnded/${uid}/${cid}/${pid}`).set(at);
  },
);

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
