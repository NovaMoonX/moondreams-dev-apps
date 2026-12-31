// A circle's level and breaks on a fixed clock (src/data/breakTimes.ts, #1599). The app has no test runner, so this
// runs the pure functions with Node's type stripping. Run: npm run -s levels:check
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import {
  BREAK_TILL_BACK,
  breakEnd,
  breakIsOpenEnded,
  memberChangesAt,
  memberShows,
  nextLocalMorning,
} from '../src/data/breakTimes.ts';
import { myBadge, shareBadge } from '../src/circles/myBadge.ts';
import { peopleCount, peopleLine } from '../src/data/peopleLine.ts';
import { whoSeesMe } from '../src/data/shareTimes.ts';
import { isLiveWanted } from '../src/live/liveState.ts';
import { clockAt, clockTime, formatClock, formatSeenAt, shortClock, shortHour } from '../src/data/clock.ts';
import { goesUnder, seesLines, seesNow, shareSeesNow } from '../src/sharing/seesNow.ts';

// The clock-change checks need a zone that changes its clocks, whatever zone CI runs in; Node reads TZ when it changes.
process.env.TZ = 'America/New_York';

const HOUR = 3_600_000;
const at = (y, m, d, h, min = 0) => new Date(y, m, d, h, min).getTime();
const NOW = at(2026, 11, 22, 21);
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

check("1 hour, Till morning and Till I'm back end when the person chose", () => {
  const morning = nextLocalMorning(NOW);
  assert.equal(breakEnd('hour', NOW, morning), NOW + HOUR);
  assert.equal(breakEnd('tillMorning', NOW, morning), at(2026, 11, 23, 7));
  assert.equal(breakEnd('tillBack', NOW, morning), BREAK_TILL_BACK);
  assert.ok(breakIsOpenEnded(BREAK_TILL_BACK));
  assert.ok(!breakIsOpenEnded(NOW + HOUR));
});

check('Till morning picked after midnight ends at 7 the same morning, and at 7 itself the next day', () => {
  assert.equal(nextLocalMorning(at(2026, 11, 23, 2)), at(2026, 11, 23, 7));
  assert.equal(nextLocalMorning(at(2026, 11, 23, 7)), at(2026, 11, 24, 7));
  assert.equal(nextLocalMorning(at(2026, 11, 31, 23)), at(2027, 0, 1, 7));
});

check('Till morning keeps 7 AM across both clock changes', () => {
  assert.equal(nextLocalMorning(at(2027, 2, 13, 22)), at(2027, 2, 14, 7));
  assert.equal(nextLocalMorning(at(2027, 10, 6, 22)), at(2027, 10, 7, 7));
});

const m = (level, extra = {}) => ({ level, breakUntil: null, goLive: null, ...extra });

check('each level shows what the rules let the circle read', () => {
  assert.equal(memberShows(m('stream'), NOW), 'live');
  assert.equal(memberShows(m('live'), NOW), 'spot');
  assert.equal(memberShows(m('places'), NOW), 'places');
  assert.equal(memberShows(m('nothing'), NOW), 'nothing');
});

check('a break shows Taking a break with no spot, whatever the level, and lifts at its end', () => {
  const b = m('stream', { breakUntil: NOW + HOUR, goLive: { until: NOW + 2 * HOUR } });
  assert.equal(memberShows(b, NOW), 'onBreak');
  assert.equal(memberShows(b, NOW + HOUR), 'live');
  assert.equal(memberShows(m('live', { breakUntil: BREAK_TILL_BACK }), NOW), 'onBreak');
});

check('a Go Live is Live until it ends, but never on Nothing', () => {
  assert.equal(memberShows(m('places', { goLive: { until: NOW + HOUR } }), NOW), 'goLive');
  assert.equal(memberShows(m('live', { goLive: { until: NOW + HOUR } }), NOW), 'live');
  assert.equal(memberShows(m('places', { goLive: { until: NOW + HOUR } }), NOW + HOUR), 'places');
  assert.equal(memberShows(m('nothing', { goLive: { until: NOW + HOUR } }), NOW), 'nothing');
});

check("the screen redraws when a break or a Go Live ends, never for Till I'm back", () => {
  assert.equal(
    memberChangesAt(m('live', { breakUntil: NOW + HOUR, goLive: { until: NOW + 2 * HOUR } }), NOW),
    NOW + HOUR,
  );
  assert.equal(memberChangesAt(m('live', { breakUntil: BREAK_TILL_BACK }), NOW), null);
  assert.equal(memberChangesAt(m('live'), NOW), null);
});

