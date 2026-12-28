// Whether a circle may be notified when someone arrives or leaves (functions/src/apps/waybi/arrivalsShared.ts).
// Owner, Dec 28: each person is asked once, nobody is notified until they say yes, and their circle learns only on or
// off, in the same way for a no and for no answer. The sender is run here too (visitAlerts.ts), so what the circle
// reads and who is really notified can't drift apart. Run: npm run check:waybi-arrivals
import assert from 'node:assert/strict';

import {
  ARRIVALS_ROUNDS,
  sharesArrivals,
  syncArrivals,
  syncArrivalsEverywhere,
} from '../../functions/src/apps/waybi/arrivalsShared.js';
import {
  planVisitAlert,
  type VisitAlertStore,
} from '../../functions/src/apps/waybi/visitAlerts.js';

type Data = Record<string, unknown>;
/** A database as a plain object of paths; `beforeRead` lets a test change it in the middle of a run. */
function memory(data: Data, beforeRead: (path: string) => void = () => {}) {
  const writes: string[] = [];
  return {
    data,
    writes,
    read: async (path: string) => {
      beforeRead(path);
      return data[path] ?? null;
    },
    write: async (path: string, value: unknown) => {
      writes.push(path);
      if (value === null) delete data[path];
      else data[path] = value;
    },
  };
}
const log = { warn: () => {} };
const LEVELS = ['stream', 'live', 'places', 'nothing'] as const;
const ANSWERS = [true, false, undefined] as const;
const MEMBER = 'waybi/circles/fam/members/kai';
const ANSWER = 'waybi/settings/kai/arrivals';
const ON = 'waybi/arrivalsOn/fam/kai';
const member = (level: string, more = {}) => ({ joinedAt: 1, level, ...more });
const world = (level: string, answer: boolean | undefined): Data => ({
  [MEMBER]: member(level),
  'waybi/userCircles/kai': { fam: true },
  ...(answer === undefined ? {} : { [ANSWER]: answer }),
});

