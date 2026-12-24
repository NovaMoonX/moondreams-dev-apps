// Live kept going with Waybi closed (functions/src/apps/waybi/liveWanted.ts): the mirror of a person's own member
// record, and when it wants Live. Owner, Dec 23: Live stopped about 10 min after Android paused the app. The Android
// service works it out the same way (LiveCheck.kt), so the cases here are the ones its code mirrors.
// Run: npm run check:waybi-live-wanted
import assert from 'node:assert/strict';

import { liveWantedEntry, liveWantedNow, type LiveWantedEntry } from '../../functions/src/apps/waybi/liveWanted.js';

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;
const e = (level: LiveWantedEntry['level'], extra: Partial<LiveWantedEntry> = {}): LiveWantedEntry => ({
  level,
  breakUntil: null,
  goLiveUntil: null,
  ...extra,
});

const cases: [string, () => void][] = [
  ['a circle on Live wants Live, with nothing timed', () => {
    assert.deepEqual(liveWantedNow([e('stream')], NOW), { wanted: true, changesAtMs: null });
  }],
  ['On the map, Arrive & leave and Watch only don’t', () => {
    for (const level of ['live', 'places', 'nothing'] as const) assert.equal(liveWantedNow([e(level)], NOW).wanted, false);
    assert.equal(liveWantedNow([], NOW).wanted, false);
  }],
  ['a break stops it, and says when it ends', () => {
    assert.deepEqual(liveWantedNow([e('stream', { breakUntil: NOW + HOUR })], NOW), {
      wanted: false,
      changesAtMs: NOW + HOUR,
    });
    assert.equal(liveWantedNow([e('stream', { breakUntil: NOW - 1 })], NOW).wanted, true);
  }],
  ['a Go Live wants Live until it ends, except on Watch only', () => {
    assert.deepEqual(liveWantedNow([e('live', { goLiveUntil: NOW + HOUR })], NOW), {
      wanted: true,
      changesAtMs: NOW + HOUR,
    });
    assert.equal(liveWantedNow([e('nothing', { goLiveUntil: NOW + HOUR })], NOW).wanted, false);
    assert.equal(liveWantedNow([e('live', { goLiveUntil: NOW - 1 })], NOW).wanted, false);
  }],
  ['one circle on Live is enough, beside one on a break', () => {
    const r = liveWantedNow([e('stream', { breakUntil: NOW + HOUR }), e('stream')], NOW);
    assert.equal(r.wanted, true);
  }],
  ['the mirror keeps level, break and Go Live, and a missing member removes it', () => {
    assert.deepEqual(liveWantedEntry({ joinedAt: 1, level: 'stream', breakUntil: null, goLiveUntil: 5 }), {
      level: 'stream',
      breakUntil: null,
      goLiveUntil: 5,
    });
    assert.equal(liveWantedEntry(null), null);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}\n${(error as Error).message}`);
  }
}
if (failed > 0) process.exit(1);
console.log(`waybi live-wanted checks passed (${cases.length})`);
