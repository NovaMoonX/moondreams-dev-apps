import assert from 'node:assert/strict';

import { DAY_MS } from '@apps/runway/engine/dates';
import { MISSED_PAY_WORDS } from '@apps/runway/constants';
import { getDueCards } from '@apps/runway/engine/cards';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { OpenCard, RecordLine } from '@apps/runway/types';
import type { BillCover } from '@apps/runway/engine/billCover';
import { getMissedPay, getStillSetAside } from '@apps/runway/utils/missedPay';
import {
  describePayEnding,
  getSettledNote,
  getUnpaidFromPay,
} from '@apps/runway/utils/dayOutcome';
import {
  getAskedDrawnShares,
  type BillFillFacts,
} from '@apps/runway/utils/billFill';
import {
  canTopUp,
  getRowAmountCents,
  getShownNote,
  isPartFunded,
  PAYDAY_DONE_STEP,
  countOpenTodos,
  getBackStep,
  getHalfDonePay,
  getLeftStep,
  getLineNote,
  getPaydaySteps,
  getRowShortCents,
  isGroupNote,
  omitCardedItems,
  omitCardedRows,
  splitDueNow,
  getDueNowPlace,
  getRestSplit,
  getCoverKey,
  getPayGaps,
  getPayShortCents,
  placeCovers,
  getUnsaidGaps,
  getStillToPayNames,
  getPaidToday,
  isEveryBillSettled,
  omitPastCards,
  withPaydayStep,
  type CardedPayment,
  type PaydayBillRow,
  type PaydayCostRow,
} from '@apps/runway/utils/paydaySteps';
import { findDue, type Lookahead } from '@apps/runway/engine/lookahead';
import {
  describeDaysLine,
  describeHoldsBlocks,
  getLateBills,
} from '@apps/runway/utils/lookaheadText';

const TODAY = Date.UTC(2026, 11, 31);
const day = (offset: number) => TODAY + offset * DAY_MS;

const line = (itemId: string, cents = 1000): RecordLine =>
  ({ lineId: `line_${itemId}`, itemId, cents, costId: null }) as RecordLine;

const payment = (
  dueOn: number,
  extra: Partial<BillPayment> = {},
): BillPayment =>
  ({
    dueOn,
    totalCents: 1000,
    fundedCents: 1000,
    parts: [],
    paid: null,
    ...extra,
  }) as BillPayment;

const ids = [
  'due',
  'dueShort',
  'ahead',
  'auto',
  'short',
  'later',
  'none',
  'zero',
];
const steps = getPaydaySteps(
  {
    dayKey: 'pay',
    on: day(0),
    lines: ids.map((id) => line(id, id === 'zero' ? 0 : 1000)),
  },
  {
    today: TODAY,
    nextPayOn: day(14),
    billIds: new Set(ids),
    billPayments: {
      due: [payment(day(0))],
      dueShort: [payment(day(0), { fundedCents: 400 })],
      ahead: [payment(day(5))],
      auto: [payment(day(5))],
      short: [payment(day(5), { fundedCents: 400 })],
      later: [payment(day(20))],
      zero: [payment(day(0))],
    },
    selfPaying: { auto: { paysItself: true } },
    horizons: [],
    costPayments: {},
    billCover: null,
    lookahead: null,
    freeToSpendCents: 0,
    sinceByBill: {},
  },
);
const names = (rows: { line: RecordLine }[]) =>
  rows.map((row) => row.line.itemId);
assert.deepEqual(
  names(steps.today.bills),
  ['due', 'dueShort', 'none'],
  'a short bill due today is still today’s',
);
assert.deepEqual(names(steps.comingUp.bills), ['ahead', 'auto', 'short']);
assert.deepEqual(names(steps.later.bills), ['later']);

// $5 of a $10 bill is in; another pay today still brings $3 and Free to Spend covers $1.
const waitingRow = {
  line: line('rent'),
  payment: payment(day(5), {
    fundedCents: 500,
    funded: [{ dayKey: 'pay', on: day(0), cents: 500 }],
    parts: [{ day: { dayKey: 'other', on: day(0) }, cents: 300, gapCents: 0 }],
  } as unknown as Partial<BillPayment>),
  isWaiting: true,
  isAuto: false,
  isAhead: false,
};
const covering = (coveredCents: number, shortCents: number) => ({
  today: TODAY,
  billPayments: {},
  freeToSpendCents: 0,
  sinceByBill: {},
  billCover: {
    payments: [{ billId: 'rent', dueOn: day(5), coveredCents, shortCents }],
  } as unknown as BillCover,
  lookahead: null,
});
assert.equal(
  getRowShortCents(waitingRow, day(14), covering(100, 100)),
  100,
  'short only by what no pay and no Free to Spend can bring',
);
assert.equal(getRowShortCents(waitingRow, day(14), covering(200, 0)), 0);
assert.equal(getRowShortCents(waitingRow, day(3), covering(100, 100)), 0);

