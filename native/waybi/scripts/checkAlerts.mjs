// The alerts screens' reads and writes (src/data/alertsModel.ts, MVP 16) on a fixed clock. The app has no test runner,
// so this runs the pure functions with Node's type stripping. Run: npm run -s alerts:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { sharesArrivals } from '../src/arrivals/arrivalsModel.ts';
import { asSeen } from '../src/blocks/blockModel.ts';
import {
  alertRecord,
  alertsAboutMe,
  alertsFor,
  chipLabel,
  hearsAtLevel,
  hearsState,
  ownerLine,
  placesHeading,
  addedByLine,
  placeGroups,
  quietLine,
  quietSaidAtTop,
  readAlertChoices,
  toggled,
} from '../src/data/alertsModel.ts';

const NOW = Date.UTC(2026, 11, 22, 18);
const HOUR = 3_600_000;
const NOBODY = new Set();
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

const member = (uid, name, level, breakUntil = null) => ({ uid, name, joinedAt: 0, level, breakUntil, goLive: null });
const place = (pid, name, kind = 'pin') => ({ pid, name, kind });
const family = {
  cid: 'fam',
  name: 'Family',
  members: [
    member('me', 'Test Person', 'live'),
    member('kai', 'Kai', 'stream'),
    member('mom', 'Mom', 'live', NOW + HOUR),
  ],
  places: [place('p-home', 'Home', 'home'), place('p-school', 'School', 'school')],
  arrivalsOn: { me: true, kai: true, mom: true },
};
const friends = {
  cid: 'fr',
  name: 'Friends',
  members: [member('me', 'Test Person', 'places'), member('kai', 'Kai', 'places'), member('sam', 'Sam', 'live')],
  places: [place('p-park', 'Park'), place('p-home', 'Kai home')],
  arrivalsOn: { me: true, kai: true, sam: true },
};

check('a stored choice is read as booleans, and one with both off is left out', () => {
  assert.deepEqual(
    readAlertChoices({
      a: { arrive: true, leave: false, updatedAt: 1 },
      b: { arrive: false, leave: false },
      c: { arrive: 'yes', leave: true },
      d: 'junk',
    }),
    { a: { arrive: true, leave: false }, c: { arrive: false, leave: true } },
  );
  assert.deepEqual(readAlertChoices(null), {});
});

check('turning both off removes the record; otherwise it carries both and the stamp', () => {
  assert.equal(alertRecord({ arrive: false, leave: false }, 'STAMP'), null);
  assert.deepEqual(alertRecord({ arrive: true, leave: false }, 'STAMP'), {
    arrive: true,
    leave: false,
    updatedAt: 'STAMP',
  });
  assert.deepEqual(toggled(undefined, 'leave'), { arrive: false, leave: true });
  assert.deepEqual(toggled({ arrive: true, leave: true }, 'arrive'), { arrive: false, leave: true });
});

check('a circle hears comings and goings at the same levels as the server, never on a break', () => {
  assert.equal(hearsState(member('x', 'X', 'stream'), true, NOW), 'hears');
  assert.equal(hearsState(member('x', 'X', 'live'), true, NOW), 'hears');
  assert.equal(hearsState(member('x', 'X', 'places'), true, NOW), 'hears');
  assert.equal(hearsState(member('x', 'X', 'nothing'), true, NOW), 'nothing');
  assert.equal(hearsState(member('x', 'X', 'live', NOW + 1), true, NOW), 'break');
  assert.equal(hearsState(member('x', 'X', 'live', NOW - 1), true, NOW), 'hears');
});

check("alerts about Kai list the shared circles' places once each, with the first circle's name", () => {
  const view = alertsFor('kai', [family, friends], { 'p-home': { arrive: true, leave: false } }, NOW);
  assert.deepEqual(
    view.circles.map((c) => [c.name, c.state]),
    [
      ['Family', 'hears'],
      ['Friends', 'hears'],
    ],
  );
  assert.deepEqual(
    view.places.map((p) => [p.name, p.circleNames, p.choice]),
    [
      ['Home', ['Family', 'Friends'], { arrive: true, leave: false }],
      ['Park', ['Friends'], { arrive: false, leave: false }],
      ['School', ['Family'], { arrive: false, leave: false }],
    ],
  );
});

check("a circle Kai isn't in adds nothing; Mom's break leaves her places unheard", () => {
  assert.deepEqual(
    alertsFor('sam', [family, friends], {}, NOW).places.map((p) => p.name),
    ['Kai home', 'Park'],
  );
  const mom = alertsFor('mom', [family, friends], {}, NOW);
  assert.deepEqual(
    mom.circles.map((c) => c.state),
    ['break'],
  );
  assert.ok(mom.places.every((p) => !p.heard));
  assert.deepEqual(alertsFor('nobody', [family], {}, NOW), { circles: [], places: [] });
});

