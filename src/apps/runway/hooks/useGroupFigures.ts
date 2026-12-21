import { useAppSelector } from '@/store';
import { getGoalStretches } from '@apps/runway/engine/goalTimeline';
import { getMonthlyPaceCents, isSavingFor } from '@apps/runway/engine/pace';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectNotBegunIds,
  selectUsualMonthPlan,
  toBillMember,
  toPayLines,
} from '@apps/runway/store/selectors/usualMonthSelectors';
import {
  getIncomeDaysPerMonth,
  monthlyTotal,
  type GroupTotal,
} from '@apps/runway/engine/groups';
import {
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectGroups,
  selectResolvedPlan,
  selectStance,
  type ResolvedBill,
  type ResolvedEnvelope,
  type ResolvedGoal,
  selectRefillWaitingIds,
} from '@apps/runway/store/selectors/runwaySelectors';
import { isEnvelopeFull } from '@apps/runway/engine/convertItem';
import { fundingAtLevel } from '@apps/runway/engine/parts';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import { isCountedAt } from '@apps/runway/hooks/usePriorityDial';
import type {
  FundingRule,
  MoneyRange,
  Priority,
  Stance,
} from '@apps/runway/types';
import { getGroupMemberNames } from '@apps/runway/utils/billText';

const getEnvelopeIncomeDays = (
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
const toCountedMembers = (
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

/** An envelope at its limit, or waiting to fall below its start-again level, takes nothing in, so no monthly total counts it. */
const useIsTakingIn = () => {
  const { assignedByItem } = useAppSelector(selectBalances);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  return ({ item, version }: ResolvedEnvelope) =>
    !isEnvelopeFull(
      version.payload.maxCents,
      assignedByItem[item.id] ?? 0,
      waitingIds.has(item.id),
    );
};

const useResolvedPayLines = (today: number) =>
  toPayLines(useAppSelector((state) => selectResolvedPlan(state, today)));

/** Income days a usual month holds for the pay an envelope's rule draws on, counted as its group total counts them. */
export function useIncomeDaysPerMonth(today: number) {
  const payLines = useResolvedPayLines(today);
  return (funding: FundingRule) =>
    getEnvelopeIncomeDays(payLines, today, funding);
}

/** The bills, envelopes and goals not begun by today, whose rows sit under "Starting later", so no total counts them. */
export const useNotBegunIds = (today: number) =>
  useAppSelector((state) => selectNotBegunIds(state, today));

/** Some repeating bill that varies plans at its own stance rather than the plan's. */
const hasOwnStanceRange = (bills: readonly ResolvedBill[]) =>
  bills.some(
    ({ version: { payload } }) =>
      payload.stanceOverride !== null &&
      payload.timing.schedule.kind !== 'once' &&
      payload.amount.lowCents !== payload.amount.highCents,
  );

/** A bill as a total counts it, its range pinned to the one figure its stance plans. */
const toPlannedBillMember = (bill: ResolvedBill, planStance: Stance) => {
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

/** What the whole plan's income, bills and envelopes each come to in a usual month, counting only the bills and envelopes at or above `dial` (and only those in `onlyIds` when given). */
export function usePlanTotals(
  today: number,
  dial: Priority = 'want',
  onlyIds: ReadonlySet<string> | null = null,
): Record<'income' | 'bills' | 'plannedBills' | 'envelopes', GroupTotal> & {
  hasOwnStance: boolean;
} {
  const usual = useAppSelector((state) => selectUsualMonthPlan(state, today));
  const stance = useAppSelector(selectStance);
  const notBegun = useNotBegunIds(today);
  const isTakingIn = useIsTakingIn();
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
      isTakingIn(envelope),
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
const isFundedGoal = ({ version }: ResolvedGoal) =>
  isSavingFor(version.payload);

/** What the goals counted at `dial` (only those in `onlyIds` when given) take in a usual month: a goal with a date at the pace that finishes it on time, one without at what its rule puts in. */
export function useGoalsMonthly(
  today: number,
  dial: Priority,
  onlyIds: ReadonlySet<string> | null = null,
): MoneyRange {
  const usual = useAppSelector((state) => selectUsualMonthPlan(state, today));
  const versions = useAppSelector((state) => state.runway.versions);
  const assignedByItem = useAppSelector(selectBalances).assignedByItem;
  const payLines = toPayLines(usual.plan);
  const notBegun = useNotBegunIds(today);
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
    getGoalStretches(versions, item, today).find(({ payload }) =>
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

export interface GroupFigures {
  id: string;
  name: string;
  /** What its bills, envelopes and active goals come to in a usual month: the one figure a heading and the group's sheet both show. */
  total: GroupTotal;
  /** The same figure for each kind alone: the Bills, Envelopes and Goals headings each show their own. */
  billsTotal: GroupTotal;
  envelopesTotal: GroupTotal;
  goalsTotal: GroupTotal;
  /** `total` and `billsTotal` with each bill at the end its stance plans: the single figure a list heading shows, while the sheet keeps the range. */
  plannedTotal: GroupTotal;
  plannedBillsTotal: GroupTotal;
  /** A counted bill that varies plans at its own stance, which the help names. */
  hasOwnStance: boolean;
  bills: ResolvedBill[];
  envelopes: ResolvedEnvelope[];
  goals: ResolvedGoal[];
  /** The names its monthly figure stands for. */
  names: string[];
}

/** Every live group with the bills, envelopes and goals that are for it and their monthly totals (counting only those at or above `dial`), combined and for each kind alone; one with an archived group sits in none. */
export function useGroupFigures(
  today: number,
  dial: Priority = 'want',
): GroupFigures[] {
  const groups = useAppSelector((state) => selectGroups(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const payLines = useResolvedPayLines(today);
  const notBegun = useNotBegunIds(today);
  const stance = useAppSelector(selectStance);
  const isTakingIn = useIsTakingIn();
  return groups.map(({ item, version }) => {
    const memberBills = bills.filter(
      ({ version: bill }) => bill.payload.groupId === item.id,
    );
    const memberEnvelopes = envelopes.filter(
      ({ version: envelope }) => envelope.payload.groupId === item.id,
    );
    const memberGoals = goals.filter(
      ({ version: goal }) => goal.payload.groupId === item.id,
    );
    const fundedGoals = memberGoals.filter(isFundedGoal);
    const billMembers = memberBills.map(toBillMember);
    const envelopeMembers = toCountedMembers(
      memberEnvelopes,
      'want',
      today,
      payLines,
    );
    const goalMembers = toCountedMembers(fundedGoals, 'want', today, payLines);
    const countedResolved = memberBills.filter(
      ({ item: bill, version }) =>
        !notBegun.has(bill.id) && isCountedAt(version.payload.priority, dial),
    );
    const countedBills = countedResolved.map(toBillMember);
    const plannedBills = countedResolved.map((bill) =>
      toPlannedBillMember(bill, stance),
    );
    const isBegun = ({ item: member }: { item: { id: string } }) =>
      !notBegun.has(member.id);
    const countedEnvelopes = toCountedMembers(
      memberEnvelopes.filter(
        (envelope) => isBegun(envelope) && isTakingIn(envelope),
      ),
      dial,
      today,
      payLines,
    );
    const countedGoals = toCountedMembers(
      fundedGoals.filter(isBegun),
      dial,
      today,
      payLines,
    );
    return {
      id: item.id,
      name: version.payload.name,
      total: monthlyTotal(countedBills, today, [
        ...countedEnvelopes,
        ...countedGoals,
      ]),
      billsTotal: monthlyTotal(countedBills, today),
      envelopesTotal: monthlyTotal([], today, countedEnvelopes),
      goalsTotal: monthlyTotal([], today, countedGoals),
      plannedTotal: monthlyTotal(plannedBills, today, [
        ...countedEnvelopes,
        ...countedGoals,
      ]),
      plannedBillsTotal: monthlyTotal(plannedBills, today),
      hasOwnStance: hasOwnStanceRange(countedResolved),
      bills: memberBills,
      envelopes: memberEnvelopes,
      goals: memberGoals,
      names: getGroupMemberNames(
        billMembers,
        [...envelopeMembers, ...goalMembers],
        today,
      ),
    };
  });
}
