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
import {
  CARD_DUE_WARN_DAYS,
  NEEDS_LOOK_WORDS,
  PAYDAY_WORDS,
} from '@apps/runway/constants';
import { getDueCards } from '@apps/runway/engine/cards';
import { DAY_MS } from '@apps/runway/engine/dates';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { getCardName } from '@apps/runway/utils/cardText';
import { getHomeHorizonShort } from '@apps/runway/utils/lookaheadText';

interface ComingExtrasProps {
  today: number;
  nextPayOn: number | null;
  onOpenEvent: (itemId: string) => void;
}

/** What else falls due before the next pay: card payments, and events whose money runs short. */
function ComingExtras({ today, nextPayOn, onOpenEvent }: ComingExtrasProps) {
  const { isHidden } = useValuesHidden();
  const [openCard, setOpenCard] = useState<OpenedCard | null>(null);
  const isTrack = useAppSelector((state) => selectLevel(state) !== 'plan');
  const balances = useAppSelector(selectBalances);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const allCards = useAppSelector(selectAllCards);
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const lookahead = useDeferredLookahead(today, true);
  const cards = isTrack
    ? getDueCards(
        getListedCards(bankDueCards, balances.reserveByCard),
        balances.reserveByCard,
        moves,
        today,
        nextPayOn === null
          ? CARD_DUE_WARN_DAYS
          : Math.max(0, Math.round((nextPayOn - today) / DAY_MS)),
        startDate,
        bankDue,
      )
    : [];
  const shorts = getHomeHorizonShort(lookahead, today).filter(
    ({ dueOn }) => nextPayOn === null || dueOn <= nextPayOn,
  );

  return (
    <>
      {shorts.length > 0 && (
        <div className='space-y-2'>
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
                figure=''
                onOpen={() => onOpenEvent(short.itemId)}
              />
            ))}
          </ul>
        </div>
      )}
      {cards.length > 0 && (
        <div className='space-y-2'>
          <SectionDivider label={PAYDAY_WORDS.cards} />
          <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
            {cards.map((due) => (
              <ItemRow
                key={due.card.id}
                name={getCardName(due.card, allCards)}
                detail={`Due ${formatDateOrdinalUTC(due.dueOn)}`}
                figure={formatCents(due.waitingCents)}
                onOpen={() =>
                  setOpenCard({ cardId: due.card.id, view: 'menu' })
                }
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
