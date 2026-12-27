import { useAppSelector } from '@/store';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  getEnvelopeIncomeDays,
  getGoalsMonthly,
  getPlanTotals,
  hasOwnStanceRange,
  isFundedGoal,
  isTakingIn,
  toCountedMembers,
  toPlannedBillMember,
} from '@apps/runway/store/selectors/planMonthSelectors';
import {
  selectNotBegunIds,
  selectUsualMonthPlan,
  toBillMember,
  toPayLines,
} from '@apps/runway/store/selectors/usualMonthSelectors';
import { monthlyTotal, type GroupTotal } from '@apps/runway/engine/groups';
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
import { isCountedAt } from '@apps/runway/hooks/usePriorityDial';
import type { FundingRule, MoneyRange, Priority } from '@apps/runway/types';
import { getGroupMemberNames } from '@apps/runway/utils/billText';

/** An envelope at its limit, or waiting to fall below its start-again level, takes nothing in, so no monthly total counts it. */
const useIsTakingIn = () => {
  const { assignedByItem } = useAppSelector(selectBalances);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  return (envelope: ResolvedEnvelope) =>
    isTakingIn(envelope, assignedByItem, waitingIds);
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
  const { assignedByItem } = useAppSelector(selectBalances);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  return getPlanTotals(
    { usual, stance, notBegun, assignedByItem, waitingIds },
    dial,
    onlyIds,
  );
}

/** What the goals counted at `dial` (only those in `onlyIds` when given) take in a usual month: a goal with a date at the pace that finishes it on time, one without at what its rule puts in. */
export function useGoalsMonthly(
  today: number,
  dial: Priority,
  onlyIds: ReadonlySet<string> | null = null,
): MoneyRange {
  const usual = useAppSelector((state) => selectUsualMonthPlan(state, today));
  const versions = useAppSelector((state) => state.runway.versions);
  const { assignedByItem } = useAppSelector(selectBalances);
  const notBegun = useNotBegunIds(today);
  return getGoalsMonthly(
    { usual, versions, notBegun, assignedByItem, today },
    dial,
    onlyIds,
  );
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
