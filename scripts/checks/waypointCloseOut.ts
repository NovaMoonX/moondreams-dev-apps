// Run with `npm run check:waypoint-closeout`: when an expected expense closes, and what each state counts as.
import assert from 'node:assert/strict';

import { getExpenseCloseDay as serverCloseDay } from '../../functions/src/apps/waypoint/expenseCloseOut.ts';
import {
  EACH_OWN,
  describeBatchSave,
  getSettleChanges,
  sortIntoBatches,
} from '../../src/apps/waypoint/utils/closeOutBatches.ts';
import {
  getCloseInstant,
  getExpenseCloseDay,
  getExpenseState,
  getLinkedDayIndex,
  getNextCloseInstant,
  getReopenedAtForUnpaid,
  getTripEndInstant,
  isExpenseCounted,
  type CloseOutExpense,
  type CloseOutTrip,
} from '../../src/apps/waypoint/utils/expenseCloseOut.ts';

const DAY_MS = 86_400_000;
// Day 0 is Sat Mar 13 2027; US clocks spring forward on day 1 (Mar 14), so that day is 23 hours long.
const START = Date.UTC(2027, 2, 13);
const la: CloseOutTrip = {
  startDate: START,
  endDate: START + 3 * DAY_MS,
  timezone: 'America/Los_Angeles',
};
const utc: CloseOutTrip = {
  startDate: START,
  endDate: START + 3 * DAY_MS,
  timezone: null,
};
const undated: CloseOutTrip = {
  startDate: null,
  endDate: null,
  timezone: 'America/Los_Angeles',
};

const PST_MIDNIGHT_MAR_14 = Date.UTC(2027, 2, 14, 8);
const PDT_MIDNIGHT_MAR_15 = Date.UTC(2027, 2, 15, 7);
const PDT_MIDNIGHT_MAR_17 = Date.UTC(2027, 2, 17, 7);
const HOUR = 3_600_000;

const expected = (
  dayIndex: number | null,
  extra: Partial<CloseOutExpense> = {},
): CloseOutExpense => ({
  dayIndex,
  status: 'EXPECTED',
  reopenedAt: null,
  ...extra,
});

const targets = {
  events: [{ id: 'e1', dayIndex: 1 }],
  stays: [
    { id: 's1', checkOutDayIndex: 2, checkOutAt: null },
    {
      id: 's-legacy',
      checkOutDayIndex: null,
      checkOutAt: START + 2 * DAY_MS + 11 * HOUR,
    },
  ],
  rentals: [{ id: 'r1', returnDayIndex: 0 }],
};

