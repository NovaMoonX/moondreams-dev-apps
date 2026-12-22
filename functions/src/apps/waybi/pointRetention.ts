/** How long kept points stay: day history is kept for 30 days (owner, Dec 18), and nothing older is kept at all. */
export const POINT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Points removed per write; a multi-path update of this many stays far under the database's write limits. */
export const PRUNE_BATCH = 500;

/** The most points one run removes, so a run that meets a large backlog stops well inside its timeout. */
export const PRUNE_RUN_LIMIT = 200_000;

/** What a pruning run needs from the database, so a check can run it against plain objects. */
export type RetentionStore = {
  /** The people who have uploaded a spot (the keys of `waybi/live`), in id order. */
  owners: () => Promise<string[]>;
  /** Up to `limit` point keys under `waybi/points/{uid}` at or before `lastKey`, oldest first. */
  keysUpTo: (uid: string, lastKey: string, limit: number) => Promise<string[]>;
  /** Removes these paths in one write. */
  remove: (paths: string[]) => Promise<void>;
};

export type PruneResult = {
  owners: number;
  removed: number;
  /** True when the run stopped at its limit with points still due; the next run carries on. */
  stoppedAtLimit: boolean;
};

/**
 * A point's key is the time it was measured, in milliseconds, written as 13 digits (the rules require it), so the
 * keys sort as their times do and the cutoff is one key.
 */
export const cutoffKey = (nowMs: number) =>
  String(Math.max(0, nowMs - POINT_RETENTION_MS)).padStart(13, '0');

/**
 * Removes every kept point measured 30 days or more before `nowMs`, a batch at a time, person by person. Safe to run
 * again: a stopped run leaves only points that are still due, and the next run takes them.
 */
export async function pruneOldPoints(
  store: RetentionStore,
  nowMs: number,
  runLimit: number = PRUNE_RUN_LIMIT,
): Promise<PruneResult> {
  const lastKey = cutoffKey(nowMs);
  const owners = await store.owners();
  const pruneOwner = async (uid: string, removed: number): Promise<number> => {
    const room = Math.min(PRUNE_BATCH, runLimit - removed);
    if (room <= 0) return removed;
    const keys = (await store.keysUpTo(uid, lastKey, room)).filter(
      (key) => key <= lastKey,
    );
    if (keys.length === 0) return removed;
    await store.remove(keys.map((key) => `waybi/points/${uid}/${key}`));
    const total = removed + keys.length;
    return keys.length < room ? total : pruneOwner(uid, total);
  };
  const removed = await owners.reduce<Promise<number>>(
    async (sofar, uid) => pruneOwner(uid, await sofar),
    Promise.resolve(0),
  );
  return {
    owners: owners.length,
    removed,
    stoppedAtLimit: removed >= runLimit,
  };
}
