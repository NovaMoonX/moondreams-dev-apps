// What the History tab shows of a stored day, on a fixed clock (src/history/dayRows.ts): the picker's days, times in
// the day's own zone and clock style, place names, trips read by the shared rule's tripSummary (miles for now), and a
// day whose last point is too old never showing someone still somewhere. The app has no test runner, so this runs the pure functions with Node's type
// stripping. Run: npm run -s day:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as rule from '../src/history/dayHistory.ts';
import {
  clockTime,
  dayKeyIn,
  dayLabel,
  dayRows,
  dayStartIn,
  minutesLine,
  nearStreetTitle,
  pickerDays,
  readStoredDay,
  timeRange,
  UNNAMED_STOP,
  zoneOrUtc,
} from '../src/history/dayRows.ts';

const { GAP_MS, MOVING_SILENCE_MS } = rule;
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
  {
    name: 'Elm Street Library',
    lat: LIBRARY.lat,
    lng: LIBRARY.lon,
    radiusM: 100,
  },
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
// `throughKey` is the day's newest point; it defaults to when the day was worked out.
const stored = (computedAt, throughKey = computedAt) => ({
  zone: NY,
  computedAt,
  throughKey,
  entries: [
    { kind: 'stop', ...HOME, fromMs: DAY0, toMs: at(7, 52) },
    {
      kind: 'trip',
      fromMs: at(7, 52),
      toMs: at(8, 10),
      distanceM: 9980,
      ongoing: false,
    },
    { kind: 'stop', ...SCHOOL, fromMs: at(8, 10), toMs: at(8, 22) },
    {
      kind: 'trip',
      fromMs: at(8, 22),
      toMs: at(8, 34),
      distanceM: 960,
      ongoing: false,
    },
    { kind: 'stop', lat: 40.7, lon: -73.9, fromMs: at(8, 34), toMs: at(9, 0) },
    { kind: 'unknown', fromMs: at(9, 0), toMs: at(10, 30) },
    { kind: 'stop', ...LIBRARY, fromMs: at(10, 30) },
  ],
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
    assert.equal(
      readStoredDay({ zone: 'Not/AZone', computedAt: 1 }).zone,
      'UTC',
    );
    assert.equal(readStoredDay({ zone: NY, computedAt: 1 }).throughKey, null);
    assert.equal(
      readStoredDay({ zone: NY, computedAt: 1, throughKey: -1 }).throughKey,
      null,
    );
    assert.equal(
      readStoredDay(stored(at(11), at(10, 40))).throughKey,
      at(10, 40),
    );
    assert.equal(zoneOrUtc(42), 'UTC');
  },
);

check(
  'the morning reads as the board draws it, with places named and trips in the rule own words',
  () => {
    const day = readStoredDay(stored(at(10, 50)));
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(11),
      clock: '12h',
    });
    assert.deepEqual(
      rows.map((r) =>
        r.kind === 'trip'
          ? r.line
          : r.kind === 'unknown'
            ? `? ${r.time}`
            : `${r.title} | ${r.time}${r.isHereNow ? ' | here' : ''}`,
      ),
      [
        'Home | Until 7:52\u00a0AM',
        'Drove 18 min · 6.2 mi',
        'School | 8:10 to 8:22\u00a0AM',
        'Walked 12 min · 0.6 mi',
        `${UNNAMED_STOP} | 8:34 to 9:00\u00a0AM`,
        '? 9:00 to 10:30\u00a0AM',
        'Elm Street Library | Since 10:30\u00a0AM | here',
      ],
    );
    assert.equal(rows[4].isNamed, false);
    assert.equal(rows[1].mode, 'drove');
    assert.equal(rows[3].mode, 'walked');
  },
);

check(
  'a day worked out too long ago closes "here now" where it was last known and adds time not known',
  () => {
    const day = readStoredDay(stored(at(10, 50)));
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(10, 50) + GAP_MS + MIN,
      clock: '12h',
    });
    assert.equal(
      rows.some((r) => r.kind === 'stop' && r.isHereNow),
      false,
    );
    assert.equal(rows[6].time, '10:30 to 10:50\u00a0AM');
    assert.equal(rows[7].kind, 'unknown');
    assert.equal(rows[7].time, '10:50 to 11:21\u00a0AM');
  },
);

