import { useAppSelector } from '@/store';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import {
  selectBills,
  selectComingDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getBillShorts } from '@apps/runway/utils/homeCards';

/** The bills short before the next pay or due already, the same ones wherever they are counted or listed. */
export function useBillShorts(
  today: number,
  lookahead: Lookahead | null,
  dueBills: Lookahead['due'],
) {
  const facts = useBillFillFacts(today, lookahead);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  return getBillShorts(
    facts,
    comingDays,
    dueBills,
    Object.fromEntries(
      bills.map(({ item, version }) => [item.id, version.payload.name]),
    ),
  );
}
