import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import { endWaybiLooksFor, endWaybiLooksOnBlock, endWaybiLooksOnHidden } from './lookCallables.js';
import { dayCutUntil, OPEN_CUT_MS, recordBreak } from './breakIntervals.js';
import { readMemberRecord } from './sharingGrants.js';
import {
  syncBlock,
  syncDirectShare,
  syncHistoryOff,
  syncMember,
  type SharingLog,
  type SharingStore,
} from './sharingSync.js';
import { CLOCK_SAME_MS, latestOffsetMs, readClockMarks } from './phoneClock.js';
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
 * break, and ends any Look that the change took off the map.
 */
export const syncWaybiCircleMember = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/circles/{cid}/members/{uid}' },
  async (event) => {
    const { cid, uid } = event.params;
    // A break, a new level, leaving or being removed can end a Look now (#1784); it runs whatever the sync does.
    await endWaybiLooksFor(event.data.after.ref.root, uid);
    // Picking Hidden ends the running Looks by this circle's members at once (#1795); a later yes can start one.
    const levelOf = (value: unknown) => (value as { level?: unknown } | null)?.level;
    if (levelOf(event.data.after.val()) === 'nothing' && levelOf(event.data.before.val()) !== 'nothing')
      await endWaybiLooksOnHidden(event.data.after.ref.root, cid, uid);
    const store = rtdbStore(event.data.after.ref.root);
    const written = await syncMember(store, cid, uid, {
      joined: !event.data.before.exists() && event.data.after.exists(),
      log: sharingLog,
    });
    if (written > 0) logger.info('waybi.sharing.grantsWritten', { written });
    // The break as the record holds it now (none once it is removed), kept for the day history others read; time at
    // Arrive & leave or Hidden is kept the same way, so a day never shows what that level didn't (`dayCutUntil`).
    const breakUntil = (value: unknown) =>
      dayCutUntil(readMemberRecord(value));
    const before = breakUntil(event.data.before.val());
    const after = breakUntil(event.data.after.val());
    // The break's end comes from the phone's clock: moved to the server's by how far off the phone was at its last
    // upload (phoneClock.ts), so a wrong clock can't end the cut early or late.
    const clock = readClockMarks(
      (
        await event.data.after.ref.root
          .child(`waybi/clock/${uid}`)
          .orderByKey()
          .limitToLast(20)
          .get()
      ).val(),
    );
    const offset = latestOffsetMs(clock);
    const serverAfter =
      after !== null && after !== OPEN_CUT_MS && offset !== null && Math.abs(offset) > CLOCK_SAME_MS
        ? after + offset
        : after;
    if (before !== after || after !== null)
      await recordBreak(
        store,
        uid,
        cid,
        serverAfter,
        Date.parse(event.time) || Date.now(),
      );
    // The person's own phone reads this to keep Live going with Waybi closed (liveWanted.ts). From the record as it
    // is now, never the event's value: runs can finish out of order, and the newest choice must win.
    await syncLiveWanted(store, cid, uid, sharingLog);
  },
);

/** Points each grant's day history part at a circle the owner still lets see their day, after a switch changes. */
export const syncWaybiHistoryOff = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyOff/{uid}' },
  async (event) => {
    const written = await syncHistoryOff(
      rtdbStore(event.data.after.ref.root),
      event.params.uid,
      sharingLog,
    );
    if (written > 0) logger.info('waybi.sharing.grantsWritten', { written });
  },
);

/** Ends or brings back what someone shows a person, in every circle, when they block or unblock them. */
export const syncWaybiBlock = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/blocks/{owner}/{person}' },
  async (event) => {
    const { owner, person } = event.params;
    if (event.data.after.exists())
      await endWaybiLooksOnBlock(event.data.after.ref.root, owner, person);
    await syncBlock(
      rtdbStore(event.data.after.ref.root),
      owner,
      person,
      sharingLog,
    );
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

/** The same, after the owner first says yes to sharing their day, or takes it back (`waybi/historyStart/{uid}`). */
export const syncWaybiHistoryStart = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyStart/{uid}' },
  async (event) => {
    const written = await syncHistoryOff(
      rtdbStore(event.data.after.ref.root),
      event.params.uid,
      sharingLog,
    );
    if (written > 0) logger.info('waybi.sharing.grantsWritten', { written });
  },
);

/** The same, after the owner says yes to one person's ask, or ends it (`waybi/historyYes/{uid}/{viewer}`). */
export const syncWaybiHistoryYes = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyYes/{uid}/{viewer}' },
  async (event) => {
    const written = await syncHistoryOff(
      rtdbStore(event.data.after.ref.root),
      event.params.uid,
      sharingLog,
    );
    if (written > 0) logger.info('waybi.sharing.grantsWritten', { written });
  },
);
