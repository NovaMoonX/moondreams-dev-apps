import { useEffect, useRef, useState } from 'react';

import DetailSheet from '@/components/DetailSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { BillSheet } from '@apps/runway/components/BillRow';
import DueBillsCard from '@apps/runway/components/DueBillsCard';
import { AUTO_PAY_WORDS, DUE_WORDS } from '@apps/runway/constants';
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
  const [opened, setOpened] = useState<{
    billId: string;
    dueOn: number;
  } | null>(null);
  const openBill = bills.find(({ item }) => item.id === opened?.billId) ?? null;
  const hadRows = useRef(false);
  const isAnyDue =
    lookahead === null || lookahead.due.length + lookahead.dueCosts.length > 0;

  useEffect(() => {
    if (lookahead === null) return;
    if (count > 0) hadRows.current = true;
    else if (hadRows.current && opened === null) onClose();
  }, [lookahead, count, opened, onClose]);

  return (
    <>
      <DetailSheet
        isOpen={openBill === null}
        onClose={onClose}
        title={isAnyDue ? DUE_WORDS.title : AUTO_PAY_WORDS.checksHeading}
        actions={<ValuesEyeButton />}
      >
        <DueBillsCard
          lookahead={lookahead}
          today={today}
          overflow='sheet'
          onOpenBill={(billId, dueOn) => setOpened({ billId, dueOn })}
        />
      </DetailSheet>
      {openBill && (
        <BillSheet
          key={openBill.item.id}
          billId={openBill.item.id}
          bill={openBill.version.payload}
          payment={
            (payments[openBill.item.id] ?? []).find(
              (entry) => entry.dueOn === opened?.dueOn,
            ) ?? null
          }
          planStance={stance}
          today={today}
          onBack={() => setOpened(null)}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
}

export default BillsDueSheet;
