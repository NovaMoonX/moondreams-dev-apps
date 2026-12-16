import { useState, type ReactNode } from 'react';

import { ArrowRightLeft, ChevronRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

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
      {leading}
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
  const mask = useMaskedText();
  const today = todayAsUtcDate(useNow(60_000));
  const entries = waiting.map(({ due, cents }) => ({
    id: due.card.id,
    card: due.card,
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
    onOpenedChange({ cardId, view: 'moves' });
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
          leading={
            <ArrowRightLeft
              className='text-muted-foreground h-5 w-5 shrink-0'
              aria-hidden='true'
            />
          }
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
              subtitle={entry.detail}
              ariaLabel={CARD_MOVE_WORDS.openLabel(entry.name)}
              onClick={() => openCard(entry.id)}
            />
          ))}
        </div>
      </DetailSheet>
      <CardSheets cards={cards} open={openedCard} onChange={onOpenedChange} />
    </>
  );
}

export default CardMoveHomeRows;
