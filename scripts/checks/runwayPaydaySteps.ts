import assert from 'node:assert/strict';

import { DAY_MS } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { RecordLine } from '@apps/runway/types';
import type { BillCover } from '@apps/runway/engine/billCover';
import { getMissedPay } from '@apps/runway/utils/missedPay';
import { getStillToPlace } from '@apps/runway/utils/coverChoice';
import {
  PAYDAY_DONE_STEP,
  getBackStep,
  getHalfDonePay,
  getLeftStep,
  getLineNote,
  getPaydaySteps,
  getRowShortCents,
  withPaydayStep,
} from '@apps/runway/utils/paydaySteps';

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
    doneLineIds: [],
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
    heldByBill: {},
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
  heldByBill: {},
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
    fundedCents: 0,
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
    heldByBill: {
      before: 200,
      earlier: 200,
      settled: 200,
      after: 200,
      free: 200,
      partly: 200,
    },
    sinceByBill: {},
    isReady: true,
  },
);
assert.equal(missed.nextOn, day(28));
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
        missedBill(day(15), { payOn: day(15), fundedCents: 0, heldNowCents }),
      ],
    },
    null,
    day(17),
    freeToSpendCents,
    { heldByBill: { late: heldNowCents }, sinceByBill: {}, isReady: true },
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
    heldByBill: {},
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

// A light pay's lead and footer say one figure.
assert.equal(getStillToPlace(104200, 4200), 100000);
assert.equal(getStillToPlace(104200, 104200), 104200);

console.log('Runway payday steps checks passed');
