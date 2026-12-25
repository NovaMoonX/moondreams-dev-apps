import assert from 'node:assert/strict';

import {
  describeGives,
  getFundedEvery,
  type ChangedItem,
  type ChangedPay,
  type DescribeChangeInput,
} from '@apps/runway/utils/describeChange';
import {
  describeChange,
  describeChangeTitle,
} from '@apps/runway/utils/changeText';
import {
  lowerByTake,
  planSideStretches,
  splitShortPlaces,
  splitTakes,
  suggestByPriority,
} from '@apps/runway/utils/setAmounts';
import { resolveVersion } from '@apps/runway/engine/resolve';
import { layerVersion } from '@apps/runway/engine/whatIf';
import type {
  EnvelopeSealed,
  GoalSealed,
  OpenVersion,
} from '@apps/runway/types';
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
  dayKey: `pay_${index}`,
  title: 'Main job',
  on: FIRST + index * 14 * DAY,
  kind: 'changed',
  names: NAMES,
  givenBefore: Object.fromEntries(moves.map((move) => [move.itemId, move.was])),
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
assert.equal(up.pays.length, 3);
assert.deepEqual(up.pays[0].lines, [
  { name: 'Rent', figure: '$625 → $650' },
  { name: 'Fun money', figure: '$42 → $17' },
]);
assert.equal(up.after, 'And every pay after, until something else changes.');
assert.deepEqual(up.safe, [
  'Every essential stays covered',
  'Your goals get the same as before',
  'Free to Spend stays the same each pay',
]);

const quietOns = Array.from(
  { length: 12 },
  (_, index) => FIRST + index * 14 * DAY,
);
const ended = read(
  [pay(0, [{ itemId: 'rent', was: 5_500, now: 10_500 }])],
  RENT,
  {
    items: { ...ITEMS, rent: { ...ITEMS.rent, isBill: true } },
    standing: { bills: {}, payOns: quietOns, isMustShort: false },
  },
);
assert.equal(ended.after, 'This covers the next Rent payment.');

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
  `From ${JAN2}, each pay is $2,240, $100 more. Here’s how it plays out, top priority first.`,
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
  { freeNowCents: 31_200 },
);
assert.equal(
  less.sentence,
  `From ${JAN2}, each pay is $1,300, $840 less. Here’s how it plays out, top priority first.`,
);
assert.deepEqual(
  less.plays?.map((row) => [row.name, row.detail, row.figure]),
  [
    ['Essentials', 'All covered', '$0 → $0'],
    ['Vacation', 'Gets nothing for now, so it falls behind', '$250 → $0'],
    ['The fun stuff', 'Fun money takes a break', '$42 → $0'],
    ['Free to Spend', 'The $312 you have now stays yours', '$500 → $312'],
  ],
);
assert.deepEqual(less.goalsBehind, [
  { itemId: 'trip', name: 'Vacation', lessCents: 25_000, every: 'each pay' },
]);
assert.deepEqual([less.gives, less.safe], [[], []]);

const once = read([pay(0, [], [50_000, 40_000], [214_000, 204_000])], null, {
  scope: { kind: 'onePay' },
});
assert.match(
  once.sentence,
  new RegExp(`^The pay on ${JAN2} is \\$2,040, \\$100 less\\.`),
);
assert.equal(once.pays.length, 0);

const oncePay = read([pay(0, [], [50_000, 40_000], [214_000, 204_000])], null, {
  isOncePay: true,
});
assert.match(
  oncePay.sentence,
  new RegExp(`^The pay on ${JAN2} is \\$2,040, \\$100 less\\.`),
);
assert.equal(oncePay.after, null, 'no pays after are claimed');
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
assert.ok(short.sentence.endsWith(`That leaves $15 short on ${JAN2}.`));
assert.equal(short.coverCents, 1_500);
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

// A take lowers each stretch's own amount, from the change on, and never below nothing.
const versionOf = (
  id: string,
  cents: number,
  effectiveFrom: number,
  createdAt: number,
  effectiveUntil: number | null = null,
) =>
  ({
    id,
    itemId: 'fun',
    kind: 'envelope',
    createdAt,
    effectiveFrom,
    effectiveUntil,
    changeId: id,
    payload: {
      name: 'Fun money',
      funding: {
        amount: { kind: 'exact', cents },
        cadence: { kind: 'everyIncomeDay' },
      },
    },
  }) as unknown as OpenVersion;
