import { useAppSelector } from '@/store';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import type { BillFillFacts } from '@apps/runway/utils/billFill';

export function useBillFillFacts(
  today: number,
  lookahead: BillFillFacts['lookahead'],
): BillFillFacts {
  const billCover = useAppSelector(selectBillCover);
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const freeToSpendCents = useAppSelector((state) => {
    const balances = selectBalances(state);
    return balances.hasMoney ? balances.freeToSpendCents : null;
  });
  return { today, billCover, lookahead, payments, freeToSpendCents };
}