check(
  'yesterday left at "here now" (no newer point since) runs to midnight as not known, never as being there',
  () => {
    const day = readStoredDay(stored(at(20)));
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(33),
      clock: '12h',
    });
    assert.equal(rows[6].time, '10:30\u00a0AM to 8:00\u00a0PM');
    assert.equal(rows[7].kind, 'unknown');
    assert.equal(rows[7].time, 'From 8:00\u00a0PM');
  },
);

check(
  'an ongoing trip reads as on the move now, and as a finished trip once stale',
  () => {
    const day = readStoredDay({
      zone: NY,
      computedAt: at(12, 9),
      entries: [
        { kind: 'stop', ...HOME, fromMs: DAY0, toMs: at(12) },
        {
          kind: 'trip',
          fromMs: at(12),
          toMs: at(12, 9),
          distanceM: 4200,
          ongoing: true,
        },
      ],
    });
    const fresh = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(12, 10),
      clock: '12h',
    });
    assert.equal(fresh[1].line, 'Driving now · 10 min so far · 2.6 mi');
    const stale = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(13),
      clock: '12h',
    });
    assert.equal(stale[1].line, 'Drove 9 min · 2.6 mi');
    assert.equal(stale[2].kind, 'unknown');
  },
);

check(
  'times follow the phone clock style in the day zone, whatever zone the phone is in',
  () => {
    process.env.TZ = 'Asia/Tokyo';
    assert.equal(clockTime(at(15, 5), NY, '12h'), '3:05\u00a0PM');
    assert.equal(clockTime(at(15, 5), NY, '24h'), '15:05');
    assert.equal(clockTime(at(0, 7), NY, '12h'), '12:07\u00a0AM');
    assert.equal(clockTime(at(12, 0), NY, '12h'), '12:00\u00a0PM');
    assert.equal(
      timeRange(at(8, 20), at(15, 5), NY, '12h'),
      '8:20\u00a0AM to 3:05\u00a0PM',
    );
    assert.equal(timeRange(at(7, 10), at(8, 2), NY, '24h'), '07:10 to 08:02');
    assert.equal(clockTime(at(15, 5), 'Europe/London', '24h'), '20:05');
  },
);

check(
  'a whole day at one stop, and one started before midnight that is still going',
  () => {
    const day = readStoredDay({
      zone: NY,
      computedAt: at(23),
      entries: [
        { kind: 'stop', ...HOME, fromMs: DAY0, toMs: DAY0 + 86_400_000 },
      ],
    });
    assert.equal(
      dayRows({
        rule,
        day,
        dayKey: '2026-12-22',
        places,
        nowMs: at(30),
        clock: '12h',
      })[0].time,
      'All day',
    );
    const now = readStoredDay({
      zone: NY,
      computedAt: at(9),
      entries: [{ kind: 'stop', ...HOME, fromMs: DAY0 }],
    });
    assert.equal(
      dayRows({
        rule,
        day: now,
        dayKey: '2026-12-22',
        places,
        nowMs: at(9, 5),
        clock: '12h',
      })[0].time,
      'Since midnight',
    );
  },
);

check(
  'the picker offers today and 30 days back, oldest first, ending on Yesterday and Today',
  () => {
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
  },
);

check('day starts are the zone own midnights, a clock change included', () => {
  assert.equal(dayStartIn('2026-12-22', NY), DAY0);
  // Nov 1, 2026: New York falls back, so that day is 25 hours long.
  assert.equal(
    dayStartIn('2026-11-02', NY) - dayStartIn('2026-11-01', NY),
    25 * 3_600_000,
  );
});

check('durations and distances read plainly', () => {
  assert.equal(minutesLine(12 * MIN), '12 min');
  assert.equal(minutesLine(65 * MIN), '1 hr 5 min');
  assert.equal(minutesLine(120 * MIN), '2 hr');
  assert.equal(minutesLine(10_000), '1 min');
});

const tripDay = (distanceM, minutes) =>
  readStoredDay({
    zone: NY,
    computedAt: at(13),
    throughKey: at(13),
    entries: [
      {
        kind: 'trip',
        fromMs: at(12),
        toMs: at(12, minutes),
        distanceM,
        ongoing: false,
      },
    ],
  });
