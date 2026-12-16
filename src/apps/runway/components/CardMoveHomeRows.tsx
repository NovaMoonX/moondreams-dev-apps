import { useState, type ReactNode } from 'react';

import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import DetailSheet from '@/components/DetailSheet';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import { CARD_MOVE_WORDS, joinNames } from '@apps/runway/constants';
import { getCardName } from '@apps/runway/engine/cardNames';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import type { getWaitingCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { describeCardDue } from '@apps/runway/utils/cardText';

function MoveRow({
  leading,
  title,
  subtitle,
  ariaLabel,
  onClick,
}: {
  leading: ReactNode;
  title: string;
  subtitle: ReactNode;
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
      {leading}
      <span className='min-w-0 flex-1'>
        <span className='text-foreground block text-sm font-medium'>
          {title}
        </span>
        <span className='text-muted-foreground block text-[13px]'>
          <span className='line-clamp-2'>{subtitle}</span>
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

/** Up to three names, fewer when they would run past two short lines on a phone. */
function joinFewNames(names: readonly string[]) {
  if (names.length <= 3 && joinNames(names).length <= 40) {
    return joinNames(names);
  }
  const shown =
    [3, 2].find(
      (count) =>
        count < names.length && names.slice(0, count).join(', ').length <= 32,
    ) ?? 1;
  return CARD_MOVE_WORDS.namesAndMore(
    names.slice(0, shown),
    names.length - shown,
  );
}

function OverlappedLogos({
  cards,
}: {
  cards: readonly { id: string; issuer: string; linkId: string | null }[];
}) {
  return (
    <span className='relative size-10 shrink-0' aria-hidden='true'>
      {cards.slice(0, 2).map((card, index) => (
        <span
          key={card.id}
          className={join(
            'ring-card absolute scale-[0.62] rounded-xl',
            index === 0
              ? 'top-0 left-0 origin-top-left'
              : 'right-0 bottom-0 origin-bottom-right ring-4',
          )}
        >
          <BankBadge name={card.issuer} linkId={card.linkId} />
        </span>
      ))}
    </span>
  );
}

interface CardMoveHomeRowsProps {
  /** The cards with something still to move and not marked "That's all for now". */
  waiting: ReturnType<typeof getWaitingCardMoves>;
  openedCard: OpenedCard | null;
  onOpenedChange: (open: OpenedCard | null) => void;
}

/** Home's ask to move money for a card: one row for one card, a list led by each card's bank logo for several; a tap lands on that card's moves. */
function CardMoveHomeRows({
  waiting,
  openedCard,
  onOpenedChange,
}: CardMoveHomeRowsProps) {
  const cards = useAppSelector(selectAllCards);
  const [isListOpen, setIsListOpen] = useState(false);
  const [returnsToList, setReturnsToList] = useState(false);
  const mask = useMaskedText();
  const today = todayAsUtcDate(useNow(60_000));
  const entries = waiting.map(({ due, cents }) => ({
    id: due.card.id,
    card: due.card,
    name: getCardName(due.card, cards),
    isOverdue: due.isPastDue,
    amount: mask(formatCents(cents)),
    due: describeCardDue(due.card, today, due, true),
  }));
  const openCard = (cardId: string) => {
    setIsListOpen(false);
    setReturnsToList(isListOpen);
    onOpenedChange({ cardId, view: 'moves' });
  };
  // A card opened from the list hands back to it when its sheet closes.
  const changeOpened = (next: OpenedCard | null) => {
    if (next === null && returnsToList) {
      setReturnsToList(false);
      setIsListOpen(true);
    }
    onOpenedChange(next);
  };
  const single = entries.length === 1 ? entries[0] : null;
  return (
    <>
      {single && (
        <MoveRow
          leading={
            <BankBadge name={single.card.issuer} linkId={single.card.linkId} />
          }
          title={CARD_MOVE_WORDS.homeRow(single.name)}
          subtitle={CARD_MOVE_WORDS.homeRowSub}
          ariaLabel={CARD_MOVE_WORDS.openLabel(single.name)}
          onClick={() => openCard(single.id)}
        />
      )}
      {entries.length > 1 && (
        <MoveRow
          leading={<OverlappedLogos cards={entries.map((card) => card.card)} />}
          title={CARD_MOVE_WORDS.homeRowMany(entries.length)}
          subtitle={joinFewNames(entries.map((card) => card.name))}
          ariaLabel={CARD_MOVE_WORDS.homeRowMany(entries.length)}
          onClick={() => setIsListOpen(true)}
        />
      )}
      <DetailSheet
        isOpen={isListOpen && entries.length > 1}
        onClose={() => setIsListOpen(false)}
        title={CARD_MOVE_WORDS.listTitle}
      >
        <div className='flex flex-col gap-2'>
          {entries.map((entry) => (
            <MoveRow
              key={entry.id}
              leading={
                <BankBadge
                  name={entry.card.issuer}
                  linkId={entry.card.linkId}
                />
              }
              title={entry.name}
              subtitle={
                <>
                  {entry.amount}
                  {entry.due !== null && ' · '}
                  {entry.isOverdue ? (
                    <span className='inline-flex items-center gap-1 align-bottom text-(--runway-warning-ink)'>
                      <TriangleAlert
                        className='size-3.5 shrink-0'
                        aria-hidden='true'
                      />
                      {entry.due}
                    </span>
                  ) : (
                    entry.due
                  )}
                </>
              }
              ariaLabel={CARD_MOVE_WORDS.openLabel(entry.name)}
              onClick={() => openCard(entry.id)}
            />
          ))}
        </div>
      </DetailSheet>
      <CardSheets cards={cards} open={openedCard} onChange={changeOpened} />
    </>
  );
}

export default CardMoveHomeRows;
