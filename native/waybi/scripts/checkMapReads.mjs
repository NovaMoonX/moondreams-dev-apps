// A refused read is tried again before anyone is told (src/data/patientWatch.ts): a grant the server hasn't written
// yet, as at the end of a break, must not end the read for good or show an error. Runs on a fake clock with Node's
// type stripping. Run: npm run -s map-reads:check
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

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
  ['the waits are 2, 5 and 15 seconds', () => assert.deepEqual([...RETRY_WAITS_MS], [2_000, 5_000, 15_000])],
  ['taken out of a circle and put back: the read comes back without a restart', () => {
    const h = harness(['refuse', { name: 'Map check' }]);
    watchPatiently(h.watch, (v) => h.log.values.push(v), (e) => h.log.gaveUp.push(e), RETRY_WAITS_MS, h.timers);
    h.runAll();
    assert.deepEqual(h.log.values, [{ name: 'Map check' }]);
    assert.equal(h.log.gaveUp.length, 0);
  }],
  // CI on #1779: the map's circle listener died on the refusal when the person was taken out of a circle, and being
  // put back never brought it back. Every circle name or members read in the app goes through watchPatiently.
  ['every circle name and members read is patient', () => {
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name)) files.push(path);
      }
    };
    walk(new URL('../src', import.meta.url).pathname);
    const bare = files.flatMap((file) =>
      file.endsWith('data/sharing.ts')
        ? []
        : readFileSync(file, 'utf8')
            .split('\n')
            .map((line, i) => [line, i + 1])
            .filter(([line]) => /\bwatchCircle(Meta|Members)\(/.test(line) && !/=>\s*watchCircle(Meta|Members)\(cid, onValue, onError\)/.test(line))
            .map(([, n]) => `${file.split('/src/')[1]}:${n}`),
    );
    assert.deepEqual(bare, [], `read straight, not through watchPatiently: ${bare.join(', ')}`);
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
