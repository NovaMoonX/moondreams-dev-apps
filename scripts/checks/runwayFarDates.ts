// Goals dated past the income days the plan lays out: run with `npm run check:runway-far-dates`.
import assert from 'node:assert/strict';

import {
  buildComingDays,
  extendComingDays,
} from '../../src/apps/runway/engine/comingDays.ts';
import { addUtcMonths } from '../../src/apps/runway/engine/dates.ts';
import { getLastGoalDate } from '../../src/apps/runway/engine/goalTimeline.ts';
import { shouldNudgeHorizon } from '../../src/apps/runway/engine/horizonGoal.ts';
import {
  getAmountToReach,
  getMonthlyPaceCents,
  getPace,
} from '../../src/apps/runway/engine/pace.ts';
import type {
  FundingRule,
  OpenVersion,
  PlanItemDoc,
} from '../../src/apps/runway/types.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const today = utc(2026, 12, 23);
const items = [
  {
    id: 'pay',
    kind: 'payLine',
    parentId: null,
    createdAt: 0,
    endedAt: null,
    archivedAt: null,
  },
] as unknown as PlanItemDoc[];
const versions = [
  {
    id: 'v1',
    kind: 'payLine',
    itemId: 'pay',
    effectiveFrom: utc(2026, 1, 1),
    effectiveUntil: null,
    createdAt: 0,
    payload: {
      name: 'Pay',
      amount: { lowCents: 200_000, highCents: 200_000 },
      schedule: {
        kind: 'everyOtherWeek',
        anchor: utc(2026, 12, 25),
        monthDays: [],
      },
      ending: { onDate: null, afterCount: null },
      pairings: [],
      stanceOverride: null,
    },
  },
] as unknown as OpenVersion[];

const listed = buildComingDays(items, versions, today);
const paceDays = <D extends { amount: { lowCents: number } }>(
  days: readonly D[],
) => days.map((day) => ({ ...day, moneyCents: day.amount.lowCents }));

const fundings: FundingRule[] = [
  {
    amount: { kind: 'exact', cents: 5_000 },
    cadence: { kind: 'everyIncomeDay' },
  },
  {
    amount: { kind: 'percent', bps: 500, of: 'dayMoney' },
    cadence: { kind: 'everyNthIncomeDay', n: 2, anchorDayKey: 'pay_20261225' },
  },
  {
    amount: { kind: 'exact', cents: 12_000 },
    cadence: { kind: 'calendar', period: 'monthly', startsOn: null },
  },
  { amount: { kind: 'exact', cents: 0 }, cadence: { kind: 'none' } },
] as FundingRule[];

const goalFor = (targetDate: number | null, funding: FundingRule) => ({
  targetCents: 1_000_000,
  targetDate,
  heldCents: 100_000,
  funding,
});

// Within the lookahead (and with no date) the days are the very list given, so no figure can move.
[null, today + 86_400_000, addUtcMonths(today, 6), addUtcMonths(today, 12)]
  .flatMap((date) => fundings.map((funding) => goalFor(date, funding)))
  .forEach((goal) => {
    const days = extendComingDays(listed, items, versions, today, [
      goal.targetDate,
    ]);
    assert.equal(days, listed);
    assert.equal(
      JSON.stringify(getPace(goal, paceDays(days))),
      JSON.stringify(getPace(goal, paceDays(listed))),
    );
  });

// The default range is the lookahead, spelled out or not.
assert.deepEqual(
  buildComingDays(items, versions, today, today, addUtcMonths(today, 12)),
  listed,
);

[
  ['13 months', addUtcMonths(today, 13)],
  ['3 years', addUtcMonths(today, 36)],
  ['10 years', addUtcMonths(today, 120)],
  ['30 years', getLastGoalDate(today)],
].forEach(([label, date]) => {
  const target = date as number;
  const days = extendComingDays(listed, items, versions, today, [target]);
  assert.deepEqual(days.slice(0, listed.length), listed, `${label}: prefix`);
  assert.deepEqual(
    days.map((day) => day.dayKey),
    buildComingDays(items, versions, today, today, target).map(
      (day) => day.dayKey,
    ),
    `${label}: every pay once, in order`,
  );
  // Every other week from Dec 25, counted by hand.
  const pays = Math.floor((target - utc(2026, 12, 25)) / (14 * 86_400_000)) + 1;
  const goal = goalFor(target, fundings[0]);
  const pace = getPace(goal, paceDays(days));
  assert.equal(pace.dayCount, pays, `${label}: pays counted`);
  assert.equal(pace.neededPerDayCents, Math.ceil(900_000 / pays));
  const needed = pace.neededPerDayCents!;
  const enough = getPace(
    goalFor(target, {
      ...fundings[0],
      amount: { kind: 'exact', cents: needed },
    }),
    paceDays(days),
  );
  assert.notEqual(
    enough.state,
    'behind',
    `${label}: the asked amount is enough`,
  );
  assert.ok(enough.reachedOn && enough.reachedOn.on <= target);
  const short = getPace(
    goalFor(target, {
      ...fundings[0],
      amount: { kind: 'exact', cents: Math.floor(needed / 2) },
    }),
    paceDays(days),
  );
  assert.equal(short.state, 'behind', `${label}: half the amount is behind`);
  assert.ok(getMonthlyPaceCents(goal, today)! > 0);
  assert.equal(
    shouldNudgeHorizon({
      targetDate: target,
      setOn: today - 3_650 * 86_400_000,
      today,
      isLinked: false,
      dismissedDate: undefined,
    }),
    false,
    `${label}: nothing past the lookahead is offered to the Horizon`,
  );
  console.log(label, 'pays', pays, 'needed per pay', needed);
});

// $350 of $600 saved, every other pay: two of the four pays through the date are funded.
const fortnights = [3, 17, 31, 45].map((offset) => ({
  dayKey: `pay_${offset}`,
  on: today + offset * 86_400_000,
}));
const everyOther: FundingRule = {
  amount: { kind: 'exact', cents: 15_000 },
  cadence: { kind: 'everyNth', n: 2, anchorDayKey: 'pay_3' },
};
const cushion = {
  targetCents: 60_000,
  targetDate: today + 40 * 86_400_000,
  heldCents: 35_000,
  funding: everyOther,
};
assert.equal(
  getAmountToReach(cushion, everyOther, fortnights),
  null,
  'the set amount already gets there by the date, counting what is saved',
);
assert.equal(
  getAmountToReach(
    cushion,
    { ...everyOther, amount: { kind: 'exact', cents: 10_000 } },
    fortnights,
  ),
  12_500,
  'half of what is left on each of the two funded days, not on every pay',
);
assert.equal(getAmountToReach(cushion, null, fortnights), 12_500);
assert.equal(
  getAmountToReach(
    { ...cushion, targetDate: today + 86_400_000 },
    null,
    fortnights,
  ),
  null,
  'no amount gets there before the first funded day',
);

console.log('runway far dates: ok');
