// The question about arrivals (src/arrivals/, owner, Dec 28), on a fixed clock: who is asked and when, what it says,
// that a circle on Arrive & leave or Hidden is never asked about, and that no answer for two weeks counts as no. Also
// that the app asks through it: before What's new, and never over an invite or a missing permission.
// Run: npm run -s arrivals:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  ASK_LASTS_MS,
  askLine,
  askState,
  circlesToAskAbout,
  hasArrivalsRow,
  IF_NO,
  noSaved,
  onLine,
  YES_SAVED,
} from '../src/arrivals/arrivalsModel.ts';
import { createHold, NEW_VISIT_MS } from '../src/arrivals/hold.ts';

const NOW = Date.UTC(2026, 11, 28, 18);
let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};
const circle = (name, more = {}) => ({
  name,
  level: 'live',
  breakUntil: null,
  others: 3,
  placeNames: ['Home', 'School'],
  ...more,
});
const state = (circles, more = {}) => askState({ answer: null, circles, shownAtMs: null, isBannerUp: false, nowMs: NOW, ...more });

check('asked while a circle on Live or On the map has a place and someone else in it', () => {
  assert.equal(state([circle('Family')]), 'ask');
  assert.equal(state([circle('Family', { level: 'stream' })]), 'ask');
});
check('never about Arrive & leave (its yes is picking it), Hidden, a break, an empty circle or one with no place', () => {
  for (const more of [
    { level: 'places' },
    { level: 'nothing' },
    { breakUntil: NOW + 1 },
    { others: 0 },
    { placeNames: [] },
  ])
    assert.equal(state([circle('Family', more)]), 'none', JSON.stringify(more));
  assert.equal(state([]), 'none');
  assert.equal(state([circle('Family', { breakUntil: NOW })]), 'ask', 'a break that has ended');
});
check('never before the answer is read, or once there is one', () => {
  for (const answer of [undefined, true, false]) assert.equal(state([circle('Family')], { answer }), 'none');
});
check('never while the map says a permission is missing, and the two weeks do not run out behind it', () => {
  assert.equal(state([circle('Family')], { isBannerUp: true }), 'none');
  assert.equal(state([circle('Family')], { isBannerUp: true, shownAtMs: NOW - ASK_LASTS_MS }), 'none');
});
check('two weeks with no answer runs out, and not a moment sooner', () => {
  assert.equal(state([circle('Family')], { shownAtMs: NOW - ASK_LASTS_MS + 1 }), 'ask');
  assert.equal(state([circle('Family')], { shownAtMs: NOW - ASK_LASTS_MS }), 'ranOut');
});
check('the question names only the circles it is about', () => {
  const circles = [
    circle('Friends', { level: 'places' }),
    circle('Work', { placeNames: ['Office'] }),
    circle('Family'),
  ];
  assert.deepEqual(
    circlesToAskAbout(circles, NOW).map((each) => each.name),
    ['Family', 'Work'],
  );
});
check('its words, for one circle, one place, two circles and more', () => {
  assert.equal(
    askLine([circle('Family')]),
    '**Family** has places saved, like **Home** and **School**. If you say yes, people in **Family** can choose to be notified when you arrive at or leave them.',
  );
  assert.equal(
    askLine([circle('Family', { placeNames: ['Home'] })]),
    '**Family** has a place saved, **Home**. If you say yes, people in **Family** can choose to be notified when you arrive at or leave it.',
  );
  assert.equal(
    askLine([circle('Family', { placeNames: ['Home'] }), circle('Work', { placeNames: ['Home', 'Office'] })]),
    '**Family** and **Work** have places saved, like **Home** and **Office**. If you say yes, people there can choose to be notified when you arrive at or leave them.',
  );
  assert.ok(askLine([circle('A'), circle('B'), circle('C')]).startsWith('Your circles have places saved, like'));
  assert.ok(askLine([]).includes('When a circle has places saved'));
  assert.ok(onLine([circle('Family')]).startsWith('This is on. People in **Family** can choose'));
});
check('what a no brings is said before the pick, and after it only the circles asked about are named', () => {
  assert.ok(IF_NO.includes('arrivals are off') && IF_NO.includes('not why'));
  assert.equal(noSaved([circle('Family')]), "Family won't be notified. You can change this on Sharing.");
  assert.equal(
    noSaved([circle('Family'), circle('Work')]),
    "Family and Work won't be notified. You can change this on Sharing.",
  );
  for (const line of [noSaved([]), YES_SAVED, IF_NO, askLine([circle('Family')])])
    assert.ok(!/nobody will|a note/i.test(line), line);
});
check('the row on Sharing stays while the answer decides something, places or not', () => {
  assert.equal(hasArrivalsRow([circle('Family', { placeNames: [], breakUntil: NOW + 1 })]), true);
  assert.equal(hasArrivalsRow([circle('Family', { level: 'places' }), circle('Work', { level: 'nothing' })]), false);
});
check('held for the rest of the visit, and back only after a real absence', () => {
  let now = NOW;
  const hold = createHold(() => now);
  hold.left();
  hold.hold();
  now += NEW_VISIT_MS;
  hold.opened();
  assert.equal(hold.isHeld(), true, 'left before it was held');
  hold.left();
  now += NEW_VISIT_MS - 1;
  hold.opened();
  assert.equal(hold.isHeld(), true, 'a photo picker is not an absence');
  hold.left();
  now += NEW_VISIT_MS;
  hold.opened();
  assert.equal(hold.isHeld(), false);
});

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
check('the app holds it for an invite and a missing permission, and puts it before What’s new', () => {
  for (const path of ['app/+native-intent.tsx', 'permissions/PermissionWatch.tsx'])
    assert.ok(read(path).includes('holdCards()'), path);
  const map = read('app/(tabs)/map.tsx');
  assert.ok(/isAskingArrivals \? 'arrivals' : newsShown/.test(map));
  assert.ok(map.includes('useNewsCard(cardOnScreen && !isAskingArrivals)'));
  assert.ok(read('app/(tabs)/sharing.tsx').includes('<ArrivalsRow'));
});
console.log(`Arrivals question: ${passed} checks passed`);
