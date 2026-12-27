import { useAppSelector } from '@/store';
import { CARD_DUE_WARN_DAYS } from '@apps/runway/constants';
import { getDueCards, getMinimumDue } from '@apps/runway/engine/cards';
import {
  getLinkedStatement,
  getListedCards,
} from '@apps/runway/engine/moveTick';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import {
  selectCardNextStep,
  type CardNextStep,
} from '@apps/runway/store/selectors/cardNextStepSelectors';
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
  selectIsLedgerReady,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardName, getMinimumDueOn } from '@apps/runway/utils/cardText';

/** The cards due soon or past due, as the engine reads them and as they are listed to the person. */
export function useDueCards(today: number) {
  const level = useAppSelector(selectLevel);
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const balances = useAppSelector(selectBalances);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const allCards = useAppSelector(selectAllCards);
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const pendingByCard = useAppSelector(selectPendingByCard);
  const dueCards =
    level !== 'plan' && isLedgerReady
      ? getDueCards(
          getListedCards(bankDueCards, balances.reserveByCard),
          balances.reserveByCard,
          moves,
          today,
          CARD_DUE_WARN_DAYS,
          startDate,
          bankDue,
        )
      : [];
  // One string, so the store's answer compares equal until a minimum really changes.
  const minimums = useAppSelector((state) =>
    dueCards
      .map(
        (due) =>
          getMinimumDue(
            getLinkedStatement(state.runway, due.card),
            getMinimumDueOn(due.card, due, today),
          ) ?? '',
      )
      .join(),
  ).split(',');
  const canLink = useCanLinkBank();
  const nextSteps = useAppSelector((state) =>
    dueCards
      .map(
        (due) =>
          selectCardNextStep(state, due.card.id, due.dueOn, canLink) ?? '',
      )
      .join(),
  ).split(',');
  const bankOwed = useAppSelector(selectBankOwedByCard);
  const listedDueCards = dueCards.map((due, index) => ({
    cardId: due.card.id,
    isBankHeld: bankOwed[due.card.id] !== undefined,
    name: getCardName(due.card, allCards),
    dueOn: due.dueOn,
    inDays: due.inDays,
    nextStep: (nextSteps[index] || null) as CardNextStep,
    isPastDue: due.isPastDue,
    minimumCents: minimums[index] === '' ? null : Number(minimums[index]),
    waitingCents: getCardToPayCents(
      due.waitingCents,
      getCardPendingCents(pendingByCard, due.card.id, due.waitingCents),
    ),
  }));
  return { dueCards, listedDueCards };
}
