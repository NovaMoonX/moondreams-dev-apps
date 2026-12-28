// Look now on the phones, on a fixed clock (src/look/lookModel.ts, #1784): what the person asking sees (waiting, looking,
// a no that reads the same for Never, the wait before asking again), which Looks keep the looked-at phone on Live, the
// push wake that turns Live on with Waybi closed, who may ask, and the words for each Looking choice. Its times must
// match the server's (functions/src/apps/waybi/look.ts), which decides every ask. The app has no test runner, so this
// runs the pure functions with Node's type stripping. Run: npm run -s look:check
import assert from 'node:assert/strict';

import { readdirSync, readFileSync } from 'node:fs';

import * as server from '../../../functions/src/apps/waybi/look.ts';
import { pushTarget } from '../src/look/pushTarget.ts';
import {
  ANSWER_WITHIN_MS,
  canAsk,
  isLooking,
  isOpenAsk,
  LOOK_GAP_MS,
  LOOK_MS,
  LOOKING_AT_YOU,
  lookersNow,
  lookingAt,
  looksStillShared,
  withWaitingBreaks,
  minutesLeft,
  openAsks,
  readLookRecord,
  readLookRecords,
  readLookSetting,
  readLookWake,
  runningLooks,
  settingCopy,
  turnedOffLine,
  viewerLine,
  viewerLook,
  viewerLookChangesAtMs,
} from '../src/look/lookModel.ts';

const NOW = Date.UTC(2026, 11, 23, 22, 0, 0);
const MIN = 60 * 1000;
const ask = (at = NOW) => ({ askedAt: at, state: 'ask', untilMs: null, answeredAt: null });
const allowed = (until, at = NOW - MIN) => ({ askedAt: at, state: 'allowed', untilMs: until, answeredAt: at });
const declined = (at = NOW - MIN) => ({ askedAt: at, state: 'declined', untilMs: null, answeredAt: at });

