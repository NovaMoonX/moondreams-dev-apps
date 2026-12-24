import assert from 'node:assert/strict';

import {
  buildRecap,
  buildSnapshot,
  keepSnapshots,
} from '../../src/apps/runway/recap/buildRecap.ts';
import type {
  RecapCard,
  RecapFigures,
  RecapInput,
  RecapSnapshot,
} from '../../src/apps/runway/recap/types.ts';

const DAY = 86_400_000;
const utc = (month: number, day: number, hour = 0, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour, minute);
const flat = (text: string) => text.replace(/\u00a0/g, ' ');

const BEFORE: RecapFigures = {
  freeCents: 31600,
  allCents: 214000,
  nextPay: null,
  holders: [
    { id: 'a1', name: 'Checking A', cents: 164000 },
    { id: 'c1', name: 'Venture X', cents: 20000 },
  ],
  envelopes: [{ id: 'e2', name: 'Dining out', cents: 500 }],
  paidBills: [],
};

const NOW = utc(12, 22, 16); // 8:00 in Los Angeles
const ZONE = 'America/Los_Angeles';
const YESTERDAY = buildSnapshot(BEFORE, NOW - DAY, ZONE);

const PAY = {
  dayKey: 'p1',
  name: 'Work pay',
  on: utc(12, 31),
  lowCents: 180000,
  highCents: 180000,
  isConfirmed: false,
  covers: null,
};

const INPUT: RecapInput = {
  now: NOW,
  timeZone: ZONE,
  cards: [],
  figures: { ...BEFORE, nextPay: PAY },
  snapshots: [YESTERDAY],
  purchases: [],
  level: 'track',
  behind: null,
  areAmountsHidden: false,
  isOn: true,
  startDate: utc(11, 1),
  seenOn: null,
  openedOn: utc(12, 21),
  isLoaded: true,
};

const recap = (extra: Partial<RecapInput> = {}) =>
  buildRecap({ ...INPUT, ...extra });

// When it shows, and why not.
assert.equal(recap().isShown, true);
assert.equal(recap({ now: utc(12, 22, 19, 59) }).isShown, true);
assert.equal(recap({ now: utc(12, 22, 20, 0) }).hiddenReason, 'afterNoon');
// The same instant is morning in one zone and afternoon in another.
assert.equal(
  recap({ now: utc(12, 22, 16), timeZone: 'Europe/London' }).hiddenReason,
  'afterNoon',
);
// The day clocks spring forward: 18:59 UTC is 11:59 there, 19:00 is noon.
assert.equal(
  recap({ now: Date.UTC(2027, 2, 14, 18, 59), openedOn: null }).isShown,
  true,
);
assert.equal(
  recap({ now: Date.UTC(2027, 2, 14, 19, 0), openedOn: null }).hiddenReason,
  'afterNoon',
);
assert.equal(recap({ isOn: false }).hiddenReason, 'turnedOff');
assert.equal(recap({ isLoaded: false }).hiddenReason, 'loading');
assert.equal(recap({ startDate: null }).hiddenReason, 'noStartingDay');
assert.equal(recap({ seenOn: utc(12, 22) }).hiddenReason, 'alreadySeen');
assert.equal(recap({ seenOn: utc(12, 21) }).isShown, true);
assert.equal(recap({ openedOn: utc(12, 22) }).hiddenReason, 'notFirstOpen');

// Quiet.
const quiet = recap();
assert.equal(quiet.quiet, 'A quiet morning. Nothing needs you today.');
assert.deepEqual(quiet.changed, []);
assert.deepEqual(
  quiet.numbers.map((entry) => [entry.id, flat(entry.value), entry.change]),
  [
    ['free', '$316.00', null],
    ['all', '$2,140.00', null],
    ['nextPay', '$1,800.00 on Dec 31st', null],
  ],
);
assert.deepEqual(
  recap({ level: 'plan' }).numbers.map((entry) => entry.id),
  ['free', 'nextPay'],
);

// One cause is one line.
const spent = {
  figures: {
    ...BEFORE,
    freeCents: 23200,
    allCents: 205600,
    holders: [
      { id: 'a1', name: 'Checking A', cents: 164000 },
      { id: 'c1', name: 'Venture X', cents: 28400 },
    ],
    envelopes: [{ id: 'e2', name: 'Dining out', cents: -1200 }],
  },
  purchases: [
    { name: 'Safeway', cents: 6000, createdAt: NOW - 1000, holderId: 'c1' },
    { name: 'Cafe', cents: 2400, createdAt: NOW - 500, holderId: 'c1' },
    { name: 'Old', cents: 9900, createdAt: NOW - 3 * DAY, holderId: 'c1' },
  ],
};
const afterSpend = recap(spent);
assert.deepEqual(afterSpend.changed.map(flat), [
  'Free to Spend went from $316.00 to $232.00 after 2 purchases totalling $84.00, the largest at Safeway, and Dining out went $12.00 over.',
]);
assert.equal(afterSpend.quiet, null);
assert.equal(afterSpend.since, null);
assert.equal(afterSpend.numbers[0].change, 'Down $84.00');

