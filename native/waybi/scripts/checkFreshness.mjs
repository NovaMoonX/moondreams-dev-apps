// How fresh a spot is, on a fixed clock (src/data/freshness.ts): nobody off the Live level reads as Live, however new
// the spot (owner, Dec 21), a spot past the live threshold never reads as Live, and a break shows Break whatever the
// spot's age. The app has no test runner, so this runs the pure functions with
// Node's type stripping. Run: npm run -s freshness:check
import assert from 'node:assert/strict';

import {
  formatAge,
  GETTING_OLD_MS,
  LIVE_MS,
  nextChangeAtMs,
  personFreshness,
  readFreshness,
  readPace,
  RECENT_MS,
  STILL_QUIET_MS,
  spotTimeMs,
} from '../src/data/freshness.ts';

const NOW = Date.UTC(2026, 11, 21, 15, 0, 0);
const MIN = 60 * 1000;
const ago = (ms) => NOW - ms;
// Nobody is on the Live level yet, so this is what every screen passes; LIVE is the level still to be built.
const AGE = { isLiveLevel: false };
const LIVE = { isLiveLevel: true };

// Sitting still (or a pace the screen can't tell) waits the longest; the older cases below are about that pace.
const STILL = RECENT_MS.still;
const PACES = ['liveMoving', 'liveStill', 'slowed', 'moving', 'still'];
const at = (pace) => ({ isLiveLevel: false, pace });