check('the line under the title names the circles that hear, else a break, else nothing', () => {
  assert.equal(
    ownerLine('Kai', alertsFor('kai', [family, friends], {}, NOW).circles),
    'Kai lets **Family** and **Friends** know when they come and go',
  );
  assert.equal(ownerLine('Mom', alertsFor('mom', [family], {}, NOW).circles), 'Mom is taking a break from **Family**');
  assert.equal(
    ownerLine('Ash', [{ cid: 'w', name: 'Work', state: 'nothing' }]),
    'Ash shares nothing with **Work** right now',
  );
  assert.equal(ownerLine('Ash', []), "You're not in a circle with Ash anymore.");
  assert.ok(!/level/i.test(ownerLine('Kai', [{ cid: 'f', name: 'Family', state: 'hears' }])));
  assert.equal(chipLabel('Kai', 'arrive', 'Home'), 'Tell me when Kai arrives at Home');
});

check('alerts about you: each circle place with its switch, and who could hear about which places', () => {
  const view = alertsAboutMe('me', [friends, family], { fr: ['p-park'] }, true, NOW, NOBODY);
  assert.deepEqual(
    view.places.map((p) => [p.circleName, p.name, p.isHeard]),
    [
      ['Family', 'Home', true],
      ['Family', 'School', true],
      ['Friends', 'Park', false],
      ['Friends', 'Kai home', true],
    ],
  );
  assert.deepEqual(
    view.listeners.map((l) => [l.name, l.placeNames, l.circleNames]),
    [
      ['Kai', ['Home', 'School', 'Kai home'], ['Family', 'Friends']],
      ['Mom', ['Home', 'School'], ['Family']],
      ['Sam', ['Kai home'], ['Friends']],
    ],
  );
  assert.deepEqual(view.quietCircles, []);
});

check('on a break or at Nothing, nobody in that circle is listed as able to hear', () => {
  const resting = { ...family, members: [member('me', 'Test Person', 'live', NOW + HOUR), ...family.members.slice(1)] };
  const view = alertsAboutMe('me', [resting], {}, true, NOW, NOBODY);
  assert.deepEqual(view.listeners, []);
  assert.deepEqual(view.quietCircles, [{ cid: 'fam', name: 'Family', state: 'break' }]);
  const silent = { ...family, members: [member('me', 'Test Person', 'nothing'), ...family.members.slice(1)] };
  assert.equal(alertsAboutMe('me', [silent], {}, true, NOW, NOBODY).quietCircles[0].state, 'nothing');
  const allQuiet = alertsAboutMe('me', [family], { fam: ['p-home', 'p-school'] }, true, NOW, NOBODY);
  assert.deepEqual(allQuiet.listeners, []);
});

check("someone I blocked isn't listed as able to hear about me, and everyone else still is", () => {
  const view = alertsAboutMe('me', [family, friends], {}, true, NOW, new Set(['kai']));
  assert.deepEqual(
    view.listeners.map((l) => l.name),
    ['Mom', 'Sam'],
  );
  assert.equal(view.places.length, 4);
  const screen = readFileSync(new URL('../src/app/alerts/index.tsx', import.meta.url), 'utf8');
  assert.match(screen, /circles && quiet && answer !== undefined && blockedUids\s+\?/);
});

check('someone who blocked me reads as Hidden does, whatever they share or however long their break', () => {
  const kaiAs = (level, breakUntil, granted) => ({
    ...family,
    members: family.members.map((m) =>
      m.uid === 'kai' ? asSeen(member('kai', 'Kai', level, breakUntil), granted) : m,
    ),
  });
  const hidden = alertsFor('kai', [kaiAs('nothing', null, false)], {}, NOW);
  assert.equal(ownerLine('Kai', hidden.circles), 'Kai shares nothing with **Family** right now');
  for (const level of ['stream', 'live', 'places', 'nothing'])
    for (const breakUntil of [null, NOW + HOUR])
      assert.deepEqual(alertsFor('kai', [kaiAs(level, breakUntil, false)], {}, NOW), hidden);
  const screen = readFileSync(new URL('../src/app/alerts/[uid].tsx', import.meta.url), 'utf8');
  assert.match(screen, /granted === undefined\) return null;/);
  assert.match(screen, /member\.uid === ownerUid \? asSeen\(member, granted\) : member/);
});

