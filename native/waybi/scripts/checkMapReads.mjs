// A refused read is tried again before anyone is told (src/data/patientWatch.ts): a grant the server hasn't written
// yet, as at the end of a break, must not end the read for good or show an error. Runs on a fake clock with Node's
// type stripping. Run: npm run -s map-reads:check
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { RETRY_WAITS_MS, watchPatiently } from '../src/data/patientWatch.ts';
import { markWaiting, notCurrentYet } from '../src/map/waitingSpots.ts';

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
  // Owner, Dec 29: a refused spot reads as Hidden after the first refusal, not after three tries over about 22 seconds.
  ['the first refusal is heard at once, and the tries go on quietly', () => {
    const h = harness(['refuse', 'refuse', { at: 2 }]);
    const heard = [];
    watchPatiently(h.watch, (v) => h.log.values.push(v), (e) => h.log.gaveUp.push(e), RETRY_WAITS_MS, h.timers, (e) => heard.push(e));
    assert.equal(heard.length, 1, 'the first refusal is not heard before any wait');
    assert.equal(h.log.waits.length, 0);
    h.runAll();
    assert.equal(heard.length, 2);
    assert.deepEqual(h.log.values, [{ at: 2 }], 'a try let in after the refusal shows them again');
    assert.equal(h.log.gaveUp.length, 0);
  }],
  ['a refusal to the end is heard at each try, then given up once', () => {
    const h = harness([]);
    const heard = [];
    watchPatiently(h.watch, () => {}, (e) => h.log.gaveUp.push(e), RETRY_WAITS_MS, h.timers, (e) => heard.push(e));
    h.runAll();
    assert.equal(heard.length, RETRY_WAITS_MS.length);
    assert.equal(h.log.gaveUp.length, 1);
  }],
  ['the map\'s spot and Live reads show Hidden on the first refusal', () => {
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    const live = readFileSync(new URL('../src/map/useLiveRecords.ts', import.meta.url), 'utf8');
    for (const [name, text, read] of [['map.tsx', map, 'watchLiveSpot'], ['useLiveRecords.ts', live, 'watchLiveRecord']]) {
      const at = text.indexOf(`(onValue, onError) => ${read}(`);
      assert.ok(at > 0, `${name}: ${read} is not read through watchPatiently`);
      const call = text.slice(at, at + 900);
      assert.match(call, /RETRY_WAITS_MS,\s*undefined,\s*refuse,?\s*\)/, `${name}: the first refusal of ${read} waits for the tries`);
    }
  }],
  // Owner, Dec 29: coming back to Waybi or the map, a kept spot is greyed until its first read answers.
  ['a kept spot waits for its read when the map comes back', () => {
    const all = { a: { spot: { at: 1 }, failed: false }, b: { spot: null, failed: false, refused: true }, c: { spot: null, failed: true } };
    const marked = markWaiting(all, ['a', 'b', 'c', 'gone']);
    assert.equal(marked.a.waiting, true);
    assert.equal(marked.b.waiting, undefined, 'a refused read has nothing to grey');
    assert.equal(marked.c.waiting, undefined, 'a failed read has nothing to grey');
    assert.equal('gone' in marked, false);
    assert.equal(markWaiting(marked, ['a']), marked, 'marking twice changes nothing');
    assert.equal(markWaiting(all, ['zzz']), all);
  }],
  ['a waiting spot never shows as current', () => {
    assert.equal(notCurrentYet('live', true), 'gettingOld');
    assert.equal(notCurrentYet('recent', true), 'gettingOld');
    for (const f of ['gettingOld', 'lastKnown', 'break', 'none']) assert.equal(notCurrentYet(f, true), f);
    for (const f of ['live', 'recent', 'gettingOld', 'lastKnown', 'break', 'none']) assert.equal(notCurrentYet(f, false), f);
  }],
  ['the map greys kept spots on pins and in the list', () => {
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    const live = readFileSync(new URL('../src/map/useLiveRecords.ts', import.meta.url), 'utf8');
    assert.match(map, /if \(away\.current\) setReads\(\(all\) => markWaiting\(all, ids\)\)/, 'map.tsx: spots kept are not marked waiting when the map comes back');
    assert.match(live, /if \(away\.current\) setReads\(\(all\) => markWaiting\(all, ids\)\)/, 'useLiveRecords.ts: Live records kept are not marked waiting');
    // One freshness feeds the pin, the row and the where line, so greying it there covers all three.
    assert.match(map, /const freshness = notCurrentYet\(/, 'map.tsx: a person\'s freshness is not greyed while waiting');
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
    // Reads that handle a refusal themselves, on purpose; each says how.
    const ownRefusal = {
      'data/sharing.ts': 'the helpers the patient reads call',
      'circles/RemovedFromCircle.tsx': 'a refusal is the sign they were taken out; the name known before is kept',
      'circles/useCircleSees.ts': 'one circle page, reopened from the circle list, which a removal drops',
      'data/alerts.ts': 'counts a refused circle as left and shows nothing for it',
      'sharing/useSharing.ts': 'waits LEFT_GRACE_MS before a refusal of a circle still listed shows',
    };
    const bare = files.flatMap((file) =>
      Object.keys(ownRefusal).some((own) => file.endsWith(own))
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