const NOW = Date.UTC(2026, 11, 31, 12);
const started = withPaydayStep([], ['a', 'b'], 2, NOW);
assert.equal(getLeftStep(started, 'a'), 2);
assert.equal(getLeftStep(started, 'b'), 2);
assert.equal(getLeftStep(null, 'a'), null);
// A step never moves back, and a finished walk has nothing left.
const on3 = withPaydayStep(started, ['a'], 3, NOW + 1);
assert.equal(getLeftStep(withPaydayStep(on3, ['a'], 2, NOW + 2), 'a'), 3);
assert.equal(
  getLeftStep(withPaydayStep(on3, ['a'], PAYDAY_DONE_STEP, NOW + 2), 'a'),
  null,
);
assert.deepEqual(
  withPaydayStep(started, ['c'], 2, NOW + 61 * DAY_MS).map(
    (entry) => entry.dayKey,
  ),
  ['c'],
);
assert.deepEqual(getHalfDonePay(on3, new Set(['a', 'b']), NOW + 2), {
  dayKey: 'a',
  step: 3,
});
assert.equal(getHalfDonePay(on3, new Set(), NOW), null);
assert.equal(getHalfDonePay(on3, new Set(['a']), NOW + 15 * DAY_MS), null);

const doneLast = withPaydayStep(
  withPaydayStep([], ['old'], 2, NOW),
  ['new'],
  PAYDAY_DONE_STEP,
  NOW + 1,
);
assert.equal(
  getHalfDonePay(doneLast, new Set(['old', 'new']), NOW + 2),
  null,
  'a finished walk is not followed by an older half-done one',
);

const pay = (offset: number) => ({ dayKey: `pay_${offset}`, on: day(offset) });
const missedBill = (
  dueOn: number,
  extra: Partial<Record<keyof BillPayment, unknown>> = {},
) =>
  ({
    dueOn,
    totalCents: 1000,
    heldNowCents: 200,
    fundedCents: 200,
    carriedInCents: 200,
    parts: [],
    paid: null,
    ...extra,
  }) as unknown as BillPayment;
const missed = getMissedPay(
  pay(14),
  [pay(7), pay(28)],
  {
    before: [missedBill(day(10))],
    earlier: [missedBill(day(16), { parts: [{ day: pay(7), cents: 300 }] })],
    settled: [missedBill(day(17), { paid: { paidOn: day(1) } })],
    after: [missedBill(day(28))],
    free: [missedBill(day(18))],
    partly: [missedBill(day(19))],
  },
  {
    payments: [
      { billId: 'free', dueOn: day(18), coveredCents: 800 },
      { billId: 'partly', dueOn: day(19), coveredCents: 100 },
    ] as BillCover['payments'],
  },
  day(1),
  0,
  {
    sinceByBill: {},
    isReady: true,
  },
);
assert.equal(missed.nextOn, day(28));
assert.deepEqual(
  missed.bills.map(({ id, coveredCents }) => [id, coveredCents]),
  [
    ['earlier', 0],
    ['settled', 0],
    ['free', 800],
    ['partly', 100],
  ],
);
// A late bill Free to Spend covers part of: $300 of $325.
const [lateVet] = getMissedPay(
  pay(14),
  [pay(28)],
  { vet: [missedBill(day(15), { totalCents: 32_500, fundedCents: 0 })] },
  { payments: [] },
  day(20),
  30_000,
  { sinceByBill: {}, isReady: true },
).bills;
assert.deepEqual(
  [lateVet.shortCents, lateVet.coveredCents, lateVet.coveredBy],
  [2_500, 30_000, 'free'],
);
assert.equal(
  MISSED_PAY_WORDS.coveredBill('Jan 3rd', 'free', true, null, '$300'),
  'Late, was due Jan 3rd · $300 from Free to Spend so far',
);

