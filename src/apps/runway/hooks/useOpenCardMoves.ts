import { useAppSelector } from '@/store';
import type { DueCard } from '@apps/runway/engine/cards';
import {
  type CardMoveRow,
  selectCardMoveRows,
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import type { CardMovesSealed, DateOnly } from '@apps/runway/types';
import {
  getMovedSoFar,
  getOpenMoveCents,
  isMoveDone,
} from '@apps/runway/utils/cardMoveRecords';

/** A card's moves still open for a due day: what each still needs after the amounts recorded, a move with nothing left dropped. */
export const getOpenCardMoves = (
  rows: readonly CardMoveRow[],
  saved: CardMovesSealed,
  landed: ReadonlySet<string>,
  cardId: string,
  dueOn: DateOnly | null,
): CardMoveRow[] =>
  dueOn === null
    ? []
    : rows
        .filter((row) => row.cardId === cardId)
        .map((row) => ({
          ...row,
          cents: getOpenMoveCents(
            row.cents,
            saved.records,
            { ...row, dueOn },
            landed,
          ),
        }))
        .filter((row) => row.cents > 0);

/** The cards Home asks about: something still open and the due day not marked "That's all for now". */
export const getWaitingCardMoves = (
  rows: readonly CardMoveRow[],
  saved: CardMovesSealed,
  landed: ReadonlySet<string>,
  dueCards: readonly DueCard[],
) =>
  dueCards.flatMap((due) => {
    const open = getOpenCardMoves(rows, saved, landed, due.card.id, due.dueOn);
    return open.length === 0 || isMoveDone(saved.done, due.card.id, due.dueOn)
      ? []
      : [
          {
            due,
            count: open.length,
            cents: open.reduce((sum, row) => sum + row.cents, 0),
          },
        ];
  });

/** A card's moves for a due day: what is still open, what was recorded, and whether the person said that is enough for now. */
export function useOpenCardMoves(cardId: string, dueOn: DateOnly | null) {
  const rows = useAppSelector(selectCardMoveRows);
  const saved = useAppSelector(selectCardMovesSaved);
  const landed = useAppSelector(selectLandedMoveIds);
  return {
    landed,
    open: getOpenCardMoves(rows, saved, landed, cardId, dueOn),
    moved: dueOn === null ? [] : getMovedSoFar(saved.records, cardId, dueOn),
    isDone: dueOn !== null && isMoveDone(saved.done, cardId, dueOn),
  };
}
