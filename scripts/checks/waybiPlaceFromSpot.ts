import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  addPlaceFromSpot,
  LIMITS,
  MAX_OWN_PLACES,
  MAX_PLACES_PER_CIRCLE,
  placeAddedPush,
  type SpotPlaceStore,
} from '../../functions/src/apps/waybi/placeFromSpot.ts';
import { cleanPush } from '../../functions/src/apps/waybi/waybiPush.ts';
import {
  MAX_OWN_PLACES as APP_OWN,
  MAX_PLACES_PER_CIRCLE as APP_CIRCLE,
} from '../../native/waybi/src/places/placeModel.ts';

// Adding a place from where someone is now, and notifying them (Nova, Dec 29), against an in-memory database on a fixed
// clock. Run: npm run check:waybi-place-from-spot

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 29, 18);
const HOUR = 3_600_000;
const FAM = 'circle-family';
const PID = 'place-gym-1';
type Tree = Record<string, unknown>;

const gym = {
  name: 'Gym',
  kind: 'gym',
  lat: 40.6851,
  lng: -73.9389,
  radiusM: 160,
  address: 'Halsey Street',
};
const world = (kai: Tree = {}, more: Tree = {}): Tree => ({
  [`waybi/circles/${FAM}`]: {
    meta: { name: 'Family' },
    members: {
      sam: { joinedAt: 1, level: 'live' },
      kai: { joinedAt: 1, level: 'live', ...kai },
    },
  },
  'waybi/live/kai': { lat: 40.68512, lon: -73.93885, atMs: NOW - 60_000 },
  ...more,
});

/** Paths as they are read: a whole branch is put together from what was written under it. */
function memory(tree: Tree): SpotPlaceStore & { tree: Tree } {
  const under = (path: string) => {
    if (path in tree) return tree[path];
    const inside = Object.entries(tree).filter(([key]) =>
      key.startsWith(`${path}/`),
    );
    return inside.length === 0
      ? null
      : Object.fromEntries(
          inside.map(([key, v]) => [key.slice(path.length + 1), v]),
        );
  };
  return {
    tree,
    read: async (path) => under(path),
    update: async (values) => void Object.assign(tree, values),
    create: async (path, value) => {
      if (path in tree) return false;
      tree[path] = value;
      return true;
    },
  };
}
const sam = { uid: 'sam', name: 'Sam' };
const add = (store: SpotPlaceStore, over: Tree = {}) =>
  addPlaceFromSpot(
    store,
    sam,
    { cid: FAM, pid: PID, uid: 'kai', place: gym, ...over },
    NOW,
  );
const reasonFor = async (tree: Tree, over: Tree = {}) => {
  const store = memory(tree);
  const before = JSON.stringify(store.tree);
  const result = await add(store, over);
  assert.equal(
    JSON.stringify(store.tree),
    before,
    'a refused place writes nothing',
  );
  return result.ok ? 'ok' : result.reason;
};

await check(
  'it is an ordinary place of the adder, in one circle, and says nothing about whose spot it was',
  async () => {
    const store = memory(world());
    assert.deepEqual(await add(store), {
      ok: true,
      isNew: true,
      circleName: 'Family',
      placeName: 'Gym',
    });
    const copy = store.tree[`waybi/circlePlaces/${FAM}/${PID}`] as Tree;
    assert.deepEqual(copy, {
      ...gym,
      createdAt: NOW,
      updatedAt: NOW,
      createdBy: 'sam',
      addedByName: 'Sam',
      updatedBy: 'sam',
    });
    assert.deepEqual(store.tree[`waybi/userPlaces/sam/${PID}`], {
      ...gym,
      createdAt: NOW,
      updatedAt: NOW,
      circles: { [FAM]: true },
    });
    assert.ok(
      !JSON.stringify([
        copy,
        store.tree[`waybi/userPlaces/sam/${PID}`],
      ]).includes('kai'),
    );
    assert.equal(
      Object.keys(store.tree).length,
      Object.keys(world()).length + 2,
      'nothing else is saved',
    );
  },
);

await check(
  "one of the adder's own places goes into the circle as they saved it, and keeps its other circles",
  async () => {
    const mine = {
      ...gym,
      name: 'Climbing',
      createdAt: 5,
      updatedAt: 5,
      circles: { 'circle-friends': true },
    };
    const store = memory(world({}, { [`waybi/userPlaces/sam/${PID}`]: mine }));
    const result = await add(store, {
      place: { ...gym, name: 'Something else' },
    });
    assert.ok(result.ok && result.isNew && result.placeName === 'Climbing');
    assert.equal(
      (store.tree[`waybi/circlePlaces/${FAM}/${PID}`] as Tree).name,
      'Climbing',
    );
    assert.equal(
      store.tree[`waybi/userPlaces/sam/${PID}`],
      mine,
      'their own copy is not written over',
    );
    assert.equal(
      store.tree[`waybi/userPlaces/sam/${PID}/circles/${FAM}`],
      true,
    );
  },
);

await check(
  'one add notifies once: a second try, or two at the same moment, find it there',
  async () => {
    const store = memory(world());
    const both = await Promise.all([add(store), add(store)]);
    assert.equal(both.filter((r) => r.ok && r.isNew).length, 1);
    const again = await add(store);
    assert.ok(again.ok && !again.isNew);
    // Even if they went Hidden between the tries: the place is already in, and the answer says so.
    const hidden = memory({ ...store.tree, ...world({ level: 'nothing' }) });
    const late = await add(hidden);
    assert.ok(late.ok && !late.isNew);
  },
);

