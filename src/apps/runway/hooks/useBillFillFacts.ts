import { useAppSelector } from '@/store';
import { selectBillFillFacts } from '@apps/runway/store/selectors/billFillSelectors';
import type { BillFillFacts } from '@apps/runway/utils/billFill';

export function useBillFillFacts(
  today: number,
  lookahead: BillFillFacts['lookahead'],
): BillFillFacts {
  return useAppSelector((state) =>
    selectBillFillFacts(state, today, lookahead),
  );
}
