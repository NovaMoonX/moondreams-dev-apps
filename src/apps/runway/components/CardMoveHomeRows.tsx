import { useState } from 'react';

import { ArrowRightLeft, ChevronRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DetailSheet from '@/components/DetailSheet';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import { CARD_MOVE_WORDS, joinNames } from '@apps/runway/constants';
import { getCardName } from '@apps/runway/engine/cardNames';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { DueCard } from '@apps/runway/engine/cards';
import { useCardMoveTicks } from '@apps/runway/hooks/useCardMoveTicks';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getOpenCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import { selectCardMoveRows } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { describeCardDue } from '@apps/runway/utils/cardText';

function MoveRow({
  title,
  subtitle,
  ariaLabel,
  onClick,
}: {
  title: string;
  subtitle: string;
  ariaLabel: string;
  onClick: () => void;
}) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className='bg-card border-border hover:bg-muted/60 h-auto min-h-11 w-full min-w-0 items-center justify-start gap-3 rounded-2xl border px-3! py-1.5 text-left font-normal whitespace-normal'
      onClick={onClick}
      aria-label={ariaLabel}
    >
      <ArrowRightLeft
        className='text-muted-foreground h-5 w-5 shrink-0'
        aria-hidden='true'
      />
      <span className='min-w-0 flex-1'>
        <span className='text-foreground block text-sm font-medium'>
          {title}
        </span>
        <span className='text-muted-foreground block text-[13px]'>
          {subtitle}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

function joinFewNames(names: readonly string[]) {
  if (names.length <= 2) return joinNames(names);
  return CARD_MOVE_WORDS.namesAndMore(names.slice(0, 2), names.length - 2);
}

interface CardMoveHomeRowsProps {
  dueCards: readonly DueCard[];
  openedCard: OpenedCard | null;
  onOpenedChange: (open: OpenedCard | null) => void;
}

function CardMoveHomeRows({
  dueCards,
  openedCard,
  onOpenedChange,
}: CardMoveHomeRowsProps) {
  const cards = useAppSelector(selectAllCards);
  const rows = useAppSelector(selectCardMoveRows);
  const { isTicked } = useCardMoveTicks();
  const [isListOpen, setIsListOpen] = useState(false);
  const mask = useMaskedText();
  const today = todayAsUtcDate(useNow(60_000));
  const waiting = dueCards
    .map((due) => ({
      due,
      cents: getOpenCardMoves(rows, isTicked, due.card.id, due.dueOn).reduce(
        (sum, row) => sum + row.cents,
        0,
      ),
      count: getOpenCardMoves(rows, isTicked, due.card.id, due.dueOn).length,
    }))
    .filter(({ count }) => count > 0)
    .map(({ due, cents }) => ({
      id: due.card.id,
      name: getCardName(due.card, cards),
      detail: [
        mask(formatCents(cents)),
        describeCardDue(due.card, today, due, true),
      ]
        .filter(Boolean)
        .join(' · '),
    }));
  const openCard = (cardId: string) => {
    setIsListOpen(false);
    onOpenedChange({ cardId, view: 'menu' });
  };
  const single = waiting.length === 1 ? waiting[0] : null;
  return (
    <>
      {single && (
        <MoveRow
          title={CARD_MOVE_WORDS.homeRow(single.name)}
          subtitle={CARD_MOVE_WORDS.homeRowSub}
          ariaLabel={CARD_MOVE_WORDS.openLabel(single.name)}
          onClick={() => openCard(single.id)}
        />
      )}
      {waiting.length > 1 && (
        <MoveRow
          title={CARD_MOVE_WORDS.homeRowMany(waiting.length)}
          subtitle={joinFewNames(waiting.map((card) => card.name))}
          ariaLabel={CARD_MOVE_WORDS.homeRowMany(waiting.length)}
          onClick={() => setIsListOpen(true)}
        />
      )}
      <DetailSheet
        isOpen={isListOpen && waiting.length > 1}
        onClose={() => setIsListOpen(false)}
        title={CARD_MOVE_WORDS.listTitle}
      >
        <div className='flex flex-col gap-2'>
          {waiting.map((card) => (
            <MoveRow
              key={card.id}
              title={card.name}
              subtitle={card.detail}
              ariaLabel={CARD_MOVE_WORDS.openLabel(card.name)}
              onClick={() => openCard(card.id)}
            />
          ))}
        </div>
      </DetailSheet>
      <CardSheets cards={cards} open={openedCard} onChange={onOpenedChange} />
    </>
  );
}

export default CardMoveHomeRows;
