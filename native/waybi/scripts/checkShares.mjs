// One-to-one shares and "who sees you" on a fixed clock (src/data/shareTimes.ts, #1598). The app has no test runner,
// so this runs the pure functions with Node's type stripping. Run: npm run -s shares:check
import assert from 'node:assert/strict';

import {
  LATEST_PICK_MS,
  MAX_SHARE_MS,
  MIN_SHARE_MS,
  nextChangeAt,
  nextLocalMidnight,
  shareEnd,
  whoSeesMe,
} from '../src/data/shareTimes.ts';

const NOW = Date.UTC(2026, 11, 22, 23);
const MIDNIGHT = Date.UTC(2026, 11, 23, 5);
// The clock-change checks need a zone that changes its clocks, whatever zone CI runs in; Node reads TZ when it changes.
process.env.TZ = 'America/New_York';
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

check('1 hour, rest of today and a picked time end when the person chose', () => {
  assert.deepEqual(shareEnd({ kind: 'hour' }, NOW, MIDNIGHT), { ok: true, untilMs: NOW + HOUR });
  assert.deepEqual(shareEnd({ kind: 'restOfToday' }, NOW, MIDNIGHT), { ok: true, untilMs: MIDNIGHT });
  assert.deepEqual(shareEnd({ kind: 'until', atMs: NOW + 3 * HOUR }, NOW, MIDNIGHT), {
    ok: true,
    untilMs: NOW + 3 * HOUR,
  });
});

check('rest of today picked a minute before midnight still runs the shortest share', () => {
  assert.deepEqual(shareEnd({ kind: 'restOfToday' }, MIDNIGHT - 60_000, MIDNIGHT), {
    ok: true,
    untilMs: MIDNIGHT - 60_000 + MIN_SHARE_MS,
  });
});

check('a picked time too soon or past 7 days asks again rather than cutting it', () => {
  assert.deepEqual(shareEnd({ kind: 'until', atMs: NOW + 60_000 }, NOW, MIDNIGHT), { ok: false, reason: 'tooSoon' });
  assert.deepEqual(shareEnd({ kind: 'until', atMs: NOW + LATEST_PICK_MS + 1 }, NOW, MIDNIGHT), {
    ok: false,
    reason: 'tooFar',
  });
  assert.equal(shareEnd({ kind: 'until', atMs: NOW + LATEST_PICK_MS }, NOW, MIDNIGHT).ok, true);
  // A phone a few minutes ahead of the server still writes under the rules' cap.
  assert.ok(LATEST_PICK_MS + MIN_SHARE_MS <= MAX_SHARE_MS);
});

const g = (viewerUid, parts) => ({ viewerUid, stream: null, spot: null, places: null, ...parts });

check('who sees you: the most of each circle and share, most first', () => {
  const rows = whoSeesMe(
    [
      g('mom', { spot: { via: 'fam', from: 0 }, places: { via: 'fam', from: 0 } }),
      g('sam', { places: { via: 'friends', from: 0 } }),
      g('dad', { stream: { via: 'fam', from: 0 } }),
    ],
    [{ otherUid: 'theo', until: NOW + HOUR, note: null }],
    {},
    NOW,
  );
  assert.deepEqual(
    rows.map((r) => [r.uid, r.sees]),
    [
      ['theo', 'live'],
      ['dad', 'live'],
      ['mom', 'spot'],
      ['sam', 'places'],
    ],
  );
  assert.deepEqual(rows[0].share, { until: NOW + HOUR, note: null });
  assert.deepEqual(rows[2].circles, ['fam']);
});

check('a share that ended is gone from the list the moment the rules stop it', () => {
  const shares = [{ otherUid: 'theo', until: NOW + HOUR, note: null }];
  assert.equal(whoSeesMe([], shares, {}, NOW + HOUR - 1).length, 1);
  assert.equal(whoSeesMe([], shares, {}, NOW + HOUR).length, 0);
});

check('a circle on a break lists nobody until the break ends, then lists them', () => {
  const grants = [g('mom', { spot: { via: 'fam', from: NOW + HOUR } })];
  assert.equal(whoSeesMe(grants, [], {}, NOW).length, 0);
  assert.equal(whoSeesMe(grants, [], {}, NOW + HOUR).length, 1);
  assert.equal(nextChangeAt(grants, [], {}, NOW), NOW + HOUR);
});

check('a share on top of a circle shows both, as Live', () => {
  const rows = whoSeesMe(
    [g('mom', { places: { via: 'fam', from: 0 } })],
    [{ otherUid: 'mom', until: NOW + HOUR, note: 'At the dentist' }],
    {},
    NOW,
  );
  assert.deepEqual(rows, [
    { uid: 'mom', sees: 'live', circles: ['fam'], share: { until: NOW + HOUR, note: 'At the dentist' } },
  ]);
});

check('the list redraws at the next share end', () => {
  assert.equal(
    nextChangeAt(
      [],
      [
        { otherUid: 'a', until: NOW + 2 * HOUR, note: null },
        { otherUid: 'b', until: NOW + HOUR, note: null },
      ],
      {},
      NOW,
    ),
    NOW + HOUR,
  );
  assert.equal(nextChangeAt([], [], {}, NOW), null);
});

check('Go Live lists as Live only while it runs and no break is on, as the rules check', () => {
  // The server writes the Go Live grant with from 0 even during a break.
  const grants = [g('mom', { goLive: { via: 'fam', from: 0 }, places: { via: 'fam', from: 0 } })];
  const running = { fam: { goLiveUntil: NOW + HOUR, breakUntil: null } };
  assert.equal(whoSeesMe(grants, [], running, NOW)[0].sees, 'live');
  const onBreak = { fam: { goLiveUntil: NOW + 2 * HOUR, breakUntil: NOW + HOUR } };
  assert.equal(whoSeesMe(grants, [], onBreak, NOW)[0].sees, 'places');
  assert.equal(whoSeesMe(grants, [], onBreak, NOW + HOUR)[0].sees, 'live');
  assert.equal(nextChangeAt(grants, [], onBreak, NOW), NOW + HOUR);
  assert.equal(whoSeesMe(grants, [], running, NOW + HOUR)[0].sees, 'places');
  assert.equal(nextChangeAt(grants, [], running, NOW), NOW + HOUR);
  assert.equal(whoSeesMe(grants, [], {}, NOW)[0].sees, 'places');
});

check("rest of today ends at the phone's own next midnight, across a clock change", () => {
  const at = (y, m, d, h) => new Date(y, m, d, h).getTime();
  assert.equal(nextLocalMidnight(at(2026, 11, 22, 18)), at(2026, 11, 23, 0));
  assert.equal(nextLocalMidnight(at(2026, 11, 31, 23)), at(2027, 0, 1, 0));
  assert.equal(nextLocalMidnight(at(2027, 2, 13, 22)), at(2027, 2, 14, 0));
  assert.equal(nextLocalMidnight(at(2027, 10, 6, 22)), at(2027, 10, 7, 0));
});

console.log(`Share checks: ${passed}/${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