// One figure for a bill on payday: late, due today and due later, each with Free to Spend's part.
const gapOf = (dueOffset: number, totalCents: number, freeCents: number) => {
  const payment = missedBill(day(dueOffset), {
    payOn: day(dueOffset),
    totalCents,
    fundedCents: 0,
  });
  const isLater = dueOffset > 0;
  const [gap] = getPayGaps(
    [
      {
        payOn: day(0),
        lines: [
          { itemId: 'vet', tier: 'must', shortBy: totalCents } as RecordLine,
        ],
      },
    ],
    new Set(['vet']),
    [{ on: day(14) }],
    {
      isReady: true,
      today: day(0),
      billCover: {
        payments: isLater
          ? ([
              {
                billId: 'vet',
                dueOn: day(dueOffset),
                payOn: day(dueOffset),
                coveredCents: freeCents,
                shortCents: totalCents - freeCents,
              },
            ] as BillCover['payments'])
          : [],
      },
      lookahead: null,
      payments: { vet: [payment] },
      freeToSpendCents: isLater ? 0 : freeCents,
      sinceByBill: {},
    },
  );
  return [gap.coveredCents, gap.shortCents];
};
assert.deepEqual(gapOf(-3, 32_500, 30_000), [30_000, 2_500]);
assert.deepEqual(gapOf(0, 10_000, 4_000), [4_000, 6_000]);
assert.deepEqual(gapOf(5, 10_000, 4_000), [4_000, 6_000]);
// A pay's one short figure is what stays uncovered, read from its draft or from its record alike.
const partCovered = missedBill(day(0), {
  payOn: day(0),
  totalCents: 20_000,
  fundedCents: 0,
});
[
  { itemId: 'vet', tier: 'must' as const, shortBy: 20_000 },
  { itemId: 'vet', tier: 'must', shortBy: 20_000, name: 'Vet' } as RecordLine,
].forEach((line) =>
  assert.equal(
    getPayShortCents(
      { payOn: day(0), lines: [line] },
      new Set(['vet']),
      [{ on: day(14) }],
      {
        isReady: true,
        today: day(0),
        billCover: { payments: [] },
        lookahead: null,
        payments: { vet: [partCovered] },
        freeToSpendCents: 12_000,
        sinceByBill: {},
      },
    ),
    8_000,
  ),
);
// Two walked pays short on two payments of one bill: both count, on one row.
const twoPays = [day(0), day(14)].map((payOn) => ({
  payOn,
  lines: [{ itemId: 'vet', tier: 'must', shortBy: 10_000 } as RecordLine],
}));
const both = getPayGaps(
  twoPays,
  new Set(['vet']),
  [{ on: day(14) }, { on: day(28) }],
  {
    isReady: true,
    today: day(0),
    billCover: {
      payments: [5, 19].map((offset) => ({
        billId: 'vet',
        dueOn: day(offset),
        payOn: day(offset),
        coveredCents: 0,
        shortCents: 10_000,
      })) as BillCover['payments'],
    },
    lookahead: null,
    payments: {
      vet: [5, 19].map((offset) =>
        missedBill(day(offset), {
          payOn: day(offset),
          totalCents: 10_000,
          fundedCents: 0,
        }),
      ),
    },
    freeToSpendCents: 0,
    sinceByBill: {},
  },
);
assert.deepEqual(
  both.map(({ shortCents, dueOn }) => [shortCents, dueOn]),
  [[20_000, day(5)]],
);
// A pay whose following payday has come says its own record, never what Rent is short today.
const paydays = [-42, -28, -14, 0, 14].map((offset) => ({ on: day(offset) }));
assert.deepEqual(
  [-42, -28, -14].map((offset) =>
    getPayShortCents(
      {
        payOn: day(offset),
        lines: [
          {
            itemId: 'rent',
            tier: 'must',
            shortBy: offset === -28 ? 10_000 : 0,
          },
        ],
      },
      new Set(['rent']),
      paydays,
      {
        isReady: true,
        today: day(0),
        billCover: { payments: [] },
        lookahead: null,
        payments: {
          rent: [
            missedBill(day(5), {
              payOn: day(5),
              totalCents: 25_000,
              fundedCents: 0,
            }),
          ],
        },
        freeToSpendCents: 0,
        sinceByBill: {},
      },
    ),
  ),
  [0, 10_000, 0],
);
// A row says its own payment's cover, never the bill's total.
const coveredGaps = (late: BillPayment['paid'], offsets: number[]) =>
  getPayGaps(
    [day(0), day(14)].map((payOn) => ({
      payOn,
      lines: [{ itemId: 'vet', tier: 'must', shortBy: 10_000 } as RecordLine],
    })),
    new Set(['vet']),
    [{ on: day(14) }, { on: day(28) }],
    {
      isReady: true,
      today: day(0),
      billCover: {
        payments: offsets
          .filter((offset) => offset > 0)
          .map((offset) => ({
            billId: 'vet',
            dueOn: day(offset),
            payOn: day(offset),
            coveredCents: offset * 100,
            shortCents: 10_000 - offset * 100,
          })) as BillCover['payments'],
      },
      lookahead: null,
      payments: {
        vet: offsets.map((offset) => ({
          ...missedBill(day(offset), {
            payOn: day(offset),
            totalCents: 10_000,
            fundedCents: 0,
          }),
          ...(offset < 0 ? { paid: late } : {}),
        })),
      },
      freeToSpendCents: offsets[0] < 0 && late === null ? 14_000 : 0,
      sinceByBill: {},
    },
  ).map((gap) => ({ billId: gap.line.itemId, covers: gap.covers }));
