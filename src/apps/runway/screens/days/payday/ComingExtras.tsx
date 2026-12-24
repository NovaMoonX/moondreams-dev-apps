import { useState } from 'react';

import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import SectionDivider from '@/components/SectionDivider';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import ItemRow from '@apps/runway/components/ItemRow';
import { NEEDS_LOOK_WORDS, PAYDAY_WORDS } from '@apps/runway/constants';
import { useComingCards } from '@apps/runway/hooks/useComingUp';
import { useDueCards } from '@apps/runway/hooks/useDueCards';
import { omitPastCards } from '@apps/runway/utils/paydaySteps';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { getHomeHorizonShort } from '@apps/runway/utils/lookaheadText';

interface ComingExtrasProps {
  today: number;
  nextPayOn: number | null;
  onOpenEvent: (itemId: string) => void;
}

function ComingExtras({ today, nextPayOn, onOpenEvent }: ComingExtrasProps) {
  const { isHidden } = useValuesHidden();
  const [openCard, setOpenCard] = useState<OpenedCard | null>(null);
  const allCards = useAppSelector(selectAllCards);
  const { listedDueCards } = useDueCards(today);
  const cards = omitPastCards(
    useComingCards(today, nextPayOn),
    listedDueCards,
    today,
  );
  const lookahead = useDeferredLookahead(today, true);
  const shorts = getHomeHorizonShort(lookahead, today).filter(
    ({ dueOn }) => nextPayOn === null || dueOn <= nextPayOn,
  );

  return (
    <>
      {shorts.length > 0 && (
        <div data-before-next-pay className='space-y-2'>
          <SectionDivider label={PAYDAY_WORDS.outside} />
          <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
            {shorts.map((short) => (
              <ItemRow
                key={`${short.itemId}:${short.dueOn}`}
                logoItemId={short.itemId}
                name={short.name}
                detail={
                  isHidden
                    ? NEEDS_LOOK_WORDS.short
                    : `${formatCentsShort(short.shortCents)} short · due ${formatDateOrdinalUTC(short.dueOn)}`
                }
                isDetailWarning={!isHidden}
                isDetailInked
                figure=''
                onOpen={() => onOpenEvent(short.itemId)}
              />
            ))}
          </ul>
        </div>
      )}
      {cards.length > 0 && (
        <div data-before-next-pay className='space-y-2'>
          <SectionDivider label={PAYDAY_WORDS.cards} />
          <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
            {cards.map((due) => (
              <ItemRow
                key={due.cardId}
                name={due.name}
                detail={`Due ${formatDateOrdinalUTC(due.dueOn)}`}
                figure={formatCents(due.cents)}
                onOpen={() => setOpenCard({ cardId: due.cardId, view: 'menu' })}
              />
            ))}
          </ul>
        </div>
      )}
      <CardSheets cards={allCards} open={openCard} onChange={setOpenCard} />
    </>
  );
}

export default ComingExtras;
