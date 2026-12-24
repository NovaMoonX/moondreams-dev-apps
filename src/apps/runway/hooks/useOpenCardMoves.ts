import { useAppSelector } from '@/store';
import { CARD_DUE_WARN_DAYS } from '@apps/runway/constants';
import { getDueCards } from '@apps/runway/engine/cards';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import {
  type CardMoveRow,
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/waitingMoveSelectors';
import type { DateOnly } from '@apps/runway/types';
import {
  getMovedSoFar,
  getOpenCardMoves,
  isMoveDone,
  getWaitingCardMoves,
} from '@apps/runway/utils/cardMoveRecords';

/** A card's moves for a due day: what is still open, what was recorded, and whether the person said that is enough for now. */
export function useOpenCardMoves(cardId: string, dueOn: DateOnly | null) {
  const rows = useAppSelector(selectCardMoveRows);
  const saved = useAppSelector(selectCardMovesSaved);
  const landed = useAppSelector(selectLandedMoveIds);
  return {
    landed,
    open: getOpenCardMoves(rows, cardId, dueOn),
    moved: dueOn === null ? [] : getMovedSoFar(saved.records, cardId, dueOn),
    isDone: dueOn !== null && isMoveDone(saved.done, cardId, dueOn),
  };
}

/** The cards Home asks to move money for today. */
export function useWaitingCardIds(
  rows: readonly CardMoveRow[],
  today: DateOnly,
): ReadonlySet<string> {
  const balances = useAppSelector(selectBalances);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const saved = useAppSelector(selectCardMovesSaved);
  const dueCards = getDueCards(
    getListedCards(bankDueCards, balances.reserveByCard),
    balances.reserveByCard,
    moves,
    today,
    CARD_DUE_WARN_DAYS,
    startDate,
    bankDue,
  );
  return new Set(
    getWaitingCardMoves(rows, saved, dueCards).map(({ due }) => due.card.id),
  );
}
