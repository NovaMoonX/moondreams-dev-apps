// Whether this phone sends Live, on a fixed clock (src/live/liveState.ts): a circle on Live, a running Go Live or a
// one-to-one share turns it on; Nothing and a break never do; 20% battery or Battery Saver slows it, and it comes back
// above 25%. The app has no test runner, so this runs the pure functions with Node's type stripping.
// Run: npm run -s live:check
import assert from 'node:assert/strict';

import {
  isLiveWanted,
  nextLiveChangeAtMs,
  readLiveState,
} from '../src/live/liveState.ts';

const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);
const HOUR = 60 * 60 * 1000;
const circle = (level, { breakUntil = null, goLive = null } = {}) => ({ level, breakUntil, goLive });
const goLive = (until) => ({ until, note: null });
const inputs = (over = {}) => ({
  myCircles: [],
  myDirectShares: [],
  batteryPct: 80,
  powerSaver: false,
  wasPausedForBattery: false,
  nowMs: NOW,
  ...over,
});
const state = (over) => readLiveState(inputs(over));

const cases = [
  ['nothing shared Live: off', () => assert.deepEqual(state({ myCircles: [circle('live')] }), { kind: 'off' })],
  ['a circle on Live: on', () => assert.deepEqual(state({ myCircles: [circle('stream')] }), { kind: 'on' })],
  ['a circle on Live taking a break: off', () =>
    assert.deepEqual(state({ myCircles: [circle('stream', { breakUntil: NOW + HOUR })] }), { kind: 'off' })],
  ['a break that has ended: on again', () =>
    assert.deepEqual(state({ myCircles: [circle('stream', { breakUntil: NOW - 1 })] }), { kind: 'on' })],
  ['a running Go Live from Arrive & leave: on', () =>
    assert.ok(isLiveWanted(inputs({ myCircles: [circle('places', { goLive: goLive(NOW + HOUR) })] })))],
  ['a Go Live with a circle set to Nothing: off', () =>
    assert.ok(!isLiveWanted(inputs({ myCircles: [circle('nothing', { goLive: goLive(NOW + HOUR) })] })))],
  ['a Go Live during a break: off', () =>
    assert.ok(!isLiveWanted(inputs({ myCircles: [circle('live', { breakUntil: NOW + 1, goLive: goLive(NOW + HOUR) })] })))],
  ['an ended Go Live: off', () =>
    assert.ok(!isLiveWanted(inputs({ myCircles: [circle('live', { goLive: goLive(NOW) })] })))],
  ['a running one-to-one share: on', () => assert.ok(isLiveWanted(inputs({ myDirectShares: [{ until: NOW + HOUR }] })))],
  ['an ended one-to-one share: off', () => assert.ok(!isLiveWanted(inputs({ myDirectShares: [{ until: NOW }] })))],
  ['21% battery: on; 20%: slowed for the battery', () => {
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: 21 }), { kind: 'on' });
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: 20 }), { kind: 'paused', reason: 'battery' });
  }],
  ['once slowed, it stays slowed up to 25% and comes back at 26%', () => {
    const slowed = { myCircles: [circle('stream')], wasPausedForBattery: true };
    assert.deepEqual(state({ ...slowed, batteryPct: 25 }), { kind: 'paused', reason: 'battery' });
    assert.deepEqual(state({ ...slowed, batteryPct: 26 }), { kind: 'on' });
  }],
  ['Battery Saver slows it, and is named before a low battery', () =>
    assert.deepEqual(state({ myCircles: [circle('stream')], powerSaver: true, batteryPct: 10 }), {
      kind: 'paused',
      reason: 'saver',
    })],
  ['an unknown battery level never slows it', () =>
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: null }), { kind: 'on' })],
  ['nothing wanted: no pause shown, even at 5%', () =>
    assert.deepEqual(state({ myCircles: [circle('live')], batteryPct: 5 }), { kind: 'off' })],
  ['the next change is the soonest break, Go Live or share end', () => {
    assert.equal(
      nextLiveChangeAtMs(
        inputs({
          myCircles: [circle('stream', { breakUntil: NOW + 3 * HOUR }), circle('live', { goLive: goLive(NOW + HOUR) })],
          myDirectShares: [{ until: NOW + 2 * HOUR }, { until: NOW - 1 }],
        }),
      ),
      NOW + HOUR,
    );
    assert.equal(nextLiveChangeAtMs(inputs({ myCircles: [circle('stream')] })), null);
  }],
];

const failures = cases.filter(([name, run]) => {
  try {
    run();
    return false;
  } catch (error) {
    console.error(`FAIL ${name}\n${error.message}`);
    return true;
  }
});
console.log(`Live state checks: ${cases.length - failures.length}/${cases.length} passed`);
process.exit(failures.length === 0 ? 0 : 1);
