// A person's page on a fixed input (src/lib/directions.ts and src/person/personSummary.ts, #1602). The app has no test
// runner, so this runs the pure functions with Node's type stripping. Run: npm run -s person:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { directionsFrom } from '../src/lib/directions.ts';
import { openInMapsAction } from '../src/map/openInMaps.ts';
import { alertsBell, alertsParams, readSomewhereNew, somewhereNew } from '../src/person/bellModel.ts';
import { detailLine, keepUnits, whereLines } from '../src/person/personLine.ts';
import { closeFact, directionsButton, updatedFact } from '../src/person/personSummary.ts';
import { BREAK_TILL_BACK, breakIsOpenEnded } from '../src/data/breakTimes.ts';
import { formatDistance } from '../src/lib/units.ts';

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

const input = (extra) => ({
  name: 'Kai',
  spot: { lat: 40.7128049, lon: -74.0060123 },
  freshness: 'recent',
  placeName: null,
  ageText: '2 min ago',
  seenAtText: 'Dec 22, 8:20 AM',
  platform: 'android',
  ...extra,
});

const directionsTo = (i) => directionsFrom(openInMapsAction(i), i.spot, i.platform);

check('Android directions open the same pin as Open in maps, in whichever maps app the person chose', () => {
  const d = directionsTo(input());
  const o = openInMapsAction(input());
  assert.equal(d.url, o.url);
  assert.ok(d.url.startsWith('geo:40.7128,-74.00601?q=40.7128,-74.00601('));
  assert.ok(!d.url.includes('google.navigation'));
  assert.equal(d.fallbackUrl, o.fallbackUrl);
});

check('iPhone directions open Apple Maps with a route, with no search text that could replace it', () => {
  const d = directionsTo(input({ platform: 'ios' }));
  assert.equal(d.url, 'https://maps.apple.com/?daddr=40.7128,-74.00601');
});

check("the person's name never reaches the map app", () => {
  for (const platform of ['android', 'ios']) {
    const d = directionsTo(input({ platform, placeName: "Kai's flat" }));
    assert.ok(!decodeURIComponent(d.url).includes('Kai'), d.url);
  }
});

check("the line under Directions is Open in maps' own and always says how old the spot is", () => {
  assert.equal(directionsButton('Kai'), 'Directions to Kai');
  assert.equal(directionsButton(null), 'Directions');
  assert.equal(directionsTo(input()).subtitle, openInMapsAction(input()).subtitle);
  assert.match(directionsTo(input({ freshness: 'gettingOld', ageText: '2 hours ago' })).subtitle, /2 hours ago/);
  assert.match(
    directionsTo(input({ freshness: 'lastKnown', ageText: '3 hours ago' })).subtitle,
    /last seen, 3 hours ago/,
  );
});

check('no directions on a break, with no spot, or with a broken fix', () => {
  assert.equal(directionsTo(input({ freshness: 'break' })), null);
  assert.equal(directionsTo(input({ spot: null, freshness: 'none' })), null);
  assert.equal(directionsTo(input({ spot: { lat: Number.NaN, lon: 1 } })), null);
});

check('an old spot says Last seen, and Live shows only while Live does', () => {
  assert.deepEqual(updatedFact('recent', '2 min ago'), { label: 'Updated', value: '2 min ago' });
  assert.deepEqual(updatedFact('live', 'Just now'), { label: 'Updated', value: 'Live' });
  assert.deepEqual(updatedFact('gettingOld', '1 hr ago'), { label: 'Last seen', value: '1 hr ago' });
  assert.deepEqual(updatedFact('lastKnown', '2 days ago'), { label: 'Last seen', value: '2 days ago' });
  assert.equal(updatedFact('break', '2 min ago'), null);
  assert.equal(updatedFact('none', ''), null);
});

const miles = (m) => formatDistance(m, 'imperial');
const close = (extra) => closeFact({ meters: 5150, accuracyM: 12, freshness: 'recent', mine: 'still', ...extra }, miles);

