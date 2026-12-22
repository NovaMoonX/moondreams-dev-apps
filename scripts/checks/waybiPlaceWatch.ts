import assert from 'node:assert/strict';

import type {
  CirclePlace,
  OwnPlace,
} from '../../native/waybi/src/places/placeModel.ts';
import {
  type CircleSharing,
  circleHears,
  GEOFENCE_LIMIT,
  MIN_RING_M,
  planWatch,
  placesToWatch,
  type WatchedPlace,
} from '../../native/waybi/src/places/watchList.ts';

// Which places a phone watches for arriving and leaving (#1605): circles that hear, quiet switches, one fence per
// place, and the nearest ones when the phone's geofence limit is reached.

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
    assert.equal(circleHears(sharing('a', 'live'), NOW), true);
    assert.equal(circleHears(sharing('a', 'places'), NOW), true);
    assert.equal(circleHears(sharing('a', 'nothing'), NOW), false);
    assert.equal(circleHears(sharing('a', 'places', NOW + 1), NOW), false);
    assert.equal(circleHears(sharing('a', 'places', NOW), NOW), true);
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

const ring = (count: number): WatchedPlace[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `p${String(index).padStart(2, '0')}`,
    name: `p${index}`,
    // One more hundredth of a degree north each (about 1.1 km).
    lat: 40 + index * 0.01,
    lng: -74,
    radiusM: 150,
    reportTo: [],
  }));

check('every place fits on Android’s limit with no ring', () => {
  const plan = planWatch(ring(40), at(40, -74), GEOFENCE_LIMIT.android);
  assert.equal(plan.places.length, 40);
  assert.equal(plan.ring, null);
});

check(
  'on an iPhone the nearest 19 go in, with a ring that stops short of the nearest left out',
  () => {
    const places = ring(40).reverse();
    const plan = planWatch(places, at(40, -74), GEOFENCE_LIMIT.ios);
    assert.equal(plan.places.length, 19);
    assert.deepEqual(
      plan.places.map((place) => place.id),
      ring(19).map((place) => place.id),
    );
    assert.ok(plan.ring);
    // p19 is about 19 × 1112 m away, less its 150 m size.
    assert.ok(plan.ring.radiusM > 20_800 && plan.ring.radiusM < 21_000);
  },
);

check('the ring never shrinks below the smallest a phone notices', () => {
  const crowded = ring(30).map((place) => ({ ...place, lat: 40 }));
  const plan = planWatch(crowded, at(40, -74), GEOFENCE_LIMIT.ios);
  assert.equal(plan.places.length, 19);
  assert.equal(plan.ring?.radiusM, MIN_RING_M);
});

check(
  'with no spot yet, the first places up to the limit go in and the next spot picks again',
  () => {
    const plan = planWatch(ring(30), null, GEOFENCE_LIMIT.ios);
    assert.equal(plan.places.length, 20);
    assert.equal(plan.ring, null);
  },
);

console.log(`waybi place watch: ${passed} checks passed`);
