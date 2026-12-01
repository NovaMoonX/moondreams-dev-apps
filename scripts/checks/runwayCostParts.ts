// A one-time Horizon cost paid by several charges: the parts, the rest and the mark that closes them.
import assert from 'node:assert/strict';

import {
  isPaymentSettled,
  lessPaidParts,
  listCostPayments,
  sumCostParts,
  type CostPaidEntry,
} from '../../src/apps/runway/engine/horizon.ts';
import { getHorizonStatus } from '../../src/apps/runway/engine/horizonStatus.ts';
import type { HorizonSealed } from '../../src/apps/runway/types.ts';

const DAY_MS = 86_400_000;
const jan15 = Date.UTC(2027, 0, 15);
const end = Date.UTC(2027, 11, 31);
const movers = {
  id: 'movers',
  name: 'Movers',
  amount: { lowCents: 60_000, highCents: 80_000 },
  schedule: { kind: 'once' as const, anchor: jan15, monthDays: [] },
  ending: { onDate: null, afterCount: null },
  isOutside: false,
  pricedOn: null,
  endsAfter: null,
  becameBillId: null,
  becameBillOn: null,
  priority: null,
  note: null,
};
const partOf = (
  amountCents: number,
  paidOn: number,
  extra: Partial<CostPaidEntry> = {},
): CostPaidEntry => ({
  costId: 'movers',
  dueOn: jan15,
  amountCents,
  paidOn,
  fromFreeCents: 0,
  mark: 'purchase',
  purchaseId: `p${paidOn}`,
  moveId: `m${paidOn}`,
  fromGoalCents: 0,
  goalId: null,
  isPart: true,
  closesParts: false,
  ...extra,
});
const second = partOf(20_000, jan15 - DAY_MS);
const first = partOf(30_000, jan15 - 3 * DAY_MS);
assert.deepEqual(
  listCostPayments(movers, end, 'conservative', [second, first]),
  [
    { costId: 'movers', dueOn: jan15, totalCents: 30_000, paid: first },
    { costId: 'movers', dueOn: jan15, totalCents: 20_000, paid: second },
    { costId: 'movers', dueOn: jan15, totalCents: 30_000, paid: null },
  ],
  'charges paid in parts each list as paid, oldest first, and the rest still asks what the plan has left',
);
assert.equal(
  listCostPayments(movers, end, 'conservative', [
    first,
    partOf(60_000, jan15),
  ]).at(-1)?.totalCents,
  0,
  'parts past what was planned leave nothing to ask, never below zero',
);
const close = partOf(0, jan15, {
  mark: 'item',
  purchaseId: null,
  isPart: false,
  closesParts: true,
});
assert.deepEqual(
  listCostPayments(movers, end, 'conservative', [first, close]).at(-1),
  { costId: 'movers', dueOn: jan15, totalCents: 0, paid: close },
  'that’s everything settles the payment at nothing more, so what was still planned stays with the event',
);
assert.deepEqual(
  sumCostParts([first, second, close], 'movers', jan15),
  { cents: 50_000, count: 2 },
  'the parts add up without the mark that closed them',
);
assert.equal(
  isPaymentSettled([first, second], 'movers', jan15),
  false,
  'parts alone never settle a payment',
);
assert.equal(
  isPaymentSettled([first, close], 'movers', jan15),
  true,
  'the closing mark settles it',
);
assert.equal(
  lessPaidParts({ costId: 'movers', dueOn: jan15, totalCents: 80_000 }, [
    first,
    second,
  ]).totalCents,
  30_000,
  'a planner asks only what the parts left',
);
const movingOnce: HorizonSealed = {
  name: 'Moving',
  emoji: null,
  happensOn: jan15,
  happensUntil: null,
  priority: 'should' as const,
  orderIndex: 1,
  rest: { kind: 'later' as const },
  note: null,
  goalId: null,
  state: 'open' as const,
  stateOn: null,
  stateMoney: null,
  links: [],
  costs: [movers],
};
const partStatus = getHorizonStatus(
  movingOnce,
  0,
  Date.UTC(2026, 11, 1),
  'conservative',
  [first],
);
assert.equal(
  partStatus.hasRepeats,
  false,
  'a one-time cost paid in parts is not a cost that repeats',
);
assert.equal(
  partStatus.plannedHighCents,
  80_000,
  'a ranged cost with a part reaches its high end once, not the part on top of it',
);

console.log('Runway cost parts: all cases pass.');
