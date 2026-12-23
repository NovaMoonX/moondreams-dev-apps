import { shallowEqual } from 'react-redux';

import { useAppSelector } from '@/store';
import { CARD_DUE_WARN_DAYS } from '@apps/runway/constants';
import { getDueCards } from '@apps/runway/engine/cards';
import { DAY_MS } from '@apps/runway/engine/dates';
import type { ListedDay } from '@apps/runway/engine/depositDays';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { selectSelfPayingBills } from '@apps/runway/store/selectors/autoPaySelectors';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  getCardPendingCents,
  getCardToPayCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAllCards,
  selectBillPayments,
  selectComingDays,
  selectCostPayments,
  selectEffectiveSplit,
  selectHorizonItems,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { getCardName } from '@apps/runway/utils/cardText';
import {
  getComingUp,
  getNextPayOn,
  PAYDAY_DONE_STEP,
  type ComingUpItem,
} from '@apps/runway/utils/paydaySteps';

export function usePaydayContext(today: number) {
  const items = useAppSelector((state) => state.runway.items);
  const billPayments = useAppSelector((state) =>
    selectBillPayments(state, today),
  );
  const selfPaying = useAppSelector((state) =>
    selectSelfPayingBills(state, today),
  );
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const costPayments = useAppSelector((state) =>
    selectCostPayments(state, today),
  );
  const billCover = useAppSelector(selectBillCover);
  const lookahead = useDeferredLookahead(today, true);
  const freeToSpendCents = useAppSelector((state) => {
    const balances = selectBalances(state);
    return balances.hasMoney ? balances.freeToSpendCents : null;
  });
  return {
    freeToSpendCents,
    today,
    billIds: new Set(
      items.filter((item) => item.kind === 'bill').map((item) => item.id),
    ),
    billPayments,
    selfPaying,
    horizons,
    costPayments,
    billCover,
    lookahead,
  };
}

export function useComingCards(today: number, nextPayOn: number | null) {
  const isTrack = useAppSelector((state) => selectLevel(state) !== 'plan');
  const balances = useAppSelector(selectBalances);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const allCards = useAppSelector(selectAllCards);
  const moves = useAppSelector((state) => state.runway.moves);
  const pending = useAppSelector(selectPendingByCard);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  if (!isTrack) return [];
  return getDueCards(
    getListedCards(bankDueCards, balances.reserveByCard),
    balances.reserveByCard,
    moves,
    today,
    nextPayOn === null
      ? CARD_DUE_WARN_DAYS
      : Math.max(0, Math.round((nextPayOn - today) / DAY_MS)),
    startDate,
    bankDue,
  ).map((due) => ({
    cardId: due.card.id,
    name: getCardName(due.card, allCards),
    dueOn: due.dueOn,
    cents: getCardToPayCents(
      due.waitingCents,
      getCardPendingCents(pending, due.card.id, due.waitingCents),
    ),
  }));
}

export function useComingUp(
  today: number,
  confirmed: readonly ListedDay[],
  openOn: readonly ListedDay[],
): ComingUpItem[] {
  const progress = useAppSelector(
    (state) => state.runway.plan?.paydaySteps ?? null,
  );
  const coming = useAppSelector((state) => selectComingDays(state, today));
  const context = usePaydayContext(today);
  const walked = confirmed.filter((day) =>
    progress?.some(
      (entry) => entry.dayKey === day.dayKey && entry.step >= PAYDAY_DONE_STEP,
    ),
  );
  const splits = useAppSelector(
    (state) => walked.map((day) => selectEffectiveSplit(state, day.dayKey)),
    shallowEqual,
  );
  const allDays = [...openOn, ...confirmed, ...coming];
  const walks = walked
    .map((day, index) => ({
      day: {
        dayKey: day.dayKey,
        on: day.on,
        lines: splits[index]?.lines ?? [],
        doneLineIds: [],
      },
      nextPayOn: getNextPayOn(day.on, allDays),
    }))
    .filter(({ nextPayOn }) => nextPayOn === null || nextPayOn >= today);
  const nextPayOns = walks.flatMap(({ nextPayOn }) =>
    nextPayOn === null ? [] : [nextPayOn],
  );
  const cards = useComingCards(
    today,
    nextPayOns.length === 0 ? null : Math.max(...nextPayOns),
  );
  return [
    ...getComingUp(walks, progress, context),
    // A past-due card has left the walk's list; its own due card takes over.
    ...(walks.length === 0
      ? []
      : cards.filter((card) => card.dueOn >= today)
    ).map(({ cardId, name, dueOn, cents }): ComingUpItem => ({
      kind: 'card',
      itemId: cardId,
      costId: null,
      name,
      dueOn,
      cents,
      shortCents: 0,
      isSelfPaying: false,
    })),
  ];
}