const cases: { name: string; actual: unknown; want: unknown }[] = [
  {
    name: 'close instant of day 0 is PST midnight',
    actual: getCloseInstant(0, la),
    want: PST_MIDNIGHT_MAR_14,
  },
  {
    name: 'close instant across the DST change is PDT midnight',
    actual: getCloseInstant(1, la),
    want: PDT_MIDNIGHT_MAR_15,
  },
  {
    name: 'trip end is the last day close instant',
    actual: getTripEndInstant(la),
    want: PDT_MIDNIGHT_MAR_17,
  },
  {
    name: 'no zone closes at UTC midnight',
    actual: getCloseInstant(0, utc),
    want: START + DAY_MS,
  },
  {
    name: 'no dates has no close instant',
    actual: getCloseInstant(0, undated),
    want: null,
  },
  {
    name: 'no dates has no trip end',
    actual: getTripEndInstant(undated),
    want: null,
  },
  {
    name: 'Day -2 closes at the end of that day',
    actual: getCloseInstant(-2, la),
    want: Date.UTC(2027, 2, 12, 8),
  },

  {
    name: 'own day wins',
    actual: getExpenseCloseDay(expected(0), 2, la),
    want: 0,
  },
  {
    name: 'linked day when no own day',
    actual: getExpenseCloseDay(expected(null), 2, la),
    want: 2,
  },
  {
    name: 'trip last day when neither',
    actual: getExpenseCloseDay(expected(null), null, la),
    want: 3,
  },
  {
    name: 'no dates has no close day',
    actual: getExpenseCloseDay(expected(0), null, undated),
    want: null,
  },
  {
    name: 'server copy agrees',
    actual: serverCloseDay(expected(null), 2, la),
    want: 2,
  },

  {
    name: 'linked event day',
    actual: getLinkedDayIndex({ kind: 'EVENT', id: 'e1' }, targets, la),
    want: 1,
  },
  {
    name: 'linked stay check-out day',
    actual: getLinkedDayIndex({ kind: 'STAY', id: 's1' }, targets, la),
    want: 2,
  },
  {
    name: 'legacy stay check-out day from its instant',
    actual: getLinkedDayIndex({ kind: 'STAY', id: 's-legacy' }, targets, la),
    want: 2,
  },
  {
    name: 'linked rental return day',
    actual: getLinkedDayIndex({ kind: 'RENTAL', id: 'r1' }, targets, la),
    want: 0,
  },
  {
    name: 'deleted target reads as none',
    actual: getLinkedDayIndex({ kind: 'EVENT', id: 'gone' }, targets, la),
    want: null,
  },
  { name: 'no link', actual: getLinkedDayIndex(null, targets, la), want: null },

  {
    name: 'before its close instant: expected',
    actual: getExpenseState(
      expected(0),
      { trip: la, linkedDayIndex: null },
      PST_MIDNIGHT_MAR_14 - 1,
    ),
    want: 'EXPECTED',
  },
  {
    name: 'at its close instant: closed',
    actual: getExpenseState(
      expected(0),
      { trip: la, linkedDayIndex: null },
      PST_MIDNIGHT_MAR_14,
    ),
    want: 'CLOSED',
  },
  {
    name: 'after its close instant: closed',
    actual: getExpenseState(
      expected(0),
      { trip: la, linkedDayIndex: null },
      PST_MIDNIGHT_MAR_14 + HOUR,
    ),
    want: 'CLOSED',
  },
  {
    name: 'DST day closes at PDT midnight, not 24h after the last close',
    actual: getExpenseState(
      expected(1),
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_15 - 1,
    ),
    want: 'EXPECTED',
  },
  {
    name: 'DST day closed at PDT midnight',
    actual: getExpenseState(
      expected(1),
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_15,
    ),
    want: 'CLOSED',
  },
  {
    name: 'linked event day decides',
    actual: getExpenseState(
      expected(null),
      { trip: la, linkedDayIndex: 1 },
      PST_MIDNIGHT_MAR_14 + HOUR,
    ),
    want: 'EXPECTED',
  },
  {
    name: 'linked stay check-out decides',
    actual: getExpenseState(
      expected(null),
      { trip: la, linkedDayIndex: 2 },
      PDT_MIDNIGHT_MAR_15 + HOUR,
    ),
    want: 'EXPECTED',
  },
  {
    name: 'linked rental return decides',
    actual: getExpenseState(
      expected(null),
      { trip: la, linkedDayIndex: 0 },
      PST_MIDNIGHT_MAR_14,
    ),
    want: 'CLOSED',
  },
  {
    name: 'no day, no link: open until the trip ends',
    actual: getExpenseState(
      expected(null),
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_17 - 1,
    ),
    want: 'EXPECTED',
  },
  {
    name: 'no day, no link: closed at the trip end',
    actual: getExpenseState(
      expected(null),
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_17,
    ),
    want: 'CLOSED',
  },
  {
    name: 'Day -2 deposit closed once the trip has begun',
    actual: getExpenseState(
      expected(-2),
      { trip: la, linkedDayIndex: null },
      START,
    ),
    want: 'CLOSED',
  },
  {
    name: 'Day -2 deposit open the day before its end',
    actual: getExpenseState(
      expected(-2),
      { trip: la, linkedDayIndex: null },
      Date.UTC(2027, 2, 12, 7),
    ),
    want: 'EXPECTED',
  },

  {
    name: 'put back before the trip ends: expected again',
    actual: getExpenseState(
      expected(0, { reopenedAt: PST_MIDNIGHT_MAR_14 + HOUR }),
      { trip: la, linkedDayIndex: null },
      PST_MIDNIGHT_MAR_14 + 2 * HOUR,
    ),
    want: 'EXPECTED_AGAIN',
  },
  {
    name: 'put back before the end: closed at the trip end',
    actual: getExpenseState(
      expected(0, { reopenedAt: PST_MIDNIGHT_MAR_14 + HOUR }),
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_17,
    ),
    want: 'CLOSED',
  },
  {
    name: 'put back after the trip: expected again for good',
    actual: getExpenseState(
      expected(0, { reopenedAt: PDT_MIDNIGHT_MAR_17 + HOUR }),
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_17 + 400 * DAY_MS,
    ),
    want: 'EXPECTED_AGAIN',
  },
  {
    name: 'older document, normalized to null, closes on its day',
    actual: getExpenseState(
      { dayIndex: 0, status: 'EXPECTED', reopenedAt: null },
      { trip: la, linkedDayIndex: null },
      PST_MIDNIGHT_MAR_14,
    ),
    want: 'CLOSED',
  },

  {
    name: 'paid never closes',
    actual: getExpenseState(
      { ...expected(0), status: 'PAID' },
      { trip: la, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_17 + 400 * DAY_MS,
    ),
    want: 'PAID',
  },
  {
    name: 'a trip with no dates never closes',
    actual: getExpenseState(
      expected(0),
      { trip: undated, linkedDayIndex: null },
      PDT_MIDNIGHT_MAR_17 + 400 * DAY_MS,
    ),
    want: 'EXPECTED',
  },
  {
    name: 'no-timezone trip closes at UTC midnight',
    actual: getExpenseState(
      expected(0),
      { trip: utc, linkedDayIndex: null },
      START + DAY_MS,
    ),
    want: 'CLOSED',
  },
  {
    name: 'no-timezone trip is open just before',
    actual: getExpenseState(
      expected(0),
      { trip: utc, linkedDayIndex: null },
      START + DAY_MS - 1,
    ),
    want: 'EXPECTED',
  },

  {
    name: 'only closed is left out of totals',
    actual: (['EXPECTED', 'CLOSED', 'PAID', 'EXPECTED_AGAIN'] as const).map(
      isExpenseCounted,
    ),
    want: [true, false, true, true],
  },

  {
    name: 'unpaid before the close instant writes null',
    actual: getReopenedAtForUnpaid(
      PST_MIDNIGHT_MAR_14,
      PST_MIDNIGHT_MAR_14 - 1,
    ),
    want: null,
  },
  {
    name: 'unpaid at the close instant writes now',
    actual: getReopenedAtForUnpaid(PST_MIDNIGHT_MAR_14, PST_MIDNIGHT_MAR_14),
    want: PST_MIDNIGHT_MAR_14,
  },
  {
    name: 'unpaid after the close instant writes now',
    actual: getReopenedAtForUnpaid(
      PST_MIDNIGHT_MAR_14,
      PST_MIDNIGHT_MAR_14 + HOUR,
    ),
    want: PST_MIDNIGHT_MAR_14 + HOUR,
  },
  {
    name: 'a paid expense marked unpaid after its day reads expected again',
    actual: getExpenseState(
      expected(0, {
        reopenedAt: getReopenedAtForUnpaid(
          PST_MIDNIGHT_MAR_14,
          PST_MIDNIGHT_MAR_14 + HOUR,
        ),
      }),
      { trip: la, linkedDayIndex: null },
      PST_MIDNIGHT_MAR_14 + 2 * HOUR,
    ),
    want: 'EXPECTED_AGAIN',
  },

  {
    name: 'next close is the soonest future one',
    actual: getNextCloseInstant(
      [
        { expense: expected(1), linkedDayIndex: null },
        { expense: expected(0), linkedDayIndex: null },
        { expense: expected(2), linkedDayIndex: null },
      ],
      la,
      START,
    ),
    want: PST_MIDNIGHT_MAR_14,
  },
  {
    name: 'next close skips closed, paid and never-closing ones',
    actual: getNextCloseInstant(
      [
        { expense: expected(0), linkedDayIndex: null },
        { expense: { ...expected(1), status: 'PAID' }, linkedDayIndex: null },
        {
          expense: expected(0, { reopenedAt: PDT_MIDNIGHT_MAR_17 + HOUR }),
          linkedDayIndex: null,
        },
      ],
      la,
      PST_MIDNIGHT_MAR_14 + HOUR,
    ),
    want: null,
  },
  {
    name: 'a put-back one next closes at the trip end',
    actual: getNextCloseInstant(
      [
        {
          expense: expected(0, { reopenedAt: PST_MIDNIGHT_MAR_14 + HOUR }),
          linkedDayIndex: null,
        },
      ],
      la,
      PST_MIDNIGHT_MAR_14 + 2 * HOUR,
    ),
    want: PDT_MIDNIGHT_MAR_17,
  },
  {
    name: 'no dates has no next close',
    actual: getNextCloseInstant(
      [{ expense: expected(0), linkedDayIndex: null }],
      undated,
      START,
    ),
    want: null,
  },
];

const shared = (
  id: string,
  extra: Partial<{
    amount: number | null;
    amountMin: number | null;
    amountMax: number | null;
    earlyPayments: Record<string, { isReturned: boolean }>;
  }> = {},
) => ({ id, amount: null, amountMin: 10, amountMax: 10, ...extra });
const sorted = sortIntoBatches(
  [
    shared('exact', { amount: 20, amountMin: null, amountMax: null }),
    shared('range', { amountMin: 10, amountMax: 30 }),
    shared('no price', { amountMin: null, amountMax: null }),
    shared('unreturned', { amount: 5, earlyPayments: { a: { isReturned: false } } }),
    shared('returned', { amount: 5, earlyPayments: { a: { isReturned: true } } }),
  ],
  [{ id: 'mine' }],
);
const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id);
const nameOf = (uid: string) => (uid === 'sam' ? 'Sam' : 'Alex');
const emptyDraft = { batchPayer: null, rowPayers: {} };

