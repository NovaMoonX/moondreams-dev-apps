import { useAppSelector } from '@/store';
import {
  getCardMoveTickKey,
  useCardMoveTicks,
} from '@apps/runway/hooks/useCardMoveTicks';
import {
  type CardMoveRow,
  selectCardMoveRows,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import type { DateOnly } from '@apps/runway/types';

/** A card's moves still open: the ones the bank has not paired and this device has not ticked. */
export const getOpenCardMoves = (
  rows: readonly CardMoveRow[],
  isTicked: (key: string) => boolean,
  cardId: string,
  dueOn: DateOnly | null,
) =>
  dueOn === null
    ? []
    : rows.filter(
        (row) =>
          row.cardId === cardId &&
          !isTicked(
            getCardMoveTickKey(
              cardId,
              dueOn,
              row.fromAccountId,
              row.toAccountId,
              row.cents,
            ),
          ),
      );

/** The moves a card's due warning still shows. */
export function useOpenCardMoves(cardId: string, dueOn: DateOnly | null) {
  const rows = useAppSelector(selectCardMoveRows);
  const { isTicked, setTick } = useCardMoveTicks();
  return { open: getOpenCardMoves(rows, isTicked, cardId, dueOn), setTick };
}
