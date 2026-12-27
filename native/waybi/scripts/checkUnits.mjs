// Distances, accuracy and minutes as every screen words them (src/lib/units.ts; owner, Dec 22: miles by default,
// kilometers as a choice, smaller units up close, never a bare "m" that reads as minutes). The app has no test runner,
// so this runs the pure functions with Node's type stripping. Run: npm run -s units:check
import assert from 'node:assert/strict';

import { formatAccuracy, formatDistance, formatMinutes } from '../src/lib/units.ts';
import { createUnitsStore, UNITS_KEY } from '../src/lib/unitsStore.ts';
import { bareMHits } from './bareM.mjs';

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
  assert.equal(formatDistance(2573 * MILE, 'imperial'), '2,573 mi');
  assert.equal(formatDistance(12451 * MILE, 'imperial'), '12,451 mi');
});

check('kilometers and meters: meters in tens under 1 km, then km', () => {
  assert.equal(formatDistance(4, 'metric'), '10 meters');
  assert.equal(formatDistance(90, 'metric'), '90 meters');
  assert.equal(formatDistance(994, 'metric'), '990 meters');
  assert.equal(formatDistance(996, 'metric'), '1 km');
  assert.equal(formatDistance(3900, 'metric'), '3.9 km');
  assert.equal(formatDistance(12_400, 'metric'), '12 km');
});

check('long words for screen readers and roomy lines', () => {
  assert.equal(formatDistance(90, 'imperial', { long: true }), '300 feet');
  assert.equal(formatDistance(MILE, 'imperial', { long: true }), '1 mile');
  assert.equal(formatDistance(3900, 'metric', { long: true }), '3.9 kilometers');
  assert.equal(formatDistance(1000, 'metric', { long: true }), '1 kilometer');
  assert.equal(formatAccuracy(20, 'metric', { long: true }), 'About 20 meters');
});

// Feedback: the owner read "20 m" as minutes or miles, so short metric distances spell out meters; "km" stays.
check('meters are spelled out, short or long; km stays short', () => {
  [0, 10, 90, 300, 990].forEach((meters) => {
    assert.match(formatDistance(meters, 'metric'), /^\d+ meters$/);
    assert.match(formatAccuracy(meters, 'metric'), /^About \d+ meters$/);
  });
  assert.equal(formatDistance(3900, 'metric'), '3.9 km');
  [0, 20, 300, 900, 5000].forEach((meters) => {
    assert.doesNotMatch(formatDistance(meters, 'metric'), /\d m\b/);
  });
});

// Bug: the long words were British ("kilometres", "metres") in an app that says "Neighborhood" and defaults to miles.
check('long words use US spelling, like the rest of Waybi', () => {
  [10, 90, 999, 1000, 3900].forEach((meters) => {
    assert.doesNotMatch(formatDistance(meters, 'metric', { long: true }), /metre/);
    assert.doesNotMatch(formatAccuracy(meters, 'metric', { long: true }), /metre/);
  });
});

// The places lane's size slider (src/places/placeModel.ts): stops in meters, labeled in the person's unit.
check('place-size slider stops read as round figures in either unit', () => {
  assert.deepEqual(
    [107, 152, 322, 483].map((meters) => formatDistance(meters, 'imperial')),
    ['350 ft', '500 ft', '0.2 mi', '0.3 mi'],
  );
  assert.deepEqual(
    [100, 150, 300, 500].map((meters) => formatDistance(meters, 'metric')),
    ['100 meters', '150 meters', '300 meters', '500 meters'],
  );
  assert.equal(formatDistance(1500, 'metric'), '1.5 km');
});

// Bug: between 0.1 and 0.3 mi a dragged radius showed only three readouts, each standing still over about 160 m.
check('fine steps follow a slider under 1 mi, and change nothing from there', () => {
  assert.equal(formatDistance(0.25 * MILE, 'imperial'), '0.3 mi');
  assert.equal(formatDistance(0.25 * MILE, 'imperial', { fine: true }), '0.25 mi');
  assert.equal(formatDistance(0.15 * MILE, 'imperial', { fine: true }), '0.15 mi');
  assert.equal(formatDistance(0.3 * MILE, 'imperial', { fine: true }), '0.3 mi');
  assert.equal(formatDistance(0.99 * MILE, 'imperial', { fine: true }), '1 mi');
  assert.equal(formatDistance(2.43 * MILE, 'imperial', { fine: true }), '2.4 mi');
  assert.equal(formatDistance(350 * FOOT, 'imperial', { fine: true }), '350 ft');
  assert.equal(formatDistance(250, 'metric', { fine: true }), '250 meters');
  assert.equal(formatDistance(0.25 * MILE, 'imperial', { fine: true, long: true }), '0.25 miles');
});