const vetRow = (offset: number, saysCover = false) => ({
  billId: 'vet',
  dueOn: day(offset),
  saysCover,
});
const lateAndNext = coveredGaps(null, [-3, 5]);
assert.deepEqual(placeCovers(lateAndNext, [vetRow(-3), vetRow(5)]), {
  onRows: {
    [getCoverKey('vet', day(-3))]: 10_000,
    [getCoverKey('vet', day(5))]: 500,
  },
  elsewhere: [],
});
assert.deepEqual(placeCovers(lateAndNext, [vetRow(-3)]), {
  onRows: { [getCoverKey('vet', day(-3))]: 10_000 },
  elsewhere: [{ billId: 'vet', cents: 500 }],
});
// Once the row is ticked it says nothing, and the next payment's cover is not moved onto it.
const ticked = coveredGaps(
  { on: day(0), amountCents: 10_000 } as unknown as BillPayment['paid'],
  [-3, 5],
);
assert.deepEqual(placeCovers(ticked, [vetRow(-3)]), {
  onRows: {},
  elsewhere: [{ billId: 'vet', cents: 500 }],
});
// One bill in two pays: each row has its own, and a row that already says it adds nothing.
assert.deepEqual(
  placeCovers(coveredGaps(null, [5, 19]), [vetRow(5), vetRow(19, true)]),
  { onRows: { [getCoverKey('vet', day(5))]: 500 }, elsewhere: [] },
);
assert.deepEqual(
  placeCovers(coveredGaps(null, [5, 19]), [vetRow(5), vetRow(19)]).onRows,
  {
    [getCoverKey('vet', day(5))]: 500,
    [getCoverKey('vet', day(19))]: 1_900,
  },
);
// A bill the app pays itself has no row to act on, so no sentence names it; at Link one long unmarked is the person's again.
const overdue = (offset: number) => ({
  isReady: true,
  today: day(0),
  billCover: { payments: [] },
  lookahead: null,
  payments: {
    vet: [
      missedBill(day(offset), {
        payOn: day(offset),
        totalCents: 10_000,
        fundedCents: 0,
      }),
    ],
  },
  freeToSpendCents: 30_000,
  sinceByBill: {},
});
const asked = (offset: number, level: 'none' | 'track' | 'link') =>
  getAskedDrawnShares(
    overdue(offset),
    level === 'none'
      ? {}
      : { vet: { paysItself: true, isAtLink: level === 'link' } },
  ).map(({ billId, isSelfPaid }) => [billId, isSelfPaid]);
assert.deepEqual(asked(-2, 'none'), [['vet', false]]);
assert.deepEqual(asked(-2, 'link'), [['vet', true]]);
assert.deepEqual(asked(0, 'link'), [['vet', true]]);
assert.deepEqual(asked(-2, 'track'), []);
assert.deepEqual(asked(0, 'track'), []);
// Past the days a charge is waited for, it is the person's to act on again.
assert.deepEqual(asked(-90, 'link'), [['vet', false]]);

const twice = {
  ...overdue(-2),
  freeToSpendCents: 0,
  billCover: {
    payments: [day(-30), day(-2)].map((dueOn) => ({
      billId: 'vet',
      dueOn,
      payOn: dueOn,
      coveredCents: 0,
      shortCents: 10_000,
    })),
  },
  payments: {
    vet: [-30, -2].map((offset) =>
      missedBill(day(offset), {
        payOn: day(offset),
        totalCents: 10_000,
        fundedCents: 0,
      }),
    ),
  },
} as unknown as Parameters<typeof getUnsaidGaps>[3];
const unsaid = (laterDueOn: number[]) =>
  getUnsaidGaps(
    [{ billId: 'vet', short: 20_000 }],
    [{ id: 'vet', dueOn: day(-30), laterDueOn }],
    [],
    twice,
  ).length;
assert.equal(unsaid([]), 1);
assert.equal(unsaid([day(-2)]), 0);
assert.deepEqual(
  missed.bills.map(({ id, shortCents, coveredBy }) => [
    id,
    shortCents,
    coveredBy,
  ]),
  [
    ['earlier', 500, 'setAside'],
    ['settled', 0, 'paid'],
    ['free', 0, 'free'],
    ['partly', 700, 'free'],
  ],
  'counts what is held, the pays left and what Free to Spend holds',
);
// A bill already past due on the skipped-pay page takes Free to Spend and what it holds.
const lateAfter = (freeToSpendCents: number | null, heldNowCents = 200) =>
  getMissedPay(
    pay(14),
    [pay(28)],
    {
      late: [
        missedBill(day(15), {
          payOn: day(15),
          fundedCents: heldNowCents,
          carriedInCents: heldNowCents,
          heldNowCents,
        }),
      ],
    },
    null,
    day(17),
    freeToSpendCents,
    { sinceByBill: {}, isReady: true },
  ).bills.map(({ shortCents, coveredBy }) => [shortCents, coveredBy]);
assert.deepEqual(lateAfter(0), [[800, 'setAside']]);
assert.deepEqual(lateAfter(5000), [[0, 'free']]);
assert.deepEqual(lateAfter(0, 1000), [[0, 'setAside']], 'covered since: zero');
assert.deepEqual(
  lateAfter(null),
  [[800, 'setAside']],
  'no money read counts as none',
);
assert.equal(
  getMissedPay(pay(14), [pay(14)], {}, null, day(1), 0, {
    sinceByBill: {},
    isReady: true,
  }).until,
  day(14 + 31),
  'with no later pay it looks a month past the missed one',
);

const share = {
  shortBy: 0,
  pairing: null,
  cents: 500,
  bill: { setAsideCents: 0, totalCents: 1000, dueOn: day(30) },
};
assert.equal(getLineNote(share, TODAY), null);
assert.equal(getLineNote({ ...share, shortBy: 1 }, TODAY), 'short');
assert.equal(
  getLineNote({ ...share, bill: { ...share.bill, setAsideCents: 500 } }, TODAY),
  'completes',
);
assert.equal(
  getLineNote({ ...share, bill: { ...share.bill, dueOn: day(3) } }, TODAY),
  'dueSoon',
);
assert.equal(getLineNote({ ...share, bill: null }, TODAY), null);

