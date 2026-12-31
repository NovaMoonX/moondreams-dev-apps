// Waybi: people come first where things overlap on the map (Nova, Dec 25), and nothing people care about hides (Nova,
// Dec 31). Android draws map pins in the order they were added and can't put one above another, so a place's icon in the
// way of a person, a group or another place moves just clear of it, and every place keeps its icon.
// Run: npx tsx scripts/checks/waybiPlaceOverlap.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PLACES_MIN_ZOOM } from '../../native/waybi/src/map/bearings';
import { covers, PIN_REACH, reachOf } from '../../native/waybi/src/map/groupShape';
import { worldPoint } from '../../native/waybi/src/map/pinPiles';
import { PLACE_REACH, placeIcons } from '../../native/waybi/src/places/placeOverlap';

let passed = 0;
function check(name: string, run: () => void) {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
}

const home = { lat: 40.6782, lng: -73.9442 };

const pointOf = ([lng, lat]: [number, number], zoom: number) => worldPoint(lng, lat, zoom);

check('an icon with nobody in its way sits on its place', () => {
  assert.deepEqual(placeIcons([home], [], 15)[0].lngLat, [home.lng, home.lat]);
  const far = { lat: home.lat + 0.002, lon: home.lng, reach: PIN_REACH }; // about 220 m north
  assert.deepEqual(placeIcons([home], [far], 16)[0].lngLat, [home.lng, home.lat]);
});

check('someone close by moves the icon just clear of them, and never makes it go away, at every zoom', () => {
  for (const count of [1, 2, 5, 12, 20, 50]) {
    for (let zoom = PLACES_MIN_ZOOM; zoom <= 20; zoom += 0.5) {
      const people = { lat: home.lat + 0.00005, lon: home.lng, reach: reachOf(count, true) };
      const [icon] = placeIcons([home], [people], zoom);
      const at = pointOf(icon.lngLat, zoom);
      const them = worldPoint(people.lon, people.lat, zoom);
      assert.ok(!covers(at, PLACE_REACH, them, people.reach), `${count} people at zoom ${zoom}`);
      const away = Math.hypot(at[0] - worldPoint(home.lng, home.lat, zoom)[0], at[1] - worldPoint(home.lng, home.lat, zoom)[1]);
      assert.ok(away <= people.reach.down + PLACE_REACH.up + 8, `${count} people at zoom ${zoom}: just clear, not ${Math.round(away)} away`);
    }
  }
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
          apart >= PLACE_REACH.side * 2,
          `${Object.keys(family)[i]} and ${Object.keys(family)[j]}: ${Math.round(apart)}`,
        );
      }
    }
  },
);

check('two places closer than an icon both keep one: yours on its spot, the other just clear', () => {
  const mine = { key: 'home', lat: 40.6829, lng: -73.9406, isMine: true, createdAt: 20 };
  const corner = { key: 'corner', lat: 40.68305, lng: -73.94042, isMine: false, createdAt: 1 };
  const icons = placeIcons([corner, mine], [], 14);
  assert.deepEqual(icons.map(({ place }) => place.key), ['corner', 'home']);
  assert.deepEqual(icons[1].lngLat, [mine.lng, mine.lat], 'your own stays put');
  assert.ok(!covers(pointOf(icons[0].lngLat, 14), PLACE_REACH, pointOf(icons[1].lngLat, 14), PLACE_REACH));
  assert.deepEqual(placeIcons([corner, mine], [], 18)[0].lngLat, [corner.lng, corner.lat], 'closer in, both on their spots');
});

check('eight places on one block and a crowd: every place has a whole icon', () => {
  const places = Array.from({ length: 8 }, (_, i) => ({ key: `p${i}`, lat: home.lat + i * 0.00003, lng: home.lng - i * 0.00002, createdAt: i }));
  const crowd = [{ lat: home.lat, lon: home.lng, reach: reachOf(12, true) }, { lat: home.lat + 0.0006, lon: home.lng, reach: PIN_REACH }];
  const icons = placeIcons(places, crowd, 15);
  assert.equal(icons.length, 8);
  const at = icons.map(({ lngLat }) => pointOf(lngLat, 15));
  at.forEach((one, i) => {
    at.slice(i + 1).forEach((two) => assert.ok(!covers(one, PLACE_REACH, two, PLACE_REACH), `icon ${i}`));
    crowd.forEach(({ lat, lon, reach }) => assert.ok(!covers(one, PLACE_REACH, worldPoint(lon, lat, 15), reach), `icon ${i} and people`));
  });
});

console.log(`${passed} checks passed`);
