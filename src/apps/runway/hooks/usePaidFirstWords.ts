import { useAppSelector } from '@/store';
import { PAID_FIRST_WORDS } from '@apps/runway/constants';
import { selectBills } from '@apps/runway/store/selectors/runwaySelectors';
import {
  getPaidFirstIds,
  type BillFillFacts,
} from '@apps/runway/utils/billFill';

/** The words for a payment left short by one paid first: "once Rent is paid". Null for any other shortfall. */
export function usePaidFirstWords(facts: BillFillFacts) {
  const bills = useAppSelector((state) => selectBills(state, facts.today));
  return (billId: string, dueOn: number): string | null => {
    const ids = getPaidFirstIds(billId, dueOn, facts);
    if (ids.length === 0) return null;
    if (ids.length > 1) return PAID_FIRST_WORDS.several;
    if (ids[0] === billId) return PAID_FIRST_WORDS.own;
    const first = bills.find(({ item }) => item.id === ids[0]);
    return first
      ? PAID_FIRST_WORDS.one(first.version.payload.name)
      : PAID_FIRST_WORDS.several;
  };
}
