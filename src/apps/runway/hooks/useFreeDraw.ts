import { useAppSelector } from '@/store';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { selectBills } from '@apps/runway/store/selectors/runwaySelectors';
import { getFreeDrawnShares, getOldestLate } from '@apps/runway/utils/billFill';

export function useFreeDraw(today: number) {
  const facts = useBillFillFacts(today, null);
  const bills = useAppSelector((state) => selectBills(state, today));
  const shares = getFreeDrawnShares(facts).map((share) => ({
    ...share,
    name:
      bills.find(({ item }) => item.id === share.billId)?.version.payload
        .name ?? 'A bill',
    isLate: getOldestLate(share.billId, facts) !== null,
  }));
  return {
    shares,
    total:
      shares.length === 0
        ? null
        : {
            names: shares.map((share) => share.name),
            cents: shares.reduce((sum, share) => sum + share.cents, 0),
          },
  };
}
