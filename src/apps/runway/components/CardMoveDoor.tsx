import { ArrowRightLeft } from 'lucide-react';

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

/** One row on a card's sheet, only while money still has to move before the due day; the moves themselves are behind it. */
function CardMoveDoor({ cardId, dueOn, onOpen }: CardMoveDoorProps) {
  const { open } = useOpenCardMoves(cardId, dueOn);
  const mask = useMaskedText();
  if (open.length === 0) return null;
  const cents = open.reduce((sum, row) => sum + row.cents, 0);
  const accounts = new Set(open.map((row) => row.fromAccountId)).size;
  return (
    <ActionRow
      icon={<ArrowRightLeft />}
      label={CARD_MOVE_WORDS.doorTitle}
      subtitle={mask(CARD_MOVE_WORDS.doorSub(formatCents(cents), accounts))}
      hasChevron
      onClick={onOpen}
    />
  );
}

export default CardMoveDoor;