check(
  'a trip reads by the shared rule: its mode and miles come from tripSummary',
  () => {
    const [walk] = dayRows({
      rule,
      day: tripDay(1200, 15),
      dayKey: '2026-12-22',
      places,
      nowMs: at(13),
      clock: '12h',
    });
    const summary = rule.tripSummary(tripDay(1200, 15).entries[0]);
    assert.equal(walk.mode, summary.mode);
    assert.equal(walk.line, `Walked 15 min · ${summary.miles.toFixed(1)} mi`);
    const [short] = dayRows({
      rule,
      day: tripDay(40, 1),
      dayKey: '2026-12-22',
      places,
      nowMs: at(13),
      clock: '12h',
    });
    assert.equal(short.line, 'Walked 1 min · under 0.1 mi');
    const [drive] = dayRows({
      rule,
      day: tripDay(9980, 18),
      dayKey: '2026-12-22',
      places,
      nowMs: at(13),
      clock: '12h',
    });
    assert.equal(drive.mode, 'drove');
  },
);

// The day was worked out at 11:00 (a run for someone else's point, or the cleanup), but this person's newest point is
// from 10:40: how long they have been unheard from counts from 10:40.
check(
  '"here now" holds only within GAP_MS of the last kept point, not of when the day was worked out',
  () => {
    const day = readStoredDay(stored(at(11), at(10, 40)));
    const within = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(10, 40) + GAP_MS,
      clock: '12h',
    });
    assert.equal(within[6].isHereNow, true);
    assert.equal(within.length, 7);
    // Past GAP_MS from the last point, though still within it of computedAt: closed at 10:40, then not known.
    const past = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(10, 40) + GAP_MS + MIN,
      clock: '12h',
    });
    assert.ok(at(10, 40) + GAP_MS + MIN - at(11) <= GAP_MS);
    assert.equal(past[6].isHereNow, false);
    assert.equal(past[6].time, '10:30 to 10:40\u00a0AM');
    assert.equal(past[7].kind, 'unknown');
    assert.equal(past[7].time, '10:40 to 11:11\u00a0AM');
    // A stale stop never closes after its last point, even when the day was worked out much later.
    const late = readStoredDay(stored(at(18), at(10, 40)));
    const settled = dayRows({
      rule,
      day: late,
      dayKey: '2026-12-22',
      places,
      nowMs: at(18, 5),
      clock: '12h',
    });
    assert.equal(settled[6].time, '10:30 to 10:40\u00a0AM');
    assert.equal(settled[7].time, '10:40\u00a0AM to 6:05\u00a0PM');
  },
);

check(
  'a trip is on the move only within MOVING_SILENCE_MS of its last point',
  () => {
    const day = readStoredDay({
      zone: NY,
      computedAt: at(12, 30),
      throughKey: at(12, 9),
      entries: [
        { kind: 'stop', ...HOME, fromMs: DAY0, toMs: at(12) },
        {
          kind: 'trip',
          fromMs: at(12),
          toMs: at(12, 9),
          distanceM: 4200,
          ongoing: true,
        },
      ],
    });
    const fresh = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(12, 9) + MOVING_SILENCE_MS - MIN,
      clock: '12h',
    });
    assert.match(fresh[1].line, /^Driving now/);
    assert.equal(fresh.length, 2);
    const stale = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(12, 9) + MOVING_SILENCE_MS,
      clock: '12h',
    });
    assert.equal(stale[1].line, 'Drove 9 min · 2.6 mi');
    assert.equal(stale[2].kind, 'unknown');
    assert.equal(stale[2].time, '12:09 to 12:19\u00a0PM');
  },
);

check(
  'a past day whose last point was near midnight runs its last stop to the end, as the rule does',
  () => {
    const day = readStoredDay(stored(at(24, 5), at(23, 50)));
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(33),
      clock: '12h',
    });
    assert.equal(rows[6].time, 'From 10:30\u00a0AM');
    assert.equal(rows.length, 7);
  },
);

// Owner, Dec 29: a stop with no saved place shows the street it's near, "Near Halsey Street".
check(
  'a stop with no saved place reads the street it is near, and a saved place still wins',
  () => {
    const day = readStoredDay(stored(at(10, 50)));
    const asked = [];
    const streetAt = (stop) => {
      asked.push(stop);
      return 'Halsey Street';
    };
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(10, 50),
      clock: '12h',
      streetAt,
    });
    const stops = rows.filter((r) => r.kind === 'stop');
    assert.deepEqual(
      stops.map((r) => r.title),
      ['Home', 'School', 'Near Halsey Street', 'Elm Street Library'],
    );
    assert.equal(stops[2].isNamed, false);
    assert.equal(
      asked.length,
      1,
      'only the stop no place names asks for a street',
    );
    // No street known (or an empty one): it stays Unnamed spot.
    const none = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(10, 50),
      clock: '12h',
      streetAt: () => '  ',
    });
    assert.equal(none.filter((r) => r.kind === 'stop')[2].title, UNNAMED_STOP);
    assert.equal(nearStreetTitle(null), null);
    assert.equal(nearStreetTitle(' Halsey Street '), 'Near Halsey Street');
  },
);

