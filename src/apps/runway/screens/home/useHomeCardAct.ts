import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  CARD_WORDS,
  CHECKLIST_WORDS,
  HOME_CARD_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  isOfflineFailure,
  useRecordCardPayment,
} from '@apps/runway/hooks/useRecordCardPayment';
import {
  restoreLineTick,
  setLinesDone,
} from '@apps/runway/store/actions/moveActions';
import { selectPayTransfers } from '@apps/runway/store/selectors/moveSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectOpenDay,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardName } from '@apps/runway/utils/cardText';
import type { HomeCardAct } from '@apps/runway/utils/homeCards';
import { toMoveNotes } from '@apps/runway/utils/moveText';

interface CardReturn {
  /** The write settled, so the store alone says whether the card shows. */
  release: () => void;
  /** Undo: the card shows again, in front. */
  comeBack: () => void;
}

/** Does a Home card's one act through the write its own page uses. */
export function useHomeCardAct() {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();
  const recordPayment = useRecordCardPayment();

  const reportTick = (error: unknown) => {
    console.error('Checklist tick failed', error);
    addToast({
      title: CHECKLIST_WORDS.tickFailed,
      description: getErrorMessage(error, ''),
      type: 'error',
    });
  };

  const tickMove = ({
    dayKey,
    lineId,
  }: Extract<HomeCardAct, { kind: 'moveDone' }>) => {
    if (!uid) return { written: Promise.resolve(), undo: () => {} };
    const state = store.getState();
    const day = selectOpenDay(state, dayKey);
    const { transfers } = selectPayTransfers(state, todayAsUtcDate(), dayKey);
    const stood = {
      doneLineIds: day?.doneLineIds ?? [],
      handDoneLineIds: day?.handDoneLineIds ?? [],
      handUndoneLineIds: day?.handUndoneLineIds ?? [],
    };
    const written = setLinesDone(
      uid,
      dayKey,
      [lineId],
      true,
      stood,
      toMoveNotes(
        transfers.filter((transfer) => transfer.lineId === lineId),
        selectAccounts(state),
      ),
    ).catch(reportTick);
    const undo = () =>
      void restoreLineTick(uid, dayKey, lineId, stood).catch(reportTick);
    return { written, undo };
  };

  return async (act: HomeCardAct, { release, comeBack }: CardReturn) => {
    if (act.kind === 'moveDone') {
      // Offline the write never settles though the tick already shows, so the toast doesn't wait for it.
      const { written, undo } = tickMove(act);
      addToast({
        title: HOME_CARD_WORDS.moveDone,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: HOME_CARD_WORDS.undo,
          onClick: () => {
            comeBack();
            undo();
          },
        },
      });
      await written;
      return release();
    }
    const cards = selectAllCards(store.getState());
    const card = cards.find((entry) => entry.id === act.cardId);
    if (!card) return release();
    try {
      await recordPayment(
        {
          cardId: card.id,
          name: getCardName(card, cards),
          amountCents: act.cents,
          date: todayAsUtcDate(),
          covers: 'full',
        },
        comeBack,
      );
    } catch (error) {
      addToast({
        title: isOfflineFailure(error)
          ? CARD_WORDS.offline
          : getErrorMessage(error, CARD_WORDS.payFailed),
        type: 'error',
      });
    }
    release();
  };
}
