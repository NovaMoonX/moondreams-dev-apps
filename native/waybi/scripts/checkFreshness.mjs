// How fresh a spot is, on a fixed clock (src/data/freshness.ts): a spot past the live threshold never reads as live,
// and a break shows Break whatever the spot's age. The app has no test runner, so this runs the pure functions with
// Node's type stripping. Run: npm run -s freshness:check
import assert from 'node:assert/strict';

import {
  formatAge,
  GETTING_OLD_MS,
  LIVE_MS,
  nextChangeAtMs,
  personFreshness,
  readFreshness,
  RECENT_MS,
  spotTimeMs,
} from '../src/data/freshness.ts';

const NOW = Date.UTC(2026, 11, 21, 15, 0, 0);
const MIN = 60 * 1000;
const ago = (ms) => NOW - ms;

const cases = [
  ['no spot', () => assert.equal(readFreshness(null, NOW), 'none')],
  ['a spot from this second is live', () => assert.equal(readFreshness(NOW, NOW), 'live')],
  ['a phone clock ahead of this one still reads live', () => assert.equal(readFreshness(NOW + 30_000, NOW), 'live')],
  ['at the live threshold it is still live', () => assert.equal(readFreshness(ago(LIVE_MS), NOW), 'live')],
  ['one second past the live threshold it is no longer live', () =>
    assert.equal(readFreshness(ago(LIVE_MS + 1000), NOW), 'recent')],
  ['4 minutes old is recent', () => assert.equal(readFreshness(ago(4 * MIN), NOW), 'recent')],
  ['a stationary heartbeat (15 min) is recent, not getting old', () =>
    assert.equal(readFreshness(ago(15 * MIN), NOW), 'recent')],
  ['past the recent threshold it is getting old', () =>
    assert.equal(readFreshness(ago(RECENT_MS + 1000), NOW), 'gettingOld')],
  ['1 hour old is getting old', () => assert.equal(readFreshness(ago(60 * MIN), NOW), 'gettingOld')],
  ['past getting old it is only last known', () =>
    assert.equal(readFreshness(ago(GETTING_OLD_MS + 1000), NOW), 'lastKnown')],
  ['a running break shows Break, even with a spot from this second', () =>
    assert.equal(personFreshness({ atMs: NOW, breakUntil: NOW + 60 * MIN }, NOW), 'break')],
  ['a running break shows Break with no spot at all', () =>
    assert.equal(personFreshness({ atMs: null, breakUntil: NOW + MIN }, NOW), 'break')],
  ['an ended break falls back to the spot', () =>
    assert.equal(personFreshness({ atMs: ago(4 * MIN), breakUntil: NOW - MIN }, NOW), 'recent')],
  ['a break ending this very moment has ended', () =>
    assert.equal(personFreshness({ atMs: NOW, breakUntil: NOW }, NOW), 'live')],
  ['a sender clock an hour ahead never makes a 5 minute old spot Live', () =>
    assert.equal(readFreshness(spotTimeMs({ atMs: NOW + 60 * MIN, updatedAt: ago(5 * MIN) }), NOW), 'recent')],
  ['a batch sent late keeps the time the phone took the spot', () =>
    assert.equal(spotTimeMs({ atMs: ago(14 * MIN), updatedAt: ago(MIN) }), ago(14 * MIN))],
  ['a spot with no server time falls back to the phone\'s', () =>
    assert.equal(spotTimeMs({ atMs: ago(MIN), updatedAt: null }), ago(MIN))],
  ['the next redraw is when the age in words changes', () =>
    assert.equal(nextChangeAtMs(ago(30_000), NOW), ago(30_000) + MIN)],
  ['the next redraw is the moment a spot stops being Live', () =>
    assert.equal(nextChangeAtMs(ago(LIVE_MS), NOW), NOW + 1)],
  ['the next redraw is the moment a spot starts getting old', () =>
    assert.equal(nextChangeAtMs(ago(RECENT_MS), NOW), NOW + 1)],
  ['an hour-old spot is next redrawn on the hour of its age', () =>
    assert.equal(nextChangeAtMs(ago(61 * MIN), NOW), ago(61 * MIN) + 120 * MIN)],
  ['every redraw is after now', () => {
    const ages = [0, 1, 59_999, LIVE_MS, LIVE_MS + 1, RECENT_MS, GETTING_OLD_MS, 30 * 60 * MIN];
    ages.forEach((age) => assert.ok(nextChangeAtMs(ago(age), NOW) > NOW, `age ${age}`));
  }],
  ['ages in the list\'s words', () => {
    assert.equal(formatAge(ago(20_000), NOW), 'Just now');
    assert.equal(formatAge(ago(4 * MIN), NOW), '4 min ago');
    assert.equal(formatAge(ago(61 * MIN), NOW), '1 hr ago');
    assert.equal(formatAge(ago(26 * 60 * MIN), NOW), '1 day ago');
    assert.equal(formatAge(ago(3 * 24 * 60 * MIN), NOW), '3 days ago');
  }],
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
  console.error(`Freshness is wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Freshness OK: ${cases.length} cases on a fixed clock.`);
