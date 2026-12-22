// What a viewer sees of someone sharing Live, on a fixed clock (src/live/liveDot.ts, #1677): "Live" under 15 seconds
// while moving and under 90 seconds while still, then the spot's age; slowed and paused never read as Live; a newer
// spot from On the map's record wins over a Live record that stopped; the dot glides only on short moves. The app has
// no test runner, so this runs the pure functions with Node's type stripping. Run: npm run -s live-dot:check
import assert from 'node:assert/strict';

import { memberShows } from '../src/data/breakTimes.ts';
import { formatAge, readFreshness } from '../src/data/freshness.ts';
import { slowedExplainer, viewerPausedLine } from '../src/live/liveCopy.ts';
import {
  glideAt,
  LIVE_MOVING_MS,
  LIVE_STILL_MS,
  liveDetail,
  readLiveDot,
  readLiveRecord,
  readsFor,
  shouldGlide,
} from '../src/live/liveDot.ts';

// Ages are counted in milliseconds, so a clock change mustn't move them; this zone changes its clocks.
process.env.TZ = 'America/New_York';

const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);
// 2:00 AM on Mar 14, 2027 in New York, when the clocks jump to 3:00 AM.
const SPRING_FORWARD = new Date(2027, 2, 14, 3, 0, 0).getTime();
const SEC = 1000;
const MIN = 60 * SEC;
const spot = (atMs, extra = {}) => ({ lat: 40.6782, lon: -73.9442, accuracyM: 8, atMs, updatedAt: atMs, ...extra });
const record = (atMs, extra = {}) => readLiveRecord({ ...spot(atMs), ...extra });
const dotAt = (live, now = NOW, latest = null) => readLiveDot({ live, latest }, now);
let passed = 0;

const member = (level, extra = {}) => ({ level, breakUntil: null, goLive: null, ...extra });
const reads = (m) => readsFor(memberShows(m, NOW));