// Back goes where Next came from: a step with nothing to do was passed over on the way in.
assert.equal(getBackStep(3, true), 1);
assert.equal(getBackStep(3, false), 2);
assert.equal(getBackStep(2, true), 1);

// Set aside for a bill that fell due before the missed pay: covered, and never counted twice.
assert.deepEqual(
  getStillSetAside(
    { on: day(14) },
    {
      rent: [payment(day(8))],
      phone: [payment(day(5), { fundedCents: 400 })],
      paid: [payment(day(6), { paid: { paidOn: day(6) } as never })],
      next: [payment(day(20))],
    },
    {},
  ),
  [{ id: 'rent', dueOn: day(8) }],
);

const facts = (
  payments: Record<string, BillPayment[]>,
  isReady = true,
): BillFillFacts => ({
  isReady,
  today: TODAY,
  billCover: null,
  lookahead: null,
  payments,
  freeToSpendCents: 0,
  sinceByBill: {},
});
const rentLine = {
  ...line('rent'),
  name: 'Rent',
  costName: null,
  shortBy: 0,
};
const unpaidFrom = (
  list: BillPayment[],
  isReady = true,
  others: { dayKey: string; on: number; lines: RecordLine[] }[] = [],
) =>
  getUnpaidFromPay(
    { dayKey: 'pay', on: day(-10) },
    [rentLine],
    new Set(['rent']),
    facts({ rent: list }, isReady),
    others,
  );
assert.deepEqual(unpaidFrom([payment(day(-3))]), {
  hasUnpaid: true,
  lateNames: ['Rent'],
});
assert.deepEqual(unpaidFrom([payment(day(3))]), {
  hasUnpaid: true,
  lateNames: [],
});
// With no earlier pay to tell it on, a late payment left from before this one is told here.
assert.deepEqual(unpaidFrom([payment(day(-20)), payment(day(3))]), {
  hasUnpaid: true,
  lateNames: ['Rent'],
});
// A late bill is told on the pay that set it aside, else the last one before it was due.
const lateOn = (
  due: number,
  on: number,
  funded?: string,
  lines: RecordLine[] = [rentLine],
) =>
  unpaidFrom(
    [
      payment(day(due), {
        funded: funded ? [{ dayKey: funded, on: day(-40), cents: 1 }] : [],
      }),
    ],
    true,
    [{ dayKey: 'other', on: day(on), lines }],
  ).lateNames;
assert.deepEqual(lateOn(-3, -40), ['Rent']);
assert.deepEqual(lateOn(-3, -5), []);
assert.deepEqual(lateOn(-20, -40), []);
assert.deepEqual(lateOn(-3, -40, 'other'), []);
assert.deepEqual(lateOn(-3, -5, 'pay'), ['Rent']);
// A pay without the bill's line never takes it, and a funding pay that isn't listed hands it to the newest listed one.
assert.deepEqual(lateOn(-3, -5, undefined, []), ['Rent']);
assert.deepEqual(lateOn(-3, -40, 'gone'), ['Rent']);
assert.deepEqual(lateOn(-3, -5, 'start'), []);
// A closed month's entry finds its pay by date (day(-40) here); with that pay unlisted, the newest one takes it.
assert.deepEqual(lateOn(-3, -40, 'closed'), []);
assert.deepEqual(lateOn(-3, -20, 'closed'), ['Rent']);
assert.deepEqual(lateOn(-20, -5, 'gone'), []);

// Every late bill with a line on a listed pay is told exactly once.
const roll = (seed: number) => {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
};
Array.from({ length: 2000 }, (_, seed) => {
  const at = (n: number) => roll(seed * 50 + n + 1);
  const pays = Array.from({ length: 1 + Math.floor(at(0) * 5) }, (_, i) => ({
    dayKey: `p${i}`,
    on: day(-Math.floor(at(1 + i) * 60)),
    lines: at(10 + i) < 0.5 ? [rentLine] : [],
  }));
  const fundedKey = at(20) < 0.5 ? `p${Math.floor(at(21) * 7)}` : null;
  const late = payment(day(-1 - Math.floor(at(22) * 50)), {
    funded: fundedKey ? [{ dayKey: fundedKey, on: day(-40), cents: 1 }] : [],
  });
  const told = pays.filter(
    (pay) =>
      getUnpaidFromPay(
        pay,
        pay.lines,
        new Set(['rent']),
        facts({ rent: [late] }),
        pays,
      ).lateNames.length > 0,
  );
  const isShown = pays.some((pay) => pay.lines.length > 0);
  assert.equal(told.length, isShown ? 1 : 0, `told once, seed ${seed}`);
});
assert.deepEqual(
  unpaidFrom([payment(day(-3), { paid: { paidOn: day(-3) } as never })]),
  { hasUnpaid: false, lateNames: [] },
);
assert.deepEqual(unpaidFrom([payment(day(-3))], false), {
  hasUnpaid: true,
  lateNames: [],
});

// Only an essential or a bill running short opens its group by itself.
const spare = { ...share, bill: null, shortBy: 1 };
assert.equal(isGroupNote({ ...spare, tier: 'want' }, TODAY), false);
assert.equal(isGroupNote({ ...spare, tier: 'must' }, TODAY), true);
assert.equal(isGroupNote({ ...share, shortBy: 1, tier: 'want' }, TODAY), true);

