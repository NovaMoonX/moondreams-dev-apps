// What Waybi says when sharing stopped for a while (Nova, Dec 29: a phone's nightly power saving left one spot up for
// 32 hours, and nothing told the person). Runs src/sharingGap/gapModel.ts with Node's type stripping on a fixed clock,
// and checks the map and the account screen use it. Run: npm run -s sharing-gap:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { showsSpot } from '../src/data/breakTimes.ts';
import { lastSaverWord, mayNeedOpening } from '../src/data/saverMark.ts';
import { pinLook } from '../src/live/liveDot.ts';
import { alreadyTold, findGap, GAP_MS, gapLogLine, gapWords, GIVE_UP_MS, keptOnReturn, nextPhase, phaseAtOpen, saverAt } from '../src/sharingGap/gapModel.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 100 * HOUR;
/** A spot every 15 minutes from `from` to `to`, as a still phone keeps them. */
const steady = (from, to) =>
  Array.from({ length: Math.floor((to - from) / (15 * MIN)) + 1 }, (_, i) => from + i * 15 * MIN);
const find = (over) => findGap({ times: [], openedBeforeMs: null, nowMs: NOW, quiet: [], saverRows: [], ...over });
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const map = read('../src/app/(tabs)/map.tsx');
const rows = read('../src/account/StoppedAlertsRows.tsx');
const rules = JSON.parse(read('../../../database.rules.json')).rules.waybi.settings.$uid;