// Owner, Dec 29: the asker reads only when they asked (the rules refuse the rest), so the app watches just that.
check("the asker's app reads only when they asked, never the answer", () => {
  const source = readFileSync(
    new URL('../src/history/dayChoices.ts', import.meta.url),
    'utf8',
  );
  const mine = source.slice(source.indexOf('export const useMyAsk'));
  assert.match(
    mine.slice(0, 300),
    /waybi\/historyAsks\/\$\{owner\}\/\$\{uid\}\/askedAt/,
  );
  assert.match(source, /export const askStands = \(ask: MyAsk \| null/);
});

// Owner, Dec 29: the phone key for the closed "Share your day" card goes on sign-out, before Firebase signs out.
check('signing out forgets the closed day card for that account', () => {
  const source = readFileSync(
    new URL('../src/auth/signIn.ts', import.meta.url),
    'utf8',
  );
  const body = source.slice(source.indexOf('export async function signOut'));
  const forget = body.indexOf('forgetDayNudge(signedIn)');
  assert.ok(forget > 0, 'signOut calls forgetDayNudge');
  assert.ok(
    forget < body.indexOf('firebaseSignOut('),
    'before Firebase signs out',
  );
  const choices = readFileSync(
    new URL('../src/history/dayChoices.ts', import.meta.url),
    'utf8',
  );
  assert.match(choices, /removeItem\(nudgeKey\(uid\)\)/);
  assert.match(choices, /`waybi\.dayNudgeClosed\.\$\{uid\}`/);
});

// Someone else's copy (the server's historyShare.ts): Arrive & leave places, "Away from", a break and Hidden, each with
// no where at all, and routes kept with their trips.
check(
  "someone's copy: places, away, a break and Hidden read in their own words, with no spot to save",
  () => {
    const day = readStoredDay({
      zone: NY,
      computedAt: at(24) - 1,
      entries: [
        { kind: 'atPlace', place: 'Home', fromMs: at(0), toMs: at(7, 55) },
        { kind: 'away', circle: 'Family', fromMs: at(7, 55), toMs: at(8, 20) },
        {
          kind: 'atPlace',
          place: 'School',
          fromMs: at(8, 20),
          toMs: at(15, 5),
        },
        { kind: 'break', fromMs: at(15, 5), toMs: at(16, 25) },
        { kind: 'hidden', fromMs: at(16, 25), toMs: at(17, 35) },
        {
          kind: 'atPlace',
          place: 'Home',
          fromMs: at(17, 35),
          toMs: at(24) - 1,
        },
        { kind: 'somethingNew', fromMs: at(1), toMs: at(2) },
      ],
    });
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places: [],
      nowMs: at(30),
      clock: '12h',
    });
    assert.deepEqual(
      rows.map((r) => (r.kind === 'trip' ? r.line : r.title)),
      [
        'Home',
        "Away from Family's places",
        'School',
        'Took a break',
        'Hidden',
        'Home',
      ],
    );
    assert.equal(rows[0].isNamed, true);
    assert.ok(
      rows.every((r) => !('spot' in r)),
      'no stop at Arrive & leave can be saved as a place',
    );
  },
);

check(
  'a trip keeps its route, and only a stop no place names can be saved as one',
  () => {
    const day = readStoredDay({
      zone: NY,
      computedAt: at(24) - 1,
      entries: [
        { kind: 'stop', ...HOME, fromMs: at(0), toMs: at(8) },
        {
          kind: 'trip',
          fromMs: at(8),
          toMs: at(8, 20),
          distanceM: 2400,
          ongoing: false,
          route: {
            0: { ...HOME, atMs: at(8) },
            1: { ...SCHOOL, atMs: at(8, 20) },
          },
        },
        {
          kind: 'stop',
          lat: 40.7,
          lon: -73.99,
          fromMs: at(8, 20),
          toMs: at(24) - 1,
        },
      ],
    });
    assert.equal(day.entries[1].route.length, 2);
    const rows = dayRows({
      rule,
      day,
      dayKey: '2026-12-22',
      places,
      nowMs: at(30),
      clock: '12h',
    });
    assert.equal(rows[0].spot, undefined);
    assert.deepEqual(rows[2].spot, { lat: 40.7, lon: -73.99 });
  },
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
