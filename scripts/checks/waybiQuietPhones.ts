import assert from 'node:assert/strict';

import {
  isSharing,
  planQuiet,
  QUIET_AFTER_MS,
  QUIET_FROM_VERSION,
  QUIET_WAIT_AFTER_ASK_MS,
  quietPush,
  quietReady,
  showsSpot,
  SILENT_WAIT_MS,
  type QuietFacts,
  type QuietState,
  versionAtLeast,
} from '../../functions/src/apps/waybi/quietPhones.ts';

// When a sharer's phone goes quiet (Dec 24): one silent push, a notification only when no spot follows, on Nova's
// timing, never for a phone that is only still. On a fixed clock. Run: npm run check:waybi-quiet-phones

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const MIN = 60_000;
const HOUR = 60 * MIN;
const SPOT = 1_800_000_000_000;
const base = (over: Partial<QuietFacts> = {}): QuietFacts => ({
  nowMs: SPOT + 10 * MIN,
  spot: { atMs: SPOT },
  sharing: true,
  platforms: ['android'],
  alertsOn: true,
  state: null,
  ...over,
});

/** Runs the 15-minute check from `fromMs` to `toMs`, a new spot arriving at the times in `spots`. */
function run(over: Partial<QuietFacts>, toMs: number, spots: number[] = []) {
  let state: QuietState | null = null;
  let spotAt = SPOT;
  const silent: number[] = [];
  const notified: number[] = [];
  for (let t = SPOT; t <= toMs; t += 15 * MIN) {
    spotAt = Math.max(spotAt, ...spots.filter((s) => s <= t));
    const plan = planQuiet(base({ ...over, nowMs: t, spot: { atMs: spotAt, stopped: over.spot?.stopped }, state }));
    if (plan.silent) silent.push((t - spotAt) / MIN);
    if (plan.notify) notified.push((t - spotAt) / HOUR);
    state = plan.next;
  }
  return { silent, notified, state };
}

check('a phone sending spots is left alone', () => {
  const p = planQuiet(base({ nowMs: SPOT + QUIET_AFTER_MS - 1 }));
  assert.deepEqual(p, { silent: false, notify: null, next: null });
});

check('a still Android phone that answers the silent push with a spot is never notified (Doze)', () => {
  // Quiet at 45 min, silent push, and the phone sends a spot 2 minutes later; again every time.
  const answers = Array.from({ length: 40 }, (_, k) => SPOT + (47 + k * 60) * MIN);
  const r = run({}, SPOT + 40 * HOUR, answers);
  assert.deepEqual(r.notified, []);
  assert.ok(r.silent.length > 0);
});

check("Nova's timing: silent first, then 1 hour, 4 hours and once a day for 3 days, then nothing", () => {
  const r = run({}, SPOT + 6 * 24 * HOUR);
  assert.deepEqual(r.silent, [45]);
  assert.deepEqual(r.notified, [1, 4, 28, 52, 76]);
});

check('a new spot starts over', () => {
  const back = SPOT + 5 * HOUR;
  const r = run({}, back + 2 * HOUR, [back]);
  assert.deepEqual(r.notified, [1, 4, 1]);
  assert.deepEqual(r.silent, [45, 45]);
});

check('the silent push gets its wait before any notification', () => {
  const first = planQuiet(base({ nowMs: SPOT + 2 * HOUR }));
  assert.equal(first.silent, true);
  assert.equal(first.notify, null);
  const soon = planQuiet(base({ nowMs: SPOT + 2 * HOUR + SILENT_WAIT_MS - 1, state: first.next }));
  assert.equal(soon.notify, null);
  const later = planQuiet(base({ nowMs: SPOT + 2 * HOUR + SILENT_WAIT_MS, state: first.next }));
  assert.equal(later.notify, 'quiet');
});

check('an iPhone is never notified for quiet alone, since a still iPhone rightly sends nothing', () => {
  const r = run({ platforms: ['ios'] }, SPOT + 4 * 24 * HOUR);
  assert.deepEqual(r.notified, []);
  assert.deepEqual(r.silent, [], 'no silent push to an iPhone either');
});

check('an iPhone or Android phone that says tracking stopped (location off) is notified, with no silent push', () => {
  for (const platforms of [['ios'], ['android']] as const) {
    const r = run({ platforms, spot: { atMs: SPOT, stopped: 'location-off' } }, SPOT + 5 * HOUR);
    assert.deepEqual(r.silent, []);
    assert.deepEqual(r.notified, [1, 4]);
  }
});

