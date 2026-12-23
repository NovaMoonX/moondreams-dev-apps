// What time it is for someone in another time zone (src/person/theirTime.ts, #1791): the person's page says
// "It’s 2:10 PM for Kai (Central time)" only when their clock reads differently from the viewer's at that moment
// (compared by offset, never by zone name), with the weekday when their date isn't the viewer's, and a day in
// history says whose day it is. The app has no test runner, so this runs the pure functions with Node's type
// stripping on a fixed clock. Run: npm run -s their-time:check
import assert from 'node:assert/strict';

import { dayOwnerLabel, readZone, theirTimeLine, zoneName, zoneOffsetMin, zonesDiffer } from '../src/person/theirTime.ts';

// The clock times are read in this phone's 12-hour style.
process.env.TZ = 'America/New_York';

// Dec 23, 2026, 3:10 PM in New York (20:10 UTC).
const NOW = Date.UTC(2026, 11, 23, 20, 10, 0);
// Jul 1, 2027, noon UTC: summer time in New York and Denver, none in Phoenix.
const SUMMER = Date.UTC(2027, 6, 1, 12, 0, 0);
let passed = 0;
const check = (name, run) => {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('offsets come from the clock, summer time included', () => {
  assert.equal(zoneOffsetMin('America/Chicago', NOW), -360);
  assert.equal(zoneOffsetMin('America/New_York', SUMMER), -240);
  assert.equal(zoneOffsetMin('Asia/Kolkata', NOW), 330);
  assert.equal(zoneOffsetMin('UTC', NOW), 0);
  assert.equal(zoneOffsetMin('Not/AZone', NOW), null);
});

check('zones that read the same clock never differ, whatever their names', () => {
  assert.equal(zonesDiffer('America/Detroit', 'America/New_York', NOW), false);
  assert.equal(zonesDiffer('America/New_York', 'America/New_York', NOW), false);
  // Phoenix keeps one clock all year: Denver's in winter, Los Angeles's in summer.
  assert.equal(zonesDiffer('America/Phoenix', 'America/Denver', NOW), false);
  assert.equal(zonesDiffer('America/Phoenix', 'America/Denver', SUMMER), true);
  assert.equal(zonesDiffer('America/Phoenix', 'America/Los_Angeles', SUMMER), false);
  assert.equal(zonesDiffer('America/Chicago', 'America/New_York', NOW), true);
});

check('an unknown zone on either side shows nothing extra', () => {
  assert.equal(zonesDiffer(null, 'America/New_York', NOW), false);
  assert.equal(zonesDiffer('America/Chicago', null, NOW), false);
  assert.equal(zonesDiffer('Not/AZone', 'America/New_York', NOW), false);
  assert.equal(readZone('Not/AZone'), null);
  assert.equal(readZone('New York; rm'), null);
  assert.equal(readZone(5), null);
  assert.equal(readZone('America/Chicago'), 'America/Chicago');
});

check('zone names are everyday words, with the city or offset where the runtime knows no name', () => {
  assert.equal(zoneName('America/Chicago', NOW), 'Central time');
  assert.equal(zoneName('Asia/Tokyo', NOW), 'Japan time');
  assert.equal(zoneName('America/New_York', SUMMER), 'Eastern time');
  assert.equal(zoneName('Etc/GMT+5', NOW), 'GMT-05:00');
  const plain = zoneName('UTC', NOW);
  assert.ok(plain === 'GMT+00:00' || plain === 'UTC' || plain === 'Coordinated Universal time', plain);
  for (const zone of ['America/Chicago', 'Asia/Tokyo', 'Europe/London', 'Pacific/Honolulu', 'Asia/Kolkata']) {
    const name = zoneName(zone, NOW);
    assert.match(name, / time$|^GMT/, `${zone}: ${name}`);
    assert.doesNotMatch(name, /Standard|Time$/, `${zone}: ${name}`);
  }
});

check('the person page line', () => {
  const line = (theirZone, extra = {}) =>
    theirTimeLine({ name: 'Kai', theirZone, viewerZone: 'America/New_York', nowMs: NOW, ...extra });
  assert.equal(line('America/Chicago'), 'It’s 2:10 PM for Kai (Central time)');
  assert.equal(line('America/Chicago', { name: null }), 'It’s 2:10 PM for them (Central time)');
  // Past midnight for them: the weekday says it's already tomorrow there.
  assert.equal(line('Asia/Tokyo'), 'It’s Thu 5:10 AM for Kai (Japan time)');
  assert.equal(line('Asia/Kolkata'), 'It’s Thu 1:40 AM for Kai (India time)');
  assert.equal(line('America/New_York'), null);
  assert.equal(line('America/Detroit'), null);
  assert.equal(line(null), null);
  assert.equal(line('America/Chicago', { viewerZone: null }), null);
});

check('a day in history says whose day it is only in another zone', () => {
  const label = (dayZone, extra = {}) =>
    dayOwnerLabel({ name: 'Kai', dayZone, viewerZone: 'America/New_York', atMs: NOW, ...extra });
  assert.equal(label('America/Chicago'), 'Kai’s day, Central time');
  assert.equal(label('America/Chicago', { name: null }), 'Their day, Central time');
  assert.equal(label('America/New_York'), null);
  assert.equal(label(null), null);
});

console.log(`\n${passed} checks passed`);
