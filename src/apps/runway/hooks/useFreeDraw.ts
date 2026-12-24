import { useAppSelector } from '@/store';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { selectSelfPayingBills } from '@apps/runway/store/selectors/autoPaySelectors';
import { selectBills } from '@apps/runway/store/selectors/runwaySelectors';
import {
  getAskedDrawnShares,
  getOldestLate,
} from '@apps/runway/utils/billFill';

export function useFreeDraw(today: number) {
  const facts = useBillFillFacts(today, null);
  const bills = useAppSelector((state) => selectBills(state, today));
  const selfPaying = useAppSelector((state) =>
    selectSelfPayingBills(state, today),
  );
  const shares = getAskedDrawnShares(facts, selfPaying).map((share) => ({
    ...share,
    name:
      bills.find(({ item }) => item.id === share.billId)?.version.payload
        .name ?? 'A bill',
    isLate: getOldestLate(share.billId, facts) !== null,
  }));
  return {
    shares,
    total: [false, true].flatMap((isSelfPaid) => {
      const group = shares.filter((share) => share.isSelfPaid === isSelfPaid);
      return group.length === 0
        ? []
        : [
            {
              names: group.map((share) => share.name),
              cents: group.reduce((sum, share) => sum + share.cents, 0),
              isSelfPaid,
            },
          ];
    }),
  };
}
