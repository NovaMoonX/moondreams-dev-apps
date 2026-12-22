// What the History tab shows of a stored day, on a fixed clock (src/history/dayRows.ts): the picker's days, times in
// the day's own zone and clock style, place names, distances in metres, and a day worked out too long ago never
// showing someone still somewhere. The app has no test runner, so this runs the pure functions with Node's type
// stripping. Run: npm run -s day:check
import assert from 'node:assert/strict';

import { GAP_MS } from '../src/history/dayHistory.ts';
import {
  clockTime,
  dayKeyIn,
  dayLabel,
  dayRows,
  dayStartIn,
  distanceLine,
  minutesLine,
  pickerDays,
  readStoredDay,
  STALE_MS,
  timeRange,
  UNNAMED_STOP,
  zoneOrUtc,
} from '../src/history/dayRows.ts';

const NY = 'America/New_York';
const MIN = 60_000;
const DAY0 = Date.UTC(2026, 11, 22, 5); // midnight, Dec 22, in New York
const at = (h, m = 0) => DAY0 + (h * 60 + m) * MIN;
const HOME = { lat: 40.6829, lon: -73.9406 };
const SCHOOL = { lat: 40.6902, lon: -73.9561 };
const LIBRARY = { lat: 40.6782, lon: -73.9442 };
const places = [
  { name: 'Home', lat: HOME.lat, lng: HOME.lon, radiusM: 150 },
  { name: 'School', lat: SCHOOL.lat, lng: SCHOOL.lon, radiusM: 150 },
  { name: 'Elm Street Library', lat: LIBRARY.lat, lng: LIBRARY.lon, radiusM: 100 },
];

