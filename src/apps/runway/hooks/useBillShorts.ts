import { createSelector } from '@reduxjs/toolkit';

import { useAppSelector } from '@/store';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import {
  selectBills,
  selectComingDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { BillFillFacts } from '@apps/runway/utils/billFill';
import { getBillShorts } from '@apps/runway/utils/homeCards';

type ComingDays = ReturnType<typeof selectComingDays>;
type Bills = ReturnType<typeof selectBills>;

const selectShorts = createSelector(
  [
    (facts: BillFillFacts) => facts,
    (_facts: BillFillFacts, comingDays: ComingDays) => comingDays,
    (_facts: BillFillFacts, _comingDays: ComingDays, bills: Bills) => bills,
    (
      _facts: BillFillFacts,
      _comingDays: ComingDays,
      _bills: Bills,
      due: Lookahead['due'] | null,
    ) => due,
    (
      _facts: BillFillFacts,
      _comingDays: ComingDays,
      _bills: Bills,
      _due: Lookahead['due'] | null,
      listedKey: string,
    ) => listedKey,
  ],
  (facts, comingDays, bills, due, listedKey) => {
    const listed = new Set(listedKey.split(' '));
    return getBillShorts(
      facts,
      comingDays,
      // Putting a payment off quiets the ask to pay it, never what it is short.
      (due ?? []).map((entry) => ({
        ...entry,
        isPutOff: !listed.has(`${entry.billId}_${entry.dueOn}`),
      })),
      Object.fromEntries(
        bills.map(({ item, version }) => [item.id, version.payload.name]),
      ),
    );
  },
);

/** The bills short before the next pay or due already, the same ones wherever they are counted or listed. */
export function useBillShorts(
  today: number,
  lookahead: Lookahead | null,
  dueBills: Lookahead['due'],
) {
  const facts = useBillFillFacts(today, lookahead);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  return selectShorts(
    facts,
    comingDays,
    bills,
    lookahead?.due ?? null,
    dueBills.map((bill) => `${bill.billId}_${bill.dueOn}`).join(' '),
  );
}
