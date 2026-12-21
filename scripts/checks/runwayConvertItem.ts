import assert from 'node:assert/strict';

import {
  findBillEvent,
  getBillMonthlyCents,
  getEnvelopeBillCents,
  getEventConvertBlock,
  hasLaterHistory,
  isEnvelopeFull,
  isReachedAtOnce,
  toBillPayload,
  toBillSchedule,
  toEnvelopePayload,
  toEnvelopePayloadFromBill,
  toGoalPayload,
  toGoalPayloadFromHorizon,
  toHorizonPayload,
} from '../../src/apps/runway/engine/convertItem.ts';
import {
  needsNewHome,
  RULE_VARIES,
} from '../../src/apps/runway/engine/rules.ts';
import type {
  EnvelopeSealed,
  GoalSealed,
} from '../../src/apps/runway/types.ts';

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

const envelope: EnvelopeSealed = {
  name: 'Pet fund',
  emoji: '🐱',
  priority: 'should',
  orderIndex: 4,
  funding: {
    amount: { kind: 'exact', cents: 5_000 },
    cadence: { kind: 'everyIncomeDay' },
  },
  maxCents: 50_000,
  groupId: 'g1',
  spillTo: ['e2'],
  refillBelow: null,
  startingCents: 1_000,
  extras: [{ tier: 'want', cents: 2_000, orderIndex: 1 }],
};

const goal = toGoalPayload(envelope, {
  targetCents: 80_000,
  targetDate: day('2027-03-01'),
});
assert.equal(goal.targetCents, 80_000, 'the goal takes the target asked');
assert.equal(
  goal.targetDate,
  day('2027-03-01'),
  'the goal takes the date asked',
);
assert.equal(goal.state, 'active', 'a new goal is saved for');
assert.equal(goal.startingCents, null, 'the money arrives by the move');
assert.deepEqual(goal.funding, envelope.funding, 'funding carries over');
assert.deepEqual(goal.extras, envelope.extras, 'extras carry over');
assert.equal(goal.groupId, 'g1', 'the group carries over');
assert.equal(goal.orderIndex, 4, 'the place in the tier carries over');
assert.ok(!('maxCents' in goal), 'the limit does not carry over');
assert.ok(!('spillTo' in goal), 'the overflow does not carry over');

const back = toEnvelopePayload(goal);
assert.equal(back.maxCents, null, 'an envelope made from a goal has no limit');
assert.deepEqual(
  back.spillTo,
  [],
  'an envelope made from a goal has no overflow',
);
assert.equal(back.startingCents, null, 'the money arrives by the move');
assert.deepEqual(back.funding, envelope.funding, 'funding carries back');
assert.deepEqual(back.extras, envelope.extras, 'extras carry back');
assert.ok(!('targetCents' in back), 'the target does not carry over');

const limited = toEnvelopePayload(goal, { maxCents: goal.targetCents });
assert.equal(
  limited.maxCents,
  goal.targetCents,
  'the target can become the stop limit',
);
assert.equal(isEnvelopeFull(500, 600), true, 'over the limit is full');
assert.equal(isEnvelopeFull(500, 500), true, 'at the limit is full');
assert.equal(isEnvelopeFull(500, 499), false, 'under the limit is not full');
assert.equal(isEnvelopeFull(null, 999), false, 'no limit is never full');

const paused: GoalSealed = { ...goal, state: 'paused' };
const idle = toEnvelopePayload(paused);
assert.equal(
  idle.funding.cadence.kind,
  'none',
  'a paused goal becomes an envelope nothing goes in for',
);
assert.deepEqual(
  idle.funding.amount,
  { kind: 'exact', cents: 0 },
  'an idle envelope asks for nothing',
);
assert.equal(idle.extras, null, 'an idle envelope has no extras');

const noExtras = toGoalPayload(
  { ...envelope, extras: undefined },
  { targetCents: 100, targetDate: null },
);
assert.equal(noExtras.extras, null, 'a missing extras reads as none');

assert.ok(isReachedAtOnce(10_000, 10_000), 'a target held exactly is reached');
assert.ok(isReachedAtOnce(10_000, 12_000), 'a target held and more is reached');
assert.ok(
  !isReachedAtOnce(10_000, 9_999),
  'a target above what is held is not',
);
assert.ok(!isReachedAtOnce(0, 0), 'no target is never reached');

