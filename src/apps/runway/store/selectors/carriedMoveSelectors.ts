import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getCardName } from '@apps/runway/engine/cardNames';
import { selectBillCover } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { selectHolderClaimedPurchaseIds } from '@apps/runway/store/selectors/holderMoveSelectors';
import {
  selectAccountPairs,
  selectAllCards,
  selectBillPayments,
  selectItemNames,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getOwnAccountMoves } from '@apps/runway/utils/cardMoveRecords';
import {
  getCarriedMoves,
  getTickedNotes,
} from '@apps/runway/utils/carriedMoves';
import { getPairCodes } from '@apps/runway/utils/pairCodes';

const selectIncomeOns = createSelector(
  [
    (state: RootState) => selectListedDays(state, todayAsUtcDate()),
    (state: RootState) => state.runway.days,
    (state: RootState) => state.runway.historyDays,
  ],
  (listed, days, historyDays) => [
    ...new Set([
      ...[...listed.open, ...listed.confirmed].map((day) => day.on),
      ...[...days, ...historyDays].map((day) => day.expectedOn),
    ]),
  ],
);

/** Where the money ticked payday moves carried sits now, from the notes saved with the ticks: never from the live transfers, which are worked out from the account shares this feeds. */
export const selectCarriedMoves = createSelector(
  [
    (state: RootState) => state.runway.days,
    selectIncomeOns,
    selectAllPurchases,
    selectHolderClaimedPurchaseIds,
    (state: RootState) => selectBillPayments(state, todayAsUtcDate()),
    selectBillCover,
    (state: RootState) => state.runway.items,
    selectItemNames,
    selectAllCards,
    (state: RootState) => state.runway.accounts,
    () => todayAsUtcDate(),
  ],
  (
    days,
    incomeOns,
    purchases,
    claimedIds,
    billPayments,
    billCover,
    items,
    itemNames,
    cards,
    accounts,
    today,
  ) => {
    const liveIds = new Set(
      items.filter((item) => item.archivedAt === null).map((item) => item.id),
    );
    return getCarriedMoves({
      notes: getTickedNotes(days, incomeOns),
      moves: getOwnAccountMoves(purchases).filter(
        (move) => !move.purchaseIds.some((id) => claimedIds.has(id)),
      ),
      tickRefById: Object.fromEntries(
        purchases.map((purchase) => [purchase.id, purchase.tickedDayKey]),
      ),
      billPayments,
      coveredByBill: billCover.coveredByBill,
      live: [
        ...itemNames.filter((item) => liveIds.has(item.id)),
        ...cards
          .filter((card) => card.archivedAt === null)
          .map((card) => ({ id: card.id, name: getCardName(card, cards) })),
      ],
      cardIds: new Set(cards.map((card) => card.id)),
      accounts: accounts.filter((account) => account.archivedAt === null),
      today,
      toDay: todayAsUtcDate,
    });
  },
);

/** The memo code each move between two accounts at one bank went by, by its money-out purchase; a move with none, or that two could be, is left out. */
export const selectPairCodes = createSelector(
  [
    selectAccountPairs,
    (state: RootState) => state.runway.days,
    (state: RootState) => state.runway.historyDays,
    selectIncomeOns,
    (state: RootState) => state.runway.moves,
    (state: RootState) => state.runway.accounts,
  ],
  (pairs, days, historyDays, incomeOns, moves, accounts) => {
    const loaded = new Set(days.map((day) => day.id));
    const sides = pairs.flatMap(({ out, into }) => [out, into]);
    return getPairCodes({
      transfers: getOwnAccountMoves(sides),
      tickRefById: Object.fromEntries(
        sides.map((purchase) => [purchase.id, purchase.tickedDayKey]),
      ),
      notes: getTickedNotes(
        [...days, ...historyDays.filter((day) => !loaded.has(day.id))],
        incomeOns,
      ),
      moves,
      accounts,
    });
  },
);
