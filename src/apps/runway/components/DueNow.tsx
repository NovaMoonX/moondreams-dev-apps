import { useState } from 'react';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import DueBillsCard from '@apps/runway/components/DueBillsCard';
import ItemRow from '@apps/runway/components/ItemRow';
import type { useDueNow } from '@apps/runway/hooks/useDueNow';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { describeDueCard } from '@apps/runway/utils/homeCards';

interface DueNowProps {
  due: ReturnType<typeof useDueNow>;
  today: number;
  onOpenBill: (billId: string) => void;
}

function DueNow({ due, today, onOpenBill }: DueNowProps) {
  const { isHidden } = useValuesHidden();
  const allCards = useAppSelector(selectAllCards);
  const [openCard, setOpenCard] = useState<OpenedCard | null>(null);

  return (
    <>
      <DueBillsCard
        lookahead={due.otherDue}
        today={today}
        overflow='sheet'
        onOpenBill={onOpenBill}
      />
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
