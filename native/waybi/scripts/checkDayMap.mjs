// The day on one map (src/history/dayMap.ts): which trips get a line, their colours, the box the camera frames, the
// picked trip drawn on top and a tap picking the trip under the finger. Run: npm run -s day-map:check
import assert from 'node:assert/strict';

import {
  dayBox,
  ROUTE_COLORS,
  routeFeatures,
  stopDots,
  tripFromTap,
  tripLines,
} from '../src/history/dayMap.ts';

const route = (...pts) =>
  pts.map(([lat, lon], i) => ({ lat, lon, atMs: i * 60_000 }));
const trip = (fromMs, toMs, r) => ({
  kind: 'trip',
  fromMs,
  toMs,
  distanceM: 1000,
  ongoing: false,
  route: r,
});
const stop = (lat, lon, fromMs, toMs) => ({
  kind: 'stop',
  lat,
  lon,
  fromMs,
  toMs,
});
const day = [
  stop(40.7, -74.0, 0, 10),
  trip(10, 20, route([40.7, -74.0], [40.75, -73.98])),
  stop(40.75, -73.98, 20, 30),
  trip(30, 40, route([40.75, -73.98], [40.7, -74.0])),
  { kind: 'unknown', fromMs: 40, toMs: 50 },
  trip(50, 60, []),
  trip(60, 70, undefined),
  stop(40.7, -74.0, 70, null),
];

const cases = [
  [
    'only trips with a route of two points or more get a line, in order, with their place in the day as id',
    () => {
      const lines = tripLines(day);
      assert.deepEqual(
        lines.map((l) => l.id),
        ['1', '3'],
      );
      assert.deepEqual(
        lines[0].coords,
        [
          [-74.0, 40.7],
          [-73.98, 40.75],
        ],
        'the map takes [lon, lat]',
      );
    },
  ],
  [
    'colours go in turn and start again after the last',
    () => {
      const many = Array.from({ length: ROUTE_COLORS + 2 }, (_, i) =>
        trip(i, i + 1, route([40, -74], [40.1, -74])),
      );
      assert.deepEqual(
        tripLines(many).map((l) => l.color),
        [0, 1, 2, 3, 0, 1],
      );
    },
  ],
  [
    'the camera frames every route and stop, and a day with nothing has no box',
    () => {
      assert.deepEqual(
        dayBox(tripLines(day), stopDots(day)),
        [-74.0, 40.7, -73.98, 40.75],
      );
      assert.equal(dayBox([], []), null);
      assert.equal(stopDots(day).length, 3);
    },
  ],
  [
    'a picked trip is drawn last and full, the others faded; with none picked all look the same',
    () => {
      const lines = tripLines(day);
      const none = routeFeatures(lines, null).features.map(
        (f) => f.properties.state,
      );
      assert.deepEqual(none, ['all', 'all']);
      const picked = routeFeatures(lines, '1').features.map((f) => [
        f.properties.id,
        f.properties.state,
      ]);
      assert.deepEqual(picked, [
        ['3', 'faded'],
        ['1', 'picked'],
      ]);
    },
  ],
  [
    'a tap picks the trip under the finger, keeps the picked one where routes overlap, and ignores the rest',
    () => {
      const f = (id) => ({ properties: { id } });
      assert.equal(
        tripFromTap([f('3'), f('1')], null),
        '3',
        'the top one, which MapLibre lists first',
      );
      assert.equal(
        tripFromTap([f('1'), f('3')], '1'),
        '1',
        'the picked trip where it is under the finger',
      );
      assert.equal(tripFromTap([{ properties: null }], null), null);
      assert.equal(tripFromTap([], '1'), null);
    },
  ],
];

const failures = cases.flatMap(([name, run]) => {
  try {
    run();
    return [];
  } catch (error) {
    return [`${name}: ${error.message}`];
  }
});
if (failures.length > 0) {
  console.error(`The day map is wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Day map checks: ${cases.length}/${cases.length} passed`);
