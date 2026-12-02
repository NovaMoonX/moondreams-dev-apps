import { useAppSelector } from '@/store';
import { getGoalStretches } from '@apps/runway/engine/goalTimeline';
import { getMonthlyPaceCents, isSavingFor } from '@apps/runway/engine/pace';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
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
  type ResolvedBill,
  type ResolvedEnvelope,
  type ResolvedGoal,
} from '@apps/runway/store/selectors/runwaySelectors';
import { fundingAtLevel } from '@apps/runway/engine/parts';
import { isCountedAt } from '@apps/runway/hooks/usePriorityDial';
import type { FundingRule, MoneyRange, Priority } from '@apps/runway/types';
import {
  getBillStartsOn,
  getGroupMemberNames,
} from '@apps/runway/utils/billText';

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

const useResolvedPayLines = (today: number) =>
  toPayLines(useAppSelector((state) => selectResolvedPlan(state, today)));

/** Income days a usual month holds for the pay an envelope's rule draws on, counted as its group total counts them. */
export function useIncomeDaysPerMonth(today: number) {
  const payLines = useResolvedPayLines(today);
  return (funding: FundingRule) =>
    getEnvelopeIncomeDays(payLines, today, funding);
}

/** The bills, envelopes and goals not begun by today, whose rows sit under "Starting later", so no total counts them. */
const useNotBegunIds = (today: number): ReadonlySet<string> => {
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const versions = useAppSelector((state) => state.runway.versions);
  const anchorsByBill = versions.reduce<Map<string, (number | null)[]>>(
    (byId, version) =>
      version.kind === 'bill'
        ? byId.set(version.itemId, [
            ...(byId.get(version.itemId) ?? []),
            version.payload.timing.schedule.anchor,
          ])
        : byId,
    new Map(),
  );
  return new Set([
    ...bills
      .filter(
        ({ item, version }) =>
          getBillStartsOn(
            version.effectiveFrom,
            version.payload.timing.schedule,
            anchorsByBill.get(item.id) ?? [],
            today,
          ) > today,
      )
      .map(({ item }) => item.id),
    ...[...envelopes, ...goals]
      .filter(({ version }) => version.effectiveFrom > today)
      .map(({ item }) => item.id),
  ]);
};

const isPicked = (onlyIds: ReadonlySet<string> | null, id: string) =>
  onlyIds === null || onlyIds.has(id);

/** What the whole plan's income, bills and envelopes each come to in a usual month, counting only the bills and envelopes at or above `dial` (and only those in `onlyIds` when given). */
export function usePlanTotals(
  today: number,
  dial: Priority = 'want',
  onlyIds: ReadonlySet<string> | null = null,
): Record<'income' | 'bills' | 'envelopes', GroupTotal> {
  const usual = useAppSelector((state) => selectUsualMonthPlan(state, today));
  const notBegun = useNotBegunIds(today);
  const bills = usual.bills.filter(
    ({ item, version }) =>
      isPicked(onlyIds, item.id) &&
      !notBegun.has(item.id) &&
      isCountedAt(version.payload.priority, dial),
  );
  const envelopes = usual.envelopes.filter(
    ({ item }) => isPicked(onlyIds, item.id) && !notBegun.has(item.id),
  );
  const payLines = toPayLines(usual.plan);
  const usualMonth = usual.month;
  return {
    income: monthlyTotal(payLines, usualMonth),
    bills: monthlyTotal(bills.map(toBillMember), usualMonth),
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
    const countedBills = memberBills
      .filter(
        ({ item: bill, version }) =>
          !notBegun.has(bill.id) && isCountedAt(version.payload.priority, dial),
      )
      .map(toBillMember);
    const isBegun = ({ item: member }: { item: { id: string } }) =>
      !notBegun.has(member.id);
    const countedEnvelopes = toCountedMembers(
      memberEnvelopes.filter(isBegun),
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
