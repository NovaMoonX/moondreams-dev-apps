import assert from 'node:assert/strict';

import {
  describeGives,
  type ChangedItem,
  type ChangedPay,
  type DescribeChangeInput,
} from '@apps/runway/utils/describeChange';
import { lowerByTake, splitShortPlaces } from '@apps/runway/utils/setAmounts';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';

const DAY = 86_400_000;
const FIRST = Date.UTC(2027, 0, 2);
const JAN2 = formatDateOrdinalUTC(FIRST);
const FEB1 = formatDateOrdinalUTC(FIRST + 30 * DAY);
const NAMES = {
  rent: { name: 'Rent' },
  fun: { name: 'Fun money' },
  dining: { name: 'Dining' },
  trip: { name: 'Vacation' },
};
const ITEMS: Record<string, ChangedItem> = {
  rent: { priority: 'must', isGoal: false, isLast: false },
  dining: { priority: 'want', isGoal: false, isLast: false },
  fun: { priority: 'want', isGoal: false, isLast: true },
  trip: { priority: 'should', isGoal: true, isLast: true },
};

interface Move {
  itemId: keyof typeof NAMES;
  was: number;
  now: number;
  short?: number;
}

const pay = (
  index: number,
  moves: Move[],
  free: [number, number] = [50_000, 50_000],
  money: [number, number] = [214_000, 214_000],
): ChangedPay => ({
  on: FIRST + index * 14 * DAY,
  kind: 'changed',
  names: NAMES,
  effect: {
    freeBeforeCents: free[0],
    freeAfterCents: free[1],
    moneyBeforeCents: money[0],
    moneyAfterCents: money[1],
    lines: moves.map(({ itemId, was, now, short }) => ({
      itemId,
      key: itemId,
      beforeCents: was,
      afterCents: now,
      beforeShortCents: 0,
      afterShortCents: short ?? 0,
    })),
    shortened: [],
  },
});

const read = (
  pays: ChangedPay[],
  subject: DescribeChangeInput['subject'],
  extra: Partial<DescribeChangeInput> = {},
) =>
  describeGives({
    pays,
    items: ITEMS,
    subject,
    scope: { kind: 'onward' },
    isHidden: false,
    ...extra,
  });

const RENT = { itemId: 'rent', name: 'Rent' };
const DINING = { itemId: 'dining', name: 'Dining' };

const up = read(
  Array.from({ length: 6 }, (_, index) =>
    pay(index, [
      { itemId: 'rent', was: 62_500, now: 65_000 },
      { itemId: 'fun', was: 4_200, now: 1_700 },
    ]),
  ),
  RENT,
);
assert.equal(
  up.sentence,
  `Rent gets $25 more each pay from ${JAN2}. It comes from Fun money.`,
);
assert.deepEqual(
  up.gives.map((row) => [row.name, row.note, row.beforeCents, row.afterCents]),
  [
    ['Rent', null, 62_500, 65_000],
    ['Fun money', 'Last on your Wants list', 4_200, 1_700],
  ],
);
assert.equal(up.pays.length, 4);
assert.deepEqual(
  [up.pays[0].left, up.pays[0].right],
  ['Rent $650', 'Fun money $17'],
);
assert.equal(up.after, 'And every pay after, until something else changes.');
assert.deepEqual(up.safe, [
  'Every essential stays covered',
  'Your goals get the same as before',
  'Free to Spend stays the same each pay',
]);

const down = read(
  [pay(0, [{ itemId: 'dining', was: 8_000, now: 6_000 }], [50_000, 52_000])],
  DINING,
);
assert.equal(
  down.sentence,
  `Dining gets $20 less each pay from ${JAN2}. It goes to Free to Spend.`,
);

assert.match(
  read(
    [pay(0, [{ itemId: 'dining', was: 0, now: 4_000 }], [50_000, 46_000])],
    DINING,
  ).sentence,
  new RegExp(
    `^Dining starts on ${JAN2} with \\$40 from each pay\\. It comes from Free to Spend\\.$`,
  ),
);
assert.match(
  read(
    [pay(0, [{ itemId: 'dining', was: 4_000, now: 0 }], [46_000, 50_000])],
    DINING,
  ).sentence,
  new RegExp(
    `^Dining stops from ${JAN2}, \\$40 back each pay\\. It goes to Free to Spend\\.$`,
  ),
);