check('nobody Hidden, on a break everywhere, in no circle, deleting their account, or with the setting off is notified', () => {
  assert.deepEqual(run({ sharing: false }, SPOT + 30 * HOUR).notified, []);
  assert.deepEqual(run({ alertsOn: false }, SPOT + 30 * HOUR).notified, []);
  assert.equal(isSharing([{ level: 'nothing' }], [], SPOT), false);
  assert.equal(isSharing([{ level: 'live', breakUntil: SPOT + HOUR }], [], SPOT), false);
  assert.equal(isSharing([{ level: 'live', breakUntil: SPOT + HOUR }, { level: 'places' }], [], SPOT), true);
  assert.equal(isSharing([null], [SPOT + HOUR], SPOT), true, 'a one-to-one share counts');
  assert.equal(isSharing([], [SPOT - 1], SPOT), false);
  assert.equal(isSharing([], [], SPOT), false, 'in no circle and no one-to-one share');
  assert.equal(isSharing([{ level: 'live' }], [SPOT + HOUR], SPOT, true), false, 'an account set to be deleted shares with nobody');
});

check('no phone that can get a push: nothing is sent', () => {
  const r = run({ platforms: [] }, SPOT + 30 * HOUR);
  assert.deepEqual(r.silent, []);
  assert.deepEqual(r.notified, []);
});

check('someone at Arrive & leave only hears what their circles miss, not that they see an old spot', () => {
  assert.equal(showsSpot([{ level: 'places' }], [], SPOT), false);
  assert.equal(showsSpot([{ level: 'places' }, { level: 'live', breakUntil: SPOT + HOUR }], [], SPOT), false);
  assert.equal(showsSpot([{ level: 'places' }, { level: 'live' }], [], SPOT), true);
  assert.equal(showsSpot([{ level: 'stream' }], [], SPOT), true);
  assert.equal(showsSpot([{ level: 'places' }], [SPOT + HOUR], SPOT), true, 'a one-to-one share shows a spot');
  assert.equal(quietPush('quiet').body, 'Your circles see an old spot. Tap to update it.');
  assert.equal(quietPush('stopped').body, 'Your circles see an old spot. Tap to turn location back on.');
  assert.equal(quietPush('quiet', false).body, 'Your circles may not hear when you arrive or leave. Tap to update it.');
  assert.equal(quietPush('stopped', false).body, 'Your circles may not hear when you arrive or leave. Tap to turn location back on.');
  assert.equal(quietPush('quiet', false).title, "Your location isn't updating");
  assert.equal(quietPush('stopped', false).title, "Waybi can't get your location");
});

check('the job waits until Android phones have been asked for the version that answers the silent push for a day', () => {
  assert.equal(QUIET_FROM_VERSION, '0.1.7');
  assert.equal(QUIET_WAIT_AFTER_ASK_MS, 24 * HOUR);
  const now = SPOT;
  const dayAgo = now - 24 * HOUR;
  for (const v of ['0.1.5', '0.1.6', '0.0.9', '', 'x', undefined, null, 17]) assert.equal(quietReady(v, dayAgo, now), false, String(v));
  for (const v of ['0.1.7', '0.1.10', '0.2.0', '1.0.0']) assert.equal(quietReady(v, dayAgo, now), true, v);
  // Asked for 0.1.7 less than a day ago, or with no time written (before the release run wrote one): still off.
  assert.equal(quietReady('0.1.7', now - 23 * HOUR, now), false);
  assert.equal(quietReady('0.1.7', undefined, now), false);
});

check("a phone's own version decides: an Android phone older than 0.1.7 gets no check and no quiet notification", () => {
  for (const v of [null, '', '0.1.6', '0.1.5', '0.0.12', 'x']) assert.equal(versionAtLeast(v), false, String(v));
  for (const v of ['0.1.7', '0.1.10', '0.2.0', '1.0.0']) assert.equal(versionAtLeast(v), true, v);
  // Only old Android phones: nothing is sent and nobody is notified, however long it stays quiet.
  const quiet = planQuiet(base({ nowMs: SPOT + 5 * HOUR, platforms: [], allPlatforms: ['android'] }));
  assert.equal(quiet.silent, false);
  assert.equal(quiet.notify, null);
  // A phone that said tracking stopped is proof whatever its version, so its owner is still told.
  const stopped = planQuiet(base({ nowMs: SPOT + 2 * HOUR, spot: { atMs: SPOT, stopped: 'location-off' }, platforms: [], allPlatforms: ['android'] }));
  assert.equal(stopped.notify, 'stopped');
});

console.log(`waybi quiet phone checks passed (${passed})`);
