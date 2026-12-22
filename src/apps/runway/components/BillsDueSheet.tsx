import { useEffect, useRef, useState } from 'react';

import DetailSheet from '@/components/DetailSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { BillSheet } from '@apps/runway/components/BillRow';
import DueBillsCard from '@apps/runway/components/DueBillsCard';
import { DUE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useDueCount } from '@apps/runway/hooks/useDueCount';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import {
  selectBillPayments,
  selectBills,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';

/** Home's due bills with their Mark paid, closing itself once nothing is left to act on. */
function BillsDueSheet({ onClose }: { onClose: () => void }) {
  const today = todayAsUtcDate(useNow(60_000));
  const lookahead = useDeferredLookahead(today, true);
  const count = useDueCount(lookahead, today);
  const bills = useAppSelector((state) => selectBills(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const stance = useAppSelector(selectStance);
  const [openBillId, setOpenBillId] = useState<string | null>(null);
  const openBill = bills.find(({ item }) => item.id === openBillId) ?? null;
  const hadRows = useRef(false);

  useEffect(() => {
    if (lookahead === null) return;
    if (count > 0) hadRows.current = true;
    else if (hadRows.current && openBillId === null) onClose();
  }, [lookahead, count, openBillId, onClose]);

  return (
    <>
      <DetailSheet
        isOpen={openBill === null}
        onClose={onClose}
        title={DUE_WORDS.title}
        actions={<ValuesEyeButton />}
      >
        <DueBillsCard
          lookahead={lookahead}
          today={today}
          overflow='sheet'
          onOpenBill={setOpenBillId}
        />
      </DetailSheet>
      {openBill && (
        <BillSheet
          key={openBill.item.id}
          billId={openBill.item.id}
          bill={openBill.version.payload}
          payment={
            (payments[openBill.item.id] ?? []).find(
              (entry) => entry.dueOn >= today,
            ) ?? null
          }
          planStance={stance}
          today={today}
          onBack={() => setOpenBillId(null)}
          onClose={() => setOpenBillId(null)}
        />
      )}
    </>
  );
}

export default BillsDueSheet;
