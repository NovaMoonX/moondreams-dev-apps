import { ArrowRightLeft, ChevronRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useAppSelector } from '@/store';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import { CARD_MOVE_WORDS } from '@apps/runway/constants';
import { getCardName } from '@apps/runway/engine/cardNames';
import type { DueCard } from '@apps/runway/engine/cards';
import { useOpenCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';

function CardMoveHomeRow({
  due,
  onOpen,
}: {
  due: DueCard;
  onOpen: (open: OpenedCard) => void;
}) {
  const cards = useAppSelector(selectAllCards);
  const { open } = useOpenCardMoves(due.card.id, due.dueOn);
  if (open.length === 0) return null;
  const name = getCardName(due.card, cards);
  return (
    <Button
      type='button'
      variant='tertiary'
      className='bg-card border-border hover:bg-muted/60 h-auto min-h-0 w-full min-w-0 justify-start gap-3 rounded-2xl border px-4! py-3! text-left'
      onClick={() => onOpen({ cardId: due.card.id, view: 'menu' })}
      aria-label={CARD_MOVE_WORDS.openLabel(name)}
    >
      <ArrowRightLeft
        className='text-muted-foreground h-5 w-5 shrink-0'
        aria-hidden='true'
      />
      <span className='min-w-0 flex-1'>
        <span className='text-foreground block text-sm leading-5 font-medium'>
          {CARD_MOVE_WORDS.homeRow(name)}
        </span>
        <span className='text-muted-foreground block text-xs leading-4'>
          {CARD_MOVE_WORDS.homeRowSub}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

interface CardMoveHomeRowsProps {
  dueCards: readonly DueCard[];
  openedCard: OpenedCard | null;
  onOpenedChange: (open: OpenedCard | null) => void;
}

/** On Home, one row per card whose money still has to be moved before its due day; it opens the card's sheet, where each move is listed. */
function CardMoveHomeRows({
  dueCards,
  openedCard,
  onOpenedChange,
}: CardMoveHomeRowsProps) {
  const cards = useAppSelector(selectAllCards);
  return (
    <>
      {dueCards.map((due) => (
        <CardMoveHomeRow key={due.card.id} due={due} onOpen={onOpenedChange} />
      ))}
      <CardSheets cards={cards} open={openedCard} onChange={onOpenedChange} />
    </>
  );
}

export default CardMoveHomeRows;