check('a place sends nothing until the break ends only when every circle that would hear Kai is on a break', () => {
  const onBreak = (circle, level) => ({
    ...circle,
    members: circle.members.map((m) => (m.uid === 'kai' ? member('kai', 'Kai', level, NOW + HOUR) : m)),
  });
  const atLevel = (circle, level) => ({
    ...circle,
    members: circle.members.map((m) => (m.uid === 'kai' ? member('kai', 'Kai', level) : m)),
  });
  const reason = (circles) =>
    Object.fromEntries(alertsFor('kai', circles, {}, NOW).places.map((p) => [p.name, p.quietBecause]));
  assert.deepEqual(reason([family, friends]), { Home: null, Park: null, School: null });
  assert.deepEqual(reason([onBreak(family, 'live'), onBreak(friends, 'places')]), {
    Home: 'break',
    Park: 'break',
    School: 'break',
  });
  // Home is in both: Friends still hears Kai there, so only School waits on the break.
  assert.deepEqual(reason([onBreak(family, 'live'), friends]), { Home: null, Park: null, School: 'break' });
  // A break from a circle that sees nothing of Kai wouldn't carry alerts when it ends.
  assert.deepEqual(reason([onBreak(family, 'nothing'), atLevel(friends, 'nothing')]), {
    Home: 'nothing',
    Park: 'nothing',
    School: 'nothing',
  });
  assert.deepEqual(reason([onBreak(family, 'live'), atLevel(friends, 'nothing')]).Home, 'break');
  assert.equal(quietLine('Kai', 'break'), "Nothing reaches you until Kai's break ends");
  assert.equal(quietLine('Kai', 'nothing'), 'Nothing reaches you until Kai shares again');
});

check('arrivals off: on the map and Live hear nothing, Arrive & leave still does, and the words never say why', () => {
  for (const level of ['stream', 'live', 'places', 'nothing'])
    for (const answer of [true, false, null])
      assert.equal(hearsAtLevel(level, answer === true), sharesArrivals(level, answer), `${level}, ${answer}`);
  assert.equal(hearsState(member('x', 'X', 'live'), false, NOW), 'off');
  assert.equal(hearsState(member('x', 'X', 'stream'), false, NOW), 'off');
  assert.equal(hearsState(member('x', 'X', 'places'), false, NOW), 'hears');
  assert.equal(hearsState(member('x', 'X', 'nothing'), false, NOW), 'nothing');
  assert.equal(hearsState(member('x', 'X', 'live', NOW + 1), false, NOW), 'break');
  const off = { ...family, arrivalsOn: {} };
  const view = alertsFor('kai', [off], {}, NOW);
  assert.equal(ownerLine('Kai', view.circles), "Kai isn't sharing arrivals right now");
  assert.ok(view.places.every((p) => p.quietBecause === 'off'));
  assert.equal(quietLine('Kai', 'off'), "Kai isn't sharing arrivals right now");
  // Said once at the top, never again under each place; a place still says it when the top says something else.
  assert.equal(quietSaidAtTop(view), true);
  // Friends is on Arrive & leave, so Kai is heard there while Family has arrivals off.
  const both = alertsFor('kai', [off, { ...friends, arrivalsOn: {} }], {}, NOW);
  assert.equal(ownerLine('Kai', both.circles), 'Kai lets **Friends** know when they come and go');
  assert.deepEqual(
    both.places.map((p) => [p.name, p.quietBecause]),
    [
      ['Home', null],
      ['Park', null],
      ['School', 'off'],
    ],
  );
  assert.equal(quietSaidAtTop(both), false);
  // On a break with arrivals off, the end of the break brings no alerts, so the line doesn't promise any.
  const mom = alertsFor('mom', [off], {}, NOW);
  assert.ok(mom.places.every((p) => p.quietBecause === 'off'));
  // The top says "taking a break" there, so the places say what the break's end won't change.
  assert.equal(quietSaidAtTop(mom), false);
});

check('someone who blocked you reads as Hidden whether their arrivals are on or off, so neither gives a block away', () => {
  const as = (level, arrivalsOn, granted) => {
    const members = family.members.map((each) => (each.uid === 'kai' ? asSeen({ ...each, level }, granted) : each));
    const view = alertsFor('kai', [{ ...family, members, arrivalsOn }], {}, NOW);
    return [ownerLine('Kai', view.circles), view.places.map((p) => [p.name, p.heard, p.quietBecause])];
  };
  const hidden = as('nothing', {}, false);
  assert.deepEqual(as('live', { kai: true }, false), hidden);
  assert.deepEqual(as('live', {}, false), hidden);
  assert.notDeepEqual(as('live', {}, true), hidden);
});

check('alerts about you with arrivals off: nobody is listed, by your own answer and not by what the circles read', () => {
  for (const answer of [false, null]) {
    const view = alertsAboutMe('me', [family], {}, answer, NOW, NOBODY);
    assert.deepEqual(view.listeners, []);
    assert.deepEqual(view.quietCircles, [{ cid: 'fam', name: 'Family', state: 'off' }]);
  }
});

