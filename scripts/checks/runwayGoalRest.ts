// An event tied to a goal takes all its money from the goal: its stored rest never applies.
import assert from 'node:assert/strict';

import {
  listHorizonPayments,
  planHorizon,
} from '../../src/apps/runway/engine/horizon.ts';
import { getEffectiveRest } from '../../src/apps/runway/engine/horizonGoal.ts';

const jan15 = Date.UTC(2027, 0, 15);
const cost = {
  id: 'movers',
  name: 'Movers',
  amount: { lowCents: 80_000, highCents: 80_000 },
  schedule: { kind: 'once' as const, anchor: jan15, monthDays: [] },
  ending: { onDate: null, afterCount: null },
  isOutside: false,
  pricedOn: null,
  endsAfter: null,
  becameBillId: null,
  becameBillOn: null,
  priority: null,
  note: null,
  hasNoDate: false,
};
const payments = listHorizonPayments(
  [cost],
  Date.UTC(2027, 11, 31),
  'conservative',
);
const later = { kind: 'later' as const };

assert.deepEqual(getEffectiveRest({ rest: later, goalId: null }), later);
assert.deepEqual(getEffectiveRest({ rest: { kind: 'pays' }, goalId: 'g' }), {
  kind: 'outside',
});
assert.notEqual(
  planHorizon({ rest: later, goalId: null, costs: [cost] }, 0, payments)
    .shortfall,
  null,
  'an event of its own money that runs short warns',
);
assert.equal(
  planHorizon({ rest: later, goalId: 'g', costs: [cost] }, 0, payments)
    .shortfall,
  null,
  'a goal event that runs short is the goal being behind, never a shortfall of its own',
);

console.log('Runway goal rest: all cases pass.');
