check('the map draws your pin with that key, after the others or through the piles', () => {
  const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
  const mine = map.indexOf("id='me'");
  assert.ok(mine > 0, "map.tsx draws no pin with id='me'");
  const meBlock = map.slice(Math.max(0, mine - 400), mine);
  assert.match(meBlock, /key=\{ownPinKey\(pinsKey, pinned\.map\(/, "your pin's key must include the others' looks");
  const others = map.indexOf('{pinned.map((person) =>');
  if (others > 0) assert.ok(mine > others, "your pin must come after the others' pins in map.tsx");
});

// Your own pin stays on top (src/map/ownPin.ts). Nova, Dec 25, on 0.1.4: "since updating the app, I don't see myself on
// the map": the other person's pin was made again when its look changed, was added last, and covered hers at the same
// spot. Checks the key, and that the map draws your pin after everyone else's with that key.
// Run: npm run -s own-pin:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ownPinKey } from '../src/map/ownPin.ts';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

check('your pin is made again when someone else\'s look changes, as when their spot turns to "Last seen"', () => {
  const before = ownPinKey(':light', ['kai:recent']);
  const after = ownPinKey(':light', ['kai:gettingOld']);
  assert.notEqual(before, after);
});

check('your pin is made again when someone new shows up, and on a theme switch', () => {
  assert.notEqual(ownPinKey(':light', ['kai:recent']), ownPinKey(':light', ['kai:recent', 'sam:recent']));
  assert.notEqual(ownPinKey(':light', ['kai:recent']), ownPinKey(':dark', ['kai:recent']));
});

check('your pin is not made again while nothing about the others changes', () => {
  assert.equal(ownPinKey(':light', ['kai:recent']), ownPinKey(':light', ['kai:recent']));
});

check('the map draws your pin after everyone else, keyed by their looks', () => {
  const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
  const others = map.indexOf('{pinned.map((person) =>');
  const mine = map.indexOf("id='me'");
  assert.ok(others > 0 && mine > others, "your pin must come after the others' pins in map.tsx");
  const meBlock = map.slice(Math.max(0, mine - 400), mine);
  assert.match(meBlock, /key=\{ownPinKey\(pinsKey, pinned\.map\(/, "your pin's key must include the others' looks");
});

console.log(`own-pin:check: ${passed} cases pass`);
