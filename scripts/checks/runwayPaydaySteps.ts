import assert from 'node:assert/strict';

import { DAY_MS } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { RecordLine } from '@apps/runway/types';
import {
  PAYDAY_DONE_STEP,
  getHalfDonePay,
  getLeftStep,
  getLineNote,
  getPaydaySteps,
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
    paid: null,
    ...extra,
  }) as BillPayment;

const ids = ['due', 'ahead', 'auto', 'short', 'later', 'none', 'zero'];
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
      ahead: [payment(day(5))],
      auto: [payment(day(5))],
      short: [payment(day(5), { fundedCents: 400 })],
      later: [payment(day(20))],
      zero: [payment(day(0))],
    },
    selfPaying: { auto: { paysItself: true } },
    horizons: [],
    costPayments: {},
  },
);
const names = (rows: { line: RecordLine }[]) =>
  rows.map((row) => row.line.itemId);
assert.deepEqual(names(steps.today.bills), ['due', 'none']);
assert.deepEqual(names(steps.comingUp.bills), ['ahead', 'auto', 'short']);
assert.deepEqual(names(steps.later.bills), ['later']);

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

console.log('Runway payday steps checks passed');
