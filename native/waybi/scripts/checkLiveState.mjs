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
import { liveBatteryNote, viewerPausedLine } from '../src/live/liveCopy.ts';
import { CLOSED_BATTERY_MS, myLiveWords, readMyLive, staysClosed } from '../src/live/myLive.ts';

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
  ['low battery and the saver read "slowed", and closed reads "paused"', () => {
    assert.equal(viewerPausedLine('saver'), 'Live slowed: their phone is saving battery');
    assert.equal(viewerPausedLine('closed'), 'Live paused: Waybi was closed');
    // The same name for the setting everywhere in Waybi.
    assert.match(liveBatteryNote('android'), /power saving is on/);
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
    assert.deepEqual(batteryInputs(null), { batteryPct: null, powerSaver: false, locationSaveMode: null });
    assert.deepEqual(batteryInputs({ levelPct: 19.6 }), { batteryPct: 20, powerSaver: false, locationSaveMode: null });
    assert.deepEqual(batteryInputs({ levelPct: Number.NaN, powerSaver: true }), {
      batteryPct: null,
      powerSaver: false,
      locationSaveMode: null,
    });
    assert.equal(batteryInputs({ levelPct: 80, powerSaver: true, locationSaveMode: 3 }).locationSaveMode, 3);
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
  ['the choice ends with its slowdown and at 5%, outlasts a break, and never turns Live on by itself', () => {
    const kept = { myCircles: [circle('stream')], keepNormalSpeed: true };
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 15 })), true);
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 60 })), false);
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 5 })), false);
    // Before the circles are read nobody seems to get Live, so that alone never ends the choice.
    assert.equal(keepsNormalSpeed(inputs({ ...kept, batteryPct: 15, myCircles: [] })), true);
    assert.equal(state({ keepNormalSpeed: true, batteryPct: 15 }).kind, 'off');
  }],
  ['what someone is told about their own Live: only what the phone said, and only choices that work (#2088)', () => {
    const told = (over, phone = {}) => {
      const all = inputs({ myCircles: [circle('stream')], ...over });
      const locationSaveMode = all.locationSaveMode ?? null;
      const live = readMyLive(readLiveState(all), readSlowdown(all), { hasChoice: true, locationSaveMode, ...phone });
      return live && { live, ...myLiveWords(live) };
    };
    assert.equal(told({}), null, 'nothing slows it');
    assert.equal(told({ batteryPct: 15, myCircles: [circle('live')] }), null, 'nobody gets Live');
    const low = told({ batteryPct: 15 });
    assert.equal(`${low.title}. ${low.body} ${low.more}`, 'Your Live is slowed. Your battery is low. Tap to see your options.');
    assert.deepEqual([low.other.act, low.other.title], ['keep', 'Keep normal speed']);
    assert.equal(low.floor, 'At 5%, Live slows down even if you keep normal speed.');
    const kept = told({ batteryPct: 15, keepNormalSpeed: true });
    assert.equal(`${kept.title}. ${kept.body} ${kept.more}`, 'Live is at normal speed. It slows down at 5%. Tap to change it.');
    assert.equal(kept.other.act, 'slow');
    // At 5% there's nothing left to choose.
    const floor = told({ batteryPct: 5, keepNormalSpeed: true });
    assert.deepEqual([floor.title, floor.other, floor.more], ['Your Live is slowed', null, 'Tap to learn more.']);
    // Power saving: the phone limits location only where it says so, and then only its own settings help.
    const saver = told({ powerSaver: true, locationSaveMode: 3 });
    assert.match(saver.why, /^Power saving is on, and your phone limits location while it is\./);
    assert.deepEqual([saver.other.act, saver.floor], ['settings', null]);
    assert.doesNotMatch(told({ powerSaver: true }).why, /limits location/);
    assert.equal(told({ powerSaver: true, locationSaveMode: 0 }).other.act, 'keep');
    const both = told({ batteryPct: 15, powerSaver: true, locationSaveMode: 0 });
    assert.equal(both.body, 'Your battery is low and power saving is on.');
  }],
  ['a build whose tracking can\'t keep normal speed never offers it, or speaks of 5%', () => {
    for (const over of [{ batteryPct: 15 }, { batteryPct: 4 }, { powerSaver: true, locationSaveMode: 0 }, { batteryPct: 15, powerSaver: true }]) {
      const all = inputs({ myCircles: [circle('stream')], ...over });
      const live = readMyLive(readLiveState(all), readSlowdown(all), { hasChoice: false, locationSaveMode: 0 });
      assert.doesNotMatch(JSON.stringify(myLiveWords(live)), /normal speed"|even if you keep|5%/, JSON.stringify(over));
      assert.notEqual(myLiveWords(live).other?.act, 'keep');
    }
    const driver = readFileSync(new URL('../src/live/useLiveDriver.ts', import.meta.url), 'utf8');
    assert.match(driver, /hasChoice: canChooseNormalSpeed/);
    const module = readFileSync(new URL('../modules/waybi-tracking/index.ts', import.meta.url), 'utf8');
    assert.match(module, /canChooseNormalSpeed = native\?\.getKeepNormalSpeed != null && native\.setKeepNormalSpeed != null/);
  }],
  ['a closed card stays closed for the same news only', () => {
    const live = { battery: true, saver: false, isKept: false, canKeep: true, hasChoice: true, isLimited: false };
    const closed = { battery: true, saver: false, isKept: false, atMs: NOW };
    assert.equal(staysClosed(live, null, NOW), false);
    assert.equal(staysClosed(live, closed, NOW + HOUR), true);
    assert.equal(staysClosed({ ...live, saver: true }, closed, NOW + HOUR), false, 'power saving came on too');
    assert.equal(staysClosed({ ...live, isKept: true }, closed, NOW + HOUR), false, 'now at normal speed');
    assert.equal(staysClosed(live, closed, NOW + CLOSED_BATTERY_MS), false, 'another low battery');
    // Someone who always has power saving on isn't told each day.
    const saver = { ...live, battery: false, saver: true };
    assert.equal(staysClosed(saver, { ...closed, battery: false, saver: true }, NOW + 30 * 24 * HOUR), true);
  }],
  ['signing out forgets the closed card and the choice', () => {
    const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
    assert.match(read('auth/signIn.ts'), /await forgetMyLive\(\);/);
    assert.match(read('live/myLiveStore.ts'), /if \(isNormalSpeedKept\(\)\) await setKeepNormalSpeed\(false\)/);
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
    assert.match(readFileSync(new URL('live/LiveSlowed.tsx', src), 'utf8'), /more=\{more\}/);
    for (const path of ['sharingGap/PowerSaving.tsx', 'sharingGap/SharingGapCard.tsx', 'live/LiveSlowed.tsx']) {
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
