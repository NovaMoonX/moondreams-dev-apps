// Blocking someone, taking someone out of a circle and being taken out (src/blocks/blockModel.ts and
// src/circles/knownCircles.ts), with the words of the drawings Nova approved on Dec 28. The app has no test runner, so
// this runs the pure functions with Node's type stripping. Run: npm run -s blocks:check
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import {
  asSeen,
  blockedLine,
  blockWrites,
  choicesFor,
  memberLine,
  pageRowLabel,
  readBlocks,
  splitBlocked,
  stepWords,
} from '../src/blocks/blockModel.ts';
import {
  goneCircles,
  leavingCircle,
  removedWords,
  seeCircles,
  toldAbout,
} from '../src/circles/knownCircles.ts';
import { memberShows } from '../src/data/breakTimes.ts';
import { watchCircleAs } from '../src/data/circleView.ts';
import { isRefusal } from '../src/data/patientWatch.ts';
import { detailLine } from '../src/person/personLine.ts';

const NOW = new Date(2026, 11, 28, 12).getTime();
const words = { clock: () => '3 PM', openEnded: () => false };
const member = (extra) => ({ uid: 'nia', name: 'Nia', joinedAt: 1, level: 'live', breakUntil: null, goLive: null, ...extra });
const alex = { uid: 'alex', name: 'Alex', blocked: false };
const family = { cid: 'fam', name: 'Family', canRemove: true };
const line = (m) =>
  detailLine(
    {
      level: m.level,
      freshness: memberShows(m, NOW) === 'onBreak' ? 'break' : 'none',
      spotMs: null,
      breakUntil: m.breakUntil,
      loading: false,
      failed: false,
    },
    words,
  );

/** The database as `watchCircleAs` listens to it: `say` sends a value, `refuse` ends that read with an error. */
const circleReads = () => {
  const open = new Map();
  const listen = (path, onValue, onError) => {
    open.set(path, { onValue, onError });
    return () => open.delete(path);
  };
  const at = (path) => open.get(`waybi/${path}`);
  const told = [];
  const errors = [];
  const stop = watchCircleAs(
    listen,
    { cid: 'fam', uid: 'me', readMember: (uid, value) => (value?.level ? { uid, level: value.level } : null) },
    (members) => told.push(members.map(({ uid, level }) => `${uid} ${level}`).join(', ')),
    (error) => errors.push(error.message),
  );
  return {
    say: (path, value) => at(path).onValue(value),
    refuse: (path) => at(path).onError(new Error('permission denied')),
    paths: () => [...open.keys()].map((path) => path.replace('waybi/', '')).sort(),
    told,
    errors,
    stop,
  };
};
const [MINE, LIST, RECORDS] = ['circles/fam/members/me', 'circleViews/fam/me', 'circles/fam/members'];