check('How close is the distance to them, and an old spot never says they are that close', () => {
  assert.deepEqual(close({}), { label: 'How close', value: '3.2 mi away' });
  assert.deepEqual(close({ meters: 100 }), { label: 'How close', value: '350 ft away' });
  assert.deepEqual(close({ meters: 5 }), { label: 'How close', value: 'Right by you' });
  assert.deepEqual(close({ meters: 90, accuracyM: 95 }), { label: 'How close', value: 'Right by you' });
  assert.deepEqual(close({ freshness: 'lastKnown' }), { label: 'That spot is', value: '3.2 mi away' });
  assert.equal(close({ meters: null }), null);
  assert.equal(close({ freshness: 'break' }), null);
  assert.deepEqual(
    closeFact({ meters: 5150, accuracyM: 12, freshness: 'recent', mine: 'still' }, (m) => formatDistance(m, 'metric')),
    { label: 'How close', value: '5.2 km away' },
  );
});

check('a rough spot never reads as right by you', () => {
  assert.deepEqual(close({ meters: 1700, accuracyM: 1800 }), { label: 'How close', value: 'About 1.1 mi away' });
  assert.deepEqual(close({ meters: 90, accuracyM: 900 }), { label: 'How close', value: 'About 300 ft away' });
});

check('while you move, the distance says it counts from your last spot', () => {
  assert.deepEqual(close({ mine: 'moving' }), { label: 'From your last spot', value: 'About 3.2 mi away' });
  assert.deepEqual(close({ mine: 'moving', meters: 5 }), { label: 'From your last spot', value: 'About 20 ft away' });
  assert.deepEqual(close({ mine: 'moving', freshness: 'lastKnown' }), { label: 'That spot is', value: 'About 3.2 mi away' });
});

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const bell = (extra) =>
  alertsBell({
    name: 'Kai',
    freshness: 'recent',
    place: { pid: 'p-school', name: 'School' },
    seesSpot: true,
    choice: { arrive: false, leave: true },
    notifications: 'allowed',
    ...extra,
  });

check("the bell is solid only for an alert at the place they're at now, and says so aloud (Nova, Dec 29)", () => {
  assert.deepEqual(bell({}), { isOn: true, spoken: 'Alerts about Kai. On for School, where they are now' });
  assert.equal(bell({ choice: { arrive: true, leave: false } }).isOn, true);
  assert.deepEqual(bell({ choice: { arrive: false, leave: false } }), {
    isOn: false,
    spoken: 'Alerts about Kai. Off for School, where they are now',
  });
  assert.equal(bell({ freshness: 'lastKnown' }).spoken, 'Alerts about Kai. On for School, where they were last seen');
  assert.deepEqual(bell({ place: null }), {
    isOn: false,
    spoken: "Alerts about Kai. They aren't at one of your circle's places now",
  });
  // An alert this phone can't show isn't on, and nothing is claimed before it's read.
  for (const notifications of ['off', 'not-asked'])
    assert.deepEqual(bell({ notifications }), { isOn: false, spoken: 'Alerts about Kai. Notifications are off on this phone' });
  assert.deepEqual(bell({ choice: undefined }), { isOn: false, spoken: 'Alerts about Kai' });
  assert.deepEqual(bell({ notifications: null }), { isOn: false, spoken: 'Alerts about Kai' });
});

check('a break, Hidden and a block give the bell the same look and words, whatever is on', () => {
  for (const freshness of ['break', 'none'])
    assert.deepEqual(bell({ freshness, place: null, seesSpot: false }), { isOn: false, spoken: 'Alerts about Kai' });
});

check("the bell hands over the place they're at, and nothing where there is none", () => {
  const school = { pid: 'p-school', name: 'School' };
  assert.deepEqual(alertsParams('kai', school, 'live'), { uid: 'kai', at: 'p-school', seen: 'now' });
  assert.deepEqual(alertsParams('kai', school, 'gettingOld'), { uid: 'kai', at: 'p-school', seen: 'last' });
  assert.deepEqual(alertsParams('kai', null, 'live'), { uid: 'kai' });
});

