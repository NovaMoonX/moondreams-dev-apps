import { ArrowLeftRight } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import { formatCents } from '@/utils/moneyUtils';
import { CARD_MOVE_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useOpenCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import type { DateOnly } from '@apps/runway/types';

interface CardMoveDoorProps {
  cardId: string;
  dueOn: DateOnly;
  onOpen: () => void;
}

/** One row on a card's sheet, while money still has to move before the due day or a recorded move can be taken back, with the accent dot while something is left and the person hasn't said that's all for now; the moves themselves are behind it. */
function CardMoveDoor({ cardId, dueOn, onOpen }: CardMoveDoorProps) {
  const { open, moved, isDone } = useOpenCardMoves(cardId, dueOn);
  const mask = useMaskedText();
  if (open.length === 0 && moved.length === 0) return null;
  const cents = open.reduce((sum, row) => sum + row.cents, 0);
  const accounts = new Set(open.map((row) => row.fromAccountId)).size;
  const movedCents = moved.reduce((sum, record) => sum + record.cents, 0);
  const subtitle =
    open.length > 0
      ? CARD_MOVE_WORDS.doorSub(formatCents(cents), accounts)
      : CARD_MOVE_WORDS.doorAllMoved(formatCents(movedCents));
  return (
    <ActionRow
      icon={<ArrowLeftRight />}
      label={CARD_MOVE_WORDS.doorLabel}
      subtitle={mask(subtitle)}
      endNote={
        !isDone &&
        open.length > 0 && (
          <span className='bg-primary inline-block size-2 rounded-full'>
            <span className='sr-only'>{CARD_MOVE_WORDS.doorNote}</span>
          </span>
        )
      }
      hasChevron
      onClick={onOpen}
    />
  );
}

export default CardMoveDoor;
