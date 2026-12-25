import type { RootState } from '@/store';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectCardMovesSaved } from '@apps/runway/store/selectors/cardMoveSelectors';
import {
  getCardPendingCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/waitingMoveSelectors';
import type { DateOnly } from '@apps/runway/types';
import { isNotShared } from '@apps/runway/utils/bankSharing';
import {
  getOpenCardMoves,
  isMoveDone,
} from '@apps/runway/utils/cardMoveRecords';
import { getAllOnItsWayCents } from '@apps/runway/utils/cardOnWay';

export type CardNextStep = 'reconnect' | 'share' | 'move' | 'pay' | null;

/** The one thing a card asks for next: its sheet's primary button, and where Home's card about it leads. */
export function selectCardNextStep(
  state: RootState,
  cardId: string,
  dueOn: DateOnly | null,
  canLink: boolean,
): CardNextStep {
  const linkId =
    state.runway.cards.find((card) => card.id === cardId)?.linkId ?? null;
  const link =
    linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === linkId) ?? null);
  if (canLink && link?.status === 'needsAttention') return 'reconnect';
  const sharing = state.runway.bankSharing[cardId] ?? null;
  if (isNotShared(sharing, linkId, link)) return 'share';
  const saved = selectCardMovesSaved(state);
  const open = getOpenCardMoves(selectCardMoveRows(state), cardId, dueOn);
  const isMovingFirst =
    open.length > 0 && dueOn !== null && !isMoveDone(saved.done, cardId, dueOn);
  if (isMovingFirst) return 'move';
  const owedCents = selectBalances(state).reserveByCard[cardId] ?? 0;
  const bankOwed = selectBankOwedByCard(state)[cardId] ?? null;
  const onWayCents = getAllOnItsWayCents(
    owedCents,
    getCardPendingCents(selectPendingByCard(state), cardId, owedCents),
    bankOwed?.waiting ?? [],
  );
  return owedCents > 0 && onWayCents === null ? 'pay' : null;
}
