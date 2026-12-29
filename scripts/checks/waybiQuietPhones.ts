import assert from 'node:assert/strict';

import {
  atNight,
  isSharing,
  planQuiet,
  QUIET_AFTER_MS,
  QUIET_FROM_VERSION,
  QUIET_TAG,
  RETRY_AFTER_MS,
  QUIET_WAIT_AFTER_ASK_MS,
  quietPush,
  quietReady,
  showsSpot,
  SILENT_WAIT_MS,
  type QuietFacts,
  type QuietState,
  versionAtLeast,
} from '../../functions/src/apps/waybi/quietPhones.ts';

// When a sharer's phone goes quiet (Dec 24): a silent push, again now and then (Dec 29), a notification only when no spot follows, on Nova's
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
  const priorities: string[] = [];
  const notified: number[] = [];
  for (let t = SPOT; t <= toMs; t += 15 * MIN) {
    spotAt = Math.max(spotAt, ...spots.filter((s) => s <= t));
    const announcedAt = typeof over.announcedAt === 'number' && over.announcedAt <= t ? over.announcedAt : null;
    const plan = planQuiet(base({ ...over, nowMs: t, spot: { atMs: spotAt, stopped: over.spot?.stopped, saverAtMs: over.spot?.saverAtMs }, announcedAt, state }));
    if (plan.silent) {
      silent.push((t - spotAt) / MIN);
      priorities.push(plan.priority ?? 'none');
    }
    if (plan.notify) notified.push((t - spotAt) / HOUR);
    state = plan.next;
  }
  return { silent, priorities, notified, state };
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
  assert.deepEqual(r.silent, [45, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080, 1140, 1200, 1260, 1320, 1380, 1440]);
  assert.deepEqual(r.notified, [1, 4, 28, 52, 76]);
});

check('retries: the silent push again every hour from 2 to 24 hours, high priority first and normal after', () => {
  assert.deepEqual(RETRY_AFTER_MS, Array.from({ length: 23 }, (_, i) => (i + 2) * HOUR));
  const r = run({}, SPOT + 3 * 24 * HOUR);
  assert.deepEqual(r.silent, [45, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080, 1140, 1200, 1260, 1320, 1380, 1440]);
  assert.deepEqual(r.priorities, ['high', ...Array(23).fill('normal')]);
});

check('retries stop once a spot comes: a phone that answers the 3-hour retry gets nothing more', () => {
  const back = SPOT + 3 * HOUR + 2 * MIN;
  const r = run({}, back + 30 * MIN, [back]);
  assert.deepEqual(r.silent, [45, 120, 180]);
  assert.equal(r.state, null, 'a fresh spot clears what was kept');
});

check('retries only go to Android phones, and never to someone Hidden or on a break everywhere', () => {
  assert.deepEqual(run({ platforms: ['ios'] }, SPOT + 2 * 24 * HOUR).silent, []);
  assert.deepEqual(run({ sharing: false }, SPOT + 2 * 24 * HOUR).silent, []);
  // isSharing is what makes `sharing` false for Hidden everywhere or a break everywhere (checked below).
  assert.equal(isSharing([{ level: 'nothing' }, { level: 'live', breakUntil: SPOT + 30 * HOUR }], [], SPOT + HOUR), false);
});

check('retries go whatever the notification setting says: they fix tracking, they show nothing', () => {
  const r = run({ alertsOn: false }, SPOT + 2 * 24 * HOUR);
  assert.deepEqual(r.silent, [45, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080, 1140, 1200, 1260, 1320, 1380, 1440]);
  assert.deepEqual(r.notified, []);
});

