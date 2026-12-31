import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type {
  CirclePlace,
  OwnPlace,
} from '../../native/waybi/src/places/placeModel.ts';
import {
  type CircleSharing,
  circleHears,
  placesToWatch,
} from '../../native/waybi/src/places/watchList.ts';
import {
  type Membership,
  nextBreakEnd,
  syncWatchedPlaces,
  type WatchSources,
} from '../../native/waybi/src/places/watchSync.ts';

// Which places a phone watches for arriving and leaving (#1605): circles that hear, quiet switches, one fence per
// place.

let passed = 0;
function check(title: string, run: () => void) {
  try {
    run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

const NOW = 1_000_000;
const at = (lat: number, lng: number) => ({ lat, lng });
const own = (pid: string, circleIds: string[]): OwnPlace => ({
  pid,
  name: pid,
  kind: 'home',
  ...at(40.7, -74),
  radiusM: 150,
  address: '',
  createdAt: 1,
  updatedAt: 1,
  circleIds,
});
const shared = (cid: string, pid: string, createdBy: string): CirclePlace => ({
  pid,
  cid,
  name: pid,
  kind: 'home',
  ...at(40.71, -74),
  radiusM: 150,
  address: '',
  createdBy,
  addedByName: createdBy,
  createdAt: 1,
  updatedAt: 1,
  updatedBy: createdBy,
});
const sharing = (
  cid: string,
  level: CircleSharing['level'],
  breakUntil: number | null = null,
): CircleSharing => ({ cid, level, breakUntil });

check(
  'a circle hears arriving and leaving unless it sees Nothing or is on a break',
  () => {
    assert.equal(circleHears(sharing('a', 'stream'), true, NOW), true);
    assert.equal(circleHears(sharing('a', 'live'), true, NOW), true);
    assert.equal(circleHears(sharing('a', 'places'), true, NOW), true);
    assert.equal(circleHears(sharing('a', 'nothing'), true, NOW), false);
    assert.equal(circleHears(sharing('a', 'places', NOW + 1), true, NOW), false);
    assert.equal(circleHears(sharing('a', 'places', NOW), true, NOW), true);
  },
);

check(
  'an own place shows once, reported only to circles that hear and are not quieted',
  () => {
    const watched = placesToWatch({
      uid: 'me',
      own: [own('home', ['fam', 'work', 'quiet'])],
      byCircle: {
        fam: [shared('fam', 'home', 'me')],
        work: [shared('work', 'home', 'me')],
        quiet: [shared('quiet', 'home', 'me')],
      },
      sharing: [
        sharing('fam', 'places'),
        sharing('work', 'nothing'),
        sharing('quiet', 'live'),
      ],
      quiet: { quiet: ['home'] },
      arrivals: true,
      now: NOW,
    });
    assert.deepEqual(
      watched.map((place) => [place.id, place.reportTo]),
      [['own/home', ['fam']]],
    );
  },
);

check(
  'an own place no circle hears is still watched, for the person’s own day',
  () => {
    const watched = placesToWatch({
      uid: 'me',
      own: [own('gym', [])],
      byCircle: {},
      sharing: [],
      quiet: {},
      arrivals: true,
      now: NOW,
    });
    assert.deepEqual(watched[0].reportTo, []);
  },
);

check(
  'someone else’s circle place is watched only where the circle hears and the switch is on',
  () => {
    const watched = placesToWatch({
      uid: 'me',
      own: [],
      byCircle: {
        fam: [shared('fam', 'school', 'mom'), shared('fam', 'park', 'mom')],
        off: [shared('off', 'gym', 'kai')],
        paused: [shared('paused', 'pool', 'kai')],
      },
      sharing: [
        sharing('fam', 'live'),
        sharing('off', 'nothing'),
        sharing('paused', 'places', NOW + 60_000),
      ],
      quiet: { fam: ['park'] },
      arrivals: true,
      now: NOW,
    });
    assert.deepEqual(
      watched.map((place) => [place.id, place.reportTo]),
      [['fam/mom/school', ['fam']]],
    );
  },
);

check(
  'a place the person left with a circle, and later rejoined, is watched once as the circle’s',
  () => {
    const watched = placesToWatch({
      uid: 'me',
      own: [],
      byCircle: { fam: [shared('fam', 'home', 'me')] },
      sharing: [sharing('fam', 'places')],
      quiet: {},
      arrivals: true,
      now: NOW,
    });
    assert.deepEqual(
      watched.map((place) => place.id),
      ['fam/me/home'],
    );
  },
);

check(
  'a place left with one circle while the person keeps it elsewhere is watched for both',
  () => {
    const watched = placesToWatch({
      uid: 'me',
      own: [own('home', ['us'])],
      byCircle: {
        fam: [shared('fam', 'home', 'me')],
        us: [shared('us', 'home', 'me')],
      },
      sharing: [sharing('fam', 'places'), sharing('us', 'places')],
      quiet: {},
      arrivals: true,
      now: NOW,
    });
    assert.deepEqual(
      watched.map((place) => [place.id, place.reportTo]),
      [
        ['own/home', ['us']],
        ['fam/me/home', ['fam']],
      ],
    );
  },
);

// ---- Keeping the phone's list in step (src/places/watchSync.ts, the switch-on PR) ----

/** A made-up database: each read answers from `db` now and again whenever `set` changes its path. */
function fakeDb() {
  const db = new Map<string, unknown>();
  const failing = new Set<string>();
  const subs = new Map<string, Set<{ on: (v: unknown) => void; err: (e: Error) => void }>>();
  const watch =
    <T,>(path: string) =>
    (on: (v: T) => void, err: (e: Error) => void) => {
      const sub = { on: on as (v: unknown) => void, err };
      if (!subs.has(path)) subs.set(path, new Set());
      subs.get(path)!.add(sub);
      if (failing.has(path)) err(new Error('refused'));
      else if (db.has(path)) sub.on(db.get(path));
      return () => subs.get(path)!.delete(sub);
    };
  const set = (path: string, value: unknown) => {
    db.set(path, value);
    subs.get(path)?.forEach((sub) => sub.on(value));
  };
  const fail = (path: string) => {
    failing.add(path);
    subs.get(path)?.forEach((sub) => sub.err(new Error('refused')));
  };
  const sources: WatchSources = {
    circleIds: (uid) => watch(`userCircles/${uid}`),
    myPlaces: (uid) => watch(`userPlaces/${uid}`),
    quiet: (uid) => watch(`placeQuiet/${uid}`),
    arrivals: (uid) => watch(`settings/${uid}/arrivals`),
    circlePlaces: (cid) => watch(`circlePlaces/${cid}`),
    membership: (cid, uid) => watch(`members/${cid}/${uid}`),
  };
  const open = () => [...subs.entries()].filter(([, s]) => s.size > 0).map(([p]) => p).sort();
  return { set, fail, sources, open };
}

function fakeClock(start: number) {
  let now = start;
  let timers: { at: number; run: () => void; id: number }[] = [];
  let next = 1;
  return {
    timers: {
      now: () => now,
      setTimeout: (run: () => void, ms: number) => {
        const id = next++;
        timers.push({ at: now + ms, run, id });
        return id;
      },
      clearTimeout: (id: unknown) => {
        timers = timers.filter((t) => t.id !== id);
      },
    },
    advance(ms: number) {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      due.forEach((t) => t.run());
    },
    pending: () => timers.length,
  };
}

const member = (level: CircleSharing['level'], breakUntil: number | null = null): Membership => ({
  level,
  breakUntil,
});

/** A person in Family (On the map) with Home in Family, and Kai's School in Family. */
function startedSync() {
  const fake = fakeDb();
  const clock = fakeClock(NOW);
  const sent: [string, string[]][][] = [];
  fake.set('userCircles/me', ['fam']);
  fake.set('userPlaces/me', [own('home', ['fam'])]);
  fake.set('placeQuiet/me', {});
  fake.set('settings/me/arrivals', true);
  fake.set('circlePlaces/fam', [shared('fam', 'home', 'me'), shared('fam', 'school', 'kai')]);
  const stop = syncWatchedPlaces(
    'me',
    fake.sources,
    (list) => sent.push(list.map((p) => [p.id, p.reportTo])),
    clock.timers,
  );
  return { fake, clock, sent, stop };
}

check('Nothing goes to the phone until every read has answered, then the whole list goes once', () => {
  const { fake, sent } = startedSync();
  assert.equal(sent.length, 0, 'sent before the level in Family was known');
  fake.set('members/fam/me', member('live'));
  assert.deepEqual(sent, [
    [
      ['own/home', ['fam']],
      ['fam/kai/school', ['fam']],
    ],
  ]);
  // The same data again changes nothing on the phone.
  fake.set('circlePlaces/fam', [shared('fam', 'home', 'me'), shared('fam', 'school', 'kai')]);
  assert.equal(sent.length, 1);
});

check('Nothing, then back: own places stay watched but heard by nobody, circle places go and come back', () => {
  const { fake, sent } = startedSync();
  fake.set('members/fam/me', member('live'));
  fake.set('members/fam/me', member('nothing'));
  assert.deepEqual(sent.at(-1), [['own/home', []]]);
  fake.set('members/fam/me', member('places'));
  assert.deepEqual(sent.at(-1), [
    ['own/home', ['fam']],
    ['fam/kai/school', ['fam']],
  ]);
});

check('A break: nobody hears until it ends, and the list changes by itself when it does', () => {
  const { fake, clock, sent } = startedSync();
  fake.set('members/fam/me', member('live', NOW + 60_000));
  assert.deepEqual(sent.at(-1), [['own/home', []]]);
  assert.equal(nextBreakEnd([{ cid: 'fam', level: 'live', breakUntil: NOW + 60_000 }], NOW), NOW + 60_000);
  clock.advance(59_000);
  assert.deepEqual(sent.at(-1), [['own/home', []]]);
  clock.advance(2_000);
  assert.deepEqual(sent.at(-1), [
    ['own/home', ['fam']],
    ['fam/kai/school', ['fam']],
  ]);
  assert.equal(clock.pending(), 0, 'a timer was left after the break ended');
});

check("A place's switch off: that place stops being reported, the rest stay", () => {
  const { fake, sent } = startedSync();
  fake.set('members/fam/me', member('live'));
  fake.set('placeQuiet/me', { fam: ['school'] });
  assert.deepEqual(sent.at(-1), [['own/home', ['fam']]]);
  fake.set('placeQuiet/me', { fam: ['school', 'home'] });
  assert.deepEqual(sent.at(-1), [['own/home', []]]);
});

check('Arrivals off or not answered: only a circle on Arrive & leave hears, and a yes brings the rest at once', () => {
  assert.equal(circleHears(sharing('a', 'stream'), false, NOW), false);
  assert.equal(circleHears(sharing('a', 'live'), null, NOW), false);
  assert.equal(circleHears(sharing('a', 'places'), false, NOW), true);
  const { fake, sent } = startedSync();
  fake.set('settings/me/arrivals', null);
  fake.set('members/fam/me', member('live'));
  assert.deepEqual(sent, [[['own/home', []]]], 'reported before they said yes');
  fake.set('settings/me/arrivals', false);
  assert.equal(sent.length, 1, 'a no changes nothing on the phone');
  fake.set('members/fam/me', member('places'));
  assert.deepEqual(sent.at(-1), [
    ['own/home', ['fam']],
    ['fam/kai/school', ['fam']],
  ]);
  fake.set('members/fam/me', member('stream'));
  assert.deepEqual(sent.at(-1), [['own/home', []]]);
  fake.set('settings/me/arrivals', true);
  assert.deepEqual(sent.at(-1), [
    ['own/home', ['fam']],
    ['fam/kai/school', ['fam']],
  ]);
  fake.fail('settings/me/arrivals');
  assert.deepEqual(sent.at(-1), [['own/home', []]], 'an answer that cannot be read counts as no');
});

check('Places added and removed, own and in the circle, reach the phone', () => {
  const { fake, sent } = startedSync();
  fake.set('members/fam/me', member('live'));
  fake.set('userPlaces/me', [own('home', ['fam']), own('gym', [])]);
  assert.deepEqual(sent.at(-1), [
    ['own/home', ['fam']],
    ['own/gym', []],
    ['fam/kai/school', ['fam']],
  ]);
  fake.set('circlePlaces/fam', [shared('fam', 'home', 'me')]);
  fake.set('userPlaces/me', [own('home', ['fam'])]);
  assert.deepEqual(sent.at(-1), [['own/home', ['fam']]]);
});

check('Leaving a circle drops its places and its reads; joining one adds them once its reads answer', () => {
  const { fake, sent } = startedSync();
  fake.set('members/fam/me', member('live'));
  fake.set('userCircles/me', []);
  fake.set('userPlaces/me', [own('home', [])]);
  assert.deepEqual(sent.at(-1), [['own/home', []]]);
  assert.deepEqual(fake.open(), ['placeQuiet/me', 'settings/me/arrivals', 'userCircles/me', 'userPlaces/me']);
  fake.set('circlePlaces/pals', [shared('pals', 'park', 'ana')]);
  fake.set('userCircles/me', ['pals']);
  const before = sent.length;
  assert.equal(sent.length, before, 'sent before the level in the new circle was known');
  fake.set('members/pals/me', member('places'));
  assert.deepEqual(sent.at(-1), [
    ['own/home', []],
    ['pals/ana/park', ['pals']],
  ]);
});

check("Reads that give up never report to a circle: the level, the circle's places, the quiet switches", () => {
  const a = startedSync();
  a.fake.fail('members/fam/me');
  assert.deepEqual(a.sent.at(-1), [['own/home', []]]);
  const b = startedSync();
  b.fake.set('members/fam/me', member('live'));
  b.fake.fail('placeQuiet/me');
  assert.deepEqual(b.sent.at(-1), [['own/home', []]]);
  const c = startedSync();
  c.fake.set('members/fam/me', null);
  assert.deepEqual(c.sent.at(-1), [['own/home', []]], 'no longer a member, yet reported to the circle');
});

check('Stopping (signing out, or in as someone else) closes every read and timer, and sends nothing more', () => {
  const { fake, clock, sent, stop } = startedSync();
  fake.set('members/fam/me', member('live', NOW + 60_000));
  const count = sent.length;
  stop();
  assert.deepEqual(fake.open(), []);
  assert.equal(clock.pending(), 0);
  fake.set('userPlaces/me', [own('gym', [])]);
  assert.equal(sent.length, count);
});

check("a place counts only in the circle it was added to: Friends' Gym is watched by someone in Friends, for Friends alone", () => {
  const byCircle = { family: [], friends: [shared('friends', 'gym', 'sam')] };
  const watched = (cids: string[]) =>
    placesToWatch({
      uid: 'kai',
      own: [],
      // The rules let nobody read a circle's places from outside it, so only their own circles' are ever here.
      byCircle: Object.fromEntries(cids.map((cid) => [cid, byCircle[cid as keyof typeof byCircle]])),
      sharing: cids.map((cid) => sharing(cid, 'live')),
      quiet: {},
      arrivals: true,
      now: NOW,
    });
  assert.deepEqual(watched(['family']), []);
  assert.deepEqual(
    watched(['family', 'friends']).map(({ name, reportTo }) => [name, reportTo]),
    [['gym', ['friends']]],
  );
});

check('The app hands its list over from the root layout, and an empty list once signed out', () => {
  const layout = readFileSync('native/waybi/src/app/_layout.tsx', 'utf8');
  assert.ok(layout.includes('useWatchPlaces(user?.uid ?? null)'), 'the root layout no longer starts useWatchPlaces');
  const hook = readFileSync('native/waybi/src/places/useWatchPlaces.ts', 'utf8');
  assert.ok(/if \(uid === null\) \{\s*hand\(\[\]\)/.test(hook), 'signed out, the hook must hand over an empty list');
  assert.ok(hook.includes('syncWatchedPlaces(') && hook.includes('setWatchedPlaces('));
});

console.log(`waybi place watch: ${passed} checks passed`);
