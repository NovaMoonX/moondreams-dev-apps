// Who looked at you today (#1771), on a fixed clock: what counts as a look on the phone, when it is said, what the
// **Sharing** tab lists, and that nothing is said before the person was told (src/looked/). The server's side is
// `npm run check:waybi-look-count`. Run: npm run -s looked:check
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  afterSaying,
  dayOf,
  inClearView,
  LOOK_AFTER_MS,
  lookedPathOf,
  lookersToday,
  looksDue,
  msToMidnight,
  SAY_AGAIN_MS,
  shouldSay,
  stillInView,
  timesWord,
  TOLD_LINE,
} from '../src/looked/lookedModel.ts';

process.env.TZ = 'America/New_York';
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const source = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

const NOW = Date.UTC(2026, 11, 28, 15, 0, 0);
const MIN = 60_000;
// A OnePlus 12 at 360 points wide with the people sheet at its middle stop.
const area = { left: 0, top: 60, right: 360, bottom: 360 };
const nobody = () => false;

const cases = [
  ['a pin in the middle of a close map is in clear view', () => assert.ok(inClearView({ x: 180, y: 210 }, area, 15))],
  ['a whole town or state is never a look at one person', () => assert.ok(!inClearView({ x: 180, y: 210 }, area, 12.9))],
  ['a pin near a side is not', () => assert.ok(!inClearView({ x: 20, y: 210 }, area, 15) && !inClearView({ x: 345, y: 210 }, area, 15))],
  ['a pin behind the people sheet or the top row is not', () => assert.ok(!inClearView({ x: 180, y: 500 }, area, 15) && !inClearView({ x: 180, y: 40 }, area, 15))],
  ['a sheet over the whole map leaves nothing to look at', () => assert.ok(!inClearView({ x: 180, y: 60 }, { ...area, bottom: 60 }, 15))],
  ['a zoom that is not known yet is not close', () => assert.ok(!inClearView({ x: 180, y: 210 }, area, NaN))],
  ['5 seconds in view is a look, less is not', () => {
    const inView = stillInView({}, ['kai'], NOW);
    assert.equal(LOOK_AFTER_MS, 5000);
    assert.deepEqual(looksDue(inView, {}, NOW), { due: [], waitMs: 5000 });
    assert.deepEqual(looksDue(inView, {}, NOW + 4_999), { due: [], waitMs: 1 });
    assert.deepEqual(looksDue(inView, {}, NOW + 5_000).due, ['kai']);
  }],
  ['leaving the view and coming back starts the 5 seconds again; moving the map while they stay in view does not', () => {
    const first = stillInView({}, ['kai'], NOW);
    assert.equal(stillInView(first, ['kai', 'mom'], NOW + 3_000).kai, NOW);
    const back = stillInView(stillInView(first, [], NOW + 3_000), ['kai'], NOW + 4_000);
    assert.deepEqual(looksDue(back, {}, NOW + 6_000), { due: [], waitMs: 3_000 });
  }],
  ['someone who stays in view is said again after 5 min, and a newcomer after their own 5 seconds', () => {
    const inView = { kai: NOW, mom: NOW + MIN };
    const said = afterSaying({}, ['kai'], 'seen', NOW + 5_000);
    assert.deepEqual(looksDue(inView, said, NOW + MIN), { due: [], waitMs: 5_000 });
    assert.deepEqual(looksDue(inView, said, NOW + MIN + 5_000).due, ['mom']);
    assert.deepEqual(looksDue({ kai: NOW }, said, NOW + 5_000 + SAY_AGAIN_MS).due, ['kai']);
    assert.deepEqual(looksDue({}, said, NOW), { due: [], waitMs: null });
  }],
  ['the phone says it once in 5 min for each person', () => {
    const said = afterSaying({}, ['kai'], 'seen', NOW);
    assert.ok(!shouldSay(said, 'kai', 'seen', NOW + 4 * MIN) && shouldSay(said, 'kai', 'seen', NOW + 5 * MIN));
    assert.ok(shouldSay(said, 'mom', 'seen', NOW));
  }],
  ['opening someone just after seeing them is still said, then not again', () => {
    const said = afterSaying({}, ['kai'], 'seen', NOW);
    assert.ok(shouldSay(said, 'kai', 'opened', NOW + 1));
    const opened = afterSaying(said, ['kai'], 'opened', NOW + 1);
    assert.ok(!shouldSay(opened, 'kai', 'opened', NOW + MIN) && !shouldSay(opened, 'kai', 'seen', NOW + MIN));
  }],
  ['a clock set back an hour holds a look for 5 min at most', () =>
    assert.ok(looksDue({ kai: NOW }, afterSaying({}, ['kai'], 'seen', NOW), NOW - 60 * MIN).waitMs <= SAY_AGAIN_MS)],
  ['the list shows today only, the most looks first', () =>
    assert.deepEqual(
      lookersToday(
        { kai: { day: '2026-12-28', count: 1 }, mom: { day: '2026-12-28', count: 3 }, sam: { day: '2026-12-27', count: 9 }, bad: 'x' },
        '2026-12-28',
        nobody,
      ),
      [{ uid: 'mom', count: 3 }, { uid: 'kai', count: 1 }],
    )],
  ['someone I blocked is left out of my list; nothing else changes it, so a block of me never shows', () => {
    const value = { kai: { day: '2026-12-28', count: 1 }, mom: { day: '2026-12-28', count: 3 } };
    assert.deepEqual(lookersToday(value, '2026-12-28', (uid) => uid === 'mom'), [{ uid: 'kai', count: 1 }]);
    // The screen asks only about my own blocks: the grants others give me never reach it.
    assert.ok(!/grant/i.test(source('looked/WhoLooked.tsx')));
  }],
  ['an empty list, and none at all, read as nobody', () =>
    [null, undefined, 3, {}].forEach((value) => assert.deepEqual(lookersToday(value, '2026-12-28', nobody), []))],
  ['the day turns at midnight on the phone, on a day an hour short too', () => {
    assert.equal(dayOf(Date.UTC(2026, 11, 29, 4, 59)), '2026-12-28');
    assert.equal(dayOf(Date.UTC(2026, 11, 29, 5, 0)), '2026-12-29');
    assert.equal(msToMidnight(Date.UTC(2026, 11, 29, 4, 59)), MIN);
    assert.equal(msToMidnight(Date.UTC(2027, 2, 14, 5, 0)), 23 * 60 * MIN);
  }],
  ['the words: Once, then a number', () => assert.deepEqual([1, 2, 12].map(timesWord), ['Once', '2 times', '12 times'])],
  ['a tap on the notification opens the Sharing tab, and no other path does', () =>
    assert.deepEqual(['/sharing', '/reports/3', '', undefined].map(lookedPathOf), ['/sharing', null, null, null])],
  ['nothing is said before the person was told, and the message says what others see', () => {
    const hook = source('looked/useLooks.ts');
    assert.match(hook, /const isLooking = told !== null && inFront/);
    assert.match(hook, /const isOn = isLooking && told;/);
    // A look on the map that is due before that shows the message in its place, and counts only once it's closed.
    assert.match(hook, /due\.length > 0 && !isOn\) \{\s+setWouldCount\(me\);\s+return;/);
    assert.match(hook, /isTelling: told === false && inFront && \(openUid !== null \|\| /);
    assert.equal(hook.match(/\bsay\(/g)?.length, 3, 'every call to say() is behind isOn: seen, opened, and coming back');
    assert.match(TOLD_LINE, /they can see that you looked/);
  }],
];

for (const [name, run] of cases) {
  run();
  console.log(`ok   ${name}`);
}
console.log(`\n${cases.length} passed`);
