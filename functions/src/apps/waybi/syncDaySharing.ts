import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import { dayKey, HISTORY_DAYS_KEPT, type StoredDay } from './historyDays.js';
import {
  recordBlock,
  recordLevel,
  keepStretch,
  picksPath,
  refreshBoth,
  refreshPair,
  removeOldShared,
  shareDays,
  viewersOf,
  type ShareStore,
} from './historyShare.js';

if (getApps().length === 0) {
  initializeApp();
}

// The server side of each viewer's copy of a person's day (historyShare.ts): written after each upload, after a level,
// block or circle change, and after the person's own day sharing choices change. Every step logs and never throws to
// its caller, so a failure here never holds up the sharing sync or the day itself; the next change heals it.

/** The event's own database, with keys read one level only so a run never downloads what it removes. */
export const shareStore = (root: Reference): ShareStore => ({
  read: async (path) => (await root.child(path).get()).val(),
  write: async (path, value) => {
    await (value === null ? root.child(path).remove() : root.child(path).set(value));
  },
  keys: async (path) => {
    const keys: string[] = [];
    (await root.child(path).orderByKey().get()).forEach((child) => {
      if (child.key !== null) keys.push(child.key);
    });
    return keys;
  },
});

const warn = (event: string, error: unknown) =>
  logger.warn(event, { code: (error as { code?: string })?.code ?? 'unknown', message: String(error).slice(0, 200) });

/** After the owner's days were worked out: every viewer's copy of them, and copies older than the kept days removed. */
export async function shareWorkedDays(
  root: Reference,
  owner: string,
  days: Array<[string, StoredDay]>,
  nowMs: number,
): Promise<void> {
  try {
    const store = shareStore(root);
    const r = await shareDays(store, owner, days);
    const zone = days[0]?.[1].zone ?? 'UTC';
    const oldest = dayKey(nowMs - HISTORY_DAYS_KEPT * 86_400_000, zone);
    const removed = r.copies > 0 || r.viewers > 0 ? await removeOldShared(store, owner, oldest, nowMs) : 0;
    if (r.copies > 0 || removed > 0) logger.info('waybi.history.shared', { ...r, removed });
  } catch (error) {
    warn('waybi.history.shareFailed', error);
  }
}

/**
 * A member record changed: the level and break are kept for cutting copies, and a join or a leave refreshes the copies
 * between this person and everyone else in the circle, both ways.
 */
export async function onMemberChanged(
  root: Reference,
  cid: string,
  uid: string,
  before: unknown,
  after: unknown,
  nowMs: number,
): Promise<void> {
  try {
    const store = shareStore(root);
    await recordLevel(store, cid, uid, after, nowMs);
    const joinedOrLeft = (before === null) !== (after === null);
    if (!joinedOrLeft) return;
    // Leaving: the phone's newest stretch for this circle goes; any kept ones go with the 31-day cleanup.
    if (after === null) await store.write(picksPath(uid, cid), null);
    for (const other of await store.keys(`waybi/circles/${cid}/members`))
      if (other !== uid) await refreshBoth(store, uid, other);
  } catch (error) {
    warn('waybi.history.memberFailed', error);
  }
}

/** A block started or ended: kept, and the owner's copies for that person removed or written again without it. */
export async function onBlockChanged(
  root: Reference,
  owner: string,
  person: string,
  blocked: boolean,
  nowMs: number,
): Promise<void> {
  try {
    const store = shareStore(root);
    await recordBlock(store, owner, person, blocked, nowMs);
    await refreshPair(store, owner, person);
  } catch (error) {
    warn('waybi.history.blockFailed', error);
  }
}

const TRIGGER_OPTIONS = { region: 'us-central1', maxInstances: 10, timeoutSeconds: 120 } as const;

/** The person turned their day sharing on for the first time, or off for someone or a circle: every copy refreshed. */
export const syncWaybiDayChoices = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyOff/{owner}' },
  async (event) => refreshAll(event.data.after.ref.root, event.params.owner, 'off'),
);

export const syncWaybiDayStart = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyStart/{owner}' },
  async (event) => refreshAll(event.data.after.ref.root, event.params.owner, 'start'),
);

/** A yes to one person's ask, given or taken back: that person's copies refreshed. */
export const syncWaybiDayYes = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyYes/{owner}/{viewer}' },
  async (event) => {
    try {
      const n = await refreshPair(shareStore(event.data.after.ref.root), event.params.owner, event.params.viewer);
      logger.info('waybi.history.yesRefreshed', { copies: n });
    } catch (error) {
      warn('waybi.history.yesFailed', error);
    }
  },
);

/**
 * The phone sent an offline stretch (Nova's yes, Dec 31). The one it replaces is kept in the server-only record first,
 * and every copy of the owner's is written again, so a copy made before it arrived holds nothing from its time.
 */
export async function onStretchChanged(root: Reference, owner: string, cid: string, before: unknown): Promise<void> {
  try {
    await keepStretch(shareStore(root), owner, cid, before);
  } catch (error) {
    warn('waybi.history.stretchKeepFailed', error);
  }
  await refreshAll(root, owner, 'stretch');
}

export const syncWaybiDayStretch = onValueWritten(
  { ...TRIGGER_OPTIONS, ref: '/waybi/historyPicks/{owner}/{cid}' },
  async (event) =>
    onStretchChanged(event.data.after.ref.root, event.params.owner, event.params.cid, event.data.before.val()),
);

async function refreshAll(root: Reference, owner: string, why: string): Promise<void> {
  try {
    const store = shareStore(root);
    const viewers = new Set([...(await viewersOf(store, owner)), ...(await store.keys(`waybi/historyShared/${owner}`))]);
    let copies = 0;
    for (const viewer of viewers) copies += await refreshPair(store, owner, viewer);
    logger.info('waybi.history.choicesRefreshed', { why, viewers: viewers.size, copies });
  } catch (error) {
    warn('waybi.history.choicesFailed', error);
  }
}

/**
 * The daily job's part (pruneWaybiPoints): copies older than 30 days, and level and block records older than 31 days,
 * removed for everyone, also for someone whose phone stopped uploading. Returns how many were removed.
 */
export async function pruneDaySharing(
  root: Reference,
  nowMs: number,
  deadlineMs: number,
  shallowKeys: (root: Reference, path: string) => Promise<string[]>,
): Promise<number> {
  const store = shareStore(root);
  const owners = new Set([
    ...(await shallowKeys(root, 'waybi/historyShared')),
    ...(await shallowKeys(root, 'waybi/historyTimes')),
    ...(await shallowKeys(root, 'waybi/historyBlocks')),
    ...(await shallowKeys(root, 'waybi/historyPicks')),
  ]);
  // In UTC here: a day kept a few hours longer in someone's own zone is removed by their next upload or the next run.
  const oldest = dayKey(nowMs - HISTORY_DAYS_KEPT * 86_400_000, 'UTC');
  let removed = 0;
  for (const owner of owners) {
    if (Date.now() >= deadlineMs) throw new Error('out of time');
    removed += await removeOldShared(store, owner, oldest, nowMs);
  }
  return removed;
}
