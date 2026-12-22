// A person's day from their kept points, on a fixed clock (src/history/dayHistory.ts): home, a drive to work and
// back read as stops and trips with sensible times, a red light doesn't split a trip, the day starts where midnight
// found them, and today's last stop is "Here now". The app has no test runner, so this runs the pure functions with
// Node's type stripping. Run: npm run -s history:check
import assert from 'node:assert/strict';

import { MIN_STOP_MS, readDay, tripSummary } from '../src/history/dayHistory.ts';

const DAY0 = Date.UTC(2026, 11, 22, 5, 0, 0); // midnight in New York
const DAY1 = DAY0 + 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
const at = (h, m = 0) => DAY0 + (h * 60 + m) * MIN;
const HOME = { lat: 40.7, lon: -74.0 };
const WORK = { lat: 40.75, lon: -73.98 };
const p = (atMs, place, reason) => ({ atMs, ...place, reason });
const between = (a, b, f) => ({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
const drive = (fromMs, a, b, minutes) =>
  Array.from({ length: minutes }, (_, i) => p(fromMs + i * MIN, between(a, b, (i + 1) / (minutes + 1)), 'MOVING'));

const commute = [
  p(at(-2), HOME, 'HEARTBEAT'),
  p(at(6), HOME, 'HEARTBEAT'),
  ...drive(at(8), HOME, WORK, 18),
  p(at(8, 18), WORK, 'STOP'),
  p(at(12), WORK, 'HEARTBEAT'),
  ...drive(at(17, 30), WORK, HOME, 20),
  p(at(17, 50), HOME, 'STOP'),
];

const cases = [
  ['a commute reads home, trip, work, trip, home, with sensible times', () => {
    const day = readDay(commute, DAY0, DAY1, at(21));
    assert.deepEqual(day.map((e) => e.kind), ['stop', 'trip', 'stop', 'trip', 'stop']);
    assert.equal(day[0].fromMs, DAY0, 'the day starts where midnight found them');
    assert.equal(day[0].toMs, at(8));
    assert.equal(day[1].fromMs, at(8));
    assert.equal(day[1].toMs, at(8, 18));
    assert.equal(day[2].fromMs, at(8, 18));
    assert.equal(day[2].toMs, at(17, 30));
    const { minutes, miles } = tripSummary(day[1]);
    assert.equal(minutes, 18);
    assert.ok(miles > 3 && miles < 4.5, `about 3.6 miles, got ${miles}`);
  }],
  ["today's last stop is Here now; a past day's ends at midnight", () => {
    assert.equal(readDay(commute, DAY0, DAY1, at(21)).at(-1).toMs, null);
    assert.equal(readDay(commute, DAY0, DAY1, DAY1 + 5 * MIN).at(-1).toMs, DAY1);
  }],
  ['a trip still on the move now is ongoing', () => {
    const day = readDay([p(at(7), HOME, 'HEARTBEAT'), ...drive(at(8), HOME, WORK, 10)], DAY0, DAY1, at(8, 10));
    assert.equal(day.at(-1).kind, 'trip');
    assert.equal(day.at(-1).ongoing, true);
  }],
  ['a two-minute stop at a light joins two trips into one', () => {
    const light = between(HOME, WORK, 0.5);
    const points = [
      p(at(7), HOME, 'HEARTBEAT'),
      ...drive(at(8), HOME, light, 8),
      p(at(8, 8), light, 'STOP'),
      ...drive(at(8, 8) + MIN_STOP_MS - MIN, light, WORK, 8),
      p(at(8, 20), WORK, 'STOP'),
    ];
    const day = readDay(points, DAY0, DAY1, at(12));
    assert.deepEqual(day.map((e) => e.kind), ['stop', 'trip', 'stop']);
    assert.equal(day[1].fromMs, at(8));
    assert.equal(day[1].toMs, at(8, 20));
  }],
  ['points from other days are left out, and no points is an empty day', () => {
    const day = readDay([...commute, p(DAY1 + MIN, HOME, 'HEARTBEAT')], DAY0, DAY1, DAY1 + 2 * MIN);
    assert.ok(day.every((e) => e.fromMs >= DAY0 && (e.toMs ?? 0) <= DAY1));
    assert.deepEqual(readDay([], DAY0, DAY1, at(12)), []);
  }],
  ['points out of order are sorted first', () => {
    const shuffled = [...commute].reverse();
    assert.deepEqual(readDay(shuffled, DAY0, DAY1, at(21)), readDay(commute, DAY0, DAY1, at(21)));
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
