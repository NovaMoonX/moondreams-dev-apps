// What the phone's notifications go by: who sees the person from now on, and the words (docs/waybi/notifications.md,
// #2101). And when the phone's quiet power-saving notification may show (src/tracking/sharingWindow.ts, Dec 29): only while the
// person shares with someone, never Hidden everywhere or on a break everywhere. On a fixed clock, with Node's type
// stripping. Run: npm run -s sharing-window:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { sharingWindow, whoSees } from '../src/tracking/sharingWindow.ts';

const NOW = Date.UTC(2026, 11, 29, 15);
const HOUR = 3_600_000;
let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};
const always = { fromMs: 0, untilMs: Infinity };
const never = { fromMs: Infinity, untilMs: 0 };

check(
  'a circle that sees you (Live, On the map or Arrive & leave) with no break: sharing now, no end',
  () => {
    for (const level of ['live', 'stream', 'places'])
      assert.deepEqual(
        sharingWindow([{ level, breakUntil: null }], [], NOW),
        always,
      );
    assert.deepEqual(
      sharingWindow([{ level: 'live', breakUntil: NOW - 1 }], [], NOW),
      always,
      'a break that ended',
    );
  },
);

check('Hidden everywhere, in no circle, or only gone circles: never', () => {
  assert.deepEqual(
    sharingWindow([{ level: 'nothing', breakUntil: null }], [], NOW),
    never,
  );
  assert.deepEqual(sharingWindow([], [], NOW), never);
  assert.deepEqual(
    sharingWindow([null], [NOW - HOUR], NOW),
    never,
    'a one-to-one share that ended',
  );
});

check('on a break everywhere: from the first break to end, not before', () => {
  const w = sharingWindow(
    [
      { level: 'live', breakUntil: NOW + 3 * HOUR },
      { level: 'places', breakUntil: NOW + HOUR },
      { level: 'nothing', breakUntil: null },
    ],
    [],
    NOW,
  );
  assert.deepEqual(w, { fromMs: NOW + HOUR, untilMs: Infinity });
});

check('a break in one circle while another still sees you: sharing now', () => {
  assert.deepEqual(
    sharingWindow(
      [
        { level: 'live', breakUntil: NOW + HOUR },
        { level: 'places', breakUntil: null },
      ],
      [],
      NOW,
    ),
    always,
  );
});

check(
  'only a one-to-one share: sharing until it ends, whatever the breaks',
  () => {
    assert.deepEqual(sharingWindow([], [NOW + 2 * HOUR, NOW + HOUR], NOW), {
      fromMs: 0,
      untilMs: NOW + 2 * HOUR,
    });
    assert.deepEqual(
      sharingWindow(
        [{ level: 'live', breakUntil: NOW + 5 * HOUR }],
        [NOW + HOUR],
        NOW,
      ),
      { fromMs: 0, untilMs: NOW + HOUR },
    );
  },
);

const TILL_BACK = 8_640_000_000_000_000;
const sees = (members, untils = []) => whoSees(members, untils, NOW, TILL_BACK);
const member = (level, breakUntil = null) => ({ level, breakUntil });

check('the most anyone sees counts, and why when nobody does', () => {
  const only = (stretches) => {
    assert.equal(stretches.length, 1);
    assert.equal(stretches[0].fromMs, 0);
    return [stretches[0].sees, stretches[0].why];
  };
  assert.deepEqual(only(sees([member('live')])), ['map', null]);
  assert.deepEqual(only(sees([member('stream'), member('nothing')])), ['map', null], 'hidden from one circle only');
  assert.deepEqual(only(sees([member('places'), member('nothing')])), ['places', null]);
  assert.deepEqual(only(sees([member('nothing'), member('nothing')])), ['nobody', 'hidden']);
  assert.deepEqual(only(sees([])), ['nobody', 'noCircle']);
  assert.deepEqual(only(sees([null])), ['nobody', 'noCircle'], 'only a circle that is gone');
  assert.deepEqual(only(sees([member('live', TILL_BACK)])), ['nobody', 'break'], "a break until they're back has no end");
  assert.deepEqual(only(sees([member('live', NOW - 1)])), ['map', null], 'a break that ended');
});

