import { useAppSelector } from '@/store';
import {
  getCardMoveTickKey,
  useCardMoveTicks,
} from '@apps/runway/hooks/useCardMoveTicks';
import { selectCardMoveRows } from '@apps/runway/store/selectors/cardMoveSelectors';
import type { DateOnly } from '@apps/runway/types';

/** The moves a card's due warning still shows: the ones the bank has not paired and this device has not ticked. */
export function useOpenCardMoves(cardId: string, dueOn: DateOnly | null) {
  const rows = useAppSelector(selectCardMoveRows);
  const { isTicked, setTick } = useCardMoveTicks();
  const open =
    dueOn === null
      ? []
      : rows.filter(
          (row) =>
            row.cardId === cardId &&
            !isTicked(getCardMoveTickKey(
                cardId,
                dueOn,
                row.fromAccountId,
                row.toAccountId,
                row.cents,
              ),),
        );
  return { open, setTick };
}
