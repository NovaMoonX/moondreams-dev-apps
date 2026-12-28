/** How long kept points stay: day history is kept for 30 days (owner, Dec 18), and nothing older is kept at all. */
export const POINT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Points removed per write; a multi-path update of this many stays far under the database's write limits. */
export const PRUNE_BATCH = 500;

/** The most points one run removes, so a run that meets a large backlog stops well inside its timeout. */
export const PRUNE_RUN_LIMIT = 200_000;

/** What a pruning run needs from the database, so a check can run it against plain objects. */
export type RetentionStore = {
  /** Everyone with kept points (the keys of `waybi/points`), whatever else of theirs exists. */
  owners: () => Promise<string[]>;
  /** Up to `limit` point keys under `waybi/points/{uid}` at or before `lastKey`, oldest first. */
  keysUpTo: (uid: string, lastKey: string, limit: number) => Promise<string[]>;
  /** Removes these paths in one write. */
  remove: (paths: string[]) => Promise<void>;
  /** The person the last unfinished run stopped at, so the next run starts there and nobody is left behind for good. */
  readCursor: () => Promise<string | null>;
  writeCursor: (uid: string | null) => Promise<void>;
};

export type PruneResult = {
  owners: number;
  removed: number;
  /** Why the run stopped before everyone was done (the next run carries on from that person), or null. */
  stoppedAt: 'limit' | 'time' | null;
};

/**
 * A point's key is the time it was measured, in milliseconds, written as 13 digits (the rules require it), so the
 * keys sort as their times do and the cutoff is one key.
 */
export const cutoffKey = (nowMs: number) =>
  String(Math.max(0, nowMs - POINT_RETENTION_MS)).padStart(13, '0');

/** The owners in id order, starting at `cursor` (or the first after it, if that person has no points now). */
export function ownersFrom(owners: string[], cursor: string | null): string[] {
  const sorted = [...owners].sort();
  const start = cursor === null ? 0 : sorted.findIndex((uid) => uid >= cursor);
  return start <= 0
    ? sorted
    : [...sorted.slice(start), ...sorted.slice(0, start)];
}

type Progress = {
  removed: number;
  stoppedAt: PruneResult['stoppedAt'];
  at: string | null;
};

/**
 * Removes every kept point measured 30 days or more before `nowMs`, a batch at a time, person by person, starting
 * with the person the last unfinished run stopped at. It stops at `runLimit` points or once `deadlineMs` passes, and
 * stores where it stopped. Safe to run again: a stopped run leaves only points that are still due.
 */
export async function pruneOldPoints(
  store: RetentionStore,
  nowMs: number,
  {
    runLimit = PRUNE_RUN_LIMIT,
    deadlineMs = Number.POSITIVE_INFINITY,
    clock = Date.now,
    node = 'points',
    byKey = true,
  }: {
    runLimit?: number;
    deadlineMs?: number;
    clock?: () => number;
    /** The node under `waybi/` whose records are pruned per person: `points`, or `visits` (#1707). */
    node?: 'points' | 'visits';
    /**
     * Whether a key is due by its own value (a point's key is its time). False when the store picks what's due by
     * something else, as visits go by the server's `recordedAt`, not the phone's clock in their key.
     */
    byKey?: boolean;
  } = {},
): Promise<PruneResult> {
  const lastKey = cutoffKey(nowMs);
  const owners = ownersFrom(await store.owners(), await store.readCursor());
  const pruneOwner = async (
    uid: string,
    removed: number,
  ): Promise<Progress> => {
    const room = Math.min(PRUNE_BATCH, runLimit - removed);
    if (room <= 0) {
      // Out of room: say this person still has points due only if they truly do.
      const due = await store.keysUpTo(uid, lastKey, 1);
      return due.length > 0
        ? { removed, stoppedAt: 'limit', at: uid }
        : { removed, stoppedAt: null, at: null };
    }
    const keys = (await store.keysUpTo(uid, lastKey, room)).filter(
      (key) => !byKey || key <= lastKey,
    );
    if (keys.length > 0)
      await store.remove(keys.map((key) => `waybi/${node}/${uid}/${key}`));
    const total = removed + keys.length;
    return keys.length < room
      ? { removed: total, stoppedAt: null, at: null }
      : pruneOwner(uid, total);
  };
  const progress = await owners.reduce<Promise<Progress>>(
    async (sofar, uid) => {
      const done = await sofar;
      if (done.stoppedAt !== null) return done;
      if (done.removed >= runLimit)
        return { removed: done.removed, stoppedAt: 'limit', at: uid };
      if (clock() >= deadlineMs)
        return { removed: done.removed, stoppedAt: 'time', at: uid };
      return pruneOwner(uid, done.removed);
    },
    Promise.resolve({ removed: 0, stoppedAt: null, at: null }),
  );
  await store.writeCursor(progress.at);
  return {
    owners: owners.length,
    removed: progress.removed,
    stoppedAt: progress.stoppedAt,
  };
}