const own = {
  newItemId: 'new',
  ownMoveId: 'm1',
  ownChangeId: 'c1',
  versions: [{ itemId: 'new' }, { itemId: 'old' }, { itemId: 'old' }],
  moves: [],
  purchases: [],
  changes: [{ id: 'c1', itemIds: ['old', 'new'] }],
};
assert.ok(
  !hasLaterHistory(own),
  'a conversion with only its own entries has none',
);
assert.ok(
  hasLaterHistory({ ...own, versions: [...own.versions, { itemId: 'new' }] }),
  'a second version is its own history',
);
assert.ok(
  hasLaterHistory({
    ...own,
    changes: [...own.changes, { id: 'c2', itemIds: ['new'] }],
  }),
  'another change entry is its own history',
);
assert.ok(
  hasLaterHistory({
    ...own,
    purchases: [{ lines: [{ envelopeId: 'new', cents: 100, via: 'chosen' }] }],
  }),
  'a purchase against it is its own history',
);
assert.ok(
  hasLaterHistory({
    ...own,
    moves: [
      {
        id: 'm2',
        kind: 'transfer',
        date: day('2026-11-13'),
        refId: 'new',
        reversesMoveId: null,
        createdAt: 0,
        payload: {
          fromId: 'new',
          toId: null,
          cents: 100,
          note: null,
          isOutside: false,
          route: null,
        },
      },
    ],
  }),
  'a later move out of it is its own history',
);
assert.ok(
  !hasLaterHistory({
    ...own,
    moves: [
      {
        id: 'm1',
        kind: 'transfer',
        date: day('2026-11-13'),
        refId: 'old',
        reversesMoveId: null,
        createdAt: 0,
        payload: {
          fromId: 'old',
          toId: 'new',
          cents: 100,
          note: null,
          isOutside: false,
          route: null,
        },
      },
    ],
  }),
  "the conversion's own move is not later history",
);

const due = day('2027-01-31');
const monthly = toBillSchedule('monthly', due);
assert.deepEqual(monthly.monthDays, [31], 'a monthly bill lands on the day');
assert.equal(monthly.kind, 'monthly');
const yearly = toBillSchedule('yearly', due);
assert.equal(
  yearly.kind,
  'everyMonths',
  'a yearly bill repeats every few months',
);
assert.equal(yearly.intervalMonths, 12);
assert.equal(toBillSchedule('once', due).kind, 'once');

const bill = toBillPayload(envelope, {
  amount: { lowCents: 12_000, highCents: 12_000 },
  schedule: monthly,
});
assert.equal(bill.name, 'Pet fund', 'the name carries to the bill');
assert.equal(bill.groupId, 'g1', 'the group carries to the bill');
assert.equal(bill.orderIndex, 4, 'the place carries to the bill');
assert.deepEqual(bill.fundedBy, { kind: 'suggested' });
assert.equal(bill.startingCents, null, 'the money arrives by the move');
assert.equal(bill.paysItself, null);
assert.equal(bill.cardFeeOf, null);
assert.deepEqual(bill.ending, { onDate: null, afterCount: null });
assert.ok(!('maxCents' in bill), 'the limit does not carry to a bill');
assert.ok(!('funding' in bill), 'the funding rule does not carry to a bill');

assert.equal(
  getEnvelopeBillCents({
    ...envelope,
    funding: {
      amount: { kind: 'exact', cents: 9_900 },
      cadence: { kind: 'calendar', period: 'monthly', startsOn: null },
    },
  }),
  9_900,
  'an exact monthly amount is the suggestion',
);
assert.equal(getEnvelopeBillCents(envelope), 50_000, 'else its limit');
assert.equal(
  getEnvelopeBillCents({ ...envelope, maxCents: null }),
  null,
  'else nothing to suggest',
);

const monthlyOf = (kind: 'weekly' | 'twiceMonthly' | 'once', cents: number) =>
  getBillMonthlyCents({
    ...bill,
    amount: { lowCents: cents / 2, highCents: cents },
    timing: { kind: 'date', schedule: { kind, anchor: due, monthDays: [] } },
  });
