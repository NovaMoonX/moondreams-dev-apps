// Live kept going with Waybi closed (functions/src/apps/waybi/liveWanted.ts): the mirror of a person's own member
// record, and when it wants Live. Owner, Dec 23: Live stopped about 10 min after Android paused the app. The Android
// service works it out the same way (LiveCheck.kt), so the cases here are the ones its code mirrors.
// Run: npm run check:waybi-live-wanted
import assert from 'node:assert/strict';

import {
  LIVE_WANTED_ROUNDS,
  liveWantedEntry,
  liveWantedNow,
  type LiveWantedEntry,
  syncLiveWanted,
} from '../../functions/src/apps/waybi/liveWanted.js';

// A store over a plain object, with a hook that runs before each read, so a test can change the record mid-run.
function memoryStore(data: Record<string, unknown>, beforeRead: (path: string, n: number) => void = () => {}) {
  let reads = 0;
  return {
    data,
    read: async (path: string) => {
      beforeRead(path, ++reads);
      return data[path] ?? null;
    },
    write: async (path: string, value: unknown) => {
      if (value === null) delete data[path];
      else data[path] = value;
    },
  };
}
const quiet = { warn: () => {} };
const MEMBER = 'waybi/circles/fam/members/me';
const MIRROR = 'waybi/liveWanted/me/fam';
const record = (level: LiveWantedEntry['level'], breakUntil: number | null = null) => ({
  joinedAt: 1,
  level,
  ...(breakUntil === null ? {} : { breakUntil }),
});

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;
const e = (level: LiveWantedEntry['level'], extra: Partial<LiveWantedEntry> = {}): LiveWantedEntry => ({
  level,
  breakUntil: null,
  goLiveUntil: null,
  ...extra,
});

const cases: [string, () => void | Promise<void>][] = [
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
  ['out of order: the run for Live finishing after the run for Hidden still leaves Hidden', async () => {
    // Live, then Hidden seconds later: both runs start; the Live run is slow and ends last. The record says Hidden.
    const store = memoryStore({ [MEMBER]: record('nothing') });
    await syncLiveWanted(store, 'fam', 'me', quiet); // the Hidden run
    await syncLiveWanted(store, 'fam', 'me', quiet); // the Live run, late
    assert.deepEqual(store.data[MIRROR], e('nothing'));
  }],
  ['a run that read Live just before Hidden landed goes round again and writes Hidden', async () => {
    const store = memoryStore({ [MEMBER]: record('stream') }, (path, n) => {
      // Hidden lands between this run's first read and its check after writing.
      if (path === MEMBER && n === 2) store.data[MEMBER] = record('nothing');
    });
    assert.equal(await syncLiveWanted(store, 'fam', 'me', quiet), true);
    assert.deepEqual(store.data[MIRROR], e('nothing'));
  }],
  ['a break that lands mid-run is kept, and leaving the circle removes the mirror', async () => {
    const store = memoryStore({ [MEMBER]: record('stream') }, (path, n) => {
      if (path === MEMBER && n === 2) store.data[MEMBER] = record('stream', NOW + HOUR);
    });
    await syncLiveWanted(store, 'fam', 'me', quiet);
    assert.deepEqual(store.data[MIRROR], e('stream', { breakUntil: NOW + HOUR }));
    delete store.data[MEMBER];
    await syncLiveWanted(store, 'fam', 'me', quiet);
    assert.equal(MIRROR in store.data, false);
  }],
  ['two runs can never keep rewriting each other: it stops after a few rounds and says so', async () => {
    let flip = false;
    const store = memoryStore({ [MEMBER]: record('stream') }, (path) => {
      if (path !== MEMBER) return;
      flip = !flip;
      store.data[MEMBER] = record(flip ? 'stream' : 'nothing');
    });
    const warned: string[] = [];
    const settled = await syncLiveWanted(store, 'fam', 'me', { warn: (event) => warned.push(event) });
    assert.equal(settled, false);
    assert.deepEqual(warned, ['waybi.liveWanted.unsettled']);
    assert.ok(LIVE_WANTED_ROUNDS <= 10);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}\n${(error as Error).message}`);
  }
}
if (failed > 0) process.exit(1);
console.log(`waybi live-wanted checks passed (${cases.length})`);