const cases = [
  ['no spot', () => assert.equal(readFreshness(null, NOW, AGE), 'none')],
  ['off the Live level, a 30 second old spot shows its age, not Live', () => {
    assert.equal(readFreshness(ago(30_000), NOW, AGE), 'recent');
    assert.equal(formatAge(ago(30_000), NOW), 'Just now');
  }],
  ['off the Live level, a spot from this second is recent', () => assert.equal(readFreshness(NOW, NOW, AGE), 'recent')],
  ['off the Live level, a phone clock ahead of this one is recent', () =>
    assert.equal(readFreshness(NOW + 30_000, NOW, AGE), 'recent')],
  ['nobody off the Live level is ever Live, at any age', () => {
    const ages = [0, 1, 30_000, LIVE_MS, LIVE_MS + 1, STILL, GETTING_OLD_MS + 1];
    ages.forEach((age) => assert.notEqual(readFreshness(ago(age), NOW, AGE), 'live', `age ${age}`));
  }],
  ['on the Live level, a spot from this second is Live', () => assert.equal(readFreshness(NOW, NOW, LIVE), 'live')],
  ['on the Live level, a phone clock ahead of this one still reads Live', () =>
    assert.equal(readFreshness(NOW + 30_000, NOW, LIVE), 'live')],
  ['on the Live level, at the live threshold it is still Live', () =>
    assert.equal(readFreshness(ago(LIVE_MS), NOW, LIVE), 'live')],
  ['on the Live level, one second past the live threshold it is no longer Live', () =>
    assert.equal(readFreshness(ago(LIVE_MS + 1000), NOW, LIVE), 'recent')],
  ['4 minutes old is recent', () => assert.equal(readFreshness(ago(4 * MIN), NOW, AGE), 'recent')],
  ['a stationary heartbeat (15 min) is recent, not getting old', () =>
    assert.equal(readFreshness(ago(15 * MIN), NOW, AGE), 'recent')],
  ['past the recent threshold it is getting old', () =>
    assert.equal(readFreshness(ago(STILL + 1000), NOW, AGE), 'gettingOld')],
  ['past the recent threshold it is getting old on the Live level too', () =>
    assert.equal(readFreshness(ago(STILL + 1000), NOW, LIVE), 'gettingOld')],
  ['1 hour old is getting old', () => assert.equal(readFreshness(ago(60 * MIN), NOW, AGE), 'gettingOld')],
  ['past getting old it is only last known', () =>
    assert.equal(readFreshness(ago(GETTING_OLD_MS + 1000), NOW, AGE), 'lastKnown')],
  ['a running break shows Break, even with a spot from this second', () =>
    assert.equal(personFreshness({ atMs: NOW, breakUntil: NOW + 60 * MIN, isLiveLevel: true }, NOW), 'break')],
  ['a running break shows Break with no spot at all', () =>
    assert.equal(personFreshness({ atMs: null, breakUntil: NOW + MIN, ...AGE }, NOW), 'break')],
  ['an ended break falls back to the spot', () =>
    assert.equal(personFreshness({ atMs: ago(4 * MIN), breakUntil: NOW - MIN, ...AGE }, NOW), 'recent')],
  ['a break ending this very moment has ended', () =>
    assert.equal(personFreshness({ atMs: NOW, breakUntil: NOW, ...AGE }, NOW), 'recent')],
  ['a sender clock an hour ahead never makes a 5 minute old spot Live', () =>
    assert.equal(readFreshness(spotTimeMs({ atMs: NOW + 60 * MIN, updatedAt: ago(5 * MIN) }), NOW, LIVE), 'recent')],
  ['a batch sent late keeps the time the phone took the spot', () =>
    assert.equal(spotTimeMs({ atMs: ago(14 * MIN), updatedAt: ago(MIN) }), ago(14 * MIN))],
  ['a spot with no server time falls back to the phone\'s', () =>
    assert.equal(spotTimeMs({ atMs: ago(MIN), updatedAt: null }), ago(MIN))],
  ['the next redraw is when the age in words changes', () =>
    assert.equal(nextChangeAtMs(ago(30_000), NOW, AGE), ago(30_000) + MIN)],
  ['on the Live level, the next redraw is the moment a spot stops being Live', () =>
    assert.equal(nextChangeAtMs(ago(LIVE_MS), NOW, LIVE), NOW + 1)],
  ['off the Live level, the live threshold is no redraw: the next is the age in words', () =>
    assert.equal(nextChangeAtMs(ago(LIVE_MS), NOW, AGE), ago(LIVE_MS) + 3 * MIN)],
  ['the next redraw is the moment a spot starts getting old', () =>
    assert.equal(nextChangeAtMs(ago(STILL), NOW, AGE), NOW + 1)],
  ['an hour-old spot is next redrawn on the hour of its age', () =>
    assert.equal(nextChangeAtMs(ago(61 * MIN), NOW, AGE), ago(61 * MIN) + 120 * MIN)],
  ['every redraw is after now', () => {
    const ages = [0, 1, 59_999, LIVE_MS, LIVE_MS + 1, STILL, GETTING_OLD_MS, 30 * 60 * MIN];
    [AGE, LIVE].forEach((level) =>
      ages.forEach((age) => assert.ok(nextChangeAtMs(ago(age), NOW, level) > NOW, `age ${age}`)),
    );
  }],
  ['the owner\'s marks (Dec 25): Live moving 2 min, Live still 5, slowed 15, On the map moving 20, still 45', () =>
    assert.deepEqual(RECENT_MS, { liveMoving: 2 * MIN, liveStill: 5 * MIN, slowed: 15 * MIN, moving: 20 * MIN, still: 45 * MIN })],
  ['at every pace, up to its mark is recent and a second past it is Last seen', () =>
    PACES.forEach((pace) => {
      assert.equal(readFreshness(ago(RECENT_MS[pace]), NOW, at(pace)), 'recent', pace);
      assert.equal(readFreshness(ago(RECENT_MS[pace] + 1000), NOW, at(pace)), 'gettingOld', pace);
    })],
  ['no pace given waits as long as sitting still', () =>
    assert.equal(readFreshness(ago(STILL), NOW, AGE), 'recent')],
  ['Live and moving, 3 min of nothing is Last seen; sitting still it is not', () => {
    assert.equal(readFreshness(ago(3 * MIN), NOW, at('liveMoving')), 'gettingOld');
    assert.equal(readFreshness(ago(3 * MIN), NOW, at('liveStill')), 'recent');
  }],
  ['On the map, 21 min of nothing is Last seen while moving and recent while still', () => {
    assert.equal(readFreshness(ago(21 * MIN), NOW, at('moving')), 'gettingOld');
    assert.equal(readFreshness(ago(21 * MIN), NOW, at('still')), 'recent');
  }],
  ['the faded look still starts at 3 hr, whatever the pace', () =>
    PACES.forEach((pace) => {
      assert.equal(readFreshness(ago(GETTING_OLD_MS), NOW, at(pace)), 'gettingOld', pace);
      assert.equal(readFreshness(ago(GETTING_OLD_MS + 1000), NOW, at(pace)), 'lastKnown', pace);
    })],
  ['at every pace, the screen redraws the moment its mark passes', () =>
    PACES.forEach((pace) => {
      const spotAt = ago(RECENT_MS[pace] - 10_000);
      const next = nextChangeAtMs(spotAt, NOW, at(pace));
      assert.ok(next <= spotAt + RECENT_MS[pace] + 1, `${pace}: redraw at ${next - spotAt}`);
      assert.equal(readFreshness(spotAt, spotAt + RECENT_MS[pace] + 1, at(pace)), 'gettingOld', pace);
    })],
  ['a break keeps Break whatever the pace', () =>
    assert.equal(personFreshness({ atMs: ago(10 * MIN), breakUntil: NOW + MIN, isLiveLevel: false, pace: 'liveMoving' }, NOW), 'break')],
  ['pace: a current Live record moving is Live moving, still or unsure is Live still', () => {
    assert.equal(readPace({ liveCurrent: true, liveMoving: true, slowed: false, spotMode: null }), 'liveMoving');
    assert.equal(readPace({ liveCurrent: true, liveMoving: false, slowed: false, spotMode: 'MOVING' }), 'liveStill');
    assert.equal(readPace({ liveCurrent: true, liveMoving: null, slowed: false, spotMode: null }), 'liveStill');
  }],
  ['pace: Live slowed for battery is slowed, moving or not', () =>
    assert.equal(readPace({ liveCurrent: true, liveMoving: true, slowed: true, spotMode: 'MOVING' }), 'slowed')],
  ['pace: Live stopped (Waybi closed, location off) falls back to the spot\'s own pace', () => {
    assert.equal(readPace({ liveCurrent: true, liveMoving: true, slowed: false, liveStopped: true, spotMode: 'STATIONARY' }), 'still');
    assert.equal(readPace({ liveCurrent: true, liveMoving: false, slowed: false, liveStopped: true, spotMode: 'MOVING' }), 'moving');
  }],
  ['pace: On the map reads the spot\'s tracking mode; only MOVING counts as moving', () => {
    assert.equal(readPace({ liveCurrent: false, liveMoving: null, slowed: false, spotMode: 'MOVING' }), 'moving');
    ['STATIONARY', 'CONFIRMING', 'STOPPED', null].forEach((mode) =>
      assert.equal(readPace({ liveCurrent: false, liveMoving: null, slowed: false, spotMode: mode }), 'still', String(mode)));
  }],
  ['pace: moving does not stick: once the phone says it is still, the still mark applies', () => {
    const parked = readPace({ liveCurrent: false, liveMoving: null, slowed: false, spotMode: 'STATIONARY' });
    assert.equal(readFreshness(ago(20 * MIN), NOW, at(parked)), 'recent');
  }],
  ['pace: a Live record older than the latest spot no longer sets the pace', () =>
    assert.equal(readPace({ liveCurrent: false, liveMoving: true, slowed: false, spotMode: 'STATIONARY' }), 'still')],
  ['ages in the list\'s words', () => {
    assert.equal(formatAge(ago(20_000), NOW), 'Just now');
    assert.equal(formatAge(ago(4 * MIN), NOW), '4 min ago');
    assert.equal(formatAge(ago(61 * MIN), NOW), '1 hr ago');
    assert.equal(formatAge(ago(26 * 60 * MIN), NOW), '1 day ago');
    assert.equal(formatAge(ago(3 * 24 * 60 * MIN), NOW), '3 days ago');
  }],
  ['a still iPhone (stillQuiet) shows its age, not Last seen, up to 24 hours (Nova, Dec 27)', () => {
    const still = { isLiveLevel: false, pace: 'still', stillQuiet: true };
    assert.equal(readFreshness(ago(RECENT_MS.still + MIN), NOW, still), 'recent');
    assert.equal(readFreshness(ago(GETTING_OLD_MS + MIN), NOW, still), 'recent');
    assert.equal(readFreshness(ago(STILL_QUIET_MS - MIN), NOW, still), 'recent');
    assert.equal(readFreshness(ago(STILL_QUIET_MS + MIN), NOW, still), 'lastKnown');
    assert.equal(readFreshness(ago(RECENT_MS.still + MIN), NOW, { isLiveLevel: false, pace: 'still' }), 'gettingOld');
    // The screen redraws when the 24 hours run out, not only at the usual limits.
    const at = ago(STILL_QUIET_MS - 30 * MIN);
    assert.ok(nextChangeAtMs(at, NOW, still) <= at + STILL_QUIET_MS + 1);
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