check('a break or a share that ends with Waybi closed: what comes next is already known', () => {
  assert.deepEqual(sees([member('live', NOW + HOUR)]), [
    { fromMs: 0, sees: 'nobody', why: 'break' },
    { fromMs: NOW + HOUR, sees: 'map', why: null },
  ]);
  assert.deepEqual(sees([member('live', NOW + 3 * HOUR), member('places', NOW + HOUR), member('nothing')]), [
    { fromMs: 0, sees: 'nobody', why: 'break' },
    { fromMs: NOW + HOUR, sees: 'places', why: null },
    { fromMs: NOW + 3 * HOUR, sees: 'map', why: null },
  ]);
  assert.deepEqual(sees([member('nothing')], [NOW + HOUR, NOW + 2 * HOUR]), [
    { fromMs: 0, sees: 'map', why: null },
    { fromMs: NOW + 2 * HOUR, sees: 'nobody', why: 'hidden' },
  ]);
  assert.deepEqual(sees([], [NOW + HOUR]), [
    { fromMs: 0, sees: 'map', why: null },
    { fromMs: NOW + HOUR, sees: 'nobody', why: 'noCircle' },
  ]);
});

check('it never says people see nothing while the power saving notification may show, or the other way round', () => {
  for (const members of [[member('live')], [member('places', NOW + HOUR)], [member('nothing')], [member('live', TILL_BACK), member('places')], []])
    for (const untils of [[], [NOW + 2 * HOUR]]) {
      const isSharing = sharingWindow(members, untils, NOW).fromMs <= NOW;
      assert.equal(sees(members, untils)[0].sees !== 'nobody', isSharing, JSON.stringify([members, untils]));
    }
});

const words = JSON.parse(readFileSync(new URL('../modules/waybi-tracking/notification-words.json', import.meta.url), 'utf8'));
const longest = (text) => text.replace('until {time}', 'until Wed 10:30 PM').replace('{time}', '10:30 PM').replace('{since}', '23 hours');

check('every notification is a title and a body, each short enough to read whole at large text', () => {
  for (const one of [...words.alwaysOn, ...words.ofItsOwn]) {
    // Measured in the drawings at text size 1.3 on a 411-point phone: about this many letters fit on one line.
    assert.ok(one.title.length <= 31, `${one.id}: "${one.title}" is ${one.title.length} letters`);
    const body = one.id === 'break' ? one.body.replace('{time}', '10 PM') : longest(one.body);
    assert.ok(body.length <= 38, `${one.id}: "${body}" is ${body.length} letters`);
  }
  assert.equal(new Set(words.alwaysOn.map((one) => one.id)).size, words.alwaysOn.length);
});

check('nothing always on says Waybi stopped or keeps no spots, since it still keeps the person\'s own', () => {
  for (const one of words.alwaysOn)
    assert.doesNotMatch(`${one.title} ${one.body}`, /stop|paus|not (saving|keeping|recording)|asleep|resting/i, one.id);
});

check('the guide shows the same words, so what is written down is what people get', () => {
  const guide = readFileSync(new URL('../../../docs/waybi/notifications.md', import.meta.url), 'utf8');
  for (const one of [...words.alwaysOn, ...words.ofItsOwn])
    assert.ok(guide.includes(`| ${one.title} | ${one.body.replace('{time} spot', '2:10 PM spot').replace('{since}', 'an hour').replace('{time}', one.id === 'break' ? '6 PM' : '6:30 PM')} |`), `${one.id} isn't in the guide`);
});

console.log(`sharing window checks passed (${passed})`);
