import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { CARD_DUE_WARN_DAYS } from '@apps/runway/constants';
import {
  getBankDueByCard,
  getBankDueDay,
  getLinkedStatement,
  type DueCard,
} from '@apps/runway/engine/cards';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
export { getBankDueByCard, getLinkedStatement };

/** Every card with the bank's due day in place of the typed one while it is linked and the bank names one; never written back, so unlinking brings the typed day back. For reading due dates only: a form that saves a card reads it from `selectAllCards`. */
export const selectCardsWithBankDue = createSelector(
  [
    selectAllCards,
    (state: RootState) => state.runway.cardStatements,
    (state: RootState) => state.runway.links,
  ],
  (cards, cardStatements, links) =>
    cards.map((card) => {
      const day = getBankDueDay(
        getLinkedStatement({ cardStatements, links }, card),
      );
      return day === null ? card : { ...card, dueDay: day };
    }),
);

/** At Link, each card read from its bank and what warns about it today. */
export const selectBankDueByCard = createSelector(
  [
    selectBankOwedByCard,
    (state: RootState) => state.runway.cards,
    (state: RootState) => state.runway.cardStatements,
    (state: RootState) => state.runway.links,
    (state: RootState) => state.runway.startedPayments,
    (state: RootState) => state.runway.purchases,
    (state: RootState) => state.runway.plan?.startDate ?? 0,
    () => todayAsUtcDate(),
  ],
  (
    owed,
    cards,
    cardStatements,
    links,
    started,
    purchases,
    startDate,
    today,
  ): Record<string, DueCard | null> =>
    getBankDueByCard({
      owed,
      cards,
      runway: { cardStatements, links },
      started,
      purchases,
      startDate,
      today,
      days: CARD_DUE_WARN_DAYS,
      waitedOn: today,
    }),
);