await check(
  'Hidden, a break, Arrive & leave, a block either way and not being there all get one answer',
  async () => {
    const seen = await Promise.all([
      reasonFor(world({ level: 'nothing' })),
      reasonFor(world({ level: 'nothing', goLive: { until: NOW + HOUR } })),
      reasonFor(world({ breakUntil: NOW + HOUR })),
      reasonFor(world({ level: 'places' })),
      reasonFor(world({}, { 'waybi/blocks/kai/sam': { at: 1 } })),
      reasonFor(world({}, { 'waybi/blocks/sam/kai': { at: 1 } })),
      reasonFor(world({}, { 'waybi/deletions/kai': { requestedAt: 1 } })),
      reasonFor(world(), { uid: 'mom' }),
    ]);
    assert.deepEqual([...new Set(seen)], ['not-seen']);
    assert.equal(
      await reasonFor(world({ breakUntil: NOW - HOUR })).catch(() => 'wrote'),
      'wrote',
      'a break that ended is over',
    );
  },
);

await check('someone outside the circle can add nothing there', async () => {
  const tree = world();
  (tree[`waybi/circles/${FAM}`] as { members: Tree }).members = {
    kai: { joinedAt: 1, level: 'live' },
  };
  assert.equal(await reasonFor(tree), 'not-seen');
});

await check(
  'they have to be there: the newest spot counts, and only one this circle may see',
  async () => {
    const gone = { lat: 40.7, lon: -73.9, atMs: NOW - 1000 };
    assert.equal(
      await reasonFor(world({}, { 'waybi/live/kai': gone })),
      'not-there',
    );
    assert.equal(
      await reasonFor(world({ level: 'stream' }, { 'waybi/stream/kai': gone })),
      'not-there',
    );
    // On the map doesn't show the Live record, so it can't decide anything here (nor tell them apart).
    assert.ok(
      (
        await add(
          memory(world({ level: 'live' }, { 'waybi/stream/kai': gone })),
        )
      ).ok,
    );
    const going = world(
      { level: 'places', goLive: { until: NOW + HOUR } },
      { 'waybi/stream/kai': { lat: 40.6851, lon: -73.9389, atMs: NOW } },
    );
    assert.ok((await add(memory(going))).ok);
  },
);

await check(
  'a full circle, a full list, an unkind name and a broken place are refused',
  async () => {
    const many = (path: string, n: number) =>
      Object.fromEntries(
        Array.from({ length: n }, (_, i) => [
          `${path}/place-${i}-x`,
          { name: 'x', createdBy: 'mom' },
        ]),
      );
    assert.equal(
      await reasonFor(
        world({}, many(`waybi/circlePlaces/${FAM}`, MAX_PLACES_PER_CIRCLE)),
      ),
      'circle-full',
    );
    assert.equal(
      await reasonFor(world({}, many('waybi/userPlaces/sam', MAX_OWN_PLACES))),
      'too-many',
    );
    for (const bad of [
      { name: ' ' },
      { name: 'x'.repeat(41) },
      { lat: 95 },
      { radiusM: 5 },
      { kind: 'A B' },
      { lng: '1' },
    ])
      assert.equal(
        await reasonFor(world(), { place: { ...gym, ...bad } }),
        'bad-place',
      );
    assert.equal(await reasonFor(world(), { uid: 'sam' }), 'bad-place');
    assert.equal(await reasonFor(world(), { pid: '../x' }), 'bad-place');
    assert.equal(
      await reasonFor(
        world(
          {},
          {
            [`waybi/circlePlaces/${FAM}/${PID}`]: {
              name: 'Mine',
              createdBy: 'mom',
            },
          },
        ),
      ),
      'bad-place',
    );
  },
);

await check('the limits are the same as the database rules and the app', () => {
  const rules = JSON.parse(
    readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8'),
  ).rules.waybi;
  for (const node of [
    rules.circlePlaces.$cid.$pid,
    rules.userPlaces.$uid.$pid,
  ]) {
    assert.ok(node.name['.validate'].includes(`<= ${LIMITS.name}`));
    assert.ok(node.address['.validate'].includes(`<= ${LIMITS.address}`));
    assert.ok(node.radiusM['.validate'].includes(`>= ${LIMITS.minRadiusM} `));
    assert.ok(node.radiusM['.validate'].includes(`<= ${LIMITS.maxRadiusM}`));
  }
  assert.ok(
    rules.circlePlaces.$cid.$pid.addedByName['.validate'].includes(
      `<= ${LIMITS.addedByName}`,
    ),
  );
  assert.equal(MAX_PLACES_PER_CIRCLE, APP_CIRCLE);
  assert.equal(MAX_OWN_PLACES, APP_OWN);
});

await check(
  'the notification names the place, the circle and who, never the address or the spot',
  () => {
    const push = cleanPush(placeAddedPush(sam, PID, 'Gym', 'Family'));
    assert.equal(push.title, 'Gym is a place in Family now');
    assert.equal(
      push.body,
      "Sam added it from your spot on the map. Tap to choose if people hear when you're there.",
    );
    assert.equal(push.path, `/places/added/sam/${PID}`);
    assert.ok(push.collapseKey);
    assert.ok(!/Halsey|40\.|73\./.test(JSON.stringify(push)));
    assert.match(
      placeAddedPush({ uid: 'sam', name: null }, PID, 'Gym', 'Family').body,
      /^Someone added it/,
    );
  },
);

console.log(`Place from someone's spot: ${passed} checks passed.`);
