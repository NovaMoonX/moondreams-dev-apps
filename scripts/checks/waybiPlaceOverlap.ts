// Waybi: people come first where things overlap on the map (Nova, Dec 25). Android draws map pins in the order they
// were added and can't put one above another, so a place's icon that would touch a person's pin isn't drawn.
// Run: npx tsx scripts/checks/waybiPlaceOverlap.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PLACES_MIN_ZOOM } from '../../native/waybi/src/map/bearings';
import {
  ICON_CLEAR_PT,
  iconsToDraw,
  PLACE_ICON_PT,
  touchesPerson,
  worldPoint,
} from '../../native/waybi/src/places/placeOverlap';

let passed = 0;
function check(name: string, run: () => void) {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
}

const home = { lat: 40.6782, lng: -73.9442 };

check(
  'a place where someone stands is never drawn over them, at every zoom places show',
  () => {
    for (let zoom = PLACES_MIN_ZOOM; zoom <= 20; zoom += 0.5) {
      assert.ok(
        touchesPerson(home, [{ lat: home.lat, lon: home.lng }], zoom),
        `zoom ${zoom}`,
      );
    }
  },
);

check('a place a street away keeps its icon once zoomed in', () => {
  const twoBlocks = { lat: home.lat + 0.002, lon: home.lng }; // about 220 m north
  assert.equal(touchesPerson(home, [twoBlocks], 16), false);
  assert.equal(
    touchesPerson(home, [twoBlocks], 12),
    true,
    'at the city step they sit on top of each other',
  );
});

check('the touch distance follows the two pictures, not a guess', () => {
  const [x] = worldPoint(home.lng, home.lat, 15);
  const step = 360 / (512 * 2 ** 15); // one point of longitude at zoom 15
  const just = { lat: home.lat, lon: home.lng + (ICON_CLEAR_PT - 1) * step };
  const clear = { lat: home.lat, lon: home.lng + (ICON_CLEAR_PT + 1) * step };
  assert.ok(touchesPerson(home, [just], 15));
  assert.equal(touchesPerson(home, [clear], 15), false);
  assert.ok(x > 0);
});

check('with nobody on the map, every place shows', () => {
  assert.equal(touchesPerson(home, [], 15), false);
});

// The Family circle's test places (native/waybi/.maestro/screens/lib/20-places.js). Home and the corner store, 25 m
// apart, stand for two places at one spot and are left out of the spacing.
const seed = readFileSync(
  'native/waybi/.maestro/screens/lib/20-places.js',
  'utf8',
);
const family = {
  Home: [40.6829, -73.9406],
  Work: [40.6928, -73.9903],
  School: [40.6745, -73.9567],
  'Swim club': [40.6865, -73.9776],
} as const;

check(
  "places show only from a zoom where a family's places, streets apart, no longer overlap",
  () => {
    for (const [name, [lat, lng]] of Object.entries(family))
      assert.ok(seed.includes(`${lat}, ${lng}`), name);
    const spots = Object.values(family).map(([lat, lng]) =>
      worldPoint(lng, lat, PLACES_MIN_ZOOM),
    );
    for (let i = 0; i < spots.length; i += 1) {
      for (let j = i + 1; j < spots.length; j += 1) {
        const apart = Math.hypot(
          spots[i][0] - spots[j][0],
          spots[i][1] - spots[j][1],
        );
        assert.ok(
          apart >= PLACE_ICON_PT,
          `${Object.keys(family)[i]} and ${Object.keys(family)[j]}: ${Math.round(apart)}`,
        );
      }
    }
  },
);

check(
  'two places closer than an icon: one icon drawn whole, yours first, then the oldest',
  () => {
    const home = {
      key: 'home',
      lat: 40.6829,
      lng: -73.9406,
      isMine: true,
      createdAt: 20,
    };
    const corner = {
      key: 'corner',
      lat: 40.68305,
      lng: -73.94042,
      isMine: false,
      createdAt: 1,
    };
    assert.deepEqual(
      iconsToDraw([corner, home], 14).map((p) => p.key),
      ['home'],
    );
    assert.deepEqual(
      iconsToDraw([corner, home], 18).map((p) => p.key),
      ['corner', 'home'],
    );
    const a = { key: 'a', lat: 40.6829, lng: -73.9406, createdAt: 5 };
    const b = { key: 'b', lat: 40.68305, lng: -73.94042, createdAt: 2 };
    assert.deepEqual(
      iconsToDraw([a, b], 14).map((p) => p.key),
      ['b'],
    );
  },
);

console.log(`${passed} checks passed`);