const MARCH = Date.UTC(2027, 2, 1);
const amountOn = (versions: readonly OpenVersion[], on: number) => {
  const amount = (
    resolveVersion(versions, 'fun', on)?.payload as EnvelopeSealed | undefined
  )?.funding.amount;
  return amount?.kind === 'exact' ? amount.cents : null;
};
const saved = (
  versions: readonly OpenVersion[],
  span: { effectiveFrom: number; effectiveUntil: number | null },
  takeCents: number,
  isPaused = false,
) => [
  ...versions,
  ...(
    planSideStretches(versions, 'fun', span, { takeCents, isPaused })
      ?.written ?? []
  ).map(
    (stretch, index) =>
      ({
        ...versions[0],
        ...stretch,
        id: `take_${index}`,
        createdAt: 1_000,
      }) as unknown as OpenVersion,
  ),
];
const planned = [
  versionOf('a', 10_000, FIRST, 1),
  versionOf('b', 20_000, MARCH, 2),
];
const lowered = saved(
  planned,
  { effectiveFrom: FIRST, effectiveUntil: null },
  2_000,
);
assert.deepEqual(
  [amountOn(lowered, FIRST), amountOn(lowered, MARCH)],
  [8_000, 18_000],
);
assert.equal(
  amountOn(
    saved(planned, { effectiveFrom: FIRST, effectiveUntil: null }, 15_000),
    FIRST,
  ),
  0,
);

// Takes that the new dates have no room for are said, not dropped or written.
const roomy = [{ id: 'fun', hasCents: 10_000 }];
assert.deepEqual(splitTakes({ fun: 2_000 }, 5_000, roomy), {
  applying: { fun: 2_000 },
  lapsedIds: [],
});
assert.deepEqual(
  [
    splitTakes({ fun: 2_000 }, 0, roomy).lapsedIds,
    splitTakes({ fun: 20_000 }, 5_000, roomy).lapsedIds,
    splitTakes({ fun: 2_000 }, 5_000, []).lapsedIds,
  ],
  [['fun'], ['fun'], ['fun']],
);

// Essentials are covered only when no Must is short after the change, old shortfalls included.
const quiet = [pay(0, [{ itemId: 'dining', was: 100, now: 200 }])];
const safeWith = (isMustShort: boolean) =>
  read(quiet, DINING, { standing: { bills: {}, payOns: [], isMustShort } })
    .safe;
assert.ok(safeWith(false).includes('Every essential stays covered'));
assert.ok(!safeWith(true).includes('Every essential stays covered'));

// Goals get the same only when none moves, the edited one and a goal that gets more included.
[
  [25_000, 30_000],
  [25_000, 20_000],
].forEach(([was, now]) => {
  const moved = [pay(0, [{ itemId: 'trip', was, now }])];
  assert.ok(
    !read(moved, { itemId: 'trip', name: 'Vacation' }).safe.includes(
      'Your goals get the same as before',
    ),
  );
  assert.ok(
    !read(moved, DINING).safe.includes('Your goals get the same as before'),
  );
});

// A bill's share short on one pay is not short when it is whole by its due day.
const billItems = { ...ITEMS, rent: { ...ITEMS.rent, isBill: true } };
const shared = [
  pay(0, [{ itemId: 'rent', was: 62_500, now: 70_000, short: 1_500 }]),
];
const readBill = (afterCents: number) =>
  read(shared, RENT, {
    items: billItems,
    standing: {
      bills: { rent: { beforeCents: 0, afterCents, open: [] } },
      payOns: [],
      isMustShort: afterCents > 0,
    },
  });
assert.equal(readBill(0).shortCents, 0);
assert.ok(readBill(0).safe.includes('Every essential stays covered'));
assert.match(readBill(900).sentence, /That leaves \$9 short\.$/);

// An item funded less often than every pay is worded by how often it is.
assert.equal(
  read([pay(0, [{ itemId: 'dining', was: 100, now: 200 }])], DINING, {
    items: {
      ...ITEMS,
      dining: { ...ITEMS.dining, every: 'every other pay' },
    },
  }).sentence,
  `Dining gets $1 more every other pay from ${JAN2}. Nothing else gets less.`,
);
assert.equal(
  getFundedEvery({
    funding: {
      amount: { kind: 'exact', cents: 1 },
      cadence: { kind: 'everyNth', n: 2, anchorDayKey: 'a' },
    },
  } as unknown as EnvelopeSealed),
  'every other pay',
);

// Two pays on one day are told apart by their income.
const sameDay = read(
  [
    pay(0, [{ itemId: 'dining', was: 100, now: 200 }]),
    {
      ...pay(0, [{ itemId: 'dining', was: 100, now: 200 }]),
      dayKey: 'side',
      title: 'Side job',
    },
  ],
  DINING,
);
assert.deepEqual(
  sameDay.pays.map((row) => [row.dayKey, row.from]),
  [
    ['pay_0', 'Main job'],
    ['side', 'Side job'],
  ],
);

