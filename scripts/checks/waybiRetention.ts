import assert from 'node:assert/strict';

import {
  cutoffKey,
  POINT_RETENTION_MS,
  pruneOldPoints,
  type RetentionStore,
} from '../../functions/src/apps/waybi/pointRetention.ts';

// Waybi's kept points are removed once they are 30 days old (the day history window), run against an in-memory database.

const NOW = Date.UTC(2026, 11, 22, 4, 50, 0);
const DAY = 24 * 60 * 60 * 1000;
const key = (ms: number) => String(ms).padStart(13, '0');
const oldTimes = (count: number) =>
  Array.from({ length: count }, (_, i) => NOW - 31 * DAY - i * 1000);

function memoryStore(points: Record<string, number[]>) {
  const tree = new Map(
    Object.entries(points).map(([uid, times]) => [
      uid,
      new Set(times.map(key)),
    ]),
  );
  const writes: string[][] = [];
  const cursor: { at: string | null } = { at: null };
  const store: RetentionStore = {
    // Unsorted on purpose: the run puts them in id order itself.
    owners: async () => [...tree.keys()].reverse(),
    keysUpTo: async (uid, lastKey, limit) =>
      [...(tree.get(uid) ?? [])]
        .sort()
        .filter((k) => k <= lastKey)
        .slice(0, limit),
    remove: async (paths) => {
      writes.push(paths);
      paths.forEach((path) => {
        const [, , uid, k] = path.split('/');
        tree.get(uid)?.delete(k);
      });
    },
    readCursor: async () => cursor.at,
    writeCursor: async (uid) => {
      cursor.at = uid;
    },
  };
  const left = (uid: string) => [...(tree.get(uid) ?? [])].sort();
  return { store, writes, left, cursor };
}

let passed = 0;
async function check(title: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

await check(
  'A point exactly 30 days old goes; one a millisecond younger stays',
  async () => {
    const edge = NOW - POINT_RETENTION_MS;
    const { store, left } = memoryStore({
      a: [edge - DAY, edge, edge + 1, NOW],
    });
    const result = await pruneOldPoints(store, NOW);
    assert.deepEqual(left('a'), [key(edge + 1), key(NOW)]);
    assert.deepEqual(result, { owners: 1, removed: 2, stoppedAt: null });
  },
);

await check(
  'Every person is pruned, and only under their own points',
  async () => {
    const old = NOW - 40 * DAY;
    const { store, left, writes } = memoryStore({
      a: [old],
      b: [old, NOW],
      c: [NOW],
    });
    await pruneOldPoints(store, NOW);
    assert.deepEqual(left('a'), []);
    assert.deepEqual(left('b'), [key(NOW)]);
    assert.deepEqual(left('c'), [key(NOW)]);
    assert.ok(
      writes
        .flat()
        .every((path) => /^waybi\/points\/[abc]\/\d{13}$/.test(path)),
    );
  },
);

await check(
  'Someone with points and no live spot is still pruned',
  async () => {
    const { store, left } = memoryStore({ gone: [NOW - 40 * DAY] });
    await pruneOldPoints(store, NOW);
    assert.deepEqual(left('gone'), []);
  },
);

await check('A backlog goes in batches of 500', async () => {
  const { store, left, writes } = memoryStore({ a: oldTimes(1_201) });
  const result = await pruneOldPoints(store, NOW);
  assert.deepEqual(left('a'), []);
  assert.deepEqual(
    writes.map((w) => w.length),
    [500, 500, 201],
  );
  assert.equal(result.removed, 1_201);
});

await check(
  'A run stops at its limit, and the next starts where it stopped',
  async () => {
    const { store, left, cursor } = memoryStore({
      a: oldTimes(700),
      b: oldTimes(700),
      c: oldTimes(700),
    });
    const counts = () => [left('a').length, left('b').length, left('c').length];
    const first = await pruneOldPoints(store, NOW, { runLimit: 900 });
    assert.deepEqual(first, { owners: 3, removed: 900, stoppedAt: 'limit' });
    assert.equal(cursor.at, 'b');
    assert.deepEqual(counts(), [0, 500, 700]);
    await pruneOldPoints(store, NOW, { runLimit: 900 });
    assert.deepEqual(counts(), [0, 0, 300]);
    const third = await pruneOldPoints(store, NOW, { runLimit: 900 });
    assert.deepEqual(third, { owners: 3, removed: 300, stoppedAt: null });
    assert.equal(cursor.at, null);
  },
);

await check(
  'Exactly as many due as the limit, all removed: no stop is reported',
  async () => {
    const { store } = memoryStore({ a: oldTimes(499) });
    const result = await pruneOldPoints(store, NOW, { runLimit: 499 });
    assert.deepEqual(result, { owners: 1, removed: 499, stoppedAt: null });
  },
);

await check(
  'Past the deadline, no new person is started and the run says where it stopped',
  async () => {
    const old = NOW - 31 * DAY;
    const ticks = [0, 0, 10];
    const { store, left, cursor } = memoryStore({
      a: [old],
      b: [old],
      c: [old],
    });
    const result = await pruneOldPoints(store, NOW, {
      deadlineMs: 5,
      clock: () => ticks.shift() ?? 10,
    });
    assert.deepEqual(result, { owners: 3, removed: 2, stoppedAt: 'time' });
    assert.deepEqual(left('c'), [key(old)]);
    assert.equal(cursor.at, 'c');
  },
);

await check('Nothing due writes nothing', async () => {
  const { store, writes } = memoryStore({ a: [NOW - DAY] });
  const result = await pruneOldPoints(store, NOW);
  assert.equal(writes.length, 0);
  assert.equal(result.removed, 0);
});

await check('The cutoff key sorts the way the times do', async () => {
  assert.equal(cutoffKey(NOW).length, 13);
  assert.ok(key(NOW - POINT_RETENTION_MS - 1) < cutoffKey(NOW));
  assert.ok(key(NOW - POINT_RETENTION_MS + 1) > cutoffKey(NOW));
});

console.log(`waybi retention checks passed (${passed})`);