const cases: [string, () => void | Promise<void>][] = [
  [
    'Live and On the map need a yes; Arrive & leave is one; Hidden never',
    () => {
      for (const answer of ANSWERS) {
        assert.equal(sharesArrivals('stream', answer), answer === true);
        assert.equal(sharesArrivals('live', answer), answer === true);
        assert.equal(sharesArrivals('places', answer), true);
        assert.equal(sharesArrivals('nothing', answer), false);
      }
      for (const odd of ['true', 1, {}, null])
        assert.equal(sharesArrivals('live', odd), false);
      assert.equal(sharesArrivals(undefined, true), false);
    },
  ],
  [
    'the circle reads true or nothing, and what it reads is who is really notified',
    async () => {
      const NOW = Date.UTC(2026, 11, 28, 18);
      for (const level of LEVELS)
        for (const answer of ANSWERS) {
          const db = memory(world(level, answer));
          await syncArrivals(db, 'fam', 'kai', log);
          const read = db.data[ON];
          assert.ok(read === true || read === undefined);
          const store: VisitAlertStore = {
            circlesOf: async () => ['fam'],
            member: async () => ({ level }),
            memberIds: async () => ['kai', 'mom'],
            circlePlace: async () => ({ name: 'Home' }),
            isQuiet: async () => false,
            arrivalsAnswer: async () => answer ?? null,
            alertChoice: async () => ({ arrive: true, leave: true }),
            visitsAfter: async () => [],
            zoneOf: async () => null,
          };
          const plan = await planVisitAlert(
            store,
            'kai',
            `${NOW}-a-place-home-1`,
            { kind: 'arrived', atMs: NOW, pid: 'place-home-1' },
            NOW,
          );
          assert.equal(plan.send, read === true, `${level}, ${answer}`);
        }
    },
  ],
  [
    'a no and no answer leave the circle exactly the same',
    async () => {
      for (const level of LEVELS) {
        const reads = [];
        for (const answer of [false, undefined]) {
          const db = memory(world(level, answer));
          await syncArrivals(db, 'fam', 'kai', log);
          reads.push([db.data[ON], db.writes]);
        }
        assert.deepEqual(reads[0], reads[1], level);
      }
    },
  ],
  [
    'from no answer to a no, nothing is written: nobody can tell they answered',
    async () => {
      const db = memory(world('live', undefined));
      await syncArrivalsEverywhere(db, 'kai', log);
      db.data[ANSWER] = false;
      await syncArrivalsEverywhere(db, 'kai', log);
      assert.deepEqual(db.writes, []);
    },
  ],
  [
    'a yes, then turned off again',
    async () => {
      const db = memory(world('stream', true));
      await syncArrivalsEverywhere(db, 'kai', log);
      assert.equal(db.data[ON], true);
      db.data[ANSWER] = false;
      await syncArrivalsEverywhere(db, 'kai', log);
      assert.equal(ON in db.data, false);
    },
  ],
  [
    'turning arrivals off takes "Here for 2 hr" away at once, not when they leave the place',
    async () => {
      const PLACE_NOW = 'waybi/placeNow/fam/kai';
      const db = memory({
        ...world('stream', true),
        [ON]: true,
        [PLACE_NOW]: { pid: 'home', sinceMs: 1 },
      });
      await syncArrivalsEverywhere(db, 'kai', log);
      assert.ok(PLACE_NOW in db.data, 'still on: it stays');
      db.data[ANSWER] = false;
      await syncArrivalsEverywhere(db, 'kai', log);
      assert.deepEqual([ON in db.data, PLACE_NOW in db.data], [false, false]);
      const hidden = memory({
        ...world('nothing', true),
        [ON]: true,
        [PLACE_NOW]: { pid: 'home', sinceMs: 1 },
      });
      await syncArrivals(hidden, 'fam', 'kai', log);
      assert.equal(PLACE_NOW in hidden.data, false, 'Hidden takes it away too');
    },
  ],
  [
    'each circle by its own level, after one answer',
    async () => {
      const db = memory({
        [ANSWER]: false,
        'waybi/userCircles/kai': { fam: true, pals: true, work: true },
        [MEMBER]: member('live'),
        'waybi/circles/pals/members/kai': member('places'),
        'waybi/circles/work/members/kai': member('nothing'),
      });
      await syncArrivalsEverywhere(db, 'kai', log);
      assert.deepEqual(
        Object.keys(db.data).filter((path) => path.includes('arrivalsOn')),
        ['waybi/arrivalsOn/pals/kai'],
      );
    },
  ],
  [
    'a break or a Go Live writes nothing: the circle already sees those',
    async () => {
      const db = memory({ ...world('live', true), [ON]: true });
      db.data[MEMBER] = member('live', { breakUntil: 9e12 });
      await syncArrivals(db, 'fam', 'kai', log);
      db.data[MEMBER] = member('live', { goLive: { until: 9e12 } });
      await syncArrivals(db, 'fam', 'kai', log);
      assert.deepEqual([db.writes, db.data[ON]], [[], true]);
    },
  ],
  [
    'leaving the circle takes it away',
    async () => {
      const db = memory({ [ANSWER]: true, [ON]: true });
      await syncArrivals(db, 'fam', 'kai', log);
      assert.equal(ON in db.data, false);
    },
  ],
  [
    'a no that lands in the middle of a run wins',
    async () => {
      let reads = 0;
      const data = world('live', true);
      const db = memory(data, (path) => {
        if (path === ANSWER && ++reads === 2) data[ANSWER] = false;
      });
      assert.equal(await syncArrivals(db, 'fam', 'kai', log), true);
      assert.equal(ON in db.data, false);
    },
  ],
  [
    'an answer that never stops changing gives up and says so',
    async () => {
      const data = world('live', true);
      const db = memory(data, (path) => {
        if (path === ANSWER) data[ANSWER] = data[ANSWER] !== true;
      });
      const warned: Record<string, string | number>[] = [];
      const settled = await syncArrivals(db, 'fam', 'kai', {
        warn: (_, fields) => warned.push(fields),
      });
      assert.equal(settled, false);
      assert.deepEqual(warned, [
        { cid: 'fam', uid: 'kai', rounds: ARRIVALS_ROUNDS },
      ]);
    },
  ],
];

for (const [name, run] of cases) {
  await run();
  console.log(`ok   ${name}`);
}
console.log(`waybi arrivals checks passed (${cases.length})`);
