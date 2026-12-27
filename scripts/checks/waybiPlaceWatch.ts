import assert from 'node:assert/strict';

import type {
  CirclePlace,
  OwnPlace,
} from '../../native/waybi/src/places/placeModel.ts';
import {
  type CircleSharing,
  circleHears,
  placesToWatch,
} from '../../native/waybi/src/places/watchList.ts';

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
    assert.equal(circleHears(sharing('a', 'stream'), NOW), true);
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

console.log(`waybi place watch: ${passed} checks passed`);
