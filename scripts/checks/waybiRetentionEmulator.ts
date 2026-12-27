import assert from 'node:assert/strict';

// Waybi's daily prune (`pruneWaybiPoints`) run for real against the Realtime Database emulator: the shallow read of
// who has points, the key query and the multi-path removal. Run by `npm run check:waybi-retention-emulator`.

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!HOST)
  throw new Error('Run through npm run check:waybi-retention-emulator');
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-waybi-retention';
const NS = `${PROJECT}-default-rtdb`;
process.env.FIREBASE_CONFIG = JSON.stringify({
  projectId: PROJECT,
  databaseURL: `http://${HOST}?ns=${NS}`,
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
Date.now = () => NOW;
const key = (ms: number) => String(Math.round(ms)).padStart(13, '0');
const ROW = { lat: 1, lon: 2, accuracyM: 5, reason: 'move', speedMps: 1 };
const SPOT = {
  lat: 1,
  lon: 2,
  accuracyM: 5,
  atMs: NOW - 31 * DAY,
  updatedAt: 1,
};

async function call(method: 'GET' | 'PUT', path: string, body?: unknown) {
  const response = await fetch(`http://${HOST}/${path}.json?ns=${NS}`, {
    method,
    headers: { Authorization: 'Bearer owner' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(response.ok, `${method} ${path} answered ${response.status}`);
  return response.json() as Promise<unknown>;
}
const read = (path: string) => call('GET', path);
const points = (agesInDays: number[]) =>
  Object.fromEntries(agesInDays.map((age) => [key(NOW - age * DAY), ROW]));
const keysOf = async (uid: string) =>
  Object.keys(
    ((await read(`waybi/points/${uid}`)) as object | null) ?? {},
  ).sort();

const { pruneWaybiPoints } =
  await import('../../functions/src/apps/waybi/prunePoints.ts');
const run = () =>
  pruneWaybiPoints.run({
    scheduleTime: new Date(NOW).toISOString(),
    jobName: 'check',
  });

let passed = 0;
async function check(title: string, body: () => Promise<void>) {
  try {
    await body();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

await check(
  'Removes points 30 days old or more for everyone, and nothing else',
  async () => {
    const circles = {
      c1: { meta: { name: 'Family', createdBy: 'alice', createdAt: 1 } },
    };
    await call('PUT', '', {
      waybi: {
        points: {
          alice: points([31, 30.5, 30, 29.9, 1]),
          bob: points([31, 30.5, 29.9, 1]),
          carol: points([1]),
          // No live spot, such as after asking to delete the account.
          eve: points([40, 2]),
        },
        // dave has a live spot and no points at all.
        live: { alice: SPOT, bob: SPOT, carol: SPOT, dave: SPOT },
        circles,
      },
    });
    await run();
    assert.deepEqual(await keysOf('alice'), [
      key(NOW - 29.9 * DAY),
      key(NOW - DAY),
    ]);
    assert.deepEqual(await keysOf('bob'), [
      key(NOW - 29.9 * DAY),
      key(NOW - DAY),
    ]);
    assert.deepEqual(await keysOf('carol'), [key(NOW - DAY)]);
    assert.deepEqual(await keysOf('eve'), [key(NOW - 2 * DAY)]);
    assert.deepEqual(await read(`waybi/points/alice/${key(NOW - DAY)}`), ROW);
    assert.deepEqual(Object.keys((await read('waybi/live')) as object).sort(), [
      'alice',
      'bob',
      'carol',
      'dave',
    ]);
    assert.deepEqual(await read('waybi/circles'), circles);
    assert.equal(await read('waybi/meta/prunePointsCursor'), null);
  },
);

await check(
  'The edge is exactly 30 days: a millisecond newer stays',
  async () => {
    const cut = NOW - 30 * DAY;
    await call('PUT', 'waybi/points/zed', {
      [key(cut - 1)]: ROW,
      [key(cut)]: ROW,
      [key(cut + 1)]: ROW,
    });
    await run();
    assert.deepEqual(await keysOf('zed'), [key(cut + 1)]);
  },
);

await check('A second run changes nothing', async () => {
  const before = await read('');
  await run();
  assert.deepEqual(await read(''), before);
});

await check(
  'Removes a long path in batches, across many people, from a stored place',
  async () => {
    const many = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [
        `u${String(i).padStart(3, '0')}`,
        points([33, 1]),
      ]),
    );
    const long = Object.fromEntries(
      Array.from({ length: 1203 }, (_, i) => [
        key(NOW - 31 * DAY - i * 1000),
        ROW,
      ]),
    );
    await call('PUT', 'waybi', {
      points: { ...many, big: { ...long, ...points([0, 1, 2]) } },
      // Someone who has since left: the run starts at the next person and wraps round.
      meta: { prunePointsCursor: 'm-gone' },
    });
    await run();
    assert.equal((await keysOf('big')).length, 3);
    const left = (await read('waybi/points')) as Record<string, object>;
    assert.equal(Object.keys(left).length, 301);
    Object.entries(many).forEach(([uid]) =>
      assert.deepEqual(Object.keys(left[uid]), [key(NOW - DAY)]),
    );
    assert.equal(await read('waybi/meta/prunePointsCursor'), null);
  },
);

await check(
  'Someone whose every point is due is gone from the points; an empty database is fine',
  async () => {
    await call('PUT', 'waybi', {
      points: { solo: points([40, 35]) },
      live: { solo: SPOT },
    });
    await run();
    assert.equal(await read('waybi/points/solo'), null);
    assert.ok(await read('waybi/live/solo'));
    await call('PUT', '', null);
    await run();
  },
);

console.log(`waybi retention emulator checks passed (${passed})`);
process.exit(0);
