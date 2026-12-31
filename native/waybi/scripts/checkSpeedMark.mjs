// The speed under a moving person's picture on the map (src/map/speedMark.ts, #2098): only on a fresh Live while they
// move, one speed for people in one car, never one for someone standing still, and never over someone else's pin.
// Run: npm run -s speed-mark:check
import assert from 'node:assert/strict';

import { formatSpeed, holdFor, markAbove, markHeight, sharedSpeed, SPEED_HOLD_MS, speedOf, spokenSpeed } from '../src/map/speedMark.ts';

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
const mover = (extra = {}) => ({ freshness: 'live', slowed: false, isMoving: true, speedMps: 15.6, ...extra });

check('the words: mph or km/h by the viewer\'s units, the number held to its unit, whole words aloud', () => {
  assert.equal(formatSpeed(15.6, 'imperial'), '35\u00a0mph');
  assert.equal(formatSpeed(31.1, 'metric'), '112\u00a0km/h');
  assert.equal(spokenSpeed(15.6, 'imperial'), '35 miles per hour');
  assert.equal(spokenSpeed(0.45, 'imperial'), '1 mile per hour');
  assert.equal(spokenSpeed(31.1, 'metric'), '112 kilometers per hour');
});

check('only on a fresh Live while they move, and never 0', () => {
  assert.equal(speedOf(mover()), 15.6);
  for (const freshness of ['recent', 'gettingOld', 'lastKnown', 'break', 'none']) assert.equal(speedOf(mover({ freshness })), null, freshness);
  assert.equal(speedOf(mover({ slowed: true })), null, 'a slowed Live');
  assert.equal(speedOf(mover({ isMoving: false, speedMps: 0.9 })), null, 'a still phone\'s drift');
  assert.equal(speedOf(mover({ speedMps: null })), null, 'the phone gave none');
  assert.equal(speedOf(mover({ speedMps: 0.1 })), null, 'it would say 0 mph');
});

check('people on one pin: one speed when they travel together, none when anyone stands still or goes another way', () => {
  assert.equal(sharedSpeed([15, 16], 'absent'), 15.5);
  assert.equal(sharedSpeed([15, null], 'absent'), null, 'one drives past one who is home');
  assert.equal(sharedSpeed([15, 27], 'absent'), null, 'a car passes a bus');
  assert.equal(sharedSpeed([15], 'moving'), 15, 'you in the car with them');
  assert.equal(sharedSpeed([15], 'still'), null, 'they drive past you');
  assert.equal(sharedSpeed([], 'moving'), null, 'nobody but you');
});

check('a new number waits its turn, so Android isn\'t asked for a new pin picture with every spot', () => {
  assert.equal(holdFor(0, 1_000_000), 0);
  assert.equal(holdFor(1_000_000, 1_001_000), SPEED_HOLD_MS - 1000);
  assert.equal(holdFor(1_000_000, 1_009_000), 0);
  // The phone's clock set back never holds a number for longer.
  assert.equal(holdFor(9_000_000, 1_000_000), SPEED_HOLD_MS);
});

check('it goes above the picture only when someone is right below and nobody is above', () => {
  const at = { lat: 40.68, lon: -73.94 };
  const pt = (x, y, zoom = 16) => {
    const scale = (512 * 2 ** zoom) / 360;
    return { lon: at.lon + x / scale, lat: at.lat - (y * Math.cos((at.lat * Math.PI) / 180)) / scale };
  };
  assert.equal(markAbove(at, [], 16), false);
  assert.equal(markAbove(at, [pt(10, 50)], 16), true, 'someone just below');
  assert.equal(markAbove(at, [pt(10, 50), pt(-10, -50)], 16), false, 'someone on both sides');
  assert.equal(markAbove(at, [pt(80, 50)], 16), false, 'well to the side');
  assert.equal(markAbove(at, [pt(10, 120)], 16), false, 'well below');
  assert.equal(markAbove(at, [pt(10, 50)], 18), false, 'zoomed in, they are far apart');
});

check('it grows with text up to 1.3 and never shrinks', () => {
  assert.deepEqual([0.85, 1, 1.3, 2].map(markHeight), [22, 22, 29, 29]);
});

console.log(`Speed mark checks: ${passed}/${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