check('a first check that comes late sends one push, not every retry already past', () => {
  const first = planQuiet(base({ nowMs: SPOT + 7 * HOUR }));
  assert.equal(first.silent, true);
  assert.equal(first.priority, 'high');
  assert.equal(first.next?.retries, 6, '2 to 7 hours count as done');
  const next = planQuiet(base({ nowMs: SPOT + 7 * HOUR + SILENT_WAIT_MS, state: first.next }));
  assert.equal(next.silent, false, 'the next retry is at 8 hours');
  // A state kept before retries existed (no count) picks up from when its first push went.
  const old = planQuiet(base({ nowMs: SPOT + 3 * HOUR, state: { spotAt: SPOT, silentAt: SPOT + 45 * MIN, notified: 1 } }));
  assert.equal(old.silent, true);
  assert.equal(old.priority, 'normal');
});

check("the phone's own power-saving notification stands for the server's next quiet one, not for later ones", () => {
  // Power saving on 10 minutes after the last spot: the phone notified its person itself.
  const r = run({ announcedAt: SPOT + 10 * MIN }, SPOT + 6 * 24 * HOUR);
  assert.deepEqual(r.notified, [4, 28, 52, 76], 'the 1-hour one is skipped; the rest go, in case Android took the phone\'s away');
  assert.deepEqual(r.silent, [45, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080, 1140, 1200, 1260, 1320, 1380, 1440], 'retries still go');
  // Announced after the 1-hour notification: the 4-hour one is the one skipped.
  assert.deepEqual(run({ announcedAt: SPOT + 2 * HOUR }, SPOT + 30 * HOUR).notified, [1, 28]);
  // An announcement from before this spot is about an earlier spell, and skips nothing.
  assert.deepEqual(run({ announcedAt: SPOT - MIN }, SPOT + 5 * HOUR).notified, [1, 4]);
  // A phone that said tracking stopped (a permission off) is told so whatever it announced.
  assert.deepEqual(run({ announcedAt: SPOT + 10 * MIN, spot: { atMs: SPOT, stopped: 'location-off' } }, SPOT + 5 * HOUR).notified, [1, 4]);
});

check('power saving last on: the reminder waits for 8 AM where the person is, then goes once', () => {
  // SPOT is 3 AM in New York. Without the hold: 1 hour (4 AM) and 4 hours (7 AM).
  const night = run({ zone: 'America/New_York', spot: { atMs: SPOT, saverAtMs: SPOT } }, SPOT + 30 * HOUR);
  assert.deepEqual(night.notified, [5, 29], 'held to 8 AM (5 hours), once; the next day\'s, due at 7 AM (28 hours), waits for 8 AM too');
  assert.deepEqual(run({ zone: 'America/New_York', spot: { atMs: SPOT, saverAtMs: SPOT } }, SPOT + 30 * HOUR).silent.length > 0, true, 'silent pushes never wait');
  // No power saving, or no zone known: as before.
  assert.deepEqual(run({ zone: 'America/New_York' }, SPOT + 5 * HOUR).notified, [1, 4]);
  assert.deepEqual(run({ spot: { atMs: SPOT, saverAtMs: SPOT } }, SPOT + 5 * HOUR).notified, [1, 4]);
  // Location turned off is told at any hour.
  assert.deepEqual(run({ zone: 'America/New_York', spot: { atMs: SPOT, stopped: 'location-off', saverAtMs: SPOT } }, SPOT + 5 * HOUR).notified, [1, 4]);
  assert.equal(atNight(SPOT, 'America/New_York'), true);
  assert.equal(atNight(SPOT + 5 * HOUR, 'America/New_York'), false);
  assert.equal(atNight(SPOT, 'Not/AZone'), false);
});

check('a new spot starts over', () => {
  const back = SPOT + 5 * HOUR;
  const r = run({}, back + 2 * HOUR, [back]);
  assert.deepEqual(r.notified, [1, 4, 1]);
  assert.deepEqual(r.silent, [45, 120, 180, 240, 45, 120]);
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
  // One tag, shared with the phone's own power-saving notification, so a later one replaces an earlier one.
  assert.equal(QUIET_TAG, 'waybi-quiet');
  assert.equal(quietPush('quiet').tag, QUIET_TAG);
  assert.equal(quietPush('stopped').tag, QUIET_TAG);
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
