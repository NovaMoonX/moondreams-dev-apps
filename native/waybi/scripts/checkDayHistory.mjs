// A person's day from their kept points, on a fixed clock (src/history/dayHistory.ts). The points are laid out the
// way the tracking core keeps them: a heartbeat every 15 minutes while still, MOVING every minute on a trip, a STOP
// dated back to the arrival with MOVING points after it inside the stop circle, and nothing while tracking is off.
// The app has no test runner, so this runs the pure functions with Node's type stripping. Run: npm run -s history:check
import assert from 'node:assert/strict';

import { distanceM, readDay, ROUTE_MAX_POINTS, routeOf, tripSummary } from '../src/history/dayHistory.ts';

const DAY0 = Date.UTC(2026, 11, 22, 5, 0, 0); // midnight in New York
const DAY1 = DAY0 + 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
const at = (h, m = 0) => DAY0 + (h * 60 + m) * MIN;
const HOME = { lat: 40.7, lon: -74.0 };
const WORK = { lat: 40.75, lon: -73.98 };
const SHOP = { lat: 40.72, lon: -73.99 };
const p = (atMs, place, reason) => ({ atMs, ...place, reason });
const near = (place, metres) => ({ lat: place.lat + metres / 111_320, lon: place.lon });
const between = (a, b, f) => ({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
/** Heartbeats every 15 minutes from `fromMs` up to (not including) `toMs`. */
const still = (fromMs, toMs, place) =>
  Array.from({ length: Math.ceil((toMs - fromMs) / (15 * MIN)) }, (_, i) => p(fromMs + i * 15 * MIN, place, 'HEARTBEAT'));
/** A trip: MOVING every minute, the STOP dated to the arrival, then MOVING points inside the stop circle for 3 minutes. */
const trip = (fromMs, a, b, minutes) => [
  ...Array.from({ length: minutes }, (_, i) => p(fromMs + i * MIN, between(a, b, (i + 1) / (minutes + 1)), 'MOVING')),
  p(fromMs + minutes * MIN, b, 'STOP'),
  p(fromMs + (minutes + 1) * MIN, near(b, 10), 'MOVING'),
  p(fromMs + (minutes + 2) * MIN, near(b, 15), 'MOVING'),
];

const commute = [
  p(at(0) - 5 * MIN, HOME, 'HEARTBEAT'),
  ...still(at(0, 10), at(8), HOME),
  ...trip(at(8), HOME, WORK, 18),
  ...still(at(8, 36), at(17, 30), WORK),
  ...trip(at(17, 30), WORK, HOME, 20),
  ...still(at(18, 5), at(21), HOME),
];
const kinds = (day) => day.map((e) => e.kind);

const cases = [
  ['a trip keeps its route, from where they left to where they got, in order', () => {
    const day = readDay(commute, DAY0, DAY1, at(21));
    const route = day[1].route;
    assert.ok(route.length >= 2, `a route of at least two points, got ${route.length}`);
    assert.ok(distanceM(route[0], HOME) < 20, 'it starts at home');
    assert.ok(distanceM(route.at(-1), WORK) < 20, 'it ends at work');
    assert.ok(route.every((q, i) => i === 0 || q.atMs >= route[i - 1].atMs), 'its times only go forward');
    assert.ok(route.length <= 3, `a straight drive needs only its ends and a few points, got ${route.length}`);
  }],
  ['a route keeps its turns and drops points along a straight line', () => {
    const corner = { lat: HOME.lat, lon: WORK.lon };
    const pts = [
      ...Array.from({ length: 20 }, (_, i) => ({ ...between(HOME, corner, i / 19), atMs: i * MIN })),
      ...Array.from({ length: 20 }, (_, i) => ({ ...between(corner, WORK, (i + 1) / 20), atMs: (20 + i) * MIN })),
    ];
    const route = routeOf(pts);
    assert.equal(route.length, 3, `start, the corner and the end, got ${route.length}`);
    assert.ok(distanceM(route[1], corner) < 5, 'the corner stays');
  }],
  ['a long winding drive is thinned to the most a route keeps', () => {
    const pts = Array.from({ length: 5000 }, (_, i) => ({ lat: 40 + i * 0.0002, lon: -74 + (i % 2) * 0.001, atMs: i * 1000 }));
    const route = routeOf(pts);
    assert.ok(route.length <= ROUTE_MAX_POINTS && route.length >= 2, `at most ${ROUTE_MAX_POINTS}, got ${route.length}`);
    assert.equal(route[0].atMs, 0);
    assert.equal(route.at(-1).atMs, 4999 * 1000);
  }],
  ['a commute reads home, trip, work, trip, home, with the arrival times', () => {
    const day = readDay(commute, DAY0, DAY1, at(21));
    assert.deepEqual(kinds(day), ['stop', 'trip', 'stop', 'trip', 'stop']);
    assert.equal(day[0].fromMs, DAY0, 'the day starts where midnight found them');
    assert.equal(day[0].toMs, at(8));
    assert.equal(day[1].fromMs, at(8));
    assert.equal(day[1].toMs, at(8, 18), 'the trip ends when they got to work, not after the points that follow');
    assert.equal(day[2].fromMs, at(8, 18));
    assert.equal(day[2].toMs, at(17, 30));
    const summary = tripSummary(day[1]);
    assert.equal(summary.minutes, 18);
    assert.equal(summary.mode, 'drove');
    assert.ok(summary.miles > 3 && summary.miles < 4.5, `about 3.6 miles, got ${summary.miles}`);
  }],
  ['a 10-minute shop visit is its own stop', () => {
    const points = [
      ...still(at(9), at(10), HOME),
      ...trip(at(10), HOME, SHOP, 8),
      p(at(10, 14), SHOP, 'MOVING'),
      ...trip(at(10, 18), SHOP, HOME, 8),
      ...still(at(10, 30), at(11), HOME),
    ];
    const day = readDay(points, DAY0, DAY1, at(11));
    assert.deepEqual(kinds(day).slice(-4), ['trip', 'stop', 'trip', 'stop']);
    const shop = day.at(-3);
    assert.equal(shop.fromMs, at(10, 8));
    assert.equal(shop.toMs, at(10, 18));
  }],
  ['two trips joined at a light keep one route through the light', () => {
    const points = [...still(at(8), at(9), HOME), ...trip(at(9), HOME, SHOP, 6).slice(0, 7), ...trip(at(9, 8), SHOP, WORK, 6)];
    const day = readDay(points, DAY0, DAY1, at(12));
    const trips = day.filter((e) => e.kind === 'trip');
    assert.equal(trips.length, 1);
    assert.ok(distanceM(trips[0].route[0], HOME) < 20 && distanceM(trips[0].route.at(-1), WORK) < 20);
  }],
  ['a two-minute stop at a light joins two trips into one', () => {
    const light = between(HOME, WORK, 0.5);
    const points = [
      ...still(at(7, 30), at(8), HOME),
      ...trip(at(8), HOME, light, 8).slice(0, 9),
      ...trip(at(8, 10), light, WORK, 8),
      ...still(at(8, 30), at(9), WORK),
    ];
    const day = readDay(points, DAY0, DAY1, at(9));
    assert.deepEqual(kinds(day).slice(-3), ['stop', 'trip', 'stop']);
    assert.equal(day.at(-2).fromMs, at(8));
    assert.equal(day.at(-2).toMs, at(8, 18));
  }],
  ["today's last stop is Here now while its points are recent; a past day's ends at midnight", () => {
    assert.equal(readDay(commute, DAY0, DAY1, at(21)).at(-1).toMs, null);
    const later = readDay(commute, DAY0, DAY1, at(23));
    assert.deepEqual(kinds(later).slice(-2), ['stop', 'unknown'], 'two quiet hours: no longer Here now');
    const allDay = [...commute, ...still(at(21), DAY1 + 15 * MIN, HOME)];
    assert.equal(readDay(allDay, DAY0, DAY1, DAY1 + 20 * MIN).at(-1).toMs, DAY1);
  }],
  ['a short walk the core noticed late (a STOP with no trip) starts a new stop', () => {
    const cafe = near(HOME, 400);
    const points = [...still(at(8), at(10), HOME), p(at(10), cafe, 'STOP'), ...still(at(10, 15), at(11), cafe)];
    const day = readDay(points, DAY0, DAY1, at(11));
    assert.deepEqual(kinds(day), ['stop', 'stop']);
    assert.equal(day[0].toMs, at(10));
    assert.equal(day[1].fromMs, at(10));
  }],
  ['tracking off for hours is not known, and a START somewhere else is a new stop', () => {
    const points = [...still(at(8), at(9, 1), HOME), p(at(15), WORK, 'START'), ...still(at(15, 15), at(16), WORK)];
    const day = readDay(points, DAY0, DAY1, at(16));
    assert.deepEqual(kinds(day), ['stop', 'unknown', 'stop']);
    assert.equal(day[0].toMs, at(9));
    assert.equal(day[2].lat, WORK.lat);
  }],
  ['a day with only an old point before it is empty, not a full day somewhere', () => {
    assert.deepEqual(readDay([p(DAY0 - 7 * 24 * 60 * MIN, HOME, 'HEARTBEAT')], DAY0, DAY1, at(12)), []);
    assert.deepEqual(readDay([], DAY0, DAY1, at(12)), []);
  }],
  ['a trip whose phone went quiet is not ongoing hours later', () => {
    const points = [...still(at(8), at(9), HOME), ...trip(at(9), HOME, WORK, 5).slice(0, 5)];
    assert.equal(readDay(points, DAY0, DAY1, at(9, 6)).at(-1).ongoing, true);
    const later = readDay(points, DAY0, DAY1, at(18));
    assert.deepEqual(kinds(later).slice(-2), ['trip', 'unknown']);
    assert.equal(later.at(-2).ongoing, false);
  }],
  ['a slow trip reads as a walk', () => {
    const points = [...still(at(8), at(9), HOME), ...trip(at(9), HOME, near(HOME, 1500), 20), ...still(at(9, 25), at(10), near(HOME, 1500))];
    const day = readDay(points, DAY0, DAY1, at(10));
    assert.equal(tripSummary(day.find((e) => e.kind === 'trip')).mode, 'walked');
  }],
  ['points from other days are left out, and points out of order are sorted first', () => {
    const day = readDay([...commute, p(DAY1 + MIN, HOME, 'HEARTBEAT')], DAY0, DAY1, at(21));
    assert.ok(day.every((e) => e.fromMs >= DAY0));
    assert.deepEqual(readDay([...commute].reverse(), DAY0, DAY1, at(21)), readDay(commute, DAY0, DAY1, at(21)));
  }],
];

const failures = cases.filter(([name, run]) => {
  try {
    run();
    return false;
  } catch (error) {
    console.error(`FAIL ${name}\n${error.message}`);
    return true;
  }
});
console.log(`Day history checks: ${cases.length - failures.length}/${cases.length} passed`);
process.exit(failures.length === 0 ? 0 : 1);