// Random plans with planned changes: every later amount after saving a take is what the preview showed.
let state = 7;
const below = (limit: number) => {
  state = (state * 48_271) % 2_147_483_647;
  return state % limit;
};
Array.from({ length: 400 }, (_, seed) => seed).forEach((seed) => {
  const stored = Array.from({ length: 1 + below(4) }, (_, index) => {
    const from = index === 0 ? FIRST : FIRST + below(200) * DAY;
    return versionOf(
      `v${index}`,
      below(30_000),
      from,
      index + 1,
      index > 0 && below(4) === 0 ? from + (1 + below(60)) * DAY : null,
    );
  });
  const effectiveFrom = FIRST + below(120) * DAY;
  const effectiveUntil =
    below(3) === 0 ? effectiveFrom + (1 + below(90)) * DAY : null;
  const span = { effectiveFrom, effectiveUntil };
  const takeCents = 1 + below(12_000);
  const stretches = planSideStretches(stored, 'fun', span, {
    takeCents,
    isPaused: false,
  })!.written;
  const previewed = stretches.reduce<OpenVersion[]>(
    (versions, stretch) =>
      layerVersion<OpenVersion>(versions, {
        ...stored[0],
        ...stretch,
      } as unknown as OpenVersion),
    stored,
  );
  const after = saved(stored, span, takeCents);
  Array.from({ length: 320 }, (_, day) => FIRST + day * DAY).forEach((on) => {
    const was = amountOn(stored, on);
    const isInSpan =
      on >= effectiveFrom && (effectiveUntil === null || on < effectiveUntil);
    const expected =
      was === null || !isInSpan ? was : Math.max(0, was - takeCents);
    assert.equal(amountOn(after, on), expected, `saved, seed ${seed}`);
    assert.equal(amountOn(previewed, on), expected, `preview, seed ${seed}`);
  });
  // A goal paused for the change is paused on every day of it and no other.
  const paused = saved(stored, span, 0, true);
  Array.from({ length: 320 }, (_, day) => FIRST + day * DAY).forEach((on) => {
    const version = resolveVersion(paused, 'fun', on);
    const isInSpan =
      on >= effectiveFrom && (effectiveUntil === null || on < effectiveUntil);
    assert.equal(
      (version?.payload as GoalSealed | undefined)?.state === 'paused',
      version !== undefined && version !== null && isInSpan,
      `paused, seed ${seed}`,
    );
    assert.equal(amountOn(paused, on), amountOn(stored, on), `held, ${seed}`);
  });
});

// The money does not move, only what the pay is short for it.
const starved = pay(0, []);
starved.effect.shortened = [
  {
    itemId: 'dining',
    key: 'dining',
    putInCents: 0,
    beforeShortCents: 6_000,
    afterShortCents: 10_000,
  },
];
const cannot = read([starved], DINING);
assert.equal(
  cannot.sentence,
  `Dining can’t get $40 more on ${JAN2}. Nothing else gets less.`,
);
assert.deepEqual(cannot.gives, []);
const freed = pay(0, [], [50_000, 50_000]);
freed.effect.shortened = [
  {
    ...starved.effect.shortened[0],
    beforeShortCents: 30_000,
    afterShortCents: 0,
  },
];
assert.equal(
  read([freed], DINING).sentence,
  `Dining is no longer $300 short on ${JAN2}. Nothing else gets less.`,
);
freed.effect.shortened = [
  { ...freed.effect.shortened[0], afterShortCents: 10_000 },
];
assert.equal(
  read([freed], DINING).sentence,
  `Dining is $100 short on ${JAN2} instead of $300. Nothing else gets less.`,
);

const trip = { itemId: 'trip', name: 'Vacation' };
assert.equal(
  read(
    [
      {
        ...pay(0, [{ itemId: 'trip', was: 30_000, now: 0 }], [10_000, 40_000]),
        fullIds: ['trip'],
      },
    ],
    trip,
  ).sentence,
  `Vacation is fully saved by ${JAN2}, $300 back each pay. It goes to Free to Spend.`,
);

// Wants give before Shoulds, the lowest ranked first, and a Must is never picked.
assert.deepEqual(
  suggestByPriority(
    [
      { id: 'rent', hasCents: 90_000, priority: 'must', orderIndex: 0 },
      { id: 'trip', hasCents: 20_000, priority: 'should', orderIndex: 1 },
      { id: 'dining', hasCents: 5_000, priority: 'want', orderIndex: 2 },
      { id: 'fun', hasCents: 4_000, priority: 'want', orderIndex: 3 },
    ],
    12_000,
  ),
  { fun: 4_000, dining: 5_000, trip: 3_000 },
);

