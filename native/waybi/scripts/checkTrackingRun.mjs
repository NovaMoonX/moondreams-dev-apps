import assert from 'node:assert/strict';

import {
  batteryDrain,
  buildRunExport,
  formatDuration,
  pathDistanceM,
  runRates,
  tripDiff,
  cleanNote,
  withTripNote,
} from '../src/tracking/runLog.ts';
import { buildReceivedExport, receivedEntry } from '../src/tracking/receivedLog.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 11, 22, 14, 30);

let passed = 0;
function check(title, run) {
  try {
    run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

const row = (atMs, levelPct, chargeUah, charging = false) => ({
  atMs,
  levelPct,
  chargeUah,
  charging,
});

check('drain over two hours on battery', () => {
  const d = batteryDrain(
    [row(T0 + 2 * HOUR, 96, 4_700_000), row(T0, 100, 5_000_000)],
    T0,
  );
  assert.equal(d.chargingNow, false);
  assert.equal(d.chargedInBetween, false);
  assert.equal(d.pctPerHour, 2);
  assert.equal(d.uahUsed, 300_000);
  assert.equal(d.uahPerHour, 150_000);
});

check('a charge restarts the drain at the last reading on the charger', () => {
  const d = batteryDrain(
    [
      row(T0, 50, 2_500_000),
      row(T0 + HOUR, 80, 4_000_000, true),
      row(T0 + 2 * HOUR, 79, 3_950_000),
      row(T0 + 3 * HOUR, 78, 3_900_000),
    ],
    T0,
  );
  assert.equal(d.chargedInBetween, true);
  assert.equal(d.fromMs, T0 + 2 * HOUR);
  assert.equal(d.pctPerHour, 1);
  assert.equal(d.uahPerHour, 50_000);
});

check('on a charger now: no drain', () => {
  const d = batteryDrain([row(T0, 50, 1), row(T0 + HOUR, 60, 2, true)], T0);
  assert.equal(d.chargingNow, true);
  assert.equal(d.pctPerHour, null);
});

check(
  'readings before the clear are ignored, and a short stretch gives no rate',
  () => {
    const d = batteryDrain(
      [
        row(T0 - HOUR, 100, 5_000_000),
        row(T0, 90, 4_500_000),
        row(T0 + 5 * MIN, 90, 4_490_000),
      ],
      T0,
    );
    assert.equal(d.fromMs, T0);
    assert.equal(d.pctPerHour, null);
    assert.equal(batteryDrain([], T0).pctPerHour, null);
  },
);

check('no charge counter: the level rate stands alone', () => {
  const d = batteryDrain([row(T0, 80, null), row(T0 + HOUR, 79, null)], T0);
  assert.equal(d.pctPerHour, 1);
  assert.equal(d.uahPerHour, null);
});

check('rates since the clear add every kept reason', () => {
  const r = runRates(
    {
      'kept.moving': 10,
      'kept.stop': 2,
      'kept.heartbeat': 8,
      'samples.requested': 40,
      'samples.passive': 6,
    },
    T0,
    T0 + 2 * HOUR,
  );
  assert.equal(r.keptPerHour, 10);
  assert.equal(r.requestedPerHour, 20);
  assert.equal(r.passivePerHour, 3);
  assert.equal(
    runRates({ 'kept.moving': 3 }, T0, T0 + 2 * MIN).keptPerHour,
    null,
  );
});

// A drive east along a parallel: 0.01° of longitude at 40°N is about 852 m.
const pts = [0, 1, 2, 3].map((i) => ({
  atMs: T0 + i * MIN,
  lat: 40,
  lon: -74 + i * 0.01,
  accuracyM: 10,
}));

check(
  'distance follows the path and skips poor fixes and points outside the trip',
  () => {
    const d = pathDistanceM(
      [
        ...pts,
        { atMs: T0 + 90_000, lat: 41, lon: -74, accuracyM: 900 },
        { atMs: T0 + 10 * MIN, lat: 45, lon: -74, accuracyM: 5 },
      ],
      T0,
      T0 + 3 * MIN,
    );
    assert.ok(Math.abs(d - 3 * 852) < 10, `got ${d}`);
    assert.equal(pathDistanceM(pts.slice(0, 1), T0, T0 + HOUR), null);
  },
);

const mark = (atMs, counters, battery, since = T0 - HOUR) => ({
  atMs,
  counters,
  countersSinceMs: since,
  battery,
});

check('a trip diff counts what changed in between', () => {
  const start = mark(
    T0,
    {
      'kept.moving': 5,
      'profileMs.high_accuracy': 60_000,
      'samples.requested': 10,
    },
    row(T0, 80, 4_000_000),
  );
  const end = mark(
    T0 + 18 * MIN,
    {
      'kept.moving': 50,
      'kept.stop': 1,
      'profileMs.high_accuracy': 4 * MIN,
      'profileMs.balanced': 2 * MIN,
      'samples.requested': 70,
    },
    row(T0 + 18 * MIN, 78, 3_920_000),
  );
  const d = tripDiff(start, end, pathDistanceM(pts, start.atMs, end.atMs));
  assert.equal(d.durationMs, 18 * MIN);
  assert.equal(d.pointsKept, 46);
  assert.equal(d.requested, 60);
  assert.equal(d.highAccuracyMin, 3);
  assert.equal(d.balancedMin, 2);
  assert.equal(d.batteryPct, 2);
  assert.equal(d.batteryUah, 80_000);
  assert.equal(d.chargedDuring, false);
  assert.ok(d.distanceM > 2_500);
});

check('a clear or a charge during the trip is flagged, not counted', () => {
  const start = mark(T0, { 'kept.moving': 50 }, row(T0, 80, 1, false));
  const end = mark(
    T0 + HOUR,
    { 'kept.moving': 3 },
    row(T0 + HOUR, 85, 2, true),
    T0 + 30 * MIN,
  );
  const d = tripDiff(start, end, null);
  assert.equal(d.clearedDuring, true);
  assert.equal(d.pointsKept, null);
  assert.equal(d.chargedDuring, true);
  assert.equal(d.distanceM, null);
  assert.equal(
    tripDiff(mark(T0, {}, null), mark(T0 + MIN, {}, null), null).batteryPct,
    null,
  );
});

check('durations read plainly', () => {
  assert.equal(formatDuration(40_000), '40 s');
  assert.equal(formatDuration(6 * MIN), '6 min');
  assert.equal(formatDuration(2 * HOUR + 5 * MIN), '2 h 05 min');
});

check(
  'the shared file rounds spots to 3 decimals and keeps times and accuracies',
  () => {
    const file = buildRunExport({
      exportedAtMs: T0 + 2 * HOUR,
      app: { version: '0.1.2', build: '9', platform: 'android' },
      status: {
        mode: 'STATIONARY',
        profile: 'LOW_POWER',
        freshness: 'FRESH',
        keptPoints: 4,
        waitingPoints: 0,
        counters: { 'kept.moving': 4 },
        countersSinceMs: T0,
        battery: row(T0 + 2 * HOUR, 88, 4_400_000),
      },
      batteryLog: [row(T0 + HOUR, 95, 4_750_000), row(T0, 100, 5_000_000)],
      trips: [
        {
          id: 't1',
          start: mark(T0, {}, null, T0),
          end: null,
          notes: [
            { atMs: T0 + MIN, text: 'stopping for gas' },
            { atMs: T0, text: 'starting a 14-hour drive' },
          ],
        },
        {
          id: 't2',
          start: mark(T0, {}, null, T0),
          end: mark(T0 + MIN, {}, null, T0),
          distanceM: 1234,
        },
      ],
      points: [
        {
          atMs: T0,
          lat: 40.712_776,
          lon: -74.005_974,
          accuracyM: 7.6,
          source: 'GPS',
          reason: 'MOVING',
          uploaded: true,
        },
      ],
    });
    assert.deepEqual(
      [file.points[0].lat, file.points[0].lon, file.points[0].accuracyM],
      [40.713, -74.006, 8],
    );
    assert.equal(file.points[0].at, new Date(T0).toISOString());
    assert.equal(file.batteryLog[0].atMs, T0);
    // The live reading is the drain's newest point, as on the screen.
    assert.equal(file.rates.battery.pctPerHour, 6);
    assert.equal(file.trips[0].diff, null);
    assert.deepEqual(
      file.trips[0].notes.map((n) => [n.at, n.text]),
      [
        [new Date(T0).toISOString(), 'starting a 14-hour drive'],
        [new Date(T0 + MIN).toISOString(), 'stopping for gas'],
      ],
    );
    assert.deepEqual(file.trips[1].notes, []);
    assert.equal(file.trips[1].diff.distanceM, 1234);
    const text = JSON.stringify(file);
    assert.ok(
      !text.includes('40.7127'),
      'an unrounded latitude reached the file',
    );
    // The file says what each battery row's reason means, the gap window rows included (Dec 31).
    for (const reason of ['gap.asked', 'gap.fix', 'gap.nothing', 'gap.turnedAway.<why>', ':saver'])
      assert.ok(file.batteryLogReasons[reason], `no description for ${reason}`);
  },
);

check('a trip note is trimmed, kept with its time and added only to its own trip', () => {
  assert.equal(cleanNote('   '), null);
  assert.equal(cleanNote('  stopping   for\ngas  '), 'stopping for gas');
  assert.equal(cleanNote('x'.repeat(400)).length, 280);
  const trips = [
    { id: 'a', start: mark(T0, {}, null, T0), end: null },
    { id: 'b', start: mark(T0, {}, null, T0), end: null },
  ];
  assert.equal(withTripNote(trips, 'a', '  ', T0), trips, 'an empty note changes nothing');
  const once = withTripNote(trips, 'a', 'starting a 14-hour drive', T0);
  const twice = withTripNote(once, 'a', 'stopping for gas', T0 + HOUR);
  assert.deepEqual(twice[0].notes, [
    { atMs: T0, text: 'starting a 14-hour drive' },
    { atMs: T0 + HOUR, text: 'stopping for gas' },
  ]);
  assert.equal(twice[1].notes, undefined);
  assert.ok(
    withTripNote(trips, 'nope', 'hi', T0).every((t) => t.notes === undefined),
    'a note for a trip that is not there lands nowhere',
  );
});

check('the received log records who sent what, its delay and Live slowed, with spots rounded', () => {
  const spot = (atMs) => ({ lat: 40.712812, lon: -74.006013, accuracyM: 7.6, atMs, updatedAt: atMs + 400 });
  const a = receivedEntry({ arrivedMs: T0 + 1500, from: 'kyle', name: 'Kyle', kind: 'live', level: 'stream', spot: spot(T0), moving: true, pause: null });
  const again = receivedEntry({ arrivedMs: T0 + 1900, from: 'kyle', name: 'Kyle', kind: 'live', level: 'stream', spot: spot(T0), moving: true, pause: null });
  assert.equal(a.key, again.key, 'the same record read again has the same key');
  const b = receivedEntry({ arrivedMs: T0 + 4000, from: 'kyle', name: 'Kyle', kind: 'live', level: 'stream', spot: spot(T0 + 2000), moving: true, pause: 'battery' });
  assert.notEqual(a.key, b.key);
  const c = receivedEntry({ arrivedMs: T0 + MIN, from: 'kyle', name: 'Kyle', kind: 'spot', level: 'stream', spot: spot(T0 + 30_000) });
  const out = buildReceivedExport([c.entry, b.entry, a.entry]);
  assert.deepEqual(out.entries.map((e) => e.delayMs), [1500, 2000, 30_000]);
  assert.equal(out.entries[0].lat, 40.713);
  assert.equal(out.entries[0].accuracyM, 8);
  assert.equal(out.entries[0].serverDelayMs, 400);
  const live = out.people.find((p) => p.kind === 'live');
  assert.equal(live.count, 2);
  assert.equal(live.slowed, 1);
  assert.equal(live.medianGapMs, 2500);
  assert.equal(live.maxDelayMs, 2000);
  assert.equal(out.people.find((p) => p.kind === 'spot').count, 1);
});

console.log(`tracking run math: ${passed} checks passed`);
