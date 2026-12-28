// Your own dot on the map follows this phone's latest fix, not only the upload every few minutes (owner, Dec 23
// drive: "my pin isn't smoothly updating as I drive"). Runs src/map/mySpotPick.ts with Node's type stripping, and
// checks that the map draws your dot from it, gliding like everyone else's. Run: npm run -s my-spot:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { MY_FIX_POLL_MS, pickMySpot } from '../src/map/mySpotPick.ts';

const uploaded = { lat: 1, lon: 1, accuracyM: 10, atMs: 1_000, updatedAt: 1_200 };
const fix = (atMs) => ({ lat: 2, lon: 2, accuracyM: 5, atMs });
const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');

const cases = [
  ['a newer fix on the phone wins over the upload', () => assert.equal(pickMySpot(uploaded, fix(5_000))?.lat, 2)],
  ['an older fix never moves the dot back', () => assert.equal(pickMySpot(uploaded, fix(500)), uploaded)],
  ['no fix: the upload stands', () => assert.equal(pickMySpot(uploaded, null), uploaded)],
  ['no upload yet: the fix shows you at once', () => assert.equal(pickMySpot(null, fix(5_000))?.lon, 2)],
  ['nothing at all: no dot', () => assert.equal(pickMySpot(null, null), null)],
  ['the map reads the fix every second', () => assert.equal(MY_FIX_POLL_MS, 1_000)],
  ['the map draws you from pickMySpot', () => assert.match(map, /const mySpot = uid \? pickMySpot\(/)],
  ['your dot glides like everyone else\'s', () => assert.match(map, /<LiveDotPin\s+key='me'\s+id='me'/)],
];

const failures = cases.flatMap(([name, run]) => {
  try {
    run();
    return [];
  } catch (error) {
    return [`${name}: ${error.message}`];
  }
});
if (failures.length > 0) {
  console.error(`Your own dot is wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Your own dot OK: ${cases.length} cases.`);
