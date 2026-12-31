// Holds the rules for level changes and breaks kept on the phone until the server has them (src/data/pendingModel.ts,
// #1832): only the newest pick counts, an old pick never undoes a newer one from another phone, timed breaks keep
// their real times, a circle left drops its picks, and only picks that show a circle less hold the phone's uploads.
// Run by `npm run pending:check` and the Mobile checks workflow.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';

import { addPending, decide, holdsUploads, removeIfSame, stillOnServer, stretchFor } from '../src/data/pendingModel.ts';

const NOW = Date.UTC(2026, 11, 24, 15, 0, 0);
const MIN = 60 * 1000;
const level = (value, was, atMs = NOW) => ({ cid: 'family', field: 'level', value, was, atMs });
const brk = (value, was, atMs = NOW) => ({ cid: 'family', field: 'breakUntil', value, was, atMs });
const member = (lvl, breakUntil = null) => ({ level: lvl, breakUntil });

// The same table drives the phone's own sender (core WaitingChoiceTest), so the two can't drift apart.
const table = JSON.parse(readFileSync(new URL('../src/data/pendingCases.json', import.meta.url), 'utf8'));
const at = (min) => (min === null ? null : NOW + min * MIN);
const fromTable = (c) => {
  const p = c.pick.field === 'level'
    ? level(c.pick.value, c.pick.was)
    : brk(at(c.pick.value), at(c.pick.was));
  const server = c.server === null ? null : member(c.server.level, at(c.server.breakUntil));
  return [`table: ${c.name}`, () => {
    assert.equal(decide(p, server, NOW), c.decide);
    assert.equal(holdsUploads(p, NOW), c.holds);
  }];
};

