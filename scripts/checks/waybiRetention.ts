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

function memoryStore(
  points: Record<string, number[]>,
  owners = Object.keys(points),
) {
  const tree = new Map(
    Object.entries(points).map(([uid, times]) => [
      uid,
      new Set(times.map(key)),
    ]),
  );
  const writes: string[][] = [];
  const store: RetentionStore = {
    owners: async () => [...owners].sort(),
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
  };
  const left = (uid: string) => [...(tree.get(uid) ?? [])].sort();
  return { store, writes, left };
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
    assert.deepEqual(result, { owners: 1, removed: 2, stoppedAtLimit: false });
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

await check('A backlog goes in batches of 500', async () => {
  const old = NOW - 31 * DAY;
  const times = Array.from({ length: 1_201 }, (_, i) => old - i * 1000);
  const { store, left, writes } = memoryStore({ a: times });
  const result = await pruneOldPoints(store, NOW);
  assert.deepEqual(left('a'), []);
  assert.deepEqual(
    writes.map((w) => w.length),
    [500, 500, 201],
  );
  assert.equal(result.removed, 1_201);
});

await check(
  'A run stops at its limit and the next run finishes the job',
  async () => {
    const old = NOW - 31 * DAY;
    const times = Array.from({ length: 700 }, (_, i) => old - i * 1000);
    const { store, left } = memoryStore({ a: times, b: times });
    const first = await pruneOldPoints(store, NOW, 900);
    assert.deepEqual(first, { owners: 2, removed: 900, stoppedAtLimit: true });
    assert.equal(left('a').length + left('b').length, 500);
    const second = await pruneOldPoints(store, NOW, 900);
    assert.equal(second.removed, 500);
    assert.equal(second.stoppedAtLimit, false);
    assert.deepEqual([...left('a'), ...left('b')], []);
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