const cases = [
  [
    'someone sharing Live is read from both records, so they are on the map (#1677)',
    () => assert.deepEqual(reads(member('stream')), { spot: true, live: true }),
  ],
  ['On the map reads only the latest spot', () => assert.deepEqual(reads(member('live')), { spot: true, live: false })],
  [
    'a Go Live from Arrive & leave reads only the Live record, which the rules allow',
    () => assert.deepEqual(reads(member('places', { goLive: { until: NOW + MIN } })), { spot: false, live: true }),
  ],
  [
    'a break hides a Live sharer: neither record is read',
    () => assert.deepEqual(reads(member('stream', { breakUntil: NOW + MIN })), { spot: false, live: false }),
  ],
  [
    'Nothing hides them, even with a Go Live running',
    () => assert.deepEqual(reads(member('nothing', { goLive: { until: NOW + MIN } })), { spot: false, live: false }),
  ],
  ['Arrive & leave reads no spot', () => assert.deepEqual(reads(member('places')), { spot: false, live: false })],
  [
    'a moving Live record from this second is Live',
    () => {
      const dot = dotAt(record(NOW, { moving: true }));
      assert.equal(dot.isLive, true);
      assert.equal(dot.liveUntilMs, NOW + LIVE_MOVING_MS);
    },
  ],
  [
    'moving: 14 seconds old is Live, 15 seconds old is not',
    () => {
      assert.equal(dotAt(record(NOW - 14 * SEC, { moving: true })).isLive, true);
      assert.equal(dotAt(record(NOW - 15 * SEC, { moving: true })).isLive, false);
    },
  ],
  [
    'still: 89 seconds old is Live, 90 seconds old is not',
    () => {
      assert.equal(dotAt(record(NOW - 89 * SEC, { moving: false })).isLive, true);
      assert.equal(dotAt(record(NOW - 90 * SEC, { moving: false })).isLive, false);
      assert.equal(dotAt(record(NOW, { moving: false })).liveUntilMs, NOW + LIVE_STILL_MS);
    },
  ],
  [
    'not knowing whether they move takes the shorter window',
    () => {
      assert.equal(dotAt(record(NOW - 20 * SEC)).isLive, false);
      assert.equal(dotAt(record(NOW - 10 * SEC)).liveUntilMs, NOW - 10 * SEC + LIVE_MOVING_MS);
    },
  ],
  [
    'past the window it shows the age as other spots do',
    () => {
      const dot = dotAt(record(NOW - 2 * MIN, { moving: true }));
      assert.equal(dot.isLive, false);
      assert.equal(dot.liveUntilMs, null);
      assert.equal(formatAge(dot.spot.atMs, NOW), '2 min ago');
      assert.equal(readFreshness(dot.spot.atMs, NOW, { isLiveLevel: false }), 'recent');
    },
  ],
  [
    'a phone clock ahead counts from when the record reached the server',
    () => {
      const ahead = readLiveRecord({ ...spot(NOW + 5 * MIN), updatedAt: NOW - 20 * SEC, moving: true });
      assert.equal(dotAt(ahead).isLive, false);
    },
  ],
  [
    'slowed for battery is never Live, and says so with the slowed words',
    () => {
      const dot = dotAt(record(NOW, { moving: true, paused: 'battery' }));
      assert.equal(dot.isLive, false);
      assert.equal(dot.slowed, true);
      assert.equal(liveDetail(dot, viewerPausedLine), 'Live slowed: their battery is low');
    },
  ],
  [
    'slowed for Battery Saver or Low Power Mode says their phone is saving battery',
    () => {
      const dot = dotAt(record(NOW, { paused: 'saver' }));
      assert.equal(dot.slowed, true);
      assert.equal(liveDetail(dot, viewerPausedLine), 'Live slowed: their phone is saving battery');
    },
  ],
  [
    'closed and location off read paused, not slowed',
    () => {
      const closed = dotAt(record(NOW, { paused: 'closed' }));
      const off = dotAt(record(NOW, { paused: 'locationOff' }));
      assert.equal(closed.slowed, false);
      assert.equal(off.slowed, false);
      assert.equal(liveDetail(closed, viewerPausedLine), 'Live paused: Waybi was closed');
      assert.equal(liveDetail(off, viewerPausedLine), 'Live paused: their location is off');
    },
  ],
  [
    'the explainer for viewers says what slowed means without naming a setting',
    () => {
      const words = slowedExplainer('them', 'android');
      assert.match(words, /every few minutes instead of every few seconds/);
      assert.doesNotMatch(words, /level|Battery Saver|Low Power Mode/);
      assert.equal(words, slowedExplainer('them', 'ios'));
    },
  ],
  [
    'a pause with no spot yet still reads, and draws nothing',
    () => {
      const paused = readLiveRecord({ paused: 'locationOff', updatedAt: NOW });
      assert.equal(paused.spot, null);
      assert.equal(dotAt(paused).spot, null);
      assert.equal(dotAt(paused).isLive, false);
    },
  ],
  [
    'nothing readable is no record',
    () => {
      assert.equal(readLiveRecord(null), null);
      assert.equal(readLiveRecord({ updatedAt: NOW }), null);
      assert.equal(readLiveRecord({ paused: 'asleep', updatedAt: NOW }), null);
    },
  ],
  [
    'a newer spot from On the map wins over a Live record that stopped coming, and is not Live',
    () => {
      const dot = dotAt(record(NOW - 10 * MIN, { moving: true }), NOW, spot(NOW - 2 * MIN));
      assert.equal(dot.spot.atMs, NOW - 2 * MIN);
      assert.equal(dot.isLive, false);
    },
  ],
  [
    'a pause in a Live record older than the latest spot is out of date and says nothing',
    () => {
      const old = record(NOW - 3 * 60 * MIN, { paused: 'battery', moving: false });
      const dot = dotAt(old, NOW, spot(NOW - 2 * MIN));
      assert.equal(dot.pause, null);
      assert.equal(dot.slowed, false);
      assert.equal(liveDetail(dot, viewerPausedLine), null);
      const pausedOnly = readLiveRecord({ paused: 'closed', updatedAt: NOW - 60 * MIN });
      assert.equal(dotAt(pausedOnly, NOW, spot(NOW - 2 * MIN)).pause, null);
      assert.equal(dotAt(pausedOnly, NOW, spot(NOW - 90 * MIN)).pause, 'closed');
    },
  ],
  [
    'a fresh Live record wins over an older latest spot',
    () => {
      const dot = dotAt(record(NOW - 3 * SEC, { moving: true }), NOW, spot(NOW - 4 * MIN));
      assert.equal(dot.spot.atMs, NOW - 3 * SEC);
      assert.equal(dot.isLive, true);
    },
  ],
  [
    'with no Live record yet, the latest spot is drawn with its age',
    () => {
      const dot = dotAt(null, NOW, spot(NOW - 30 * SEC));
      assert.equal(dot.spot.atMs, NOW - 30 * SEC);
      assert.equal(dot.isLive, false);
      assert.equal(liveDetail(dot, viewerPausedLine), null);
    },
  ],
  [
    'the line under the name says what they are doing while Live',
    () => {
      assert.equal(liveDetail(dotAt(record(NOW, { moving: true })), viewerPausedLine), 'On the move');
      assert.equal(liveDetail(dotAt(record(NOW, { moving: false })), viewerPausedLine), 'Staying put');
      assert.equal(liveDetail(dotAt(record(NOW)), viewerPausedLine), 'You see them move as it happens');
      assert.equal(liveDetail(dotAt(record(NOW - MIN, { moving: true })), viewerPausedLine), null);
    },
  ],
  [
    'no line uses a bare unit or the word level',
    () => {
      const lines = [
        ...['battery', 'saver', 'closed', 'locationOff'].map(viewerPausedLine),
        'On the move',
        'Staying put',
        slowedExplainer('them', 'ios'),
      ];
      lines.forEach((line) => assert.doesNotMatch(line, /\b\d+\s?(m|s)\b|\blevel\b/i, line));
    },
  ],
  [
    'the windows hold across the spring clock change',
    () => {
      const before = SPRING_FORWARD - 10 * SEC;
      assert.equal(dotAt(record(before, { moving: true }), SPRING_FORWARD).isLive, true);
      assert.equal(dotAt(record(before - 80 * SEC, { moving: false }), SPRING_FORWARD).isLive, false);
      assert.equal(formatAge(before - 2 * MIN, SPRING_FORWARD), '2 min ago');
    },
  ],
  [
    'the dot glides on a short move and jumps on a long one',
    () => {
      assert.equal(shouldGlide([-73.9442, 40.6782], [-73.9432, 40.6785]), true);
      assert.equal(shouldGlide([-73.9442, 40.6782], [-73.9442, 40.6782]), false);
      assert.equal(shouldGlide([-98.5, 39.5], [-73.9442, 40.6782]), false);
    },
  ],
  [
    'a glide starts where the dot was and ends on the new spot',
    () => {
      assert.deepEqual(glideAt([0, 0], [1, 2], 0), [0, 0]);
      assert.deepEqual(glideAt([0, 0], [1, 2], 1), [1, 2]);
      assert.deepEqual(glideAt([0, 0], [1, 2], 3), [1, 2]);
      const half = glideAt([0, 0], [1, 2], 0.5);
      assert.ok(half[0] > 0.5 && half[0] < 1, 'eases out');
    },
  ],
];

for (const [name, run] of cases) {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
}
console.log(`\n${passed} Live dot checks passed.`);
