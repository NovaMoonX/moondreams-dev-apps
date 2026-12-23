import { useAppSelector } from '@/store';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectBillPayments,
  selectBills,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import { getBillSince, type BillFillFacts } from '@apps/runway/utils/billFill';

export function useBillFillFacts(
  today: number,
  lookahead: BillFillFacts['lookahead'],
): BillFillFacts {
  const billCover = useAppSelector(selectBillCover);
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const balances = useAppSelector(selectBalances);
  const bills = useAppSelector((state) => selectBills(state, today));
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? null,
  );
  const recentFrom = useAppSelector(selectRecentFrom);
  return {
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
}
