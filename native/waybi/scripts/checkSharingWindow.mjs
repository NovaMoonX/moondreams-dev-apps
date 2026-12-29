// When the phone's quiet power-saving notification may show (src/tracking/sharingWindow.ts, Dec 29): only while the
// person shares with someone, never Hidden everywhere or on a break everywhere. On a fixed clock, with Node's type
// stripping. Run: npm run -s sharing-window:check
import assert from 'node:assert/strict';

import { sharingWindow } from '../src/tracking/sharingWindow.ts';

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

console.log(`sharing window checks passed (${passed})`);