check("Till I'm back is a time a Date can hold and the rules take", () => {
  assert.equal(new Date(BREAK_TILL_BACK).getTime(), BREAK_TILL_BACK);
  assert.ok(Number.isSafeInteger(BREAK_TILL_BACK));
});

// The badge on the map's circle button and in its list (src/circles/myBadge.ts): what's true now, not the level picked.
const words = { stream: 'Live', live: 'On the map', places: 'Arrive & leave', nothing: 'Hidden' };
const badge = (member, extra = {}) =>
  myBadge({
    shows: memberShows(member, NOW),
    words,
    notSent: false,
    missing: null,
    pause: null,
    noSignal: false,
    ...extra,
  });

check("the badge says the level's own name, and only Live at full pace gets the green dot", () => {
  assert.deepEqual(badge(m('stream')), { word: 'Live', tone: 'live' });
  assert.deepEqual(badge(m('places', { goLive: { until: NOW + HOUR } })), { word: 'Live', tone: 'live' });
  assert.deepEqual(badge(m('live')), { word: 'On the map', tone: 'plain' });
  assert.deepEqual(badge(m('places')), { word: 'Arrive & leave', tone: 'plain' });
  assert.deepEqual(badge(m('nothing')), { word: 'Hidden', tone: 'plain' });
});

check('the badge never reads as plain Live while the circle sees something else', () => {
  const live = m('stream');
  assert.deepEqual(badge(m('stream', { breakUntil: NOW + HOUR })), { word: 'On a break', tone: 'break' });
  for (const [extra, word] of [
    [{ notSent: true }, 'Not sent yet'],
    [{ noSignal: true }, 'No signal'],
    [{ pause: 'battery' }, 'Live slowed'],
    [{ pause: 'saver' }, 'Live slowed'],
    [{ pause: 'closed' }, 'Live paused'],
    [{ pause: 'locationOff' }, 'Location off'],
    [{ missing: 'location' }, 'Location off'],
    [{ missing: 'phone-location' }, 'Location off'],
    [{ missing: 'precise' }, 'Not updating'],
    [{ missing: 'always' }, 'Not updating'],
  ])
    assert.deepEqual(badge(live, extra), { word, tone: 'attention' });
});

check('a slowed Live or a missing location changes no badge it has nothing to do with', () => {
  assert.equal(badge(m('live'), { pause: 'battery' }).word, 'On the map');
  assert.equal(badge(m('nothing'), { missing: 'location' }).word, 'Hidden');
  assert.equal(badge(m('live'), { noSignal: true }).word, 'On the map');
  // Before the phone's own Live record is read there is no badge, rather than a guess of Live.
  assert.equal(badge(m('stream'), { pause: undefined }), null);
  assert.equal(badge(m('live', { breakUntil: NOW + HOUR }), { missing: 'location' }).word, 'On a break');
  // Hidden picked with no signal: the circle still sees the old level, so the badge doesn't say Hidden yet.
  assert.equal(badge(m('nothing'), { notSent: true }).word, 'Not sent yet');
});

check('a circle counts everyone, you too, the same on the map and on its own page', () => {
  const people = [{ uid: 'me', name: 'Nova' }, { uid: 'kai', name: 'Kai' }, { uid: 'mom', name: 'Mom' }];
  assert.equal(peopleCount(people), '3 people');
  assert.equal(peopleLine(people, 'me'), '3 people');
  assert.equal(peopleCount(people.slice(0, 2)), '2 people');
  assert.equal(peopleLine(people.slice(0, 2), 'me'), 'You and Kai');
  assert.equal(peopleLine([people[0], { uid: 'kai', name: null }], 'me'), '2 people');
  assert.equal(peopleCount(people.slice(0, 1)), 'Just you');
  assert.equal(peopleLine(people.slice(0, 1), 'me'), 'Just you');
});

