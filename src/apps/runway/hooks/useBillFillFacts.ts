import { createSelector } from '@reduxjs/toolkit';

import { useAppSelector, type RootState } from '@/store';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectBillPayments,
  selectBills,
  selectIsLedgerReady,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import { getBillSince, type BillFillFacts } from '@apps/runway/utils/billFill';

const UNREAD = {
  billCover: null,
  payments: {},
  freeToSpendCents: null,
  heldByBill: {},
  sinceByBill: {},
};

/** One object per store state and look-ahead, so every row and card shares one working out of the standings. */
const selectBillFillFacts = createSelector(
  [
    selectIsLedgerReady,
    selectBillCover,
    (state: RootState, today: number) => selectBillPayments(state, today),
    selectBalances,
    (state: RootState, today: number) => selectBills(state, today),
    (state: RootState) => state.runway.plan?.startDate ?? null,
    selectRecentFrom,
    (_state: RootState, today: number) => today,
    (
      _state: RootState,
      _today: number,
      lookahead: BillFillFacts['lookahead'],
    ) => lookahead,
  ],
  (
    isReady,
    billCover,
    payments,
    balances,
    bills,
    startDate,
    recentFrom,
    today,
    lookahead,
  ): BillFillFacts => {
    if (!isReady) return { isReady, today, lookahead, ...UNREAD };
    return {
      isReady,
      today,
      billCover,
      lookahead,
      payments,
      freeToSpendCents: balances.hasMoney ? balances.freeToSpendCents : null,
      heldByBill: balances.assignedByItem,
      sinceByBill: Object.fromEntries(
        bills.map(({ item }) => [
          item.id,
          getBillSince(item.createdAt, startDate, recentFrom),
        ]),
      ),
    };
  },
);

export function useBillFillFacts(
  today: number,
  lookahead: BillFillFacts['lookahead'],
): BillFillFacts {
  return useAppSelector((state) =>
    selectBillFillFacts(state, today, lookahead),
  );
}