const cases = [
  ["a circle's list comes from what the server says each person shows me, with my own choice straight from my record", () => {
    const db = circleReads();
    db.say(LIST, { me: { joinedAt: 1 }, kai: { level: 'nothing' }, mom: { level: 'live' } });
    assert.deepEqual(db.told, []);
    db.say(MINE, { level: 'live' });
    db.say(MINE, { level: 'nothing' });
    assert.deepEqual(db.told, ['kai nothing, me live, mom live', 'kai nothing, me nothing, mom live']);
    assert.deepEqual(db.paths(), [LIST, MINE]);
  }],
  ["before the server has written my list, the circle's records stand in, and stop once it's there", () => {
    const db = circleReads();
    db.say(MINE, { level: 'live' });
    db.say(LIST, null);
    db.say(RECORDS, { me: { level: 'live' }, mom: { level: 'places' } });
    db.say(LIST, { me: { joinedAt: 1 }, mom: { level: 'places' }, kai: { level: 'nothing' } });
    assert.deepEqual(db.told, ['me live, mom places', 'kai nothing, me live, mom places']);
    assert.deepEqual(db.paths(), [LIST, MINE]);
  }],
  ["once those records are closed to everyone else, only I show until my list is there, with no error", () => {
    const db = circleReads();
    db.say(MINE, { level: 'live' });
    db.say(LIST, null);
    db.refuse(RECORDS);
    assert.deepEqual([db.told, db.errors], [['me live'], []]);
  }],
  ['taken out of a circle: never a list without me, one error, and nothing left reading', () => {
    const db = circleReads();
    db.say(MINE, { level: 'live' });
    db.say(LIST, { me: { joinedAt: 1 }, mom: { level: 'live' } });
    db.say(MINE, null);
    db.refuse(LIST);
    assert.deepEqual([db.told, db.errors, db.paths()], [['me live, mom live'], ['permission denied'], []]);
  }],
  ["nothing in the app reads a whole circle's records but that stand-in", () => {
    const files = (dir) =>
      readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]));
    const src = new URL('../src', import.meta.url).pathname;
    const reads = files(src).filter((f) => /\.tsx?$/.test(f) && /circles\/\$\{[^}]+\}\/members[`'"]/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(reads.map((f) => f.slice(src.length + 1)), ['data/circleView.ts']);
  }],
  ['someone who blocked you looks exactly like someone Hidden, whatever their record says', () => {
    const hidden = asSeen(member({ level: 'nothing' }), false);
    assert.equal(line(hidden), "You don't see where they are");
    for (const breakUntil of [null, NOW + 60_000]) {
      for (const level of ['stream', 'live', 'places', 'nothing']) {
        for (const goLive of [null, { until: NOW + 60_000, note: 'hi' }]) {
          // Their break too: one that started or ended would tell a block from Hidden.
          assert.deepEqual(asSeen(member({ level, goLive, breakUntil }), false), hidden);
        }
      }
    }
  }],
  ['before the grant is read, nobody shows their own level, the Hidden and the blocker alike', () => {
    const unread = asSeen(member({ level: 'nothing' }), undefined);
    for (const level of ['stream', 'live', 'places']) {
      assert.deepEqual(asSeen(member({ level, breakUntil: NOW + 60_000 }), undefined), unread);
    }
    assert.equal(memberShows(unread, NOW), 'spot');
  }],
  ['with a grant, a member shows as their own record says, a break included', () => {
    const onBreak = member({ level: 'stream', breakUntil: NOW + 60_000 });
    assert.equal(asSeen(onBreak, true), onBreak);
  }],
  ['the map asks for no spot until it knows who is blocked, and never draws a blocked person', () => {
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    assert.match(map, /const shares = \(member: CircleMember\) => blocksRead && grants\[member\.uid\] === true;/);
    assert.match(map, /others\.filter\(\(member\) => shares\(member\) && readsSpot\(member\)\)/);
    assert.match(map, /others\.filter\(\(member\) => shares\(member\) && readsLive\(member\)\)/);
    assert.match(map, /splitBlocked\(everyoneElse, blocks/);
    assert.match(map, /seen\.map\(\(member\) => asSeen\(member, grants\[member\.uid\]\)\)/);
  }],
  ["a screen that reads a circle's members shows someone else's level or break only through asSeen", () => {
    // Each of these uses only the signed-in person's own level or break, so there is nothing to give away.
    const own = new Set([
      'app/circles/[cid].tsx',
      'app/circles/[cid]/sees.tsx',
      'app/onboarding/ready.tsx',
      'app/places/[key].tsx',
      'circles/useCircleSees.ts',
      'live/useLiveDriver.ts',
      'sharing/useSharing.ts',
    ]);
    const src = new URL('../src/', import.meta.url);
    const flagged = readdirSync(src, { recursive: true })
      .filter((file) => /\.tsx?$/.test(file) && !file.startsWith('data/'))
      .filter((file) => {
        const text = readFileSync(new URL(encodeURI(file), src), 'utf8');
        const readsMembers = /\b(watchCircleMembers|useMyCircles|useCircle|useCircleSees|usePlaces)\(/.test(text);
        const usesLevel = /\.level\b|\blevel:|breakUntil|\bgoLive\b|memberShows|alertsFor\(/.test(text);
        return readsMembers && usesLevel && !/\basSeen\(/.test(text);
      });
    assert.deepEqual(flagged.filter((file) => !own.has(file)), [], 'Show them through asSeen (src/blocks/blockModel.ts), or a block gives itself away.');
    assert.deepEqual([...own].filter((file) => !flagged.includes(file)), [], 'On the list for nothing: take these off.');
  }],
  ['Sharing never offers someone you blocked as a person to share with', () => {
    const sharing = readFileSync(new URL('../src/app/(tabs)/sharing.tsx', import.meta.url), 'utf8');
    assert.match(sharing, /const pickable = blocksRead \? people\.filter\(\(p\) => !blocks\?\.\[p\.uid\]\) : \[\];/);
    assert.match(sharing, /people=\{pickable\}/);
  }],
  ['pills, the count in one and the arrows at the edge are made only from people whose spot is on the map', () => {
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    // `people` comes from `others`, where a block reads as Hidden and someone you blocked isn't listed at all.
    assert.match(map, /const unworded: Person\[\] = others\.map\(/);
    assert.match(map, /const pinned = people\.filter\(\(person\) => person\.spot !== null\);/);
    assert.match(map, /const pilePins: PilePin\[\] = \[\s*\.\.\.pinned\.map\(/);
    assert.match(map, /setEdges\(edgeMarkers\(points\.map\(\(\[x, y\], i\) => \(\{ id: pinned\[i\]\.member\.uid/);
    assert.match(map, /if \(people\.length === 0\) return null;/, 'no empty pill where someone just left the map');
  }],
  ['a new place by someone you blocked is never told about, and none is until the blocks are read', () => {
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    const cards = readFileSync(new URL('../src/places/PlaceSuggestionCards.tsx', import.meta.url), 'utf8');
    assert.match(map, /blocked: blocksRead \? new Set\(Object\.keys\(blocks \?\? \{\}\)\) : null,/);
    assert.match(cards, /uid && memory && !quietNow && blocked !== null/);
  }],
  ["someone you blocked can't be answered, and the check-in says why in place of its buttons", () => {
    const screen = readFileSync(new URL('../src/app/check-in/[uid].tsx', import.meta.url), 'utf8');
    assert.match(screen, /const open = blocks !== null && !isBlocked && /);
  }],
  ['a read the rules refuse to the end shows as Hidden, with no error', () => {
    assert.equal(isRefusal(new Error('[database/permission-denied] Client does not have permission')), true);
    assert.equal(isRefusal(new Error('network')), false);
    for (const file of ['../src/app/(tabs)/map.tsx', '../src/map/useLiveRecords.ts']) {
      const text = readFileSync(new URL(file, import.meta.url), 'utf8');
      assert.match(text, /if \(refused\) return;\n\s+showError\(`Couldn't load/);
    }
  }],
  ['the people you blocked are split off, in the same order', () => {
    const people = ['kai', 'alex', 'mom'].map((uid) => ({ uid }));
    const { seen, blocked } = splitBlocked(people, { alex: { at: 1, name: 'Alex' } });
    assert.deepEqual(seen.map(({ uid }) => uid), ['kai', 'mom']);
    assert.deepEqual(blocked.map(({ uid }) => uid), ['alex']);
    assert.deepEqual(splitBlocked([{ uid: 'constructor' }], {}).blocked, []);
  }],
  ['a block and the end of what you share just with them go in one update', () => {
    assert.deepEqual(blockWrites('me', 'alex', ' Alex ', 'STAMP'), {
      'blocks/me/alex': { at: 'STAMP', name: 'Alex' },
      'direct/me/alex': null,
    });
    // The rules refuse an empty name and one past 60 characters.
    assert.deepEqual(blockWrites('me', 'alex', '  ', 1)['blocks/me/alex'], { at: 1 });
    assert.equal(blockWrites('me', 'alex', 'x'.repeat(80), 1)['blocks/me/alex'].name.length, 60);
  }],
  ['blocks are read back, and a broken one is left out', () => {
    assert.deepEqual(readBlocks({ a: { at: 5, name: 'Al' }, b: { at: 6 }, c: true, d: { name: 'x' } }), {
      a: { at: 5, name: 'Al' },
      b: { at: 6, name: null },
    });
    assert.deepEqual(readBlocks(null), {});
  }],
  ['only the person who made the circle can remove someone', () => {
    // The name is at the top of the sheet, so the buttons leave it out; a screen reader still says it.
    assert.deepEqual(choicesFor(alex, family).map(({ title }) => title), ['Block', 'Report', 'Remove from Family']);
    assert.deepEqual(choicesFor(alex, family).map(({ spoken }) => spoken), ['Block Alex', 'Report Alex', 'Remove Alex from Family']);
    assert.deepEqual(choicesFor(alex, { ...family, canRemove: false }).map(({ step }) => step), ['block', 'report']);
    assert.deepEqual(choicesFor({ ...alex, blocked: true }, family).map(({ step }) => step), ['unblock', 'report', 'remove']);
    assert.deepEqual(choicesFor(alex, null).map(({ step }) => step), ['block', 'report']);
    const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
    assert.match(map, /blocked: false \}, sheetCircle\)/, "their page's row opens every choice, Report included, for everyone");
    assert.deepEqual(pageRowLabel('Alex'), { label: 'Block or report', spoken: 'Block or report Alex' });
    assert.equal(pageRowLabel(null).spoken, 'Block or report this person');
  }],
  ['the block question says what the drawing says', () => {
    const { title, lines, button, spoken, done } = stepWords('block', alex, family);
    assert.deepEqual(
      [title, ...lines.map(({ text }) => text), button, spoken, done],
      [
        'Block Alex?',
        "You won't see each other's spot or be notified about each other, in any circle.",
        'What you share just with Alex ends.',
        'You both stay in Family. Alex still sees your name and picture there.',
        "We don't tell Alex. They may notice they can't see you.",
        'Block',
        'Block Alex',
        'You blocked Alex.',
      ],
    );
  }],
  ['the unblock question says what the drawing says, and names no circle on People you blocked', () => {
    assert.deepEqual(stepWords('unblock', alex, family).lines.map(({ text }) => text), [
      'You each see what the other shares with Family again.',
      'What you shared just with Alex stays off until you start it again.',
      "We don't tell Alex.",
    ]);
    assert.equal(
      stepWords('unblock', alex, null).lines[0].text,
      "You each see what the other shares again, in circles you're both in.",
    );
  }],
  ['the remove question says what the drawing says, with the places that go', () => {
    const { title, lines } = stepWords('remove', alex, family, ["Alex's home"]);
    assert.deepEqual([title, ...lines.map(({ text }) => text)], [
      'Remove Alex from Family?',
      'Alex and the people in Family stop seeing each other here.',
      "Places Alex added leave too: Alex's home.",
      'The invite code you sent stops working. You can make a new one.',
      "Alex sees that they're no longer in Family.",
    ]);
    assert.equal(stepWords('remove', alex, family).lines.length, 3);
  }],
  ['someone with no name reads as a sentence', () => {
    const nobody = { ...alex, name: null };
    assert.equal(stepWords('block', nobody, family).title, 'Block this person?');
    assert.match(stepWords('block', nobody, family).lines[2].text, /^You both stay in Family\. This person still sees/);
  }],
  ['when they were blocked, and when each member joined', () => {
    assert.equal(blockedLine(NOW - 60_000, NOW), 'Blocked today');
    assert.equal(blockedLine(new Date(2026, 11, 20).getTime(), NOW), 'Blocked Dec 20');
    assert.equal(blockedLine(new Date(2025, 11, 20).getTime(), NOW), 'Blocked Dec 20, 2025');
    const joinedAt = new Date(2026, 11, 22).getTime();
    assert.equal(memberLine({ uid: 'me', joinedAt }, 'me', 'me', NOW), 'You made this circle');
    assert.equal(memberLine({ uid: 'nia', joinedAt }, 'nia', 'me', NOW), 'Made this circle');
    assert.equal(memberLine({ uid: 'alex', joinedAt }, 'me', 'me', NOW), 'Joined Dec 22');
  }],
  ['taken out of a circle: told once, even if Waybi was closed when it happened', () => {
    const start = { known: {}, leaving: [] };
    const seen = seeCircles(start, ['fam', 'us'], { fam: 'Family', us: 'Us two' });
    assert.deepEqual(goneCircles(seen, ['fam', 'us']), []);
    const reopened = { known: JSON.parse(JSON.stringify(seen.known)), leaving: [] };
    assert.deepEqual(goneCircles(reopened, ['us']), [{ cid: 'fam', name: 'Family' }]);
    const told = toldAbout(reopened, 'fam');
    assert.deepEqual(goneCircles(told, ['us']), []);
    assert.equal(seeCircles(told, ['us'], { fam: 'Family', us: 'Us two' }), told);
  }],
  ['leaving a circle yourself is never told, and joining it again counts as new', () => {
    const names = { fam: 'Family' };
    const seen = seeCircles({ known: {}, leaving: [] }, ['fam'], names);
    const leaving = leavingCircle(seen, 'fam');
    // The circle is still on the list for a moment: it isn't taken in again.
    assert.equal(seeCircles(leaving, ['fam'], names), leaving);
    const left = seeCircles(leaving, [], names);
    assert.deepEqual(goneCircles(left, []), []);
    const back = seeCircles(left, ['fam'], names);
    assert.deepEqual(goneCircles(back, []), [{ cid: 'fam', name: 'Family' }]);
    const circles = readFileSync(new URL('../src/data/circles.ts', import.meta.url), 'utf8');
    assert.match(circles, /await forgetKnownCircle\(uid, cid\);\n\s+await confirmedWithin\(/);
  }],
  ['a circle renamed since is told by its newest name', () => {
    const seen = seeCircles({ known: { fam: 'Fam' }, leaving: [] }, ['fam'], { fam: 'Family' });
    assert.deepEqual(goneCircles(seen, []), [{ cid: 'fam', name: 'Family' }]);
  }],
  ["still in another circle, it doesn't say they can't see each other at all", () => {
    assert.equal(removedWords('Family', false).title, "You're no longer in Family");
    assert.match(removedWords('Family', false).body, /^People there can't see you now, and you can't see them\./);
    assert.doesNotMatch(removedWords('Family', true).body, /can't see/);
  }],
];

for (const [name, run] of cases) {
  run();
  console.log(`ok ${name}`);
}
console.log(`Blocking and removing: ${cases.length} checks passed.`);