// A bill the due card lists has no row beside it; one it says nothing about keeps its row.
const cardRow = (itemId: string, dueOn: number) => ({
  line: line(itemId),
  payment: { dueOn },
});
const carded = [
  { id: 'rent', dueOn: day(0), laterDueOn: [day(1)], isOverdue: false },
];
assert.deepEqual(
  names(
    omitCardedRows(
      [
        cardRow('rent', day(1)),
        cardRow('rent', day(31)),
        cardRow('power', day(1)),
      ],
      carded,
    ),
  ),
  ['rent', 'power'],
);
assert.equal(omitCardedRows([cardRow('rent', day(0))], carded).length, 0);
// A late one is asked about in the card alone, whichever payment the pay's row is for.
assert.equal(
  omitCardedRows(
    [cardRow('rent', day(31))],
    [{ ...carded[0], isOverdue: true }],
  ).length,
  0,
);
assert.equal(omitCardedRows([cardRow('rent', day(1))], []).length, 1);
// What the due card asked about isn't listed again with what's coming, even for its next payment.
assert.equal(omitCardedItems([cardRow('rent', day(30))], carded).length, 0);
assert.equal(omitCardedItems([cardRow('gas', day(30))], carded).length, 1);

// No all-clear while a bill is late; with none, the line is as it was.
const dueEntry = (billId: string, isOverdue: boolean) => ({
  billId,
  name: billId,
  dueOn: day(isOverdue ? -3 : 0),
  payOn: day(isOverdue ? -3 : 0),
  isOverdue,
  laterDueOn: [],
});
const look = (due: Lookahead['due']) =>
  ({
    due,
    problems: [],
    holdsThrough: day(300),
    incomeEndsOn: null,
  }) as unknown as Lookahead;
const lateRent = dueEntry('Rent', true);
assert.deepEqual(
  getLateBills(look([lateRent, dueEntry('Power', false)])).map(
    ({ billId }) => billId,
  ),
  ['Rent'],
);
assert.equal(
  describeDaysLine(look([dueEntry('Power', false)]), [], [], false),
  null,
);
assert.deepEqual(describeDaysLine(look([lateRent]), [lateRent], [], false), {
  isShort: true,
  text: 'Rent is late',
  claimedId: null,
});
assert.equal(
  describeDaysLine(look([lateRent]), [], [], false)?.claimedId,
  'Rent',
);
assert.equal(
  describeDaysLine(
    look([lateRent, dueEntry('Car', true)]),
    [lateRent],
    [],
    false,
  )?.text,
  '2 bills late',
);
// A late one-time cost counts with the late bills, hidden or not, and the list opens.
[false, true].forEach((isHidden) =>
  assert.deepEqual(
    describeDaysLine(
      look([lateRent, dueEntry('Car', true)]),
      [lateRent],
      [],
      isHidden,
      ['Tickets'],
    ),
    { isShort: true, text: '3 bills late', claimedId: null },
  ),
);
assert.equal(
  describeDaysLine(look([]), [], [], false, ['Tickets'])?.text,
  'Tickets is late',
);
assert.equal(describeHoldsBlocks(look([]), look([])).length, 1);
assert.equal(describeHoldsBlocks(look([lateRent]), look([lateRent])).length, 0);

// Two late months, one current bill and one cost: the heading's count is the rows plus the card's.
const todo = (itemId: string, dueOn: number, isPaid = false) =>
  ({
    line: line(itemId),
    payment: payment(dueOn, isPaid ? { paid: {} as never } : {}),
  }) as PaydayBillRow;
const costTodo = {
  line: { ...line('trip'), costId: 'flight' },
  payment: { dueOn: day(0), paid: null },
} as unknown as PaydayCostRow;
const countFor = (
  bills: PaydayBillRow[],
  cardList: CardedPayment[],
  costs = [costTodo],
) =>
  countOpenTodos({
    bills: omitCardedRows(bills, cardList),
    costs: omitCardedRows(costs, cardList),
    hopIds: [],
    done: new Set(),
  }) + cardList.length;
const rentCard = {
  id: 'rent',
  dueOn: day(-30),
  laterDueOn: [day(-1)],
  isOverdue: true,
};
const todos = [todo('rent', day(-1)), todo('power', day(0))];
assert.equal(countFor(todos, [rentCard]), 3);
// January paid: Rent leaves the card and February is its one row, still one thing.
assert.equal(countFor(todos, []), 3);
// Each thing paid off takes one away.
assert.equal(
  countFor([todo('rent', day(-1), true), todo('power', day(0))], []),
  2,
);
assert.equal(
  countFor([todo('rent', day(-1), true), todo('power', day(0), true)], [], []),
  0,
);

// One plan, read by the walk's second step, a day's to-dos, Earlier and Home: the same late bills and amounts.
const planBills = ['rent', 'phone', 'music', 'gym', 'power'].map((id) => ({
  id,
  name: id,
  since: day(-100),
  isUndated: false,
}));
const owed = (dueOn: number, totalCents: number) =>
  payment(dueOn, { totalCents, payOn: Math.min(dueOn, TODAY) });