check('the page has one bell, no exactness line, and always ends with Block or report', () => {
  const page = read('../src/person/PersonPage.tsx');
  assert.equal(page.match(/<AlertsBell/g)?.length, 1);
  assert.ok(!/Most likely/.test(page + read('../src/person/personSummary.ts')));
  // Unconditional: the last child of the page, with no test in front of it.
  assert.match(page, /\*\/\}\s*<Pressable\s+testID='person-block'[^]*<\/Pressable>\s*<\/View>\s*\);\s*\}\s*$/);
});

check('no button on the page takes the full width', () => {
  const buttons = read('../src/person/PersonPage.tsx') + read('../src/checkIn/CheckInAsk.tsx');
  assert.ok(!/size='full'/.test(buttons));
});

check('Add this place is offered where they are now, never on the move, for an old or rough spot, or with nothing to see', () => {
  const now = {
    cid: 'fam',
    spot: { lat: 40.7, lon: -74, accuracyM: 12 },
    place: null,
    freshness: 'recent',
    isMoving: false,
    roughM: 100,
    words: 'Near Halsey Street',
  };
  const here = { cid: 'fam', lat: 40.7, lng: -74, words: 'Near Halsey Street' };
  assert.deepEqual(somewhereNew(now), here);
  assert.deepEqual(somewhereNew({ ...now, freshness: 'live' }), here);
  for (const not of [
    { isMoving: true },
    { freshness: 'gettingOld' },
    { freshness: 'lastKnown' },
    { freshness: 'break' },
    { spot: { lat: 40.7, lon: -74, accuracyM: 101 } },
    { spot: null },
    { cid: null },
    { place: { pid: 'p-school', name: 'School' } },
  ])
    assert.equal(somewhereNew({ ...now, ...not }), null, JSON.stringify(not));
  // Handed to the alerts screen and read back the same.
  assert.deepEqual(readSomewhereNew(alertsParams('kai', null, 'recent', here)), here);
  assert.equal(readSomewhereNew(alertsParams('kai', null, 'recent')), null);
  assert.equal(readSomewhereNew({ cid: 'fam', lat: 'x', lng: '1', words: 'Near' }), null);
});

const status = (extra) => ({
  level: 'live',
  freshness: 'recent',
  spotMs: 1,
  breakUntil: null,
  loading: false,
  failed: false,
  ...extra,
});
const line = (extra) => detailLine(status(extra), { clock: () => '3:45 PM', openEnded: breakIsOpenEnded });

check("a break with no end gives no date (it read 'until Sep 12'), and one with an end says when", () => {
  assert.equal(line({ freshness: 'break', breakUntil: BREAK_TILL_BACK }), 'Taking a break');
  assert.equal(line({ freshness: 'break', breakUntil: 5 }), 'Taking a break until 3:45 PM');
});

check('the line under a name says where they are, or why it can\'t', () => {
  assert.equal(line({ whereLine: 'At Home' }), 'At Home');
  assert.equal(line({ whereLine: 'At Home', liveLine: 'Live slowed: their battery is low' }), 'Live slowed: their battery is low');
  assert.equal(line({ level: 'places' }), 'You hear when they come and go');
  assert.equal(line({ level: 'nothing' }), "You don't see where they are");
  assert.equal(line({ spotMs: null }), 'Nothing from their phone yet');
  assert.equal(line({ spotMs: null, loading: true }), 'Finding their spot…');
  assert.equal(line({ spotMs: null, failed: true }), "Couldn't load their spot");
});

check('the line under a name never starts a line with a dot: own lines at larger text, the dot held to the word before it otherwise', () => {
  assert.deepEqual(whereLines('On Brooklyn Avenue, New York · 2,573 mi away', 1.3), ['On Brooklyn Avenue, New York', '2,573\u00a0mi\u00a0away']);
  assert.deepEqual(whereLines('On Brooklyn Avenue · 2 mi away', 1), ['On Brooklyn Avenue\u00a0· 2\u00a0mi\u00a0away']);
  assert.deepEqual(whereLines('Hidden', 1.3), ['Hidden']);
  // person--01-kai-live, Dec 29: "3" ended one line and "mph" started the next.
  assert.equal(keepUnits('On Brooklyn Avenue · 3 mph · 100 km/h'), 'On Brooklyn Avenue · 3\u00a0mph · 100\u00a0km/h');
});

console.log(`Person page checks: ${passed}/${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