assert.equal(monthlyOf('twiceMonthly', 10_000), 20_000, 'twice a month is x2');
assert.equal(
  monthlyOf('weekly', 1_200),
  5_200,
  'weekly is x52/12 at the high end',
);
assert.equal(getBillMonthlyCents(bill), 12_000, 'monthly is x1');
assert.equal(
  getBillMonthlyCents({ ...bill, timing: { kind: 'date', schedule: yearly } }),
  1_000,
  'yearly is /12',
);
assert.equal(monthlyOf('once', 10_000), null, 'a bill paid once has none');

const fromBill = toEnvelopePayloadFromBill(bill, { monthlyCents: 12_000 });
assert.deepEqual(fromBill.funding, {
  amount: { kind: 'exact', cents: 12_000 },
  cadence: { kind: 'calendar', period: 'monthly', startsOn: null },
});
assert.equal(fromBill.maxCents, null);
assert.deepEqual(fromBill.spillTo, []);
assert.equal(fromBill.extras, null);
assert.equal(fromBill.groupId, 'g1');
assert.equal(fromBill.startingCents, null);

const event = toHorizonPayload(goal, {
  happensOn: day('2027-03-01'),
  cents: 80_000,
  costId: 'c1',
});
assert.equal(event.costs.length, 1, 'the event has one cost');
assert.equal(event.costs[0].name, 'Pet fund', 'the cost is named for the goal');
assert.deepEqual(event.costs[0].amount, {
  lowCents: 80_000,
  highCents: 80_000,
});
assert.equal(event.costs[0].schedule.kind, 'once');
assert.equal(event.costs[0].schedule.anchor, day('2027-03-01'));
assert.equal(event.state, 'open');
assert.equal(event.goalId, null);
assert.deepEqual(event.links, []);
assert.equal(event.happensUntil, null);
assert.equal(event.orderIndex, 4, 'the place carries to the event');

const goalBack = toGoalPayloadFromHorizon(event, {
  targetCents: 80_000,
  targetDate: null,
});
assert.equal(goalBack.targetCents, 80_000);
assert.equal(goalBack.state, 'active');
assert.equal(goalBack.groupId, null);
assert.equal(goalBack.extras, null);
assert.equal(
  goalBack.funding.cadence.kind,
  'none',
  'nothing goes in until started',
);

const open = {
  state: 'open' as const,
  costs: event.costs,
  links: [],
  goalId: null,
};
const none = { entryCount: 0, costPaidCents: 0 };
assert.equal(
  getEventConvertBlock(open, none),
  null,
  'an untouched open event can',
);
assert.equal(
  getEventConvertBlock({ ...open, state: 'finished' }, none),
  'notOpen',
);
assert.equal(
  getEventConvertBlock(open, { entryCount: 1, costPaidCents: 0 }),
  'paid',
);
assert.equal(
  getEventConvertBlock(open, { entryCount: 0, costPaidCents: 5 }),
  'paid',
);
assert.equal(
  getEventConvertBlock(
    { ...open, costs: [{ ...event.costs[0], becameBillId: 'b1' }] },
    none,
  ),
  'bill',
);
assert.equal(
  getEventConvertBlock(
    { ...open, links: [{ changeId: 'c', itemId: 'i' }] },
    none,
  ),
  'links',
);
assert.equal(getEventConvertBlock({ ...open, goalId: 'g' }, none), 'goal');

const billCost = { ...event.costs[0], becameBillId: 'b1' };
assert.equal(
  findBillEvent('b1', [{ name: 'Paris', state: 'open', costs: [billCost] }]),
  'Paris',
  'a bill made from an open event cost is found',
);
assert.equal(
  findBillEvent('b1', [
    { name: 'Paris', state: 'finished', costs: [billCost] },
  ]),
  null,
);
assert.equal(
  findBillEvent('b2', [{ name: 'Paris', state: 'open', costs: [billCost] }]),
  null,
);

const live = new Set(['e-merchant']);
assert.equal(
  needsNewHome({ target: 'e-merchant' }, live),
  false,
  'a rule into a live envelope has a home',
);
assert.equal(
  needsNewHome({ target: 'e-gone' }, live),
  true,
  'a rule into an envelope that is gone needs a new home',
);
assert.equal(
  needsNewHome({ target: RULE_VARIES }, new Set()),
  false,
  'a rule that asks needs no envelope',
);

console.log('runway convert item: ok');
