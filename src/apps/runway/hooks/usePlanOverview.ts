import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import {
  CARD_WORDS,
  PLAN_OVERVIEW_WORDS as WORDS,
  PRIORITY_DIAL_WORDS,
} from '@apps/runway/constants';
import {
  useGoalsMonthly,
  useNotBegunIds,
  usePlanTotals,
} from '@apps/runway/hooks/useGroupFigures';
import { useGoalsSaved } from '@apps/runway/hooks/useGoalsSaved';
import {
  isCountedAt,
  isHorizonCountedAt,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import { selectCardsToPayCents } from '@apps/runway/store/selectors/cardPendingSelectors';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectBillsDueBeforePay,
  selectHorizonMonthCents,
  selectHorizonShortCents,
} from '@apps/runway/store/selectors/overviewSelectors';
import {
  selectBills,
  selectEnvelopes,
  selectAllHorizonItems,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { MoneyRange, Priority } from '@apps/runway/types';

export type OverviewMode = 'monthly' | 'total';

/** A tile's line: plain words and the amounts that stay masked while amounts are hidden. */
export type FigureSegment = string | { private: string };

const money = (cents: number): FigureSegment => ({
  private: formatCentsShort(cents),
});
const range = ({ lowCents, highCents }: MoneyRange): FigureSegment => ({
  private:
    lowCents === highCents
      ? formatCentsShort(highCents)
      : `${formatCentsShort(lowCents)} to ${formatCentsShort(highCents)}`,
});

const monthlyFigure = (total: MoneyRange, rest: string): FigureSegment[] =>
  total.highCents === 0 ? [WORDS.nothingYet] : [range(total), ` ${rest}`];

/** What everything counted at `dial` comes to in a usual month: the one figure behind the overview's priority tile and each lane of By priority. */
export function usePriorityMonthly(today: number, dial: Priority): MoneyRange {
  const totals = usePlanTotals(today, dial);
  const goalsMonthly = useGoalsMonthly(today, dial);
  const horizonMonthCents = useAppSelector((state) =>
    selectHorizonMonthCents(state, today, dial),
  );
  const sum = (end: keyof MoneyRange) =>
    totals.plannedBills.total[end] +
    totals.envelopes.total[end] +
    goalsMonthly[end] +
    horizonMonthCents;
  return { lowCents: sum('lowCents'), highCents: sum('highCents') };
}

/** The headline each Plan view's tile shows in either mode, every figure from the selectors that view's own screen reads. */
export function usePlanOverview(today: number, mode: OverviewMode) {
  const { dial } = usePriorityDial();
  const { isHidden } = useValuesHidden();
  const totals = usePlanTotals(today, dial);
  const balances = useAppSelector(selectBalances);
  const cardsToPayCents = useAppSelector(selectCardsToPayCents);
  const bills = useAppSelector((state) => selectBills(state, today));
  const notBegun = useNotBegunIds(today);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const horizonItems = useAppSelector((state) =>
    selectAllHorizonItems(state, today),
  );
  const dueBeforePay = useAppSelector((state) =>
    selectBillsDueBeforePay(state, today, dial),
  );
  const horizonShort = useAppSelector((state) =>
    selectHorizonShortCents(state, today, dial),
  );
  const goalsMonthly = useGoalsMonthly(today, dial);
  const priorityTotal = usePriorityMonthly(today, dial);
  const saved = useGoalsSaved(today);
  // The line above the tiles already names the priority, so a tile only says "a month".
  const monthRest = WORDS.monthly;
  const isMonthly = mode === 'monthly';

  const inEnvelopesCents = envelopes
    .filter(({ version }) => isCountedAt(version.payload.priority, dial))
    .reduce(
      (sum, { item }) =>
        sum + Math.max(0, balances.assignedByItem[item.id] ?? 0),
      0,
    );

  // A finished or called-off event can still hold money, so it counts toward what is set aside.
  const countedHorizon = horizonItems.filter(({ version }) =>
    isHorizonCountedAt(version.payload, dial),
  );
  const setAsideCents = countedHorizon.reduce(
    (sum, { item }) => sum + Math.max(0, balances.assignedByItem[item.id] ?? 0),
    0,
  );

  const getBills = (): FigureSegment[] => {
    const monthly = monthlyFigure(totals.plannedBills.total, monthRest);
    if (
      isMonthly ||
      dueBeforePay === null ||
      bills.every(({ item }) => notBegun.has(item.id))
    )
      return monthly;
    const payDay = formatDateOrdinalUTC(dueBeforePay.payOn);
    return dueBeforePay.cents === 0
      ? [WORDS.nothingBeforePay]
      : [money(dueBeforePay.cents), ` ${WORDS.dueBeforePay(payDay)}`];
  };
  const getEnvelopes = (): FigureSegment[] =>
    isMonthly || envelopes.length === 0
      ? monthlyFigure(totals.envelopes.total, monthRest)
      : [money(inEnvelopesCents)];
  const getGoals = (): FigureSegment[] =>
    isMonthly || saved.targetCents === 0
      ? monthlyFigure(goalsMonthly, monthRest)
      : [
          money(saved.savedCents),
          WORDS.savedOf,
          money(saved.targetCents),
          ` ${PRIORITY_DIAL_WORDS.savedRest.want}`,
        ];
  const getHorizon = (): FigureSegment[] => {
    if (
      setAsideCents === 0 &&
      !countedHorizon.some(({ version }) => version.payload.state === 'open')
    )
      return [WORDS.nothingYet];
    const cents = isMonthly ? horizonShort : setAsideCents;
    // A direction word beside a masked amount would still say whether anything is short.
    if (isHidden || !isMonthly) return [money(cents)];
    return cents > 0
      ? [money(cents), ` ${WORDS.shortInTotal}`]
      : [WORDS.nothingShort];
  };
  const getCards = (): FigureSegment[] =>
    cardsToPayCents > 0
      ? [money(cardsToPayCents), ` ${CARD_WORDS.waiting.toLowerCase()}`]
      : [CARD_WORDS.nothingToPay];

  return {
    figures: {
      priority: monthlyFigure(priorityTotal, WORDS.monthly),
      income: monthlyFigure(totals.income.total, WORDS.monthly),
      bills: getBills(),
      envelopes: getEnvelopes(),
      goals: getGoals(),
      horizon: getHorizon(),
      cards: getCards(),
    },
    /** The sum the dial's total stands for a month, at every dial position; null while the tiles show totals. */
    priority: !isMonthly
      ? null
      : {
          counted: PRIORITY_DIAL_WORDS.counted[dial],
          total: range(priorityTotal),
        },
  };
}
