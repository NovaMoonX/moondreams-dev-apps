// Ask to check in as the app reads it (src/data/checkIns.ts, #1711). The app has no test runner, so this runs the
// pure functions with Node's type stripping. Run: npm run -s checkins:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ASK_GAP_MS, ASK_HISTORY_MS, askState, checkInPathOf, readAskReply, readCheckIn, recentAsks } from '../src/data/checkIns.ts';

const NOW = Date.UTC(2026, 11, 22, 19, 10);
const HOUR = 3_600_000;
let passed = 0;
let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n${error.message}`);
  }
};

check('the record reads its ask times oldest first, and an answer the asked person tapped', () => {
  const value = {
    askedAt: NOW,
    answer: 'ok',
    answeredAt: NOW + 60_000,
    asks: { [String(NOW)]: true, [String(NOW - 3 * HOUR)]: true },
  };
  assert.deepEqual(readCheckIn(value), {
    askedAt: NOW,
    answer: 'ok',
    answeredAt: NOW + 60_000,
    asks: [NOW - 3 * HOUR, NOW],
  });
});

check('a record from before ask times were kept counts its one ask', () => {
  assert.deepEqual(readCheckIn({ askedAt: NOW }), { askedAt: NOW, answer: null, answeredAt: null, asks: [NOW] });
});

check('nothing, or something that is not a record, reads as none', () => {
  assert.equal(readCheckIn(null), null);
  assert.equal(readCheckIn('x'), null);
  assert.equal(readCheckIn({ asks: { 1: true } }), null);
  // An answer the record should never hold (Not now) or junk keys read as no answer and no ask.
  assert.deepEqual(readCheckIn({ askedAt: NOW, answer: 'notNow', answeredAt: NOW, asks: { junk: true } }), {
    askedAt: NOW,
    answer: null,
    answeredAt: null,
    asks: [NOW],
  });
});

check('recent asks count the last 24 hours and give the latest time', () => {
  const record = readCheckIn({
    askedAt: NOW,
    asks: { [String(NOW - ASK_HISTORY_MS - 1)]: true, [String(NOW - 5 * HOUR)]: true, [String(NOW)]: true },
  });
  assert.deepEqual(recentAsks(record, NOW), { count: 2, lastAt: NOW });
  // A day on from the last ask, before the next write prunes them, nothing counts.
  assert.deepEqual(recentAsks(record, NOW + ASK_HISTORY_MS + 1), { count: 0, lastAt: null });
  assert.deepEqual(recentAsks(null, NOW), { count: 0, lastAt: null });
});

check('the ask reply says when, whether a phone got it, and how many asks today', () => {
  assert.deepEqual(readAskReply({ askedAt: NOW, delivery: 'sent', delivered: true, recentAsks: 2 }), {
    askedAt: NOW,
    delivery: 'sent',
    delivered: true,
    recentAsks: 2,
  });
  assert.equal(readAskReply({ askedAt: NOW, delivery: 'noPhone', delivered: false, recentAsks: 1 }).delivered, false);
  // An older server answered only `delivered`.
  assert.equal(readAskReply({ delivered: true }), null);
  assert.equal(readAskReply({ askedAt: NOW, delivery: 'maybe', recentAsks: 1 }), null);
  assert.equal(readAskReply(null), null);
});

const clock = (ms) => `t${(ms - NOW) / 60_000}`;
check('the asker can ask again only 10 minutes after the last ask, and the line says when', () => {
  const asked = readCheckIn({ askedAt: NOW, asks: { [NOW]: true } });
  assert.deepEqual(askState(asked, NOW + 60_000, clock), {
    canAsk: false,
    againAt: NOW + ASK_GAP_MS,
    line: 'Asked at t0. You can ask again at t10',
  });
  assert.deepEqual(askState(asked, NOW + ASK_GAP_MS, clock), { canAsk: true, againAt: null, line: 'Asked at t0' });
  assert.deepEqual(askState(null, NOW, clock), { canAsk: true, againAt: null, line: null });
});
check("an answer shows on the asker's side, Not now never does, and a day-old ask is forgotten", () => {
  const ok = readCheckIn({ askedAt: NOW, answer: 'ok', answeredAt: NOW + 120_000, asks: { [NOW]: true } });
  assert.equal(askState(ok, NOW + 180_000, clock).line, "Said they're OK at t2");
  const live = readCheckIn({ askedAt: NOW, answer: 'live', answeredAt: NOW + 60_000 });
  assert.equal(askState(live, NOW + ASK_GAP_MS, clock).line, 'Went Live for you at t1');
  const twice = readCheckIn({ askedAt: NOW, asks: { [NOW - HOUR]: true, [NOW]: true } });
  assert.equal(askState(twice, NOW + ASK_GAP_MS, clock).line, 'Asked 2 times today, last at t0');
  assert.deepEqual(askState(readCheckIn({ askedAt: NOW }), NOW + ASK_HISTORY_MS + 1, clock), { canAsk: true, againAt: null, line: null });
});
check("a notification's tap opens only Waybi's own check-in paths", () => {
  assert.equal(checkInPathOf('/check-in/seed-kai'), '/check-in/seed-kai');
  assert.equal(checkInPathOf('/person/seed-kai'), '/');
  assert.equal(checkInPathOf('/check-in/../account'), null);
  assert.equal(checkInPathOf('https://example.com'), null);
  assert.equal(checkInPathOf(undefined), null);
});

// Owner, Dec 29: the rules shut a blocked asker out of their record with the person who blocked them. Their phone
// must read that as no record, with no error shown, or the block would show.
check('a refused check-in read reads as no record, with nothing said', () => {
  const hook = readFileSync(new URL('../src/checkIn/useCheckIn.ts', import.meta.url), 'utf8');
  const onError = hook.slice(hook.indexOf('(error) => {'), hook.indexOf("showError(\"Couldn't read this check-in.\""));
  assert.match(onError, /if \(isRefusal\(error\)\) \{\s*setRecord\(\{ key: `\$\{owner\}\/\$\{asker\}`, value: null \}\);\s*return;/);
  const rules = JSON.parse(readFileSync(new URL('../../../database.rules.json', import.meta.url), 'utf8'));
  const read = rules.rules.waybi.checkIns.$owner.$asker['.read'];
  assert.ok(read.includes("auth.uid === $owner ||"), 'the asked person no longer reads their own asks');
  assert.ok(read.includes("!root.child('waybi/blocks/' + $owner + '/' + $asker).exists()"), 'a blocked asker can read their record again');
});

console.log(failed ? `${failed} failed, ${passed} passed` : `check-in checks passed (${passed})`);
if (failed) process.exitCode = 1;
