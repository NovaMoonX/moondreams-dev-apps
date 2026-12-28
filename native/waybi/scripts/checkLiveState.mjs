// Whether this phone sends Live, on a fixed clock (src/live/liveState.ts): a circle on Live, a running Go Live, a
// one-to-one share or a running Look turns it on; Nothing and a break never do; 20% battery or Battery Saver slows it, and it comes back
// above 25%. The app has no test runner, so this runs the pure functions with Node's type stripping.
// Run: npm run -s live:check
import assert from 'node:assert/strict';

import {
  isLiveWanted,
  nextLiveChangeAtMs,
  readLiveState,
  batteryInputs,
  callChanged,
  LIVE_LEASE_MS,
  LIVE_RENEW_MS,
  nextLookAtMs,
  planLiveCall,
  TEST_LIVE_LEASE_MS,
} from '../src/live/liveState.ts';
import { sharerPausedLine, slowedExplainer, viewerPausedLine } from '../src/live/liveCopy.ts';

const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);
const HOUR = 60 * 60 * 1000;
const circle = (level, { breakUntil = null, goLive = null } = {}) => ({ level, breakUntil, goLive });
const goLive = (until) => ({ until, note: null });
const inputs = (over = {}) => ({
  myCircles: [],
  myDirectShares: [],
  batteryPct: 80,
  powerSaver: false,
  wasBatteryLow: false,
  nowMs: NOW,
  ...over,
});
const state = (over) => readLiveState(inputs(over));
const OFF = { kind: 'off', batteryLow: false };