const stoppedAt = NOW - 32 * HOUR;
/** Someone else's spot as the viewer reads it, with when their phone last said power saving is on. */
const theirs = (saverAtMs) => ({ lat: 1, lon: 1, accuracyM: 9, atMs: NOW - 6 * HOUR, updatedAt: null, saverAtMs });
// spots.ts imports Firebase, so its own rule is read out of the file and run here, never written again.
const spots = read('../src/data/spots.ts');
const MARK_MS = Function(`return ${/export const SAVER_MARK_MS = ([^;]+);/.exec(spots)[1]}`)();
const saverOnBody = /export const saverOn = \([^)]*\): boolean =>\s*([^;]+);/.exec(spots)[1];
const saverOn = Function('spot', 'nowMs', 'SAVER_MARK_MS', `return ${saverOnBody}`);
/** When the phone last said it, or null when the map shows no mark. */
const since = (latest, live = null) => {
  const saverAtMs = lastSaverWord(latest, live);
  return saverOn({ saverAtMs }, NOW, MARK_MS) ? saverAtMs : null;
};
const row = read('../src/components/PersonRow.tsx');
const page = read('../src/person/PersonPage.tsx');
const cases = [
  [
    'a phone that kept its spots has no stop',
    () => assert.equal(find({ times: steady(NOW - 9 * HOUR, NOW - 5 * MIN) }), null),
  ],
  [
    'a phone lying still in deep sleep for an hour is no stop',
    () => assert.equal(find({ times: [NOW - 70 * MIN] }), null),
  ],
  ['no spot ever kept (a new phone) is no stop', () => assert.equal(find({}), null)],
  [
    '32 hours without a spot, still going',
    () =>
      assert.deepEqual(find({ times: steady(stoppedAt - HOUR, stoppedAt) }), {
        fromMs: stoppedAt,
        toMs: null,
        saver: false,
      }),
  ],
  [
    'a stop that ended by itself has both times',
    () => {
      const times = [...steady(NOW - 12 * HOUR, NOW - 9 * HOUR), ...steady(NOW - HOUR, NOW - 5 * MIN)];
      assert.deepEqual(find({ times }), { fromMs: NOW - 9 * HOUR, toMs: NOW - HOUR, saver: false });
    },
  ],
  [
    'a stop that ended before Waybi was last open is not told again',
    () => {
      const times = [...steady(NOW - 12 * HOUR, NOW - 9 * HOUR), ...steady(NOW - 3 * HOUR, NOW - 5 * MIN)];
      assert.equal(find({ times, openedBeforeMs: NOW - 2 * HOUR }), null);
    },
  ],
  [
    'the order the phone gives its spots in does not matter',
    () => assert.equal(find({ times: steady(stoppedAt - HOUR, stoppedAt).reverse() })?.fromMs, stoppedAt),
  ],
  [
    'Hidden or a break for the whole time is never a stop',
    () => assert.equal(find({ times: [stoppedAt], quiet: [{ from: stoppedAt - MIN, to: NOW }] }), null),
  ],
  [
    'only the part outside a break counts',
    () =>
      assert.deepEqual(find({ times: [NOW - 10 * HOUR], quiet: [{ from: NOW - 10 * HOUR, to: NOW - 4 * HOUR }] }), {
        fromMs: NOW - 4 * HOUR,
        toMs: null,
        saver: false,
      }),
  ],
  [
    'a stop that ran into their own break is over, not still going',
    () =>
      assert.equal(
        find({ times: [NOW - 10 * HOUR], quiet: [{ from: NOW - 4 * HOUR, to: NOW }] })?.toMs,
        NOW - 4 * HOUR,
      ),
  ],
  [
    'power saving noted seconds after the last spot is the reason',
    () =>
      assert.equal(
        find({ times: [stoppedAt], saverRows: [{ atMs: stoppedAt + 19_000, reason: 'saverOn' }] })?.saver,
        true,
      ),
  ],
  [
    'power saving that was off again by then is not',
    () =>
      assert.equal(
        saverAt(stoppedAt, [
          { atMs: stoppedAt - 3 * HOUR, reason: 'saverOn' },
          { atMs: stoppedAt - HOUR, reason: 'saverOff' },
        ]),
        false,
      ),
  ],
  [
    'power saving turned on hours later is not',
    () => assert.equal(saverAt(stoppedAt, [{ atMs: stoppedAt + 3 * HOUR, reason: 'saverOn' }]), false),
  ],
  [
    'other battery rows say nothing',
    () => assert.equal(saverAt(stoppedAt, [{ atMs: stoppedAt, reason: 'interval' }]), false),
  ],
  [
    'a stop still going starts again, closed before or not',
    () => {
      const gap = { fromMs: stoppedAt, toMs: null, saver: true };
      assert.equal(phaseAtOpen(gap, false, NOW, null)?.kind, 'starting');
      assert.equal(phaseAtOpen(gap, true, NOW, null)?.kind, 'starting');
    },
  ],
  [
    'one that ended is told once: never again after the card was closed',
    () => {
      const gap = { fromMs: stoppedAt, toMs: NOW - HOUR, saver: true };
      assert.equal(phaseAtOpen(gap, false, NOW, null)?.kind, 'back');
      assert.equal(phaseAtOpen(gap, true, NOW, null), null);
    },
  ],
  [
    'opening Waybi again right after a stop does not tell it again, and the next stop is told (Nova, Dec 31)',
    () => {
      // A stop, Waybi opened, a new spot 5 seconds later: "You're sharing again". Opened again 30 seconds on.
      const back = NOW + 5_000;
      const again = NOW + 30_000;
      const gap = find({ times: [stoppedAt, back], openedBeforeMs: NOW, nowMs: again });
      assert.equal(gap?.fromMs, stoppedAt, 'its end is newer than the last opening, so it is found again');
      assert.equal(phaseAtOpen(gap, true, again, back), null);
      assert.equal(phaseAtOpen(gap, false, again, back), null);
      // The next real stop starts from the last spot, at or after the one that ended the told stop.
      for (const last of [back, back + HOUR]) {
        const opened = last + 3 * HOUR;
        const next = find({ times: [stoppedAt, back, last], openedBeforeMs: again, nowMs: opened });
        assert.equal(next?.fromMs, last);
        assert.equal(phaseAtOpen(next, true, opened, back)?.kind, 'starting');
      }
    },
  ],
  [
    'a stop that ended hours ago is told on the first opening since, and on no later one',
    () => {
      const ended = NOW - 5 * HOUR;
      const times = [...steady(NOW - 12 * HOUR, NOW - 9 * HOUR), ...steady(ended, NOW)];
      let openedBeforeMs = NOW - 13 * HOUR;
      let toldToMs = null;
      let shown = null;
      const messages = [0, 15, 40, 60].map((minutes) => {
        const nowMs = NOW + minutes * MIN;
        const before = keptOnReturn(shown);
        const found = phaseAtOpen(find({ times, openedBeforeMs, nowMs }), false, nowMs, toldToMs);
        shown = found ?? before;
        if (found?.kind === 'back') toldToMs = found.gap.toMs;
        openedBeforeMs = nowMs;
        return shown?.kind ?? null;
      });
      assert.deepEqual(messages, ['back', null, null, null]);
      const going = { kind: 'failed', gap: { fromMs: stoppedAt, toMs: null, saver: true } };
      assert.equal(keptOnReturn(going), going, 'a stop that is not over keeps its card');
      assert.match(read('../src/sharingGap/useSharingGap.ts'), /setPhase\(keptOnReturn\);\s+setOpening\(/);
    },
  ],
  [
    'a stop in the night, spots all morning, three openings, one message',
    () => {
      const wake = NOW - 5 * HOUR;
      const night = steady(NOW - 14 * HOUR, wake - 3 * HOUR);
      const openings = [0, 15, 40].map((minutes) => NOW + minutes * MIN);
      /** What each opening shows to someone who closed the card before, when the phone hands over `read(times)`. */
      const run = (readTimes) => {
        let [openedBeforeMs, toldToMs, messages] = [wake - 6 * HOUR, null, 0];
        for (const nowMs of openings) {
          // Opening takes a fresh spot at once, and it can beat the check.
          const times = readTimes([...night, ...steady(wake, nowMs), nowMs - 1_000]);
          const found = phaseAtOpen(find({ times, openedBeforeMs, nowMs }), true, nowMs, toldToMs);
          const next = found && nextPhase(found, nowMs, nowMs + 1_000);
          if (next?.kind === 'back') [messages, toldToMs] = [messages + 1, next.gap.toMs];
          openedBeforeMs = nowMs;
        }
        return messages;
      };
      assert.equal(run((times) => times), 0, 'the stop ended hours before, and they closed that card');
      // The oldest 20,000 with the very last one, as the phone handed them over after a long drive: a stop on every
      // opening. The read is fixed (SpotTimes), and even so the same stop is never told twice.
      assert.equal(run((times) => [...times.slice(0, night.length), times.at(-1)]), 1);
      const read20k = read('../modules/waybi-tracking/android/src/main/java/dev/moondreams/waybi/tracking/android/PointStore.kt');
      assert.match(read20k, /ORDER BY at DESC LIMIT \?\) ORDER BY at"/);
    },
  ],
  [
    'on Live with over 20,000 kept spots, opened again and again: nothing is said (Nova, Dec 31, on 0.1.8)',
    () => {
      // A drive on Live, a spot every 2 seconds, then a still phone every 15 minutes. Sharing never stopped.
      const still = NOW - 9 * HOUR;
      const drive = Array.from({ length: 21_000 }, (_, i) => still - (21_000 - i) * 2_000);
      const openings = [0, 10, 25, 60, 180].map((minutes) => NOW + minutes * MIN);
      const run = (readTimes, closedBefore) => {
        let [openedBeforeMs, toldToMs] = [NOW - 30 * MIN, null];
        return openings.map((nowMs) => {
          const all = [...drive, ...steady(still, nowMs), nowMs - 1_000];
          const found = phaseAtOpen(find({ times: readTimes(all), openedBeforeMs, nowMs }), closedBefore, nowMs, toldToMs);
          if (found?.kind === 'back') toldToMs = found.gap.toMs;
          openedBeforeMs = nowMs;
          return found?.kind ?? null;
        });
      };
      // As the phone hands them over now (SpotTimes, src/.../core): one each 10 minutes, both ends of a longer hole, the last.
      const thinned = (all) =>
        all.filter((at, i) => i === 0 || i === all.length - 1 || at % (10 * MIN) < 2_000 || at - all[i - 1] >= 10 * MIN || all[i + 1] - at >= 10 * MIN);
      for (const closedBefore of [true, false]) assert.deepEqual(run(thinned, closedBefore), [null, null, null, null, null]);
      // The same phone in 0.1.8: the oldest 20,000 and the very last one, so each opening found a stop.
      const old = run((all) => [...all.slice(0, 20_000), all.at(-1)], true);
      assert.equal(old.filter((kind) => kind !== null).length > 1, true, `0.1.8 said it more than once: ${old}`);
      // And the app does read them that way.
      const hook = read('../src/sharingGap/useSharingGap.ts');
      assert.match(hook, /const times = getSpotTimes\(fromMs, nowMs\);/);
      assert.doesNotMatch(hook, /getPointsBetween/);
    },
  ],
  [
    'the phone\'s log says why a message came up, and never where',
    () => {
      assert.equal(gapLogLine('starting', { fromMs: stoppedAt, toMs: null }, NOW, 42), 'gap start 32.0h now n42');
      const longest = gapLogLine('starting', { fromMs: NOW - 48 * HOUR, toMs: NOW - 24 * HOUR }, NOW, 999);
      assert.ok(longest.length <= 32, longest);
    },
  ],
  [
    'circles read again with Waybi in the background start nothing',
    () => assert.match(read('../src/sharingGap/useSharingGap.ts'), /AppState\.currentState !== 'active'\) return;\s+let stopped/),
  ],
  [
    'a stop is marked as told before the message, so a slow phone never shows it twice',
    () => {
      assert.equal(alreadyTold({ fromMs: stoppedAt }, null), false);
      assert.equal(alreadyTold({ fromMs: stoppedAt }, NOW), true);
      assert.equal(alreadyTold({ fromMs: NOW }, NOW), false);
      const hook = read('../src/sharingGap/useSharingGap.ts');
      const tick = hook.slice(hook.indexOf('setInterval('), hook.indexOf('TICK_MS);'));
      const at = ['alreadyTold(', 'markTold(', 'addToast('].map((call) => tick.indexOf(call));
      assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], 'ask, mark, then say it');
      assert.match(read('../src/sharingGap/gapStore.ts'), /toldToMs: typeof kept\.toldToMs === 'number'/);
    },
  ],
  [
    'a first spot that beat the check still waits for the server',
    () =>
      assert.equal(phaseAtOpen({ fromMs: stoppedAt, toMs: NOW - 2_000, saver: true }, false, NOW, null)?.kind, 'starting'),
  ],
  [
    'it is back only once the server has a new spot',
    () => {
      const start = { kind: 'starting', gap: { fromMs: stoppedAt, toMs: null, saver: true }, sinceMs: NOW };
      assert.equal(nextPhase(start, stoppedAt, NOW + 5_000), start);
      assert.equal(nextPhase(start, null, NOW + 5_000), start);
      assert.deepEqual(nextPhase(start, NOW + 4_000, NOW + 5_000), {
        kind: 'back',
        gap: { ...start.gap, toMs: NOW + 4_000 },
      });
      assert.equal(nextPhase(start, stoppedAt, NOW + GIVE_UP_MS).kind, 'failed');
      assert.equal(
        nextPhase({ kind: 'failed', gap: start.gap }, NOW + 2 * GIVE_UP_MS, NOW + 3 * GIVE_UP_MS).kind,
        'back',
      );
    },
  ],
  [
    'the words give both times, and power saving only when it was the reason',
    () => {
      const clock = (ms) => (ms === stoppedAt ? '12:02 AM' : '8:14 AM');
      const back = (saver) => gapWords({ kind: 'back', gap: { fromMs: stoppedAt, toMs: NOW, saver } }, clock).body;
      assert.equal(back(true), 'It stopped from 12:02 AM to 8:14 AM, while your phone was saving power.');
      assert.equal(back(false), 'It stopped from 12:02 AM to 8:14 AM.');
    },
  ],
  [
    'no card promises that sharing starts again by itself',
    () => {
      for (const file of ['../src/sharingGap/PowerSaving.tsx', '../src/sharingGap/gapModel.ts'])
        assert.doesNotMatch(
          read(file),
          /(starts?|resumes?|come back) (again )?(by itself|on its own|automatically)['".]/,
        );
    },
  ],
  ['longer than the server waits before it counts a failure', () => assert.ok(GAP_MS > 60 * MIN)],
  [
    'Hidden, a break and Arrive & leave show no spot, so nothing is said',
    () =>
      assert.deepEqual(['nothing', 'onBreak', 'places', 'spot', 'live', 'goLive'].map(showsSpot), [
        false,
        false,
        false,
        true,
        true,
        true,
      ]),
  ],
  [
    'the map asks with what the circles see now, and a missing permission keeps it quiet',
    () => {
      assert.match(map, /sharesSpot: myRecords\.length === 0 \? null : myRecords\.some\(\(me\) => showsSpot\(/);
      assert.match(map, /isBlocked: banner !== null/);
    },
  ],
  [
    'the mark shows only while power saving is on, as far as their phone last said',
    () => {
      assert.equal(since(theirs(NOW - 6 * HOUR)), NOW - 6 * HOUR);
      assert.equal(since(theirs(null)), null);
      assert.equal(since(null), null);
    },
  ],
  [
    'with no newer spot the mark ends after 10 hours, and the clock is back',
    () => {
      assert.equal(MARK_MS, 10 * HOUR);
      assert.equal(since(theirs(NOW - 10 * HOUR)), null);
      assert.equal(since(theirs(NOW - 10 * HOUR + 1)), NOW - 10 * HOUR + 1);
    },
  ],
  [
    'Live slowed for power saving has the same mark, and a newer Live without it ends the mark',
    () => {
      assert.equal(since(null, { current: true, pause: 'saver', atMs: NOW - MIN }), NOW - MIN);
      assert.equal(since(null, { current: true, pause: 'saver', atMs: NOW - 11 * HOUR }), null);
      assert.equal(since(null, { current: true, pause: 'battery', atMs: NOW - MIN }), null);
      assert.equal(since(theirs(NOW - 5 * MIN), { current: true, pause: null, atMs: NOW }), null);
      // Live stopped in the same moment power saving came on: the last word still counts.
      assert.equal(since(theirs(NOW - 5 * MIN), { current: true, pause: null, atMs: NOW - 6 * MIN }), NOW - 5 * MIN);
    },
  ],
  [
    'only spots.ts says how long the mark lasts, and the map asks its saverOn',
    () => {
      assert.match(map, /saverOn\(\{ \.\.\.spot, saverAtMs \}, serverNow\)/);
      const mark = read('../src/data/saverMark.ts');
      for (const text of [mark, map, row, page])
        assert.doesNotMatch(text, /const SAVER_MARK_MS|const saverOn\b|10 \* 60 \* 60/);
    },
  ],
  [
    'a pin is made again when the mark comes or goes',
    () => {
      const look = (saving, slowed = false) => pinLook({ freshness: 'lastKnown', slowed, saving, name: 'Kai' });
      assert.notEqual(look(true), look(false));
      assert.notEqual(look(true, true), look(false, true));
    },
  ],
  [
    'someone on a break, or with no spot to see, never has the mark',
    () => assert.match(map, /onBreak \|\| spot === null\s+\? null\s+: lastSaverWord\(/),
  ],
  [
    'the mark takes the place of the clock in the list too, with no line of its own',
    () => {
      assert.match(row, /saving \? <SavingBadge \/> : <LastSeenBadge \/>/);
      assert.doesNotMatch(row, />\s*Power saving/);
    },
  ],
  [
    'their page says it for now, never the past',
    () => {
      assert.match(page, /title='Power saving is on'/);
      for (const text of [page, row]) assert.doesNotMatch(text, /was saving power|power saving was on/i);
    },
  ],
  [
    'their page suggests asking them to open Waybi once the mark has ended, until the next spot',
    () => {
      const asks = (latest, { live = null, freshness = 'lastKnown', pause = null } = {}) =>
        mayNeedOpening({
          saverAtMs: lastSaverWord(latest, live),
          saving: since(latest, live) !== null,
          freshness,
          pause,
        });
      const quiet = theirs(NOW - 10 * HOUR);
      assert.equal(asks(theirs(NOW - 10 * HOUR + 1)), false);
      assert.equal(asks(quiet), true);
      // The next spot has no word about power saving, or comes in as Live.
      assert.equal(asks(theirs(null)), false);
      assert.equal(asks(quiet, { live: { current: true, pause: null, atMs: NOW }, freshness: 'live' }), false);
      // A slowed Live that went quiet asks too; one paused for another reason already says why.
      const live = { current: true, pause: 'saver', atMs: NOW - 11 * HOUR };
      assert.equal(asks(null, { live, pause: 'saver' }), true);
      assert.equal(asks(quiet, { pause: 'closed' }), false);
      assert.equal(asks(quiet, { pause: 'locationOff' }), false);
      // Hidden, a break, a block and Arrive & leave: no spot to read, so no word about their phone.
      assert.equal(asks(null), false);
      assert.equal(asks(quiet, { freshness: 'break' }), false);
    },
  ],
  [
    'those words live on their page only, name no cause, and open no share sheet',
    () => {
      assert.match(page, /title='Sharing may be paused'\s+body='Ask them to open Waybi\.'/);
      assert.doesNotMatch(row, /may be paused|open Waybi/);
      assert.doesNotMatch(page, /Share\.share/);
    },
  ],
  [
    'each switch saves its own setting, and the rules take it as on or off only',
    () => {
      for (const setting of ['stopAlerts', 'quietAlerts']) {
        assert.match(rows, new RegExp(`setting='${setting}'`));
        assert.equal(rules[setting]?.['.validate'], 'newData.isBoolean()');
      }
      assert.equal(rules['.read'], 'auth != null && auth.uid === $uid');
    },
  ],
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
  console.error(`What Waybi says about sharing that stopped is wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Sharing that stopped OK: ${cases.length} cases.`);