const lineOf = (lowCents: number, highCents: number) =>
  ({
    name: 'Main job',
    amount: { lowCents, highCents },
    schedule: { kind: 'biweekly', anchor: FIRST, monthDays: [] },
    ending: { onDate: null, afterCount: null },
    pairings: [],
  }) as unknown as Parameters<typeof describeChange>[0];
assert.equal(
  describeChange(
    lineOf(120_000, 180_000),
    lineOf(90_000, 150_000),
    () => 'a card',
  ),
  'Amount $1,200.00–$1,800.00 → $900.00–$1,500.00',
);

// A raise that only eases a later shortfall is never told as the item ceasing to ask.
const eased = read(
  [
    {
      ...pay(0, []),
      effect: {
        ...pay(0, []).effect,
        shortened: [
          {
            itemId: 'dining',
            key: 'dining',
            putInCents: 0,
            beforeShortCents: 20_000,
            afterShortCents: 0,
          },
        ],
      },
    },
  ],
  DINING,
  { asked: { beforeCents: 15_000, afterCents: 60_000 } },
);
assert.equal(
  eased.sentence,
  `Dining asks for more from ${JAN2}. Nothing else gets less.`,
);

const unevenly = (...deltas: number[]) =>
  read(
    deltas.map((delta, index) =>
      pay(index, [{ itemId: 'rent', was: 65_000, now: 65_000 + delta }]),
    ),
    RENT,
  ).sentence;
assert.equal(
  unevenly(15_000, 5_000, 5_000),
  `Rent gets $150 more on ${JAN2}, then $50 more each pay. Nothing else gets less.`,
);
assert.equal(
  unevenly(15_000, 5_000, 4_000),
  `Rent gets $150 more on ${JAN2}. Nothing else gets less.`,
);

// A pay that is lower at the end the plan uses is smaller, whatever its other end does.
const hourlyPay = (lowCents: number, highCents: number) =>
  lineOf(lowCents, highCents);
assert.equal(
  describeChangeTitle(
    'payLine',
    hourlyPay(200_000, 200_000),
    hourlyPay(160_000, 240_000),
    'conservative',
  ),
  'A smaller pay',
);

// Title, first line and row go the same way for every kind, direction and shape of amount.
const PAYLOADS = {
  bill: (low: number, high: number) => ({
    name: 'Rent',
    amount: { lowCents: low, highCents: high },
  }),
  envelope: (low: number) => ({
    name: 'Rent',
    funding: { amount: { kind: 'exact', cents: low } },
  }),
  wantEnvelope: (low: number) => ({
    name: 'Rent',
    funding: { amount: { kind: 'exact', cents: low } },
    extras: [{ tier: 'want', cents: 5_000, orderIndex: 0 }],
  }),
  goal: (low: number) => ({
    name: 'Rent',
    funding: { amount: { kind: 'exact', cents: low } },
  }),
  payLine: (low: number, high: number) => ({
    name: 'Rent',
    amount: { lowCents: low, highCents: high },
  }),
};
const SHAPES = {
  same: (cents: number) => [cents, cents],
  range: (cents: number) => [cents, Math.round(cents * 1.2)],
  hourly: (cents: number) => [cents, cents],
};
for (const [kind, build] of Object.entries(PAYLOADS))
  for (const shape of Object.values(SHAPES))
    for (const next of [30_000, 10_000, 0]) {
      const isUp = next > 20_000;
      const isPay = kind === 'payLine';
      const payloadOf = (cents: number) =>
        build(...(shape(cents) as [number, number])) as unknown as Parameters<
          typeof describeChange
        >[0];
      const title = describeChangeTitle(
        (kind === 'wantEnvelope' ? 'envelope' : kind) as Parameters<
          typeof describeChangeTitle
        >[0],
        payloadOf(20_000),
        payloadOf(next),
        'conservative',
      );
      assert.match(title, isUp ? /up|more|bigger/ : /down|less|smaller/, kind);
      const reading = isPay
        ? read(
            [0, 1].map((index) =>
              pay(index, [], [50_000, 50_000], [20_000, next]),
            ),
            null,
          )
        : read(
            [0, 1].map((index) =>
              pay(index, [{ itemId: 'rent', was: 20_000, now: next }]),
            ),
            RENT,
            { asked: { beforeCents: 20_000, afterCents: next } },
          );
      assert.match(
        reading.sentence,
        isUp ? / more\b/ : next === 0 && !isPay ? / stops / : / less\b/,
        reading.sentence,
      );
      if (!isPay)
        assert.equal(
          reading.gives[0].afterCents > reading.gives[0].beforeCents,
          isUp,
        );
    }

console.log('runway change words: ok');
