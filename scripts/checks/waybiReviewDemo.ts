import assert from 'node:assert/strict';

import {
  madeUpSpot,
  OFF_SWITCH_PATH,
  PRETEND_PHONE,
  REVIEWER_PHONE,
  runReviewDemo,
} from '../../functions/src/apps/waybi/reviewDemo.ts';

// The store reviewers' made-up person (#1937): it moves only the made-up person, only in a circle shared with the
// reviewer, and does nothing when either account is missing or the switch is off.

function memory(tree: Record<string, unknown>) {
  const writes: string[] = [];
  const get = (path: string) =>
    path.split('/').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], tree) ?? null;
  return {
    writes,
    store: {
      read: async (path: string) => get(path),
      write: async (path: string) => {
        writes.push(path);
      },
    },
  };
}
const phones = (map: Record<string, string>) => async (phone: string) => map[phone] ?? null;
const NOW = Date.UTC(2026, 11, 27, 20);
const both = { [REVIEWER_PHONE]: 'rev', [PRETEND_PHONE]: 'pip' };

let passed = 0;
const check = async (title: string, run: () => Promise<void>) => {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
};

await check('moves only the made-up person, in a circle the reviewer shares', async () => {
  const db = memory({ waybi: { userCircles: { rev: { c1: true }, pip: { c1: true, c2: true } } } });
  assert.deepEqual(await runReviewDemo({ store: db.store, uidForPhone: phones(both), now: NOW }), {
    done: 'moved',
    circles: 1,
  });
  assert.deepEqual(db.writes, ['waybi/live/pip']);
});
await check('does nothing when either account is missing', async () => {
  const db = memory({ waybi: { userCircles: { rev: { c1: true } } } });
  const result = await runReviewDemo({ store: db.store, uidForPhone: phones({ [REVIEWER_PHONE]: 'rev' }), now: NOW });
  assert.deepEqual(result, { done: 'missing', reviewer: true, pretend: false });
  assert.deepEqual(db.writes, []);
});
await check('does nothing with no shared circle', async () => {
  const db = memory({ waybi: { userCircles: { rev: { c1: true }, pip: { c9: true } } } });
  assert.deepEqual(await runReviewDemo({ store: db.store, uidForPhone: phones(both), now: NOW }), {
    done: 'no-shared-circle',
  });
  assert.deepEqual(db.writes, []);
});
await check('the switch stops it before anything is read', async () => {
  const db = memory({ waybi: { serverConfig: { reviewDemoOff: true }, userCircles: { rev: { c1: true }, pip: { c1: true } } } });
  let asked = false;
  const result = await runReviewDemo({
    store: db.store,
    uidForPhone: async () => {
      asked = true;
      return 'x';
    },
    now: NOW,
  });
  assert.deepEqual(result, { done: 'off' });
  assert.equal(asked, false);
  assert.equal(OFF_SWITCH_PATH, 'waybi/serverConfig/reviewDemoOff');
});
await check('the made-up spot stays within about 100 yards of the park and moves between runs', async () => {
  const a = madeUpSpot(NOW);
  const b = madeUpSpot(NOW + 5 * 60 * 1000);
  for (const spot of [a, b]) {
    assert.ok(Math.abs(spot.lat - 37.7694) <= 0.0008 + 1e-9);
    assert.ok(Math.abs(spot.lon - -122.4862) <= 0.0008 + 1e-9);
  }
  assert.notDeepEqual(a, b);
});

console.log(`waybi review demo checks passed (${passed})`);
