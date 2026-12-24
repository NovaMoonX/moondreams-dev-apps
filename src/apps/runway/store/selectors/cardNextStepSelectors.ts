import type { RootState } from '@/store';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import {
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/waitingMoveSelectors';
import type { DateOnly } from '@apps/runway/types';
import { isNotShared } from '@apps/runway/utils/bankSharing';
import {
  getOpenCardMoves,
  isMoveDone,
} from '@apps/runway/utils/cardMoveRecords';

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
  const open = getOpenCardMoves(
    selectCardMoveRows(state),
    saved,
    selectLandedMoveIds(state),
    cardId,
    dueOn,
  );
  const isMovingFirst =
    open.length > 0 && dueOn !== null && !isMoveDone(saved.done, cardId, dueOn);
  if (isMovingFirst) return 'move';
  const owedCents = selectBalances(state).reserveByCard[cardId] ?? 0;
  const bankOwed = selectBankOwedByCard(state)[cardId] ?? null;
  const sentCents = (bankOwed?.waiting ?? [])
    .filter((entry) => !entry.hasLeft)
    .reduce((sum, entry) => sum + entry.payment.amountCents, 0);
  const isCovered = bankOwed !== null && sentCents >= owedCents;
  return owedCents > 0 && !isCovered ? 'pay' : null;
}
