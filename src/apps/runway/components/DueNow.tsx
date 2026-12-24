import { useState } from 'react';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { BillSheet } from '@apps/runway/components/BillRow';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import DueBillsCard from '@apps/runway/components/DueBillsCard';
import ItemRow from '@apps/runway/components/ItemRow';
import type { useDueNow } from '@apps/runway/hooks/useDueNow';
import {
  selectAllCards,
  selectBillPayments,
  selectBills,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { describeDueCard } from '@apps/runway/utils/homeCards';

interface DueNowProps {
  due: ReturnType<typeof useDueNow>;
  today: number;
}

function DueNow({ due, today }: DueNowProps) {
  const { isHidden } = useValuesHidden();
  const allCards = useAppSelector(selectAllCards);
  const [openCard, setOpenCard] = useState<OpenedCard | null>(null);
  const bills = useAppSelector((state) => selectBills(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const stance = useAppSelector(selectStance);
  const [opened, setOpened] = useState<{
    billId: string;
    dueOn: number;
  } | null>(null);
  const openBill = bills.find(({ item }) => item.id === opened?.billId) ?? null;

  return (
    <>
      <DueBillsCard
        lookahead={due.otherDue}
        today={today}
        overflow='sheet'
        onOpenBill={(billId, dueOn) => setOpened({ billId, dueOn })}
      />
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
      {due.pastCards.length > 0 && (
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {due.pastCards.map((card) => {
            const { title, line, view } = describeDueCard(card, isHidden);
            return (
              <ItemRow
                key={card.cardId}
                name={title}
                detail={line}
                isDetailWarning
                isDetailInked
                figure=''
                onOpen={() => setOpenCard({ cardId: card.cardId, view })}
              />
            );
          })}
        </ul>
      )}
      <CardSheets cards={allCards} open={openCard} onChange={setOpenCard} />
    </>
  );
}

export default DueNow;