const planPayments = {
  rent: [owed(day(-6), 30000), owed(day(25), 30000)],
  phone: [owed(day(-15), 4500), owed(day(15), 4500)],
  music: [owed(day(-2), 1100)],
  gym: [owed(day(-4), 2000)],
  power: [owed(day(9), 8000)],
};
const dueCard = (id: string, dueOn: number, waitingCents: number) =>
  ({ card: { id }, dueOn, waitingCents, isPastDue: dueOn < TODAY }) as never;
const late = ['phone', 'rent', 'music'];
(['plan', 'track', 'link'] as const).forEach((level) => {
  const due = findDue({
    today: TODAY,
    bills: planBills.map((bill) => ({
      ...bill,
      paysItself: bill.id === 'gym' && level !== 'plan',
    })),
    payments: planPayments,
  });
  const expected = level === 'plan' ? ['phone', 'rent', 'gym', 'music'] : late;
  const owedCents = (billId: string) =>
    planPayments[billId as 'rent'][0].totalCents;
  // Before Done the walk's pay is today's; after it the same day's page reads the same record.
  [day(0), day(-1)].forEach((payOn) => {
    const listedIds = new Set(['rent', 'music', 'gym', 'power']);
    const asked = splitDueNow(
      { ...look(due), dueCosts: [] },
      listedIds,
      payOn,
    ).due;
    const lines = [...listedIds].map((id) => line(id));
    const rows = omitCardedRows(
      lines.map((row) => ({
        line: row,
        payment: planPayments[row.itemId as 'rent'].at(-1) ?? null,
      })),
      asked.map((entry) => ({ ...entry, id: entry.billId })),
    );
    assert.deepEqual(
      asked.map((entry) => entry.billId),
      expected,
      `${level} to-dos`,
    );
    assert.deepEqual(
      getLateBills(look(due)).map((entry) => entry.billId),
      expected,
      `${level} Home`,
    );
    assert.deepEqual(
      rows.filter(({ line: row }) => expected.includes(row.itemId)),
      [],
      `${level} no second row`,
    );
    assert.deepEqual(
      asked.map((entry) => owedCents(entry.billId)),
      expected.map(owedCents),
    );
  });
  // Earlier names each late bill a pay lists once, and no autopay one.
  const told = getUnpaidFromPay(
    { dayKey: 'pay', on: day(-10) },
    planBills.map((bill) => ({
      ...line(bill.id),
      name: bill.id,
      costName: null,
    })),
    new Set(planBills.map((bill) => bill.id)),
    facts(
      Object.fromEntries(
        Object.entries(planPayments).filter(
          ([id]) => level === 'plan' || id !== 'gym',
        ),
      ),
    ),
    [],
  ).lateNames;
  assert.deepEqual(told.length, expected.length, `${level} Earlier`);

  const cards = getDueCards(
    [{ id: 'chase' }, { id: 'discover' }] as unknown as OpenCard[],
    {},
    [],
    TODAY,
    7,
    0,
    {
      chase: dueCard('chase', day(-6), 19700),
      discover: dueCard('discover', day(3), 22939),
    },
  );
  assert.deepEqual(
    (level === 'plan' ? [] : cards)
      .filter((card) => card.isPastDue)
      .map((card) => card.card.id),
    level === 'plan' ? [] : ['chase'],
  );
});

// No all-clear under an Earlier heading while any bill is late.
const settled = {
  late: null,
  isAnyLate: true,
  untickedCount: 0,
  hasUnpaid: true,
  hasBills: true,
};
assert.equal(getSettledNote(settled).words, 'asPlanned');
assert.equal(
  getSettledNote({ ...settled, isAnyLate: false }).words,
  'billsCovered',
);
assert.equal(getSettledNote({ ...settled, late: 'x' }).words, 'late');

// The pay being lived on is the latest confirmed one, whatever the next one was expected to do; one of two on a date.
const listedPay = (dayKey: string, on: number, status = 'confirmed') => ({
  dayKey,
  on,
  status,
});
const older = listedPay('z', day(-14));
['coming', 'notArrived'].forEach((status) => {
  const all = [older, listedPay('b', day(-7)), listedPay('n', day(-1), status)];
  assert.deepEqual(getDueNowPlace('b', all), {
    isLivedOn: true,
    isHolder: true,
  });
  assert.deepEqual(getDueNowPlace('z', all), {
    isLivedOn: false,
    isHolder: false,
  });
});
const sameDay = [older, listedPay('b', day(-1)), listedPay('a', day(-1))];
assert.deepEqual(getDueNowPlace('a', sameDay), {
  isLivedOn: true,
  isHolder: true,
});
assert.deepEqual(getDueNowPlace('b', sameDay), {
  isLivedOn: true,
  isHolder: false,
});

// A late bill put off to Friday is not in what the due list draws, so "Still to pay today" leaves it out.
assert.deepEqual(
  getStillToPayNames(
    ['Music'],
    [{ name: 'Rent' }, { costName: 'Flights' }],
    [{ name: 'Chase' }],
  ),
  ['Music', 'Rent', 'Flights', 'Chase'],
);
assert.deepEqual(getStillToPayNames([], [], []), []);

