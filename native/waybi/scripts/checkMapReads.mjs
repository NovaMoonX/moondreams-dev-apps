// A refused read is tried again before anyone is told (src/data/patientWatch.ts): a grant the server hasn't written
// yet, as at the end of a break, must not end the read for good or show an error. Runs on a fake clock with Node's
// type stripping. Run: npm run -s map-reads:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { RETRY_WAITS_MS, watchPatiently } from '../src/data/patientWatch.ts';

/** A clock that runs only when told, and a watch whose answers the case scripts. */
function harness(answers) {
  const pending = [];
  const timers = {
    setTimeout: (run, ms) => {
      const timer = { run, ms, cleared: false };
      pending.push(timer);
      return timer;
    },
    clearTimeout: (timer) => {
      timer.cleared = true;
    },
  };
  const log = { starts: 0, values: [], gaveUp: [], waits: [] };
  const watch = (onValue, onError) => {
    const answer = answers[log.starts] ?? 'refuse';
    log.starts += 1;
    if (answer === 'refuse') onError(new Error('permission_denied'));
    else onValue(answer);
    return () => {};
  };
  const runNext = () => {
    const timer = pending.shift();
    if (timer && !timer.cleared) {
      log.waits.push(timer.ms);
      timer.run();
    }
    return timer !== undefined;
  };
  const runAll = () => {
    while (runNext());
  };
  return { timers, log, watch, runAll, runNext };
}

const cases = [
  ['a grant written during the waits is read, and nobody sees an error', () => {
    const h = harness(['refuse', 'refuse', { at: 1 }]);
    watchPatiently(h.watch, (v) => h.log.values.push(v), (e) => h.log.gaveUp.push(e), RETRY_WAITS_MS, h.timers);
    h.runAll();
    assert.deepEqual(h.log.values, [{ at: 1 }]);
    assert.equal(h.log.gaveUp.length, 0);
    assert.deepEqual(h.log.waits, [2_000, 5_000]);
  }],
  ['a read still refused after every wait is reported once', () => {
    const h = harness([]);
    watchPatiently(h.watch, () => {}, (e) => h.log.gaveUp.push(e), RETRY_WAITS_MS, h.timers);
    h.runAll();
    assert.equal(h.log.starts, RETRY_WAITS_MS.length + 1);
    assert.deepEqual(h.log.waits, [...RETRY_WAITS_MS]);
    assert.equal(h.log.gaveUp.length, 1);
  }],
  ['stopping during a wait starts nothing again', () => {
    const h = harness([]);
    const stop = watchPatiently(h.watch, () => {}, (e) => h.log.gaveUp.push(e), RETRY_WAITS_MS, h.timers);
    stop();
    h.runAll();
    assert.equal(h.log.starts, 1);
    assert.equal(h.log.gaveUp.length, 0);
  }],
  ['the map reads every circle, its people and their spots patiently', () => {
    // Taken out of a circle while the map is up: its reads are refused a moment before the list of circles drops
    // it, so a direct read showed "Couldn't load one of your circles" with nothing wrong (the map check's clean-up).
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    for (const read of ['watchCircleMeta', 'watchCircleMembers', 'watchLiveSpot']) {
      const direct = map.split('\n').filter((line) => line.includes(`${read}(`) && !line.includes('onValue, onError'));
      assert.deepEqual(direct, [], `${read} is read without watchPatiently`);
    }
  }],
  ['the map reads the shown circle\'s places patiently', () => {
    // Left or taken out of a circle with the map up (or deleting the account): its places were refused before the
    // circle list dropped it, and a direct read showed "Couldn't load this circle's places" with nothing wrong.
    const where = readFileSync(new URL('../src/map/useWhereNames.ts', import.meta.url), 'utf8');
    const direct = where.split('\n').filter((line) => line.includes('watchCirclePlaces(') && !line.includes('onValue, onError'));
    assert.deepEqual(direct, [], 'watchCirclePlaces is read without watchPatiently in useWhereNames.ts');
    // A refusal that outlasts the waits, in a circle that's still theirs, must still show the banner (the case above
    // shows watchPatiently hands it on once the waits run out).
    const read = where.slice(where.indexOf('watchPatiently<CirclePlace[]>('), where.indexOf('watchPatiently<CirclePlace[]>(') + 400);
    assert.ok(read.includes(`showError("Couldn't load this circle's places."`), 'a lasting refusal of circle places no longer shows the banner');
  }],
  ['the waits are 2, 5 and 15 seconds', () => assert.deepEqual([...RETRY_WAITS_MS], [2_000, 5_000, 15_000])],
  ['Places reads every circle, its people and its places patiently', () => {
    // It runs under the map too. Someone taken out of a circle saw "Couldn't load who's in one of your circles" beside
    // the sheet that says they're no longer in it (#1950's phone run).
    const places = readFileSync(new URL('../src/places/usePlaces.ts', import.meta.url), 'utf8');
    for (const read of ['watchCircleMeta', 'watchCircleMembers', 'watchCirclePlaces']) {
      const direct = places.split('\n').filter((line) => line.includes(`${read}(`) && !line.includes('onValue, onError'));
      assert.deepEqual(direct, [], `${read} is read without watchPatiently in usePlaces.ts`);
      assert.ok(places.includes(`${read}(cid`), `${read} is no longer read in usePlaces.ts`);
    }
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
  console.error(`Map reads are wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Map reads OK: ${cases.length} cases on a fake clock.`);