check('accuracy rounds up, so it never claims more than the phone knows', () => {
  assert.equal(formatAccuracy(20, 'imperial'), 'About 70 ft');
  assert.equal(formatAccuracy(30 * FOOT, 'imperial'), 'About 30 ft');
  assert.equal(formatAccuracy(0, 'imperial'), 'About 10 ft');
  assert.equal(formatAccuracy(120, 'imperial'), 'About 400 ft');
  assert.equal(formatAccuracy(1500, 'imperial'), 'About 1 mi');
  assert.equal(formatAccuracy(20, 'metric'), 'About 20 meters');
  assert.equal(formatAccuracy(21, 'metric'), 'About 25 meters');
  assert.equal(formatAccuracy(0, 'metric'), 'About 5 meters');
  assert.equal(formatAccuracy(101, 'metric'), 'About 110 meters');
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

// One store for the whole app (src/lib/unitsStore.ts): a change reaches every screen reading it, and a pick made
// before the phone's saved answer arrives is never overwritten by that older answer.
const fakeStorage = (saved) => {
  const data = new Map(saved === undefined ? [] : [[UNITS_KEY, saved]]);
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  return {
    data,
    release: () => release(),
    getItem: (key) => gate.then(() => data.get(key) ?? null),
    setItem: async (key, value) => void data.set(key, value),
  };
};

const checkAsync = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n${error.message}`);
  }
};

await checkAsync('the saved choice reaches every screen reading it', async () => {
  const storage = fakeStorage('metric');
  const store = createUnitsStore(storage, 'imperial');
  let mapScreen = 0;
  let placeScreen = 0;
  store.subscribe(() => (mapScreen += 1));
  const stop = store.subscribe(() => (placeScreen += 1));
  assert.equal(store.get(), 'imperial');
  storage.release();
  await store.loaded;
  assert.equal(store.get(), 'metric');
  assert.deepEqual([mapScreen, placeScreen], [1, 1]);
  stop();
  await store.set('imperial');
  assert.deepEqual([mapScreen, placeScreen], [2, 1]);
  assert.equal(storage.data.get(UNITS_KEY), 'imperial');
});

await checkAsync('a pick made before the saved answer arrives wins', async () => {
  const storage = fakeStorage('imperial');
  const store = createUnitsStore(storage, 'imperial');
  await store.set('metric');
  storage.release();
  await store.loaded;
  assert.equal(store.get(), 'metric');
});

await checkAsync('a broken or unreadable saved value leaves miles', async () => {
  const junk = fakeStorage('furlongs');
  const junkStore = createUnitsStore(junk, 'imperial');
  junk.release();
  await junkStore.loaded;
  assert.equal(junkStore.get(), 'imperial');
  let reported = null;
  const broken = createUnitsStore(
    { getItem: () => Promise.reject(new Error('disk')), setItem: async () => {} },
    'imperial',
    (error) => (reported = error.message),
  );
  await broken.loaded;
  assert.equal(broken.get(), 'imperial');
  assert.equal(reported, 'disk');
});

// Bug: the scan read only quoted strings, so JSX text such as {radius} m</Text> slipped through.
check('the bare "m" scan catches strings, templates and JSX text, and passes min, mi and class names', () => {
  const caught = (source) => bareMHits(source).length;
  assert.equal(caught(`const a = 'Within 20 m';`), 1);
  assert.equal(caught('const a = `${meters}m away`;'), 1);
  assert.equal(caught('<Text>Within {radius} m</Text>'), 1);
  assert.equal(caught('<Text>\n  About 20 m\n</Text>'), 1);
  assert.equal(caught('<Text>{n} m {label}</Text>'), 1);
  assert.equal(caught(`const a = '18 min'; const b = '2.4 mi'; const c = 'gap-2 m-4 1 more';`), 0);
  assert.equal(caught('<Text>{minutes} min</Text><View className="mt-2" />'), 0);
  assert.equal(caught('const t = 1000 * 60; if (a < 2) m();'), 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