check('no screen that shows a circle counts its people another way', () => {
  for (const file of ['app/(tabs)/map.tsx', 'map/CircleSwitcher.tsx', 'sharing/CircleRow.tsx', 'app/circles/[cid].tsx', 'app/circles/[cid]/sees.tsx']) {
    const code = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.match(code, /from '@\/data\/peopleLine'/, `${file} counts with src/data/peopleLine.ts`);
    assert.doesNotMatch(code, /'person' : 'people'|\} people`/, `${file} counts people itself`);
  }
});

// Someone you share with for a while, on Sharing: always Live, and never only until when.
const share = (phone = {}) =>
  shareSeesNow(shareBadge({ words, missing: null, pause: null, noSignal: false, ...phone }), '9 PM');

check('sharing with one person says what they see of you, and stays true when Live drops', () => {
  assert.deepEqual(share(), { sees: 'Live', rest: 'until 9 PM', hasOwnLine: false });
  for (const [phone, word] of [
    [{ pause: 'battery' }, 'Live slowed'],
    [{ pause: 'saver' }, 'Live slowed'],
    [{ pause: 'closed' }, 'Live paused'],
    [{ missing: 'location' }, 'Location off'],
    [{ missing: 'always' }, 'Not updating'],
    [{ noSignal: true }, 'No signal'],
  ])
    // Never "No signal until 9 PM".
    assert.deepEqual(share(phone), { sees: word, rest: 'Share ends 9 PM', hasOwnLine: true });
  // A break is one circle's: it neither ends nor hides a share with one person.
  const onBreak = { ...m('stream', { breakUntil: NOW + HOUR }), goLive: null };
  assert.ok(isLiveWanted({ myCircles: [onBreak], myDirectShares: [{ until: NOW + HOUR }], nowMs: NOW }));
  const [seen] = whoSeesMe([], [{ otherUid: 'sam', until: NOW + HOUR, note: null }], { c: { goLiveUntil: null, breakUntil: NOW + HOUR } }, NOW);
  assert.equal(seen.sees, 'live');
});

// A circle's row on Sharing (src/sharing/seesNow.ts): the same word as its badge, with when it ends.
const now = (member, extra = {}, ends = {}) =>
  seesNow({ badge: badge(member, extra), shows: memberShows(member, NOW), breakEnds: null, liveEnds: null, ...ends });
const row = (...args) => {
  const { sees, ends } = now(...args);
  return ends === null ? sees : `${sees} ${ends}`;
};

check('a circle on Sharing says what its badge says, plus when a break or a timed Live ends', () => {
  for (const level of ['stream', 'live', 'places', 'nothing']) assert.equal(row(m(level)), badge(m(level)).word);
  assert.equal(row(m('live', { breakUntil: NOW + HOUR }), {}, { breakEnds: '6 PM' }), 'Break until 6 PM');
  assert.equal(row(m('live', { breakUntil: BREAK_TILL_BACK })), "Break until you're back");
  const goingLive = m('live', { goLive: { until: NOW + HOUR } });
  assert.equal(row(goingLive, {}, { liveEnds: '3 PM' }), 'Live until 3 PM');
  // Slowed, paused or not sent yet: the end would read as a promise the circle isn't getting.
  assert.equal(row(goingLive, { pause: 'battery' }, { liveEnds: '3 PM' }), 'Live slowed');
  assert.equal(row(m('nothing'), { notSent: true }), 'Not sent yet');
});

check("a circle's row goes by the record its badge used, so a break that isn't sent yet isn't shown as started", () => {
  const source = readFileSync(new URL('../src/sharing/CircleRow.tsx', import.meta.url), 'utf8');
  assert.match(source, /const shown = mine\?\.sees \?\? me;/);
  assert.match(source, /memberShows\(shown, nowMs\)/);
  assert.doesNotMatch(source, /\bme\.(breakUntil|goLive|level)\b/);
});

check('an end too long to sit beside Live goes under it, in line with the name', () => {
  // Dec 28: tomorrow's time left a dot hanging on the unfolded Fold, and at large text its AM stood alone, pushed in.
  assert.deepEqual(['3 people', 'until 9 PM', 'until 11:59 PM'].map((rest) => goesUnder(rest, 1)), [false, false, false]);
  assert.equal(goesUnder('until Tue 12:05 AM', 1), true);
  assert.equal(goesUnder('3 people', 1.3), true);
  // A circle's timed Live the same: each part its own line at larger text, and one line where it fits.
  const live = { ...now(m('live', { goLive: { until: NOW + HOUR } }), {}, { liveEnds: 'Tue 12:07 AM' }), rest: '3 people' };
  assert.deepEqual(live, { sees: 'Live', ends: 'until Tue 12:07 AM', rest: '3 people' });
  const lines = { level: 'Live', beside: null, under: ['Until Tue 12:07 AM', '3 people'] };
  assert.deepEqual(seesLines({ ...live, fontScale: 1.3 }), lines);
  assert.deepEqual(seesLines({ ...live, fontScale: 1 }), lines);
  assert.deepEqual(seesLines({ ...live, ends: 'until 9 PM', fontScale: 1.3 }).under, ['Until 9 PM', '3 people']);
  assert.deepEqual(seesLines({ ...live, ends: 'until 9 PM', fontScale: 1 }), {
    level: 'Live until 9 PM',
    beside: '3 people',
    under: [],
  });
  assert.deepEqual(seesLines({ ...share(), fontScale: 1.3 }), { level: 'Live', beside: null, under: ['Until 9 PM'] });
  const source = readFileSync(new URL('../src/sharing/SeesLine.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\\n/, 'the end is back inside the text beside the dot');
  const flow = readFileSync(new URL('../.maestro/screens/sharing.yaml', import.meta.url), 'utf8');
  assert.doesNotMatch(flow, /Live\.\*until/, 'the Sharing flow waits for Live and its end as one text, which larger text splits');
});

check('a time and its AM or PM always share a line, and one file writes times', () => {
  const at = new Date(2026, 0, 6, 0, 7).getTime();
  assert.equal(clockTime(at, 'en-US'), '12:07\u00a0AM');
  assert.equal(clockTime(at + 15 * HOUR, 'en-GB'), '15:07');
  for (const written of [clockTime(at), clockAt(at, at - 9 * HOUR), shortClock(at, at), formatClock(at, at)])
    assert.doesNotMatch(written, /[ \u202f][AP]M/, written);
  // It leaves Waybi for another map app, so it keeps plain spaces.
  assert.doesNotMatch(formatSeenAt(at), /[\u00a0\u202f]/);
  const src = new URL('../src/', import.meta.url);
  const others = readdirSync(src, { recursive: true })
    .map(String)
    .filter((file) => /\.tsx?$/.test(file) && file !== 'data/clock.ts')
    // What only debug users see: the tracking test, and the details of a failed ask.
    .filter((file) => !['app/tracking.tsx', 'permissions/AskScreen.tsx'].includes(file))
    .filter((file) => /toLocaleTimeString|hour: 'numeric'/.test(readFileSync(new URL(file, src), 'utf8')));
  assert.deepEqual(others, [], 'write times with src/data/clock.ts');
});

check('the dot stays level with Live at larger text, and hidden from circles never reads as seen by nobody', () => {
  const read = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  // #2020's rehearsal, OnePlus 12: a fixed height left the dot above the middle of the word.
  assert.match(read('sharing/SeesLine.tsx'), /height: LINE \* fontScale/);
  // The same run: "You're only watching" stood above a person who sees them Live.
  assert.doesNotMatch(read('permissions/RequiredBanner.tsx'), /['"]You're only watching/);
});

check('an end on the hour drops its minutes only beside AM or PM', () => {
  assert.equal(shortHour('9:00 PM'), '9 PM');
  assert.equal(shortHour('Tue 9:00\u202fPM'), 'Tue 9\u202fPM');
  assert.equal(shortHour('9:30 PM'), '9:30 PM');
  assert.equal(shortHour('15:00'), '15:00');
});

check('a break has one icon everywhere, and nothing else has it (owner, Dec 31)', () => {
  const src = new URL('../src/', import.meta.url);
  const read = (file) => readFileSync(new URL(file, src), 'utf8');
  const files = readdirSync(src, { recursive: true }).map(String).filter((file) => /\.tsx$/.test(file));
  const drawn = files.filter((file) => /<BreakIcon\b|: BreakIcon\b/.test(read(file))).sort();
  assert.deepEqual(drawn, [
    'app/alerts/index.tsx',
    'app/circles/[cid]/sees.tsx',
    'app/whats-new.tsx',
    'circles/BreakFromAll.tsx',
    'circles/MyLevelBadge.tsx',
    'circles/SeesLink.tsx',
    'components/FreshnessBadge.tsx',
    'person/PersonPage.tsx',
    'sharing/SeesLine.tsx',
  ]);
  // A new place that says a break is on, or offers one, draws it too: words that stay plain are named here.
  const plain = new Set([
    'app/welcome.tsx', // The drawing above the words has it.
    'app/rules.tsx', // Through BreakFromAll.
    'versionGate/UpdateRequired.tsx', // Through BreakFromAll.
    'circles/NotSentYet.tsx', // About what the circle still sees.
  ]);
  const says = files.filter((file) =>
    /(?:Take|Taking|taking|You're on|On) a break\b/.test(read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')),
  );
  assert.deepEqual(says.filter((file) => !drawn.includes(file) && !plain.has(file)), [], 'draw <BreakIcon> beside the words');
});

console.log(`Level checks: ${passed}/${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