// $20 of $100 set aside: Free to Spend is named only for what it covers.
const bill = { totalCents: 10000, fundedCents: 2000 };
assert.deepEqual(getRestSplit(bill, 8000), {
  freeCents: 0,
  shortCents: 8000,
});
assert.deepEqual(getRestSplit(bill, 3000), {
  freeCents: 5000,
  shortCents: 3000,
});
assert.deepEqual(getRestSplit(bill, 0), { freeCents: 8000, shortCents: 0 });

// A card named past due (the 10th, unpaid) is not also due the 10th of next month.
const comingCards = [
  { cardId: 'chase', dueOn: day(13) },
  { cardId: 'discover', dueOn: day(3) },
];
assert.deepEqual(
  omitPastCards(comingCards, [{ cardId: 'chase', isPastDue: true }], TODAY).map(
    (card) => card.cardId,
  ),
  ['discover'],
);

const clear = { doneCount: 2, readyCount: 2, hasLateBill: false };
assert.equal(isEveryBillSettled({ ...clear, dueCount: 1 }), false);
assert.equal(isEveryBillSettled({ ...clear, dueCount: 0 }), true);

// A late bill from before this pay, before and after Mark paid; one the pay's own row shows stays there.
const markedToday = { paid: { paidOn: TODAY, amountCents: 4500 } as never };
const paidNow = (billPayments: Record<string, BillPayment[]>) =>
  getPaidToday({
    billPayments,
    costPayments: {},
    listedIds: new Set(['rent']),
    firstPayOn: day(-3),
    today: TODAY,
  }).bills.map(({ billId, payment: paid }) => [billId, paid.dueOn]);
assert.deepEqual(paidNow({ phone: [payment(day(-20))] }), []);
assert.deepEqual(paidNow({ phone: [payment(day(-20), markedToday)] }), [
  ['phone', day(-20)],
]);
assert.deepEqual(paidNow({ rent: [payment(day(-2), markedToday)] }), []);
assert.deepEqual(paidNow({ rent: [payment(day(-20), markedToday)] }), [
  ['rent', day(-20)],
]);
assert.deepEqual(paidNow({ phone: [payment(day(5), markedToday)] }), []);
assert.deepEqual(
  paidNow({
    gym: [
      payment(day(-1), {
        paid: { paidOn: TODAY, auto: {} } as never,
      }),
    ],
  }),
  [],
);

// A short bill is left out of "Mark all paid", and its row leads with what is owed.
const rentDue = {
  paid: null,
  dueOn: 100,
  totalCents: 125_000,
  fundedCents: 113_000,
};
assert.equal(isPartFunded(rentDue), true);
assert.equal(isPartFunded({ ...rentDue, fundedCents: 125_000 }), false);
assert.equal(isPartFunded(null), false);
const rentRow = {
  line: { cents: 5500 },
  payment: rentDue,
  isAuto: false,
  isAhead: false,
  isWaiting: true,
};
assert.equal(
  getRowAmountCents({ row: rentRow, lateCents: null, today: 100 }),
  125_000,
);
assert.equal(
  getRowAmountCents({ row: rentRow, lateCents: null, today: 99 }),
  5500,
);
assert.equal(
  getRowAmountCents({ row: rentRow, lateCents: 130_000, today: 99 }),
  130_000,
);

// A past pay's row: two facts, the worst first, and nothing about ticks.
const ending = {
  late: '2 bills late',
  isAnyLate: true,
  untickedCount: 2,
  hasUnpaid: true,
  isHidden: false,
};
assert.equal(
  describePayEnding({ ...ending, outcome: { kind: 'short', cents: 2669 } })
    .text,
  '$26.69 short · 2 bills late',
);
assert.equal(
  describePayEnding({
    ...ending,
    late: null,
    isAnyLate: false,
    outcome: { kind: 'allSet', hasBills: false },
  }).text,
  'Set aside as planned',
);

// A coming pay warns only for a Must or a bill that gets less.
const shortLine = {
  shortBy: 1599,
  cents: 0,
  pairing: null,
  bill: null,
};
assert.equal(getShownNote({ ...shortLine, tier: 'want' }, 100, true), null);
assert.equal(getShownNote({ ...shortLine, tier: 'should' }, 100, false), null);
assert.equal(getShownNote({ ...shortLine, tier: 'must' }, 100, false), 'short');
assert.equal(
  getShownNote(
    { ...shortLine, tier: 'want', bill: { totalCents: 1599, dueOn: 100 } },
    100,
    false,
  ),
  'short',
);

// Top up is offered only where it would move something.
const held = (heldCents: number) => ({ pairing: { state: 'held', heldCents } });
assert.equal(canTopUp(held(0), 5000), false);
assert.equal(canTopUp(held(2000), 0), true);
const offered = { pairing: { state: 'offered', heldCents: 0 } };
assert.equal(canTopUp(offered, 0), false);
assert.equal(canTopUp(offered, 100), true);

console.log('Runway payday steps checks passed');
