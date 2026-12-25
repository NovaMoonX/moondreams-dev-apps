import { isEnvelopeFull } from '@apps/runway/engine/convertItem';
import { getGoalStretches } from '@apps/runway/engine/goalTimeline';
import {
  getIncomeDaysPerMonth,
  monthlyTotal,
  type GroupTotal,
} from '@apps/runway/engine/groups';
import { getMonthlyPaceCents, isSavingFor } from '@apps/runway/engine/pace';
import { fundingAtLevel } from '@apps/runway/engine/parts';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import { isCountedAt } from '@apps/runway/hooks/usePriorityDial';
import {
  toBillMember,
  toPayLines,
  type selectUsualMonthPlan,
} from '@apps/runway/store/selectors/usualMonthSelectors';
import type {
  ResolvedBill,
  ResolvedEnvelope,
  ResolvedGoal,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  FundingRule,
  MoneyRange,
  OpenVersion,
  Priority,
  Stance,
} from '@apps/runway/types';

export type UsualMonthPlan = ReturnType<typeof selectUsualMonthPlan>;

export const getEnvelopeIncomeDays = (
  payLines: Parameters<typeof getIncomeDaysPerMonth>[0],
  today: number,
  funding: FundingRule,
) =>
  getIncomeDaysPerMonth(
    payLines,
    today,
    funding.sourceId ?? null,
    funding.pay ?? null,
  );

const toEnvelopeMember = (
  { item, version: envelope }: ResolvedEnvelope | ResolvedGoal,
  today: number,
  payLines: Parameters<typeof getIncomeDaysPerMonth>[0],
  funding: FundingRule,
) => ({
  name: envelope.payload.name,
  funding,
  startsOn: envelope.effectiveFrom,
  endedAt: item.endedAt,
  incomeDaysPerMonth: getEnvelopeIncomeDays(
    payLines,
    today,
    envelope.payload.funding,
  ),
});

/** The envelopes or goals that count at `dial`, each with only its parts at or above it. */
export const toCountedMembers = (
  envelopes: readonly (ResolvedEnvelope | ResolvedGoal)[],
  dial: Priority,
  today: number,
  payLines: Parameters<typeof getIncomeDaysPerMonth>[0],
) =>
  envelopes.flatMap((envelope) => {
    const funding = fundingAtLevel(envelope.version.payload, dial);
    return funding
      ? [toEnvelopeMember(envelope, today, payLines, funding)]
      : [];
  });

export const isTakingIn = (
  { item, version }: ResolvedEnvelope,
  assignedByItem: Record<string, number>,
  waitingIds: ReadonlySet<string>,
) =>
  !isEnvelopeFull(
    version.payload.maxCents,
    assignedByItem[item.id] ?? 0,
    waitingIds.has(item.id),
  );

/** Some repeating bill that varies plans at its own stance rather than the plan's. */
export const hasOwnStanceRange = (bills: readonly ResolvedBill[]) =>
  bills.some(
    ({ version: { payload } }) =>
      payload.stanceOverride !== null &&
      payload.timing.schedule.kind !== 'once' &&
      payload.amount.lowCents !== payload.amount.highCents,
  );

/** A bill as a total counts it, its range pinned to the one figure its stance plans. */
export const toPlannedBillMember = (bill: ResolvedBill, planStance: Stance) => {
  const member = toBillMember(bill);
  const cents = pick(
    effectiveStance(planStance, bill.version.payload.stanceOverride),
    member.amount,
    'expense',
  );
  return { ...member, amount: { lowCents: cents, highCents: cents } };
};

const isPicked = (onlyIds: ReadonlySet<string> | null, id: string) =>
  onlyIds === null || onlyIds.has(id);

export interface PlanMonthInput {
  usual: UsualMonthPlan;
  stance: Stance;
  notBegun: ReadonlySet<string>;
  assignedByItem: Record<string, number>;
  waitingIds: ReadonlySet<string>;
}

/** What the whole plan's income, bills and envelopes each come to in a usual month. */
export function getPlanTotals(
  { usual, stance, notBegun, assignedByItem, waitingIds }: PlanMonthInput,
  dial: Priority,
  onlyIds: ReadonlySet<string> | null = null,
): Record<'income' | 'bills' | 'plannedBills' | 'envelopes', GroupTotal> & {
  hasOwnStance: boolean;
} {
  const bills = usual.bills.filter(
    ({ item, version }) =>
      isPicked(onlyIds, item.id) &&
      !notBegun.has(item.id) &&
      isCountedAt(version.payload.priority, dial),
  );
  const envelopes = usual.envelopes.filter(
    (envelope) =>
      isPicked(onlyIds, envelope.item.id) &&
      !notBegun.has(envelope.item.id) &&
      isTakingIn(envelope, assignedByItem, waitingIds),
  );
  const payLines = toPayLines(usual.plan);
  const usualMonth = usual.month;
  return {
    income: monthlyTotal(payLines, usualMonth),
    bills: monthlyTotal(bills.map(toBillMember), usualMonth),
    plannedBills: monthlyTotal(
      bills.map((bill) => toPlannedBillMember(bill, stance)),
      usualMonth,
    ),
    hasOwnStance: hasOwnStanceRange(bills),
    envelopes: monthlyTotal(
      [],
      usualMonth,
      toCountedMembers(envelopes, dial, usualMonth, payLines),
    ),
  };
}

/** A goal adds a monthly amount only while it is active and money goes into it. */
export const isFundedGoal = ({ version }: ResolvedGoal) =>
  isSavingFor(version.payload);

export function getGoalsMonthly(
  {
    usual,
    versions,
    notBegun,
    assignedByItem,
    today,
  }: Pick<PlanMonthInput, 'usual' | 'notBegun' | 'assignedByItem'> & {
    versions: readonly OpenVersion[];
    today: number;
  },
  dial: Priority,
  onlyIds: ReadonlySet<string> | null = null,
): MoneyRange {
  const payLines = toPayLines(usual.plan);
  const live = usual.goals.filter(
    (goal) =>
      isPicked(onlyIds, goal.item.id) &&
      !notBegun.has(goal.item.id) &&
      isFundedGoal(goal) &&
      isCountedAt(goal.version.payload.priority, dial),
  );
  const heldOf = ({ item }: ResolvedGoal) =>
    Math.max(0, assignedByItem[item.id] ?? 0);
  const open = live.filter(
    (goal) => heldOf(goal) < goal.version.payload.targetCents,
  );
  const isDated = ({ version }: ResolvedGoal) =>
    version.payload.targetDate !== null && version.payload.targetDate >= today;
  const dated = open.filter(isDated);
  // No date, or one already past: what the goal's rule puts in is the honest monthly figure.
  const undated = open.filter((goal) => !isDated(goal));
  const savingFrom = (item: ResolvedGoal['item']) =>
    getGoalStretches([...versions], item, today).find(({ payload }) =>
      isSavingFor(payload),
    )?.from ?? today;
  const paceCents = dated.reduce(
    (sum, { item, version }) =>
      sum +
      (getMonthlyPaceCents(
        {
          targetCents: version.payload.targetCents,
          targetDate: version.payload.targetDate,
          heldCents: heldOf({ item, version }),
        },
        Math.max(today, savingFrom(item)),
      ) ?? 0),
    0,
  );
  const { total } = monthlyTotal(
    [],
    usual.month,
    toCountedMembers(undated, dial, usual.month, payLines),
  );
  return {
    lowCents: paceCents + total.lowCents,
    highCents: paceCents + total.highCents,
  };
}