// A paid bill and a balance that moved with no purchase are their own lines.
const paid = recap({
  figures: {
    ...BEFORE,
    holders: [
      { id: 'a1', name: 'Checking A', cents: 39000 },
      { id: 'c1', name: 'Venture X', cents: 25000 },
    ],
    paidBills: [{ key: 'b1:1', name: 'Rent', cents: 125000, holderId: 'a1' }],
  },
});
assert.deepEqual(paid.changed, [
  'Rent was paid ($1,250.00).',
  'Venture X went from $200.00 to $250.00.',
]);

const many = recap({
  figures: {
    ...BEFORE,
    paidBills: [1, 2, 3, 4, 5, 6].map((n) => ({
      key: `b${n}`,
      name: `Bill ${n}`,
      cents: n * 100,
      holderId: null,
    })),
  },
});
assert.equal(many.changed.length, 4);
assert.match(many.changed[0], /^Bill 6/);

const income = recap({
  figures: { ...BEFORE, freeCents: 51600 },
  purchases: [
    { name: 'Payer', cents: -20000, createdAt: NOW - 1000, holderId: 'a1' },
  ],
});
assert.deepEqual(income.changed, [
  'Free to Spend went from $316.00 to $516.00 after $200.00 came in.',
]);

// No snapshot, an older one, and one too old.
const none = recap({ ...spent, snapshots: [] });
assert.deepEqual(none.changed, []);
assert.equal(none.since, null);
const older: RecapSnapshot = { ...YESTERDAY, on: utc(12, 19) };
const since = recap({ ...spent, snapshots: [older] });
assert.equal(flat(since.since ?? ''), 'Since Dec 19th');
assert.equal(since.changed.length, 1);
assert.deepEqual(
  recap({ ...spent, snapshots: [{ ...YESTERDAY, on: utc(12, 14) }] }).changed,
  [],
);
// Today's own snapshot is never compared with.
assert.deepEqual(
  recap({ ...spent, snapshots: [{ ...YESTERDAY, on: utc(12, 22) }] }).changed,
  [],
);

const kept = Array.from({ length: 12 }, (_, index) => ({
  ...YESTERDAY,
  on: utc(12, 10 + index),
})).reduce<RecapSnapshot[]>((list, entry) => keepSnapshots(list, entry), []);
assert.equal(kept.length, 8);
assert.equal(kept[0].on, utc(12, 14));
assert.equal(keepSnapshots(kept, kept[7]).length, 8);

// Cards.
const card = (rank: number, need: 'act' | 'know' = 'act'): RecapCard => ({
  id: `card${rank}`,
  kind: 'bill',
  need,
  rank,
  title: `Pay Rent $${rank}00.00`,
  line: 'Rent is $40.00 short',
  door: null,
});
const six = recap({ cards: [6, 5, 4, 3, 2, 1].map((n) => card(n)) });
assert.deepEqual(
  six.needsYou.map((entry) => entry.rank),
  [1, 2, 3, 4],
);
assert.equal(six.more?.label, 'and 2 more');
assert.equal(six.quiet, null);
assert.equal(recap({ cards: [card(1, 'know')] }).needsYou.length, 0);

// Hidden amounts: no figure and nothing that gives one away.
const hidden = recap({
  ...spent,
  figures: {
    ...spent.figures,
    nextPay: PAY,
    paidBills: [{ key: 'b1:1', name: 'Rent', cents: 125000, holderId: null }],
  },
  cards: [card(1), card(2)],
  areAmountsHidden: true,
});
const drawn = flat(
  JSON.stringify([
    hidden.headline,
    hidden.needsYou,
    hidden.numbers,
    hidden.changed,
    hidden.quiet,
    hidden.more,
  ]),
);
assert.doesNotMatch(drawn, /\$|\bshort\b|\bover\b|\bUp\b|\bDown\b|went from/);
assert.deepEqual(hidden.changed, ['2 new purchases.', 'Rent was paid.']);
assert.equal(hidden.needsYou.length, 1);

// Nothing to tap is not an all-clear while a bill is late or short.
assert.equal(recap({ behind: 'late' }).quiet, 'A bill is still late.');
assert.equal(recap({ behind: 'short' }).quiet, 'Something is still short.');
assert.equal(
  recap({ behind: 'short', areAmountsHidden: true }).quiet,
  'Something needs a look.',
);

console.log('runway recap checks passed');