const cases = [
  [
    'the phone keeps the server’s times',
    () => {
      assert.equal(LOOK_MS, server.LOOK_MS);
      assert.equal(LOOK_GAP_MS, server.LOOK_GAP_MS);
      assert.equal(ANSWER_WITHIN_MS, server.ANSWER_WITHIN_MS);
    },
  ],
  [
    'the phone reads a record the way the server writes it',
    () => {
      const written = { askedAt: NOW, state: 'allowed', untilMs: NOW + LOOK_MS, answeredAt: NOW };
      assert.deepEqual(readLookRecord(written), written);
      assert.deepEqual(readLookRecord({ askedAt: NOW, state: 'ask' }), ask());
      assert.equal(readLookRecord({ askedAt: NOW, state: 'peek' }), null);
      assert.deepEqual(Object.keys(readLookRecords({ a: written, b: 'junk', c: null })), ['a']);
    },
  ],
  ['nothing asked: they may ask', () => assert.deepEqual(viewerLook(null, NOW), { kind: 'none' })],
  [
    'an open ask waits, then reads as a no once it can’t be answered',
    () => {
      assert.deepEqual(viewerLook(ask(), NOW + MIN), { kind: 'waiting', askedAt: NOW });
      assert.deepEqual(viewerLook(ask(), NOW + ANSWER_WITHIN_MS + 1), { kind: 'no', askAgainAtMs: NOW + ANSWER_WITHIN_MS + LOOK_GAP_MS });
      assert.equal(viewerLookChangesAtMs(ask(), NOW), NOW + ANSWER_WITHIN_MS + 1);
    },
  ],
  [
    'a yes shows Live until it ends, then a wait before asking again',
    () => {
      const r = allowed(NOW + LOOK_MS);
      assert.deepEqual(viewerLook(r, NOW), { kind: 'looking', untilMs: NOW + LOOK_MS });
      assert.deepEqual(viewerLook(r, NOW + LOOK_MS), { kind: 'ended', askAgainAtMs: NOW + LOOK_MS + LOOK_GAP_MS });
      assert.deepEqual(viewerLook(r, NOW + LOOK_MS + LOOK_GAP_MS), { kind: 'none' });
      assert.equal(viewerLookChangesAtMs(r, NOW), NOW + LOOK_MS);
    },
  ],
  [
    'a no waits LOOK_GAP_MS from the no',
    () => {
      assert.deepEqual(viewerLook(declined(NOW), NOW + MIN), { kind: 'no', askAgainAtMs: NOW + LOOK_GAP_MS });
      assert.deepEqual(viewerLook(declined(NOW), NOW + LOOK_GAP_MS), { kind: 'none' });
    },
  ],
  [
    'the phone’s wait before asking again matches the server’s',
    () => {
      for (const r of [ask(), allowed(NOW + LOOK_MS), allowed(NOW + MIN), declined(NOW)]) {
        for (const at of [NOW, NOW + 3 * MIN, NOW + 7 * MIN, NOW + 12 * MIN, NOW + 20 * MIN]) {
          const phone = viewerLook(r, at);
          const mayAsk = phone.kind === 'none';
          const serverRecord = server.readLookRecord(r);
          assert.equal(mayAsk, server.nextAskAtMs(serverRecord, at) === null, `${r.state} at +${(at - NOW) / MIN} min`);
        }
      }
    },
  ],
  [
    'the looked-at person’s sign lists each running Look, soonest to end first, in the notification’s words',
    () => {
      const atMe = { mom: allowed(NOW + 4 * MIN), sam: ask(), ana: allowed(NOW + MIN), kim: declined(), old: allowed(NOW) };
      assert.deepEqual(lookersNow(atMe, NOW), [
        { uid: 'ana', untilMs: NOW + MIN },
        { uid: 'mom', untilMs: NOW + 4 * MIN },
      ]);
      assert.deepEqual(lookersNow(atMe, NOW + MIN), [{ uid: 'mom', untilMs: NOW + 4 * MIN }]);
      assert.deepEqual(lookersNow({}, NOW), []);
      assert.equal(`Robin ${LOOKING_AT_YOU}`, server.lookingPush('Robin', 'robin', 'kai', NOW + LOOK_MS).title);
      assert.ok(!/\bnote\b/i.test(LOOKING_AT_YOU));
    },
  ],
  [
    'a break stops a Look on the phone at once, signal or not, unless another circle with the asker has no break',
    () => {
      const atMe = { kai: allowed(NOW + LOOK_MS) };
      const family = (breakUntil) => ({ breakUntil, members: ['me', 'kai'] });
      assert.deepEqual(runningLooks(looksStillShared(atMe, [family(null)], NOW), NOW), [{ until: NOW + LOOK_MS }]);
      assert.deepEqual(runningLooks(looksStillShared(atMe, [family(NOW + MIN)], NOW), NOW), [], 'on a break: Live stops');
      assert.deepEqual(
        runningLooks(looksStillShared(atMe, [family(NOW + MIN), { breakUntil: null, members: ['me', 'kai'] }], NOW), NOW),
        [{ until: NOW + LOOK_MS }],
        'still shared in another circle with no break',
      );
      assert.deepEqual(looksStillShared(atMe, [{ breakUntil: null, members: ['me', 'sam'] }], NOW), {}, 'no circle with Kai');
      assert.deepEqual(runningLooks(looksStillShared(atMe, [family(NOW - 1)], NOW), NOW).length, 1, 'a break that has ended');
      // A break picked with no signal, not sent yet (#1833), counts too, also after a restart.
      const circles = { fam: family(null) };
      assert.deepEqual(runningLooks(looksStillShared(atMe, withWaitingBreaks(circles, { fam: NOW + MIN }), NOW), NOW), [], 'waiting break');
      assert.equal(runningLooks(looksStillShared(atMe, withWaitingBreaks({ fam: family(NOW + MIN) }, { fam: null }), NOW), NOW).length, 1, "I'm back, not sent yet");
      // Hidden picked while the Look ran ends it on the phone at once; a yes given after Hidden still runs.
      const hid = { breakUntil: null, members: ['me', 'kai'], hiddenAt: NOW };
      assert.deepEqual(runningLooks(looksStillShared(atMe, [hid], NOW + 1), NOW + 1), [], 'Hidden after the yes');
      const laterYes = { kai: { ...allowed(NOW + 2 * MIN + LOOK_MS), answeredAt: NOW + 2 * MIN } };
      assert.equal(runningLooks(looksStillShared(laterYes, [hid], NOW + 2 * MIN), NOW + 2 * MIN).length, 1, 'a yes given while Hidden');
      assert.deepEqual(
        runningLooks(looksStillShared(atMe, withWaitingBreaks(circles, {}, { fam: NOW }), NOW + 1), NOW + 1),
        [],
        'Hidden picked with no signal, not sent yet',
      );
    },
  ],
  [
    'only a running Look keeps the looked-at phone on Live, and only the asker sees it',
    () => {
      const atMe = { mom: allowed(NOW + LOOK_MS), sam: ask(), ana: allowed(NOW - 1), kim: declined() };
      assert.deepEqual(runningLooks(atMe, NOW), [{ until: NOW + LOOK_MS }]);
      assert.deepEqual(lookingAt(atMe, NOW), ['mom']);
      assert.deepEqual(openAsks({ ...atMe, old: ask(NOW - ANSWER_WITHIN_MS - 1) }, NOW), ['sam']);
      assert.equal(isLooking(atMe.mom, NOW), true);
      assert.equal(isLooking(atMe.ana, NOW), false);
      assert.equal(isOpenAsk(atMe.sam, NOW), true);
    },
  ],
  [
    'a push wakes Live only for this account, only while the Look runs, never longer than one',
    () => {
      const data = { wake: 'look', owner: 'kai', untilMs: String(NOW + LOOK_MS) };
      assert.equal(readLookWake(data, 'kai', NOW), NOW + LOOK_MS);
      assert.equal(readLookWake(data, 'sam', NOW), null);
      assert.equal(readLookWake(data, null, NOW), null);
      assert.equal(readLookWake(data, 'kai', NOW + LOOK_MS), null);
      assert.equal(readLookWake({ ...data, untilMs: String(NOW + 60 * MIN) }, 'kai', NOW), null);
      assert.equal(readLookWake({ ...data, wake: 'other' }, 'kai', NOW), null);
      assert.equal(readLookWake(undefined, 'kai', NOW), null);
      // The server's own wake reads back.
      assert.equal(readLookWake(server.lookWake('kai', NOW + LOOK_MS), 'kai', NOW), NOW + LOOK_MS);
    },
  ],
  [
    'every notification the server sends opens somewhere in the app when tapped (owner, Dec 23)',
    () => {
      // Each `path:` in the server's Waybi pushes, with its ids made up. A new kind of notification fails here until
      // pushTarget sends its tap somewhere.
      const dir = new URL('../../../functions/src/apps/waybi/', import.meta.url);
      const paths = readdirSync(dir)
        .filter((file) => file.endsWith('.ts'))
        .flatMap((file) =>
          [...readFileSync(new URL(file, dir), 'utf8').matchAll(/path: `(\/[^`]*)`/g)].map((m) =>
            m[1].replace(/\$\{[^}]+\}/g, 'abc123'),
          ),
        );
      assert.ok(paths.length >= 5, `found only ${paths.length} notification paths`);
      for (const path of paths) {
        assert.ok(pushTarget(path) !== null, `a tap on a notification for ${path} opens nothing`);
      }
      assert.deepEqual(pushTarget('/person/abc123'), { pathname: '/(tabs)/map', params: { focus: 'abc123' } });
      // Until its answer screen lands (#1808), a check-in ask opens the map on whoever asked.
      assert.deepEqual(pushTarget('/check-in/abc123'), { pathname: '/(tabs)/map', params: { focus: 'abc123' } });
      assert.equal(pushTarget('/look/from/abc123'), '/look/from/abc123');
      assert.equal(pushTarget('/reports/abc123'), '/reports/abc123');
      assert.equal(pushTarget('https://example.com'), null);
    },
  ],
  [
    'anyone in a circle can be asked, at any level (owner, Dec 23); Live needs no Look; only a break can’t',
    () => {
      assert.equal(LOOK_GAP_MS, 5 * 60 * 1000);
      assert.equal(canAsk(['spot']), 'yes');
      assert.equal(canAsk(['spot', 'places']), 'yes');
      assert.equal(canAsk(['live']), 'alreadyLive');
      assert.equal(canAsk(['goLive', 'spot']), 'alreadyLive');
      assert.equal(canAsk(['places']), 'yes');
      assert.equal(canAsk(['nothing']), 'yes');
      assert.equal(canAsk(['onBreak', 'nothing']), 'yes');
      assert.equal(canAsk(['onBreak']), 'notShared');
      assert.equal(canAsk([]), 'notShared');
    },
  ],
  [
    'Ask me is the default, and the choices say plainly what each one does',
    () => {
      assert.equal(readLookSetting(undefined), 'ask');
      assert.equal(readLookSetting('always'), 'always');
      assert.equal(settingCopy('ask', 'Robin').label, 'Ask me');
      assert.match(settingCopy('always', 'Robin').line, /without asking you first/);
      assert.match(settingCopy('always', 'Robin').line, /notification each time/);
      assert.match(settingCopy('never', 'Robin').line, /aren't notified/);
      // A Never shows to the asker as turned off, with who can turn it back on (owner, Dec 23).
      assert.match(settingCopy('never', 'Robin').line, /asking is turned off/);
      assert.match(turnedOffLine('Kai'), /^Kai turned off asks to look from you/);
    },
  ],
  [
    'the asker reads who, how long and that only they see it, in min and never "a note"',
    () => {
      assert.equal(
        viewerLine({ kind: 'none' }, 'Kai', NOW),
        'Kai gets a notification. If they say yes, you see them Live for 5 min. Only you see it.',
      );
      assert.equal(
        viewerLine({ kind: 'looking', untilMs: NOW + 4 * MIN + 1 }, 'Kai', NOW),
        'You can see Kai Live for 5 more min. Only you can see it.',
      );
      assert.equal(
        viewerLine({ kind: 'no', askAgainAtMs: NOW + 8 * MIN }, 'Kai', NOW),
        "Kai can't share right now. You can ask again in 8 min.",
      );
      assert.equal(minutesLeft(NOW + 1, NOW), 1);
      const all = [
        ...['ask', 'always', 'never'].map((s) => settingCopy(s, 'Kai').line),
        ...[
          { kind: 'none' },
          { kind: 'waiting', askedAt: NOW },
          { kind: 'looking', untilMs: NOW + MIN },
          { kind: 'ended', askAgainAtMs: NOW + MIN },
        ].map((l) => viewerLine(l, 'Kai', NOW)),
      ];
      for (const line of all) {
        assert.ok(!/\bnote\b/i.test(line), line);
        assert.ok(!/\d\s?m\b/.test(line), `bare m in: ${line}`);
        assert.ok(!/\bminutes?\b/.test(line), `minutes is "min": ${line}`);
      }
    },
  ],
];

const failures = cases.filter(([name, run]) => {
  try {
    run();
    return false;
  } catch (error) {
    console.error(`FAIL ${name}\n${error.message}`);
    return true;
  }
});
console.log(`Look now checks: ${cases.length - failures.length}/${cases.length} passed`);
process.exit(failures.length === 0 ? 0 : 1);
