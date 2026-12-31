// The day on one map (src/history/dayMap.ts): which trips get a line, their colours, the box the camera frames, the
// picked trip drawn on top and a tap picking the trip under the finger. Run: npm run -s day-map:check
import assert from 'node:assert/strict';

import {
  dayBox,
  ROUTE_COLORS,
  routeFeatures,
  stopDots,
  tripLines,
  metresPerPoint,
  TAP_REACH_PT,
  tripNearTap,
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
    'a tap picks the nearest route within a fingertip, the next on a second tap where they overlap, and none far off',
    () => {
      // Made-up routes near 40.7 N: trip 1 east along a street, trip 2 on the same street, trip 3 a block north.
      const line = (id, coords) => ({
        id,
        fromMs: 0,
        toMs: 1,
        distanceM: 1,
        ongoing: false,
        coords,
        color: 0,
      });
      const lines = [
        line('1', [
          [-74.0, 40.7],
          [-73.99, 40.7],
        ]),
        line('2', [
          [-74.0, 40.70002],
          [-73.99, 40.70002],
        ]),
        line('3', [
          [-74.0, 40.702],
          [-73.99, 40.702],
        ]),
      ];
      const reach = TAP_REACH_PT * metresPerPoint(16, 40.7);
      assert.ok(
        reach > 5 && reach < 40,
        `a fingertip at street zoom is a few metres: ${reach}`,
      );
      const onStreet = [-73.995, 40.70001];
      assert.equal(
        tripNearTap(lines, [-73.995, 40.700005], reach, null),
        '1',
        'the nearest first',
      );
      assert.equal(
        tripNearTap(lines, onStreet, reach, '1'),
        '2',
        'a second tap where two overlap picks the next',
      );
      assert.equal(
        tripNearTap(lines, onStreet, reach, '2'),
        '1',
        'and round again',
      );
      assert.equal(
        tripNearTap(lines, [-73.995, 40.702], reach, '1'),
        '3',
        'a route on its own, whatever was picked',
      );
      assert.equal(
        tripNearTap(lines, [-73.995, 40.701], reach, '1'),
        null,
        'between streets: every trip again',
      );
      // Zoomed out, the same finger reaches much further on the ground: trip 2 is a little nearer than 1 or 3.
      assert.equal(
        tripNearTap(
          lines,
          [-73.995, 40.701],
          TAP_REACH_PT * metresPerPoint(11, 40.7),
          null,
        ),
        '2',
      );
      assert.equal(tripNearTap([], onStreet, reach, null), null);
      assert.equal(
        tripNearTap(
          [line('9', [[-73.995, 40.7]])],
          [-73.995, 40.7],
          reach,
          null,
        ),
        '9',
        'a one-point route',
      );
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
