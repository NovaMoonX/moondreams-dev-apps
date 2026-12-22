// Distances, accuracy and minutes as every screen words them (src/lib/units.ts; owner, Dec 22: miles by default,
// kilometres as a choice, smaller units up close, never a bare "m" that reads as minutes). The app has no test runner,
// so this runs the pure functions with Node's type stripping. Run: npm run -s units:check
import assert from 'node:assert/strict';

import { formatAccuracy, formatDistance, formatMinutes } from '../src/lib/units.ts';

const MILE = 1609.344;
const FOOT = 0.3048;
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

check('miles and feet: feet up close, in steps of 10 then 50', () => {
  assert.equal(formatDistance(0, 'imperial'), '0 ft');
  assert.equal(formatDistance(1, 'imperial'), '10 ft');
  assert.equal(formatDistance(20, 'imperial'), '70 ft');
  assert.equal(formatDistance(90, 'imperial'), '300 ft');
  assert.equal(formatDistance(150, 'imperial'), '500 ft');
});

check('miles and feet: miles from about 0.1 mi, one decimal under 10, whole above', () => {
  assert.equal(formatDistance(160, 'imperial'), '500 ft');
  assert.equal(formatDistance(162, 'imperial'), '0.1 mi');
  assert.equal(formatDistance(MILE, 'imperial'), '1 mi');
  assert.equal(formatDistance(3900, 'imperial'), '2.4 mi');
  assert.equal(formatDistance(9.96 * MILE, 'imperial'), '10 mi');
  assert.equal(formatDistance(42.4 * MILE, 'imperial'), '42 mi');
});

check('kilometres and metres: metres in tens under 1 km, then km', () => {
  assert.equal(formatDistance(4, 'metric'), '10 m');
  assert.equal(formatDistance(90, 'metric'), '90 m');
  assert.equal(formatDistance(994, 'metric'), '990 m');
  assert.equal(formatDistance(996, 'metric'), '1 km');
  assert.equal(formatDistance(3900, 'metric'), '3.9 km');
  assert.equal(formatDistance(12_400, 'metric'), '12 km');
});

check('long words for screen readers and roomy lines', () => {
  assert.equal(formatDistance(90, 'imperial', { long: true }), '300 feet');
  assert.equal(formatDistance(MILE, 'imperial', { long: true }), '1 mile');
  assert.equal(formatDistance(3900, 'metric', { long: true }), '3.9 kilometres');
  assert.equal(formatAccuracy(20, 'metric', { long: true }), 'About 20 metres');
});

check('accuracy rounds up, so it never claims more than the phone knows', () => {
  assert.equal(formatAccuracy(20, 'imperial'), 'About 70 ft');
  assert.equal(formatAccuracy(30 * FOOT, 'imperial'), 'About 30 ft');
  assert.equal(formatAccuracy(0, 'imperial'), 'About 10 ft');
  assert.equal(formatAccuracy(120, 'imperial'), 'About 400 ft');
  assert.equal(formatAccuracy(1500, 'imperial'), 'About 1 mi');
  assert.equal(formatAccuracy(20, 'metric'), 'About 20 m');
  assert.equal(formatAccuracy(21, 'metric'), 'About 25 m');
  assert.equal(formatAccuracy(0, 'metric'), 'About 5 m');
  assert.equal(formatAccuracy(101, 'metric'), 'About 110 m');
  assert.equal(formatAccuracy(1010, 'metric'), 'About 1.1 km');
});

check('minutes are "min", hours "hr", never a bare "m"', () => {
  assert.equal(formatMinutes(18), '18 min');
  assert.equal(formatMinutes(0.2), 'Under 1 min');
  assert.equal(formatMinutes(60), '1 hr');
  assert.equal(formatMinutes(65), '1 hr 5 min');
});

check('nothing is made up for a missing or broken figure', () => {
  [NaN, Infinity, -1].forEach((bad) => {
    assert.equal(formatDistance(bad, 'imperial'), null);
    assert.equal(formatAccuracy(bad, 'metric'), null);
    assert.equal(formatMinutes(bad), null);
  });
});

check('no imperial wording ever ends in a bare "m"', () => {
  [0, 3, 20, 90, 160, 900, 5000, 50_000].forEach((meters) => {
    assert.doesNotMatch(formatDistance(meters, 'imperial'), /\bm$/);
    assert.doesNotMatch(formatAccuracy(meters, 'imperial'), /\bm$/);
  });
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
