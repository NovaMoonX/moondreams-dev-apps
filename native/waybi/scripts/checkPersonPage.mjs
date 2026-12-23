// A person's page on a fixed input (src/lib/directions.ts and src/person/personSummary.ts, #1602). The app has no test
// runner, so this runs the pure functions with Node's type stripping. Run: npm run -s person:check
import assert from 'node:assert/strict';

import { directionsFrom } from '../src/lib/directions.ts';
import { openInMapsAction } from '../src/map/openInMaps.ts';
import { directionsButton, howClose } from '../src/person/personSummary.ts';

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

check('How close rounds up to a step and never claims more than the phone knows', () => {
  assert.equal(howClose(4), 'Within 30 ft');
  assert.equal(howClose(12), 'Within 50 ft');
  assert.equal(howClose(140), 'Within 500 ft');
  assert.equal(howClose(480), 'Within 0.3 mi');
  assert.equal(howClose(40_000), 'Within 25 mi');
  assert.equal(howClose(4, 'metric'), 'Within 10 meters');
  assert.equal(howClose(480, 'metric'), 'Within 500 meters');
  assert.equal(howClose(2400, 'metric'), 'Within 3 km');
  assert.equal(howClose(null), null);
  assert.equal(howClose(Number.NaN), null);
  assert.equal(howClose(-1), null);
});

console.log(`Person page checks: ${passed}/${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