assert.equal(
  read([pay(0, [], [50_000, 60_000], [214_000, 224_000])], null).sentence,
  `From ${JAN2}, each pay is $2,240, $100 more. It goes to Free to Spend.`,
);

const less = read(
  [
    pay(
      0,
      [
        { itemId: 'trip', was: 25_000, now: 0 },
        { itemId: 'fun', was: 4_200, now: 0 },
      ],
      [50_000, 31_200],
      [214_000, 130_000],
    ),
  ],
  null,
);
assert.equal(
  less.sentence,
  `From ${JAN2}, each pay is $1,300, $840 less. It comes from Vacation, Fun money and Free to Spend.`,
);
assert.deepEqual(
  less.priorities?.map((row) => [row.name, row.detail, row.deltaCents]),
  [
    ['Musts', 'No change', 0],
    ['Shoulds', 'Vacation gets less', -25_000],
    ['Wants', 'Fun money gets less', -4_200],
    ['Free to Spend', '$312 a pay', -18_800],
  ],
);
assert.deepEqual(less.goalsBehind, [
  { itemId: 'trip', name: 'Vacation', lessCents: 25_000 },
]);
assert.deepEqual(less.safe, ['Every essential stays covered']);

const once = read([pay(0, [], [50_000, 40_000], [214_000, 204_000])], null, {
  scope: { kind: 'onePay' },
});
assert.match(
  once.sentence,
  new RegExp(`^The pay on ${JAN2} is \\$2,040, \\$100 less\\.`),
);
assert.equal(once.pays.length, 0);
assert.equal(once.after, null);

assert.equal(
  read([pay(0, [{ itemId: 'rent', was: 1, now: 2 }])], RENT, {
    scope: { kind: 'until', lastOn: FIRST + 30 * DAY },
  }).after,
  `Through ${FEB1}, then it goes back.`,
);

assert.equal(
  read([pay(0, [{ itemId: 'dining', was: 100, now: 200 }])], DINING).sentence,
  `Dining gets $1 more each pay from ${JAN2}. Nothing else gets less.`,
);
assert.equal(read([], DINING).sentence, 'No pay changes.');

const short = read(
  [
    pay(
      0,
      [{ itemId: 'rent', was: 62_500, now: 70_000, short: 1_500 }],
      [6_000, 0],
    ),
  ],
  RENT,
);
assert.match(short.sentence, /That leaves \$15 short\.$/);
assert.equal(short.shortCents, 1_500);
assert.ok(!short.safe.includes('Every essential stays covered'));

assert.match(
  read(
    [
      pay(0, [
        { itemId: 'rent', was: 100, now: 500 },
        { itemId: 'fun', was: 400, now: 200 },
        { itemId: 'dining', was: 400, now: 200 },
      ]),
    ],
    RENT,
  ).sentence,
  /It comes from Fun money and Dining\.$/,
);

const hidden = read(
  [pay(0, [{ itemId: 'rent', was: 62_500, now: 65_000 }])],
  RENT,
  { isHidden: true },
);
assert.equal(hidden.sentence, 'Rent changes. Show amounts to see what gives.');
assert.deepEqual(
  [hidden.gives, hidden.pays, hidden.safe, hidden.goalsBehind],
  [[], [], [], []],
);
assert.equal(hidden.priorities, null);

// Planned $1,500 and given $495.47: $150 taken would save $345.47 on every later pay.
const takePlaces = splitShortPlaces([
  {
    id: 'projects',
    name: 'Home projects',
    plannedCents: 150_000,
    givenCents: 49_547,
  },
  { id: 'phone', name: 'New phone', plannedCents: 20_000, givenCents: 20_000 },
]);
assert.deepEqual(
  takePlaces.offered.map(({ id }) => id),
  ['phone'],
);
assert.deepEqual(takePlaces.leftOut, ['Home projects']);
assert.equal(lowerByTake(takePlaces.offered[0].plannedCents, 15_000), 5_000);

console.log('runway change words: ok');