let passed = 0;
let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n${error.message}`);
  }
};

// A morning as the server stores it: "here now" comes back with no toMs, since the database keeps no nulls.
const stored = (computedAt) => ({
  zone: NY,
  computedAt,
  entries: [
    { kind: 'stop', ...HOME, fromMs: DAY0, toMs: at(7, 52) },
    { kind: 'trip', fromMs: at(7, 52), toMs: at(8, 10), distanceM: 9980, ongoing: false },
    { kind: 'stop', ...SCHOOL, fromMs: at(8, 10), toMs: at(8, 22) },
    { kind: 'trip', fromMs: at(8, 22), toMs: at(8, 34), distanceM: 960, ongoing: false },
    { kind: 'stop', lat: 40.7, lon: -73.9, fromMs: at(8, 34), toMs: at(9, 0) },
    { kind: 'unknown', fromMs: at(9, 0), toMs: at(10, 30) },
    { kind: 'stop', ...LIBRARY, fromMs: at(10, 30) },
  ],
});

check('the rule and the reader agree on how long before a day is no longer known', () => {
  assert.equal(STALE_MS, GAP_MS);
});

check(
  'a stored day is read in time order, keeping a missing toMs as here now and dropping what it does not know',
  () => {
    const day = readStoredDay({
      zone: NY,
      computedAt: at(11),
      entries: {
        1: { kind: 'trip', fromMs: at(8), toMs: at(9), distanceM: 100 },
        0: { kind: 'stop', ...HOME, fromMs: DAY0, toMs: at(8) },
        2: { kind: 'teleport', fromMs: 1 },
      },
    });
    assert.equal(day.entries.length, 2);
    assert.equal(day.entries[0].kind, 'stop');
    assert.equal(day.entries[1].ongoing, false);
    assert.equal(readStoredDay(stored(at(11))).entries[6].toMs, null);
    assert.equal(readStoredDay(null), null);
    assert.equal(readStoredDay({ zone: NY, entries: [] }), null);
    assert.equal(readStoredDay({ zone: 'Not/AZone', computedAt: 1 }).zone, 'UTC');
    assert.equal(zoneOrUtc(42), 'UTC');
  },
);

check('the morning reads as the board draws it, with places named and metres for the beta', () => {
  const day = readStoredDay(stored(at(10, 50)));
  const rows = dayRows({ day, dayKey: '2026-12-22', places, nowMs: at(11), clock: '12h' });
  assert.deepEqual(
    rows.map((r) =>
      r.kind === 'trip'
        ? r.line
        : r.kind === 'unknown'
          ? `? ${r.time}`
          : `${r.title} | ${r.time}${r.isHereNow ? ' | here' : ''}`,
    ),
    [
      'Home | Until 7:52 AM',
      'Drove 18 min · 10.0 km',
      'School | 8:10 to 8:22 AM',
      'Walked 12 min · 960 m',
      `${UNNAMED_STOP} | 8:34 to 9:00 AM`,
      '? 9:00 to 10:30 AM',
      'Elm Street Library | Since 10:30 AM | here',
    ],
  );
  assert.equal(rows[4].isNamed, false);
  assert.equal(rows[1].mode, 'drove');
  assert.equal(rows[3].mode, 'walked');
});

check('a day worked out too long ago closes "here now" where it was last known and adds time not known', () => {
  const day = readStoredDay(stored(at(10, 50)));
  const rows = dayRows({ day, dayKey: '2026-12-22', places, nowMs: at(10, 50) + STALE_MS + MIN, clock: '12h' });
  assert.equal(
    rows.some((r) => r.kind === 'stop' && r.isHereNow),
    false,
  );
  assert.equal(rows[6].time, '10:30 to 10:50 AM');
  assert.equal(rows[7].kind, 'unknown');
  assert.equal(rows[7].time, '10:50 to 11:21 AM');
});

check('yesterday left at "here now" (no newer point since) runs to midnight as not known, never as being there', () => {
  const day = readStoredDay(stored(at(20)));
  const rows = dayRows({ day, dayKey: '2026-12-22', places, nowMs: at(33), clock: '12h' });
  assert.equal(rows[6].time, '10:30 AM to 8:00 PM');
  assert.equal(rows[7].kind, 'unknown');
  assert.equal(rows[7].time, 'From 8:00 PM');
});

check('an ongoing trip reads as on the move now, and as a finished trip once stale', () => {
  const day = readStoredDay({
    zone: NY,
    computedAt: at(12, 9),
    entries: [
      { kind: 'stop', ...HOME, fromMs: DAY0, toMs: at(12) },
      { kind: 'trip', fromMs: at(12), toMs: at(12, 9), distanceM: 4200, ongoing: true },
    ],
  });
  const fresh = dayRows({ day, dayKey: '2026-12-22', places, nowMs: at(12, 10), clock: '12h' });
  assert.equal(fresh[1].line, 'Driving now · 10 min so far · 4.2 km');
  const stale = dayRows({ day, dayKey: '2026-12-22', places, nowMs: at(13), clock: '12h' });
  assert.equal(stale[1].line, 'Drove 9 min · 4.2 km');
  assert.equal(stale[2].kind, 'unknown');
});

check('times follow the phone clock style in the day zone, whatever zone the phone is in', () => {
  process.env.TZ = 'Asia/Tokyo';
  assert.equal(clockTime(at(15, 5), NY, '12h'), '3:05 PM');
  assert.equal(clockTime(at(15, 5), NY, '24h'), '15:05');
  assert.equal(clockTime(at(0, 7), NY, '12h'), '12:07 AM');
  assert.equal(clockTime(at(12, 0), NY, '12h'), '12:00 PM');
  assert.equal(timeRange(at(8, 20), at(15, 5), NY, '12h'), '8:20 AM to 3:05 PM');
  assert.equal(timeRange(at(7, 10), at(8, 2), NY, '24h'), '07:10 to 08:02');
  assert.equal(clockTime(at(15, 5), 'Europe/London', '24h'), '20:05');
});

check('a whole day at one stop, and one started before midnight that is still going', () => {
  const day = readStoredDay({
    zone: NY,
    computedAt: at(23),
    entries: [{ kind: 'stop', ...HOME, fromMs: DAY0, toMs: DAY0 + 86_400_000 }],
  });
  assert.equal(dayRows({ day, dayKey: '2026-12-22', places, nowMs: at(30), clock: '12h' })[0].time, 'All day');
  const now = readStoredDay({ zone: NY, computedAt: at(9), entries: [{ kind: 'stop', ...HOME, fromMs: DAY0 }] });
  assert.equal(
    dayRows({ day: now, dayKey: '2026-12-22', places, nowMs: at(9, 5), clock: '12h' })[0].time,
    'Since midnight',
  );
});

check('the picker offers today and 30 days back, oldest first, ending on Yesterday and Today', () => {
  const days = pickerDays(at(11), NY);
  assert.equal(days.length, 31);
  assert.deepEqual(days.slice(-3), [
    { key: '2026-12-20', label: 'Sun, Dec 20' },
    { key: '2026-12-21', label: 'Yesterday' },
    { key: '2026-12-22', label: 'Today' },
  ]);
  assert.equal(days[0].key, '2026-11-22');
  // Late evening in New York is already tomorrow in UTC: the day is the zone's own.
  assert.equal(dayKeyIn(at(23), NY), '2026-12-22');
  assert.equal(dayKeyIn(at(23), 'UTC'), '2026-12-23');
  assert.equal(dayLabel('2027-01-01', '2027-01-03'), 'Fri, Jan 1');
});

check('day starts are the zone own midnights, a clock change included', () => {
  assert.equal(dayStartIn('2026-12-22', NY), DAY0);
  // Nov 1, 2026: New York falls back, so that day is 25 hours long.
  assert.equal(dayStartIn('2026-11-02', NY) - dayStartIn('2026-11-01', NY), 25 * 3_600_000);
});

check('durations and distances read plainly', () => {
  assert.equal(minutesLine(12 * MIN), '12 min');
  assert.equal(minutesLine(65 * MIN), '1 hr 5 min');
  assert.equal(minutesLine(120 * MIN), '2 hr');
  assert.equal(minutesLine(10_000), '1 min');
  assert.equal(distanceLine(3), '10 m');
  assert.equal(distanceLine(954), '950 m');
  assert.equal(distanceLine(996), '1.0 km');
  assert.equal(distanceLine(6240), '6.2 km');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
