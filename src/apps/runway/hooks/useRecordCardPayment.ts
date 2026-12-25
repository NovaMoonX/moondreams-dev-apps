import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import { CARD_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  payCard,
  undoCardPayment,
} from '@apps/runway/store/actions/cardActions';
import type { CardPaymentCovers, Cents, DateOnly } from '@apps/runway/types';
import {
  describeCardPaid,
  describeCardTakenBack,
} from '@apps/runway/utils/cardText';

export const isOfflineFailure = (error: unknown) =>
  !navigator.onLine ||
  /offline|unavailable/i.test(error instanceof Error ? error.message : '');

interface CardPaymentInput {
  cardId: string;
  name: string;
  amountCents: Cents;
  date: DateOnly;
  covers: CardPaymentCovers;
}

/** Records a card payment and toasts it with its Undo; throws what the write threw, for the caller to say. */
export function useRecordCardPayment() {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();
  const mask = useMaskedText();

  const undo = async (
    { cardId, name, amountCents, date, covers }: CardPaymentInput,
    moveId: string,
  ) => {
    if (!uid) return;
    try {
      const encryption = await getRunwayEncryption(uid);
      await undoCardPayment(uid, encryption, {
        moveId,
        cardId,
        date,
        amountCents,
        covers,
        summary: describeCardTakenBack(name, amountCents, date),
      });
      addToast({ title: CARD_WORDS.undone(name), type: 'success' });
    } catch (undoError) {
      addToast({
        title: CARD_WORDS.undoFailed,
        description: isOfflineFailure(undoError)
          ? CARD_WORDS.offline
          : getErrorMessage(undoError, CARD_WORDS.failed),
        type: 'error',
      });
    }
  };

  const getPaidToast = ({ covers, name, amountCents }: CardPaymentInput) => {
    if (covers === 'minimum') return CARD_WORDS.paidMinimumToast(name);
    return covers === 'full'
      ? CARD_WORDS.paidFullToast(name)
      : CARD_WORDS.paidToast(formatCents(amountCents), name);
  };

  return async (input: CardPaymentInput, onUndo?: () => void) => {
    if (!uid) return;
    const { cardId, name, amountCents, date, covers } = input;
    const encryption = await getRunwayEncryption(uid);
    const count = store
      .getState()
      .runway.moves.filter(
        (move) =>
          move.kind === 'cardPayment' &&
          !move.reversesMoveId &&
          move.refId === cardId &&
          move.date === date,
      ).length;
    const moveId = await payCard(uid, encryption, {
      cardId,
      amountCents,
      date,
      count,
      covers,
      summary: describeCardPaid(covers, name, amountCents, date),
    });
    addToast({
      title: mask(getPaidToast(input)),
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: CARD_WORDS.undo,
        onClick: () => {
          onUndo?.();
          void undo(input, moveId);
        },
      },
    });
  };
}
