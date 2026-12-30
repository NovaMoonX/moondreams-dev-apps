import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getAccountShares } from '@apps/runway/engine/accountShares';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { resolveAllHorizonItems } from '@apps/runway/engine/figures';
import {
  selectLedgerBalances,
  selectCashPosition,
  selectStartedOut,
} from '@apps/runway/store/selectors/balanceSelectors';
import {
  selectAllPurchases,
  selectTwinnedEmailIds,
} from '@apps/runway/store/selectors/emailSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectBillCover } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectCarriedMoves } from '@apps/runway/store/selectors/carriedMoveSelectors';
import { selectHolderClaimedPurchaseIds } from '@apps/runway/store/selectors/holderMoveSelectors';
import { selectMainAccountId } from '@apps/runway/store/selectors/runwaySelectors';

/** Where each counted account's balance goes at Link: its held items, the card money waiting in it and its own share of Free to Spend, plus the moves each card still needs. */
export const selectAccountShares = createSelector(
  [
    selectCashPosition,
    selectLedgerBalances,
    selectBillCover,
    (state: RootState) => state.runway.accounts,
    selectMainAccountId,
    (state: RootState) => state.runway.items,
    (state: RootState) => state.runway.versions,
    (state: RootState) => state.runway.cards,
    selectAllPurchases,
    selectTwinnedEmailIds,
    selectHolderClaimedPurchaseIds,
    selectBankOwedByCard,
    selectStartedOut,
    selectCarriedMoves,
    () => todayAsUtcDate(),
  ],
  (
    position,
    balances,
    billCover,
    accounts,
    mainAccountId,
    items,
    versions,
    cards,
    purchases,
    twinnedEmailIds,
    claimedPurchaseIds,
    bankOwed,
    startedOut,
    carriedMoves,
    today,
  ) =>
    getAccountShares({
      accounts,
      cashAccounts: position.accounts,
      mainAccountId,
      assignedByItem: Object.fromEntries(
        Object.keys({
          ...balances.assignedByItem,
          ...billCover.coveredByBill,
        }).map((id) => [
          id,
          (balances.assignedByItem[id] ?? 0) +
            (billCover.coveredByBill[id] ?? 0),
        ]),
      ),
      reserveByCard: balances.reserveByCard,
      items: items.flatMap((item) =>
        item.kind === 'goal' ||
        item.kind === 'bill' ||
        item.kind === 'envelope' ||
        item.kind === 'horizon'
          ? [
              {
                id: item.id,
                kind: item.kind,
                isReleased:
                  item.heldReleasedOn !== null && item.heldReleasedOn <= today,
              },
            ]
          : [],
      ),
      horizonGoalIds: Object.fromEntries(
        resolveAllHorizonItems(items, versions, today).flatMap(
          ({ item, version }) =>
            version.payload.goalId === null
              ? []
              : [[item.id, version.payload.goalId]],
        ),
      ),
      cards,
      purchases,
      twinnedEmailIds,
      claimedPurchaseIds,
      ...carriedMoves,
      startedOut,
      startedPayments: Object.entries(bankOwed).flatMap(([cardId, owed]) =>
        [
          ...owed.landedNotLeft,
          ...owed.waiting
            .filter((entry) => !entry.hasLeft && !entry.hasOtherLanded)
            .map((entry) => entry.payment),
        ].map((payment) => ({
          cardId,
          cents: payment.amountCents,
          on: payment.startedOn,
        })),
      ),
      leftPurchaseIds: new Set(
        Object.values(bankOwed).flatMap((owed) => owed.leftPurchaseIds),
      ),
      today,
    }),
);