const batchCases = [
  { name: 'exact batch holds the exact and the returned early payment', actual: ids(sorted.exact), want: ['exact', 'returned'] },
  { name: 'a range is an estimate', actual: ids(sorted.estimates), want: ['range', 'no price'] },
  { name: 'an unreturned early payment is in no batch', actual: ids(sorted.ownSheet), want: ['unreturned'] },
  { name: 'personal passes through', actual: ids(sorted.yours), want: ['mine'] },
  { name: 'nothing picked writes 0 rows', actual: describeBatchSave(['a', 'b'], emptyDraft, nameOf).rows.length, want: 0 },
  {
    name: 'one row own pick writes 1 row',
    actual: describeBatchSave(['a', 'b'], { batchPayer: null, rowPayers: { a: 'sam' } }, nameOf),
    want: { rows: [{ id: 'a', payer: 'sam' }], splitLine: '1 by Sam' },
  },
  {
    name: 'batch Sam plus one row Alex',
    actual: describeBatchSave(['a', 'b'], { batchPayer: 'sam', rowPayers: { b: 'alex' } }, nameOf).splitLine,
    want: '1 by Sam, 1 by Alex',
  },
  {
    name: 'changing the batch payer leaves the row own pick',
    actual: describeBatchSave(['a', 'b'], { batchPayer: 'alex', rowPayers: { b: 'sam' } }, nameOf).rows,
    want: [
      { id: 'a', payer: 'alex' },
      { id: 'b', payer: 'sam' },
    ],
  },
  {
    name: 'each their own',
    actual: describeBatchSave(['a', 'b', 'c'], { batchPayer: EACH_OWN, rowPayers: {} }, nameOf).splitLine,
    want: '3 each their own',
  },
  {
    name: 'rows without an amount are dropped',
    actual: ids(describeBatchSave(['a', 'b'], { batchPayer: 'sam', rowPayers: {} }, nameOf, (id) => id === 'a').rows),
    want: ['a'],
  },
  {
    name: 'unticked rows are dropped',
    actual: ids(describeBatchSave(['a'], { batchPayer: 'sam', rowPayers: { z: 'alex' } }, nameOf).rows),
    want: ['a'],
  },
  {
    name: 'a per-person estimate answered 40 keeps its basis',
    actual: getSettleChanges({ amount: null, splitAmounts: null }, 40, 'sam', 7),
    want: {
      status: 'PAID',
      payerUid: 'sam',
      amount: 40,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      reopenedAt: null,
      lastEditedAt: 7,
    },
  },
  { name: 'each their own is a null payer, paid', actual: getSettleChanges({ amount: 5 }, 5, null, 1).payerUid, want: null },
  { name: 'amount rounds to cents', actual: getSettleChanges({ amount: null }, 10.456, null, 1).amount, want: 10.46 },
  {
    name: 'a custom split is cleared when the amount changed',
    actual: 'splitAmounts' in getSettleChanges({ amount: 10, splitAmounts: { a: 10 } }, 12, null, 1),
    want: true,
  },
  {
    name: 'a custom split stays when the amount did not change',
    actual: 'splitAmounts' in getSettleChanges({ amount: 10, splitAmounts: { a: 10 } }, 10, null, 1),
    want: false,
  },
];
cases.push(...batchCases);

const failures = cases.filter(({ actual, want }) => {
  try {
    assert.deepEqual(actual, want);
    return false;
  } catch {
    return true;
  }
});
failures.forEach(({ name, actual, want }) =>
  console.error(`FAIL ${name}: got ${String(actual)}, want ${String(want)}`),
);
if (failures.length > 0) {
  process.exit(1);
}
console.log(`Waypoint close-out: ${cases.length} cases pass.`);