const cases = [
  ['nothing shared Live: off', () => assert.deepEqual(state({ myCircles: [circle('live')] }), OFF)],
  ['a circle on Live: on', () => assert.deepEqual(state({ myCircles: [circle('stream')] }), { kind: 'on', batteryLow: false })],
  ['a circle on Live taking a break: off', () =>
    assert.deepEqual(state({ myCircles: [circle('stream', { breakUntil: NOW + HOUR })] }), OFF)],
  ['a break that has ended: on again', () =>
    assert.deepEqual(state({ myCircles: [circle('stream', { breakUntil: NOW - 1 })] }), { kind: 'on', batteryLow: false })],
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
  ['a running Look at this person: on, and the lease ends with it', () => {
    assert.ok(isLiveWanted(inputs({ myLooks: [{ until: NOW + 5 * 60 * 1000 }] })));
    assert.equal(nextLiveChangeAtMs(inputs({ myLooks: [{ until: NOW + 5 * 60 * 1000 }] })), NOW + 5 * 60 * 1000);
    assert.equal(planLiveCall(inputs({ myLooks: [{ until: NOW + 5 * 60 * 1000 }] })).call.untilMs, NOW + 5 * 60 * 1000);
  }],
  ['an ended Look: off', () => assert.ok(!isLiveWanted(inputs({ myLooks: [{ until: NOW }] })))],
  ['21% battery: on; 20%: slowed for the battery', () => {
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: 21 }), { kind: 'on', batteryLow: false });
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: 20 }), { kind: 'slowed', reason: 'battery', batteryLow: true });
  }],
  ['once slowed, it stays slowed up to 25% and comes back at 26%', () => {
    const slowed = { myCircles: [circle('stream')], wasBatteryLow: true };
    assert.deepEqual(state({ ...slowed, batteryPct: 25 }), { kind: 'slowed', reason: 'battery', batteryLow: true });
    assert.deepEqual(state({ ...slowed, batteryPct: 26 }), { kind: 'on', batteryLow: false });
  }],
  ['Battery Saver slows it, and is named before a low battery', () =>
    assert.deepEqual(state({ myCircles: [circle('stream')], powerSaver: true, batteryPct: 10 }), {
      kind: 'slowed',
      reason: 'saver',
      batteryLow: true,
    })],
  ['the battery stays counted as low through a Battery Saver spell, inside the 20 to 25% margin', () => {
    const saver = state({ myCircles: [circle('stream')], powerSaver: true, batteryPct: 18 });
    assert.equal(saver.batteryLow, true);
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: 23, wasBatteryLow: saver.batteryLow }), {
      kind: 'slowed',
      reason: 'battery',
      batteryLow: true,
    });
  }],
  ['an unknown battery level never slows it', () =>
    assert.deepEqual(state({ myCircles: [circle('stream')], batteryPct: null }), { kind: 'on', batteryLow: false })],
  ['nothing wanted: no pause shown, even at 5%', () =>
    assert.deepEqual(state({ myCircles: [circle('live')], batteryPct: 5 }), { kind: 'off', batteryLow: true })],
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
  ['low battery and the saver read "slowed", and the explainer says what it means', () => {
    assert.equal(sharerPausedLine('battery', 'android'), 'Live is slowed: your battery is low');
    assert.equal(viewerPausedLine('saver'), 'Live slowed: their phone is saving battery');
    assert.equal(viewerPausedLine('closed'), 'Live paused: Waybi was closed');
    assert.match(slowedExplainer('you', 'android'), /every few minutes instead of every few seconds/);
    assert.match(slowedExplainer('you', 'ios'), /Low Power Mode/);
    assert.match(slowedExplainer('you', 'android'), /25%/);
  }],
  ['the app tells tracking Live is on for a circle on Live, with a lease it renews', () => {
    const plan = planLiveCall(inputs({ myCircles: [circle('stream')], batteryPct: null }));
    assert.deepEqual(plan.call, { mode: 'ON', untilMs: NOW + LIVE_LEASE_MS, pausedReason: null });
    // Owner, Dec 23: Live stopped about 10 min after Android paused Waybi. A circle on Live has to outlast a closed or
    // paused app by far more than a still evening (the service sends "still here" every minute without the app).
    assert.ok(LIVE_LEASE_MS >= 12 * HOUR, `a closed app keeps Live only ${LIVE_LEASE_MS / 60000} min`);
    assert.equal(nextLookAtMs(inputs({ myCircles: [circle('stream')] })), NOW + LIVE_RENEW_MS);
  }],
  ['a test build can pass a short lease, and a release keeps the day', () => {
    const plan = planLiveCall(inputs({ myCircles: [circle('stream')], batteryPct: null }), TEST_LIVE_LEASE_MS);
    assert.equal(plan.call.untilMs, NOW + TEST_LIVE_LEASE_MS);
    assert.ok(TEST_LIVE_LEASE_MS > LIVE_RENEW_MS, 'an open app must renew the short lease before it ends');
    assert.equal(planLiveCall(inputs({ myCircles: [circle('stream')], batteryPct: null })).call.untilMs, NOW + LIVE_LEASE_MS);
  }],
  ['the lease ends when a Go Live ends, and the app looks again then', () => {
    const end = NOW + 2 * 60 * 1000;
    const plan = planLiveCall(inputs({ myCircles: [circle('places', { goLive: goLive(end) })] }));
    assert.equal(plan.call.mode, 'ON');
    assert.equal(plan.call.untilMs, end);
    assert.equal(nextLookAtMs(inputs({ myCircles: [circle('places', { goLive: goLive(end) })] })), end);
  }],
  ['On the map, Hidden and a break tell tracking Live is off', () => {
    for (const myCircles of [[circle('live')], [circle('nothing')], [circle('stream', { breakUntil: NOW + HOUR })]]) {
      assert.equal(planLiveCall(inputs({ myCircles })).call.mode, 'OFF');
    }
  }],
  ['the app calls tracking again only for a new mode, reason or lease', () => {
    const on = planLiveCall(inputs({ myCircles: [circle('stream')] })).call;
    const off = planLiveCall(inputs()).call;
    assert.equal(callChanged(null, off), true);
    assert.equal(callChanged(off, { ...off, untilMs: off.untilMs + 5 }), false);
    assert.equal(callChanged(on, on), false);
    assert.equal(callChanged(on, { ...on, untilMs: on.untilMs + LIVE_RENEW_MS }), true);
    assert.equal(callChanged(on, off), true);
  }],
  ['the phone own battery reading drives slowing: 20% or Battery Saver slows, unknown never does', () => {
    assert.deepEqual(batteryInputs(null), { batteryPct: null, powerSaver: false });
    assert.deepEqual(batteryInputs({ levelPct: 19.6 }), { batteryPct: 20, powerSaver: false });
    assert.deepEqual(batteryInputs({ levelPct: Number.NaN, powerSaver: true }), { batteryPct: null, powerSaver: false });
    const live = [circle('stream')];
    assert.equal(planLiveCall(inputs({ myCircles: live, ...batteryInputs({ levelPct: 18 }) })).call.mode, 'SLOWED');
    assert.equal(planLiveCall(inputs({ myCircles: live, ...batteryInputs({ levelPct: 18 }) })).call.pausedReason, 'battery');
    assert.equal(planLiveCall(inputs({ myCircles: live, ...batteryInputs({ levelPct: 80, powerSaver: true }) })).call.pausedReason, 'saver');
    assert.equal(planLiveCall(inputs({ myCircles: live, ...batteryInputs(null) })).call.mode, 'ON');
    // Charging at 18% isn't low: Live stays on (owner item on #1756, fixed).
    assert.equal(planLiveCall(inputs({ myCircles: live, ...batteryInputs({ levelPct: 18, charging: true }) })).call.mode, 'ON');
    assert.equal(
      planLiveCall(inputs({ myCircles: live, wasBatteryLow: true, ...batteryInputs({ levelPct: 18, charging: true }) })).call.mode,
      'ON',
    );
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
