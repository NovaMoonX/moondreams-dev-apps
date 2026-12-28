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

await check(
  "Visits go 30 days after the server recorded them, whatever the phone's clock said",
  async () => {
    // Visit keys start with the phone's clock (`{atMs}-{a|l}-{pid}`); the store picks what's due by `recordedAt`, as
    // the visits job does with orderByChild('recordedAt').
    const edge = NOW - POINT_RETENTION_MS;
    const visits: Record<string, number> = {
      // The phone's clock was a year behind; the server recorded it today: stays.
      [`${NOW - 365 * DAY}-a-placeAAAA`]: NOW - DAY,
      // The phone's clock ran ahead; the server recorded it 31 days ago: goes.
      [`${NOW + DAY}-l-placeAAAA`]: NOW - 31 * DAY,
      [`${edge}-a-placeBBBB`]: edge,
      [`${edge + 1}-a-placeBBBB`]: edge + 1,
    };
    const tree = new Map(Object.entries(visits));
    const removed: string[] = [];
    const store: RetentionStore = {
      owners: async () => ['me'],
      keysUpTo: async (_uid, lastKey, limit) =>
        [...tree.entries()]
          .filter(([, recordedAt]) => recordedAt <= Number(lastKey))
          .sort((a, b) => a[1] - b[1])
          .map(([k]) => k)
          .slice(0, limit),
      remove: async (paths) => {
        removed.push(...paths);
        paths.forEach((path) => tree.delete(path.split('/')[3]));
      },
      readCursor: async () => null,
      writeCursor: async () => {},
    };
    const result = await pruneOldPoints(store, NOW, { node: 'visits', byKey: false });
    assert.deepEqual([...tree.keys()].sort(), [
      `${NOW - 365 * DAY}-a-placeAAAA`,
      `${edge + 1}-a-placeBBBB`,
    ].sort());
    assert.equal(result.removed, 2);
    assert.ok(removed.every((path) => path.startsWith('waybi/visits/me/')));
  },
);

await check('A wrong or missing run clock deletes nothing and leaves the stored place alone', async () => {
  for (const bad of [Number.NaN, 0, -1, Date.UTC(2025, 11, 31), Date.UTC(2100, 0, 1), Number.POSITIVE_INFINITY]) {
    const touched: string[] = [];
    const store: RetentionStore = {
      owners: async () => {
        touched.push('owners');
        return ['me'];
      },
      keysUpTo: async () => {
        touched.push('keys');
        return [key(0)];
      },
      remove: async () => {
        touched.push('remove');
      },
      readCursor: async () => {
        touched.push('readCursor');
        return null;
      },
      writeCursor: async () => {
        touched.push('writeCursor');
      },
    };
    for (const node of ['points', 'visits'] as const) {
      const result = await pruneOldPoints(store, bad, { node, byKey: node === 'points' });
      assert.deepEqual(result, { owners: 0, removed: 0, stoppedAt: 'clock' }, `clock ${bad}`);
    }
    assert.deepEqual(touched, [], `clock ${bad} touched the database`);
  }
});

await check('The visits job is deployed and indexed by the server\'s time', async () => {
  const { readFileSync } = await import('node:fs');
  const index = readFileSync('functions/src/index.ts', 'utf8');
  assert.ok(index.includes('pruneWaybiVisits'), 'functions/src/index.ts does not export pruneWaybiVisits');
  const job = readFileSync('functions/src/apps/waybi/pruneVisits.ts', 'utf8');
  assert.ok(job.includes("orderByChild('recordedAt')") && job.includes("node: 'visits'") && job.includes('byKey: false'));
  // A visit with no server time, or one that isn't a real time, sorts outside these bounds and is never picked.
  assert.ok(job.includes('.startAt(VISIT_RECORDED_FLOOR)'), 'the visits query must start at VISIT_RECORDED_FLOOR');
  const rules = JSON.parse(readFileSync('database.rules.json', 'utf8'));
  assert.deepEqual(rules.rules.waybi.visits.$uid['.indexOn'], ['recordedAt']);
});

console.log(`waybi retention checks passed (${passed})`);