const cases = [
  ...table.cases.map(fromTable),
  ['only the newest pick for a circle counts, and it remembers what the server had first', () => {
    let all = addPending({}, level('nothing', 'live', NOW - 2 * MIN));
    all = addPending(all, level('places', 'nothing', NOW - MIN));
    assert.equal(Object.keys(all).length, 1);
    // Arrive & leave still shows Family less than Live: the stretch runs on from the first pick.
    assert.deepEqual(all['family:level'], { ...level('places', 'live', NOW - MIN), lessFrom: NOW - 2 * MIN });
  }],
  ['the server confirming an older pick leaves the newer one waiting', () => {
    const older = level('nothing', 'live', NOW - 2 * MIN);
    const all = addPending(addPending({}, older), level('places', 'live', NOW - MIN));
    assert.equal(Object.keys(removeIfSame(all, older)).length, 1);
    assert.equal(Object.keys(removeIfSame(all, all['family:level'])).length, 0);
  }],
  ['a pick goes up when nothing changed on the server meanwhile', () => {
    assert.equal(decide(level('nothing', 'live'), member('live'), NOW), 'send');
  }],
  ['changed on another phone since: whichever shows the circle less wins', () => {
    // Hidden here offline; Live set on another phone meanwhile: Hidden still goes.
    assert.equal(decide(level('nothing', 'live'), member('stream'), NOW), 'send');
    // Live picked here offline; Hidden set on another phone meanwhile: the Hidden stays.
    assert.equal(decide(level('stream', 'live'), member('nothing'), NOW), 'drop');
  }],
  ['a pick the server already has is dropped', () => {
    assert.equal(decide(level('nothing', 'live'), member('nothing'), NOW), 'drop');
  }],
  ['a break that ended before the signal came back never starts again', () => {
    assert.equal(decide(brk(NOW - MIN, null, NOW - 61 * MIN), member('live'), NOW), 'drop');
  }],
  ['a break partly over still goes, with the end time picked', () => {
    const pick = brk(NOW + 20 * MIN, null, NOW - 40 * MIN);
    assert.equal(decide(pick, member('live'), NOW), 'send');
    assert.equal(pick.value, NOW + 20 * MIN);
  }],
  ["I'm back after the break already ended on its own has nothing to end", () => {
    assert.equal(decide(brk(null, NOW - MIN, NOW - 30 * MIN), member('live', NOW - MIN), NOW), 'drop');
  }],
  ["I'm back while the break still runs goes up", () => {
    assert.equal(decide(brk(null, NOW + 30 * MIN, NOW - MIN), member('live', NOW + 30 * MIN), NOW), 'send');
  }],
  ['a pick for a circle the person has left is dropped', () => {
    assert.equal(decide(level('nothing', 'live'), null, NOW), 'drop');
    assert.equal(decide(brk(NOW + MIN, null), null, NOW), 'drop');
  }],
  // The offline stretch (Nova's yes, Dec 31): what lets the server hide time a pick reached it too late for.
  ['offline stretch: Hidden then back to Live: the picks cancel out but the stretch stays, and holds the uploads', () => {
    let all = addPending({}, level('nothing', 'live', NOW - 60 * MIN));
    all = addPending(all, level('live', 'nothing', NOW - 10 * MIN));
    const p = all['family:level'];
    assert.equal(decide(p, member('live'), NOW), 'drop');
    assert.equal(holdsUploads(p, NOW), true);
    assert.deepEqual(stretchFor(all, 'family', NOW), { fromAgoMs: 60 * MIN, toAgoMs: 10 * MIN });
  }],
  ['offline stretch: Hidden, On the map, Hidden: one stretch from the first Hidden, still open', () => {
    let all = addPending({}, level('nothing', 'live', NOW - 60 * MIN));
    all = addPending(all, level('live', 'nothing', NOW - 40 * MIN));
    all = addPending(all, level('nothing', 'live', NOW - 20 * MIN));
    assert.deepEqual(stretchFor(all, 'family', NOW), { fromAgoMs: 60 * MIN });
  }],
  ['offline stretch: a break that started and ended offline, by itself or with I am back', () => {
    const ended = addPending({}, brk(NOW - 30 * MIN, null, NOW - 90 * MIN));
    assert.equal(decide(ended['family:breakUntil'], member('live'), NOW), 'drop');
    assert.deepEqual(stretchFor(ended, 'family', NOW), { fromAgoMs: 90 * MIN, toAgoMs: 30 * MIN });
    let back = addPending({}, brk(NOW + 60 * MIN, null, NOW - 50 * MIN));
    back = addPending(back, brk(null, null, NOW - 20 * MIN));
    assert.deepEqual(stretchFor(back, 'family', NOW), { fromAgoMs: 50 * MIN, toAgoMs: 20 * MIN });
  }],
  ['offline stretch: a pick that shows more makes none, and a level and a break send one', () => {
    assert.equal(stretchFor(addPending({}, level('stream', 'live')), 'family', NOW), null);
    let all = addPending({}, level('nothing', 'live', NOW - 30 * MIN));
    all = addPending(all, brk(NOW + 60 * MIN, null, NOW - 50 * MIN));
    assert.deepEqual(stretchFor(all, 'family', NOW), { fromAgoMs: 50 * MIN });
    assert.equal(stretchFor(all, 'friends', NOW), null);
  }],
  ['only picks that show a circle less hold the phone uploads', () => {
    assert.equal(holdsUploads(level('nothing', 'live'), NOW), true);
    assert.equal(holdsUploads(level('places', 'stream'), NOW), true);
    assert.equal(holdsUploads(level('stream', 'live'), NOW), false);
    assert.equal(holdsUploads(brk(NOW + MIN, null), NOW), true);
    assert.equal(holdsUploads(brk(null, NOW + MIN), NOW), false);
    // A break that has ended by now holds nothing.
    assert.equal(holdsUploads(brk(NOW - MIN, null), NOW), false);
  }],
  // The "Not sent yet" line says what the circle still has. The database's copy on the phone already shows the waiting
  // pick, so that copy can't say it: the pick's own `was` does (Dec 24, the Mac's iPhone check: offline Hidden read
  // "Family still doesn't see you" while Family still saw the dot).
  ['while Hidden waits, the circle still has what the server had, not the phone copy', () => {
    const all = addPending({}, level('nothing', 'live'));
    assert.deepEqual(stillOnServer(all, 'family', member('nothing')), member('live'));
  }],
  ['while a break waits, the circle still has no break', () => {
    const all = addPending({}, brk(NOW + 60 * MIN, null));
    assert.deepEqual(stillOnServer(all, 'family', member('live', NOW + 60 * MIN)), member('live'));
  }],
  ["an I'm back waiting: the circle still sees the break", () => {
    const all = addPending({}, brk(null, NOW + 30 * MIN));
    assert.deepEqual(stillOnServer(all, 'family', member('live')), member('live', NOW + 30 * MIN));
  }],
  ['two picks offline: the circle still has what the server had before the first', () => {
    let all = addPending({}, level('nothing', 'live', NOW - MIN));
    all = addPending(all, level('places', 'nothing', NOW));
    assert.deepEqual(stillOnServer(all, 'family', member('places')), member('live'));
  }],
  ['nothing waiting, or waiting in another circle: the phone copy stands', () => {
    assert.deepEqual(stillOnServer({}, 'family', member('stream')), member('stream'));
    const other = addPending({}, { ...level('nothing', 'live'), cid: 'work' });
    assert.deepEqual(stillOnServer(other, 'family', member('stream', NOW + MIN)), member('stream', NOW + MIN));
  }],
  ['no screen builds "still sees" from the phone copy of the member', () => {
    const files = [];
    const walk = (dir) => readdirSync(dir).forEach((f) => {
      const path = `${dir}/${f}`;
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(f)) files.push(path);
    });
    walk(new URL('../src', import.meta.url).pathname);
    const bad = files.filter((f) => /stillSees\(\s*mine\b(?!\s*\?\?)/.test(readFileSync(f, 'utf8')) ||
      /stillSees\(\s*mine\s*[,)]/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(bad.map((f) => f.split('/src/')[1]), [], 'use useStillOnServer (pendingChoices) for what the circle still sees');
  }],
  ['a pick counts as sent only once the server confirms it, never on the connection flag (Dec 28)', () => {
    // "Not sent yet" reads the picks still saved on the phone (useWaitingSince), so sendChoice may take a pick off only
    // after the database write resolves (the server's acknowledgement) or the rules refuse it. The connection flag
    // (.info/connected) can say "online" for a moment after the signal is gone; it may only start a resend.
    const src = readFileSync(new URL('../src/data/pendingChoices.ts', import.meta.url), 'utf8');
    const start = src.indexOf('export async function sendChoice');
    assert.ok(start >= 0, 'sendChoice not found in pendingChoices.ts');
    const body = src.slice(start, src.indexOf('\n}\n', start));
    assert.doesNotMatch(body, /info\/connected|whenConnected|confirmedWithin/, 'sendChoice must not decide on the connection flag or a timeout');
    const write = body.indexOf('await update(');
    assert.ok(write >= 0, 'sendChoice must await the database write');
    const removals = [...body.matchAll(/removeIfSame\(/g)].map((m) => m.index);
    assert.ok(removals.length > 0, 'sendChoice must take the pick off once sent');
    for (const at of removals) {
      const inCatch = body.lastIndexOf('catch', at) > write && body.slice(body.lastIndexOf('catch', at), at).includes('isRefusal');
      assert.ok(at > write && (inCatch || body.slice(write, at).includes('}')), 'a pick comes off only after the write resolves, or in the refusal branch');
    }
    const watch = src.slice(src.indexOf('export function watchWaitingChoices'));
    assert.doesNotMatch(watch.slice(0, watch.indexOf('\n}\n')), /removeIfSame|save\(uid, \{\}\)/, 'the connection flag only starts a resend');
  }],
];

const failures = cases.filter(([name, run]) => {
  try {
    run();
    console.log(`ok   ${name}`);
    return false;
  } catch (error) {
    console.error(`FAIL ${name}\n     ${error.message}`);
    return true;
  }
});
if (failures.length > 0) process.exit(1);
console.log(`\n${cases.length} pending-choice checks passed.`);