check('why nothing reaches you is said once: at the top, or under the places it is true for', () => {
  const kaiIn = (circle, level, breakUntil = null) => ({
    ...circle,
    members: circle.members.map((m) => (m.uid === 'kai' ? member('kai', 'Kai', level, breakUntil) : m)),
  });
  const saidAtTop = (...circles) => quietSaidAtTop(alertsFor('kai', circles, {}, NOW));
  // The same everywhere, so the top line has said it: Hidden (and so a block, which reads the same) or a break.
  assert.equal(saidAtTop(kaiIn(family, 'nothing'), kaiIn(friends, 'nothing')), true);
  assert.equal(saidAtTop(kaiIn(family, 'live', NOW + HOUR), kaiIn(friends, 'live', NOW + HOUR)), true);
  // Friends still hears, or is quiet for another reason: the top line can't say which places, so they do.
  assert.equal(saidAtTop(kaiIn(family, 'nothing'), friends), false);
  assert.equal(saidAtTop(kaiIn(family, 'live', NOW + HOUR), friends), false);
  assert.equal(saidAtTop(kaiIn(family, 'live', NOW + HOUR), kaiIn(friends, 'nothing')), false);
  assert.equal(saidAtTop(family, friends), false);
  // On a break from a circle that hears nothing anyway: its end wouldn't bring alerts back, so the places say so.
  assert.equal(saidAtTop(kaiIn(family, 'nothing', NOW + HOUR)), false);
  const screen = readFileSync(new URL('../src/app/alerts/[uid].tsx', import.meta.url), 'utf8');
  assert.match(screen, /saysWhy=\{!saidAtTop\}/);
  assert.match(screen, /place\.quietBecause && saysWhy \?/);
  assert.equal(screen.match(/isQuiet=\{isQuiet\}/g)?.length, 2, 'both bells go lighter where nothing can reach you');
});

check('the column titles stand as far from the top of their card as the rows do from its sides', () => {
  const parts = readFileSync(new URL('../src/alerts/AlertParts.tsx', import.meta.url), 'utf8');
  const screen = readFileSync(new URL('../src/app/alerts/[uid].tsx', import.meta.url), 'utf8');
  const side = /function Card\([^]*?className='[^']*\bpx-(\d+)/.exec(parts)?.[1];
  const top = /The column titles[^]*?className='[^']*\bpt-(\d+)/.exec(screen)?.[1];
  assert.ok(side);
  assert.equal(top, side);
});

check("the places heading names the shared circles, since others' places are listed too", () => {
  assert.equal(
    placesHeading(alertsFor('kai', [family, friends], {}, NOW).circles),
    'Places in Family and Friends',
  );
});

check('with two shared circles, the places sit under each circle, so two places called Home can be told apart', () => {
  const work = {
    cid: 'wk',
    name: 'Work',
    members: [member('me', 'Test Person', 'live'), member('kai', 'Kai', 'places')],
    places: [place('w-home', 'Home', 'home'), place('p-park', 'Park')],
    arrivalsOn: { me: true },
  };
  const groups = placeGroups(alertsFor('kai', [family, work, friends], {}, NOW));
  // One circle's own places first, in the circles' order; a place two circles hold, once, under both names.
  assert.deepEqual(
    groups.map((g) => [g.heading, g.cid, g.places.map((p) => p.name)]),
    [
      ['Family', 'fam', ['School']],
      ['Work', 'wk', ['Home']],
      ['Family and Friends', 'fam', ['Home']],
      ['Friends and Work', 'fr', ['Park']],
    ],
  );
});

check('two places with one name in a list say who added each; a name used once says nothing', () => {
  const both = {
    cid: 'fam',
    name: 'Family',
    members: [member('me', 'Test Person', 'live'), member('kai', 'Kai', 'stream')],
    places: [
      { pid: 'a', name: 'Home', kind: 'home', createdBy: 'me', addedByName: 'Test Person' },
      { pid: 'b', name: 'Home', kind: 'home', createdBy: 'kai', addedByName: 'Kai' },
      { pid: 'c', name: 'Park', kind: 'pin', createdBy: 'kai', addedByName: 'Kai' },
    ],
    arrivalsOn: { kai: true },
  };
  const list = alertsFor('kai', [both], {}, NOW).places;
  assert.deepEqual(
    list.map((p) => [p.pid, addedByLine(p, list, 'me')]),
    [
      ['a', 'Added by you'],
      ['b', 'Added by Kai'],
      ['c', null],
    ],
  );
});

check('with one shared circle, one group and no heading, as before', () => {
  const groups = placeGroups(alertsFor('kai', [family], {}, NOW));
  assert.deepEqual(groups.map((g) => [g.heading, g.places.length]), [[null, 2]]);
});

console.log(`Alert checks: ${passed}/${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
