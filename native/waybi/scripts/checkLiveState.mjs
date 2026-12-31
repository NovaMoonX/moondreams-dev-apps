// Whether this phone sends Live, on a fixed clock (src/live/liveState.ts): a circle on Live, a running Go Live or a
// one-to-one share turns it on; Nothing and a break never do; 20% battery or Battery Saver slows it, and it comes back
// above 25%. The app has no test runner, so this runs the pure functions with Node's type stripping.
// Run: npm run -s live:check
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import {
  FLOOR_BATTERY_PCT,
  isLiveWanted,
  keepsNormalSpeed,
  nextLiveChangeAtMs,
  readLiveState,
  readSlowdown,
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
  ['what slows Live is named exactly: battery only, power saving only, both, neither', () => {
    const named = (over) => {
      const slowdown = readSlowdown(inputs(over));
      return slowdown === null ? null : [slowdown.battery, slowdown.saver];
    };
    assert.deepEqual(named({ batteryPct: 15 }), [true, false]);
    assert.deepEqual(named({ powerSaver: true }), [false, true]);
    assert.deepEqual(named({ batteryPct: 15, powerSaver: true }), [true, true]);
    assert.equal(named({}), null);
    // Plugged in, a phone is never low, whatever its level.
    assert.equal(named(batteryInputs({ levelPct: 12, charging: true })), null);
  }],
  ['Keep normal speed runs Live at full pace on a low battery, down to 5%', () => {
    const kept = { myCircles: [circle('stream')], keepNormalSpeed: true };
    assert.equal(state({ ...kept, batteryPct: 15 }).kind, 'on');
    assert.equal(state({ ...kept, batteryPct: FLOOR_BATTERY_PCT + 1 }).kind, 'on');
    assert.deepEqual(state({ ...kept, batteryPct: FLOOR_BATTERY_PCT }), { kind: 'slowed', reason: 'battery', batteryLow: true });
    assert.equal(FLOOR_BATTERY_PCT, 5);
  }],
  ['with power saving on, normal speed is kept only when the phone says it leaves location alone', () => {
    const kept = { myCircles: [circle('stream')], keepNormalSpeed: true, powerSaver: true };
    assert.equal(state({ ...kept, locationSaveMode: 0 }).kind, 'on');
    for (const mode of [1, 2, 3, 4, null, undefined]) {
      assert.equal(state({ ...kept, locationSaveMode: mode }).kind, 'slowed', `mode ${mode}`);
      assert.equal(readSlowdown(inputs({ powerSaver: true, locationSaveMode: mode })).canKeep, false, `mode ${mode}`);
    }
    assert.equal(state({ ...kept, locationSaveMode: 0, batteryPct: 5 }).kind, 'slowed');
  }],
  ['the choice ends with its slowdown, at 5%, and once nobody gets Live, and never turns Live on by itself', () => {
    const kept = { myCircles: [circle('stream')], keepNormalSpeed: true };
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 15 })), true);
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 60 })), false);
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 5 })), false);
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 15, myCircles: [circle('live')] })), false);
    assert.equal(state({ keepNormalSpeed: true, batteryPct: 15 }).kind, 'off');
  }],
  ['a card that only tells has no button (design-ux.md, Nova, Dec 31)', () => {
    const src = new URL('../src/', import.meta.url);
    // Each of these asks for something, so its button is why it's there. One that only tells is a TellCard.
    const asks = ['news/NewsCard.tsx', 'permissions/PermissionNudges.tsx', 'places/PlaceSuggestionCards.tsx'];
    const found = readdirSync(src, { recursive: true })
      .filter((path) => path.endsWith('.tsx') && !path.startsWith('app/'))
      .filter((path) => {
        const text = readFileSync(new URL(path, src), 'utf8');
        return /<X size/.test(text) && /<Button\b/.test(text);
      })
      .sort();
    assert.deepEqual(found, asks);
    const card = readFileSync(new URL('components/TellCard.tsx', src), 'utf8');
    assert.doesNotMatch(card, /<Button\b|<Chevron/);
    // With no button and no chevron, only its words can say that a tap opens it.
    for (const path of ['sharingGap/PowerSaving.tsx', 'sharingGap/SharingGapCard.tsx']) {
      assert.match(readFileSync(new URL(path, src), 'utf8'), /more='Tap to /, path);
    }
    for (const path of ['sharingGap/PowerSaving.tsx', 'sharingGap/SharingGapCard.tsx']) {
      assert.match(readFileSync(new URL(path, src), 'utf8'), /<TellCard/, path);
    }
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
