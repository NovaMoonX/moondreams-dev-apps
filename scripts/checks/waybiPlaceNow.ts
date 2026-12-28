import assert from 'node:assert/strict';

import {
  planPlaceNow,
  stillShared,
  type PlaceNowStore,
} from '../../functions/src/apps/waybi/placeNow.ts';

// Where someone is now, for "Here for 2 hr" (Nova, Dec 25): which visits write `waybi/placeNow/{cid}/{uid}`, against
// an in-memory database on a fixed clock. Run: npm run check:waybi-place-now

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 25, 16);
const HOME = 'place-home-1';
const GYM = 'place-gym-1';
const KAI = 'kai';

type World = {
  circles: Record<
    string,
    Record<string, { level: string; breakUntil?: number }>
  >;
  places: Record<string, Record<string, { name: string }>>;
  quiet?: string[];
  visits?: Record<string, unknown>;
  now?: Record<string, unknown>;
};

const store = (w: World): PlaceNowStore => ({
  circlesOf: async (uid) =>
    Object.keys(w.circles).filter((cid) => uid in w.circles[cid]),
  member: async (cid, uid) => w.circles[cid]?.[uid] ?? null,
  memberIds: async (cid) => Object.keys(w.circles[cid] ?? {}),
  arrivalsAnswer: async () => true,
  circlePlace: async (cid, pid) => w.places[cid]?.[pid] ?? null,
  isQuiet: async (uid, cid, pid) =>
    (w.quiet ?? []).includes(`${uid}/${cid}/${pid}`),
  alertChoice: async () => null,
  visitsAfter: async (_uid, visitId) =>
    Object.entries(w.visits ?? {})
      .filter(([id]) => id > visitId)
      .map(([, v]) => v),
  zoneOf: async () => null,
  placeNow: async (cid, uid) => w.now?.[`${cid}/${uid}`] ?? null,
});

const world = (): World => ({
  circles: {
    fam: { [KAI]: { level: 'places' }, mom: { level: 'live' } },
    work: { [KAI]: { level: 'live' } },
  },
  places: {
    fam: { [HOME]: { name: 'Home' }, [GYM]: { name: 'Gym' } },
    work: {},
  },
});
const arrived = (pid: string, atMs: number, cids = { fam: true }) => ({
  kind: 'arrived',
  atMs,
  pid,
  cids,
});
const left = (pid: string, atMs: number, cids = { fam: true }) => ({
  kind: 'left',
  atMs,
  pid,
  cids,
});
const id = (atMs: number, k: string, pid: string) => `${atMs}-${k}-${pid}`;

await check(
  'an arrival saves the place and since when, for that circle only',
  async () => {
    const at = NOW - 60_000;
    assert.deepEqual(
      await planPlaceNow(
        store(world()),
        KAI,
        id(at, 'a', HOME),
        arrived(HOME, at, { fam: true, work: true } as never),
        NOW,
      ),
      {
        fam: { pid: HOME, sinceMs: at },
      },
    );
  },
);

await check(
  'a place they keep quiet, a break or sharing nothing saves nothing',
  async () => {
    const at = NOW - 60_000;
    const quiet = { ...world(), quiet: [`${KAI}/fam/${HOME}`] };
    assert.deepEqual(
      await planPlaceNow(
        store(quiet),
        KAI,
        id(at, 'a', HOME),
        arrived(HOME, at),
        NOW,
      ),
      {},
    );
    const onBreak = world();
    onBreak.circles.fam[KAI] = { level: 'places', breakUntil: NOW + 3_600_000 };
    assert.deepEqual(
      await planPlaceNow(
        store(onBreak),
        KAI,
        id(at, 'a', HOME),
        arrived(HOME, at),
        NOW,
      ),
      {},
    );
    const nothing = world();
    nothing.circles.fam[KAI] = { level: 'nothing' };
    assert.deepEqual(
      await planPlaceNow(
        store(nothing),
        KAI,
        id(at, 'a', HOME),
        arrived(HOME, at),
        NOW,
      ),
      {},
    );
  },
);

await check(
  'leaving the place removes it, but leaving another place leaves it',
  async () => {
    const w = {
      ...world(),
      now: { [`fam/${KAI}`]: { pid: HOME, sinceMs: NOW - 3_600_000 } },
    };
    assert.deepEqual(
      await planPlaceNow(
        store(w),
        KAI,
        id(NOW, 'l', HOME),
        left(HOME, NOW),
        NOW,
      ),
      { fam: null },
    );
    assert.deepEqual(
      await planPlaceNow(store(w), KAI, id(NOW, 'l', GYM), left(GYM, NOW), NOW),
      {},
    );
  },
);

await check(
  'a late visit older than what is saved, or followed by a later one at the place, changes nothing',
  async () => {
    const w = {
      ...world(),
      now: { [`fam/${KAI}`]: { pid: GYM, sinceMs: NOW - 60_000 } },
    };
    const old = NOW - 600_000;
    assert.deepEqual(
      await planPlaceNow(
        store(w),
        KAI,
        id(old, 'a', HOME),
        arrived(HOME, old),
        NOW,
      ),
      {},
    );
    const later = {
      ...world(),
      visits: { [id(NOW - 60_000, 'l', HOME)]: left(HOME, NOW - 60_000) },
    };
    assert.deepEqual(
      await planPlaceNow(
        store(later),
        KAI,
        id(old, 'a', HOME),
        arrived(HOME, old),
        NOW,
      ),
      {},
    );
  },
);

await check(
  "a circle the person isn't in, or a place the circle doesn't have, saves nothing",
  async () => {
    const at = NOW - 60_000;
    assert.deepEqual(
      await planPlaceNow(
        store(world()),
        KAI,
        id(at, 'a', HOME),
        arrived(HOME, at, { other: true } as never),
        NOW,
      ),
      {},
    );
    assert.deepEqual(
      await planPlaceNow(
        store(world()),
        KAI,
        id(at, 'a', 'place-x-1'),
        arrived('place-x-1', at),
        NOW,
      ),
      {},
    );
  },
);

await check(
  'the circle keeps seeing it only while the person shares and is not on a break',
  () => {
    assert.equal(stillShared({ level: 'places' }, NOW), true);
    assert.equal(
      stillShared({ level: 'live', breakUntil: NOW - 1 }, NOW),
      true,
    );
    assert.equal(
      stillShared({ level: 'live', breakUntil: NOW + 1 }, NOW),
      false,
    );
    assert.equal(stillShared({ level: 'nothing' }, NOW), false);
    assert.equal(stillShared(null, NOW), false);
  },
);

console.log(`waybi place now: ${passed} checks passed`);
