import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store, useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { generateUuid } from '@/utils/idUtils';
import { waitUntil } from '@/utils/waitUntil';
import { CARD_MOVE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  addCardMoveRecord,
  removeCardMoveRecord,
  setCardMoveDone,
} from '@apps/runway/store/actions/planActions';
import {
  holdCardMoves,
  releaseCardMoves,
} from '@apps/runway/store/runwaySlice';
import { selectCardMovesSaved } from '@apps/runway/store/selectors/cardMoveSelectors';
import type {
  CardMoveRecord,
  CardMovesSealed,
  RunwayEncryption,
} from '@apps/runway/types';
import {
  withCardMoveDone,
  withCardMoveRecord,
  withoutCardMoveRecord,
} from '@apps/runway/utils/cardMoveRecords';

type NewRecord = Omit<CardMoveRecord, 'id' | 'createdAt'>;

const HOLD_TIMEOUT_MS = 15_000;
let holdSeq = 0;

/** Writes the person's card moves to the plan (record, take back, "That's all for now"), each shown at once, saved in the background with the toast and Undo that reverses it, and put back with a toast when the save fails. Amounts passed in are already masked. */
export function useCardMoveWrites() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const dispatch = useAppDispatch();

  const run = (
    next: (saved: CardMovesSealed) => CardMovesSealed,
    write: (uid: string, encryption: RunwayEncryption) => Promise<void>,
  ) => {
    if (!user) return false;
    const uid = user.uid;
    holdSeq += 1;
    const seq = holdSeq;
    dispatch(
      holdCardMoves({
        moves: next(selectCardMovesSaved(store.getState())),
        seq,
      }),
    );
    const isStillHeld = () =>
      store.getState().runway.heldCardMoves?.seq === seq;
    const writeInBackground = async () => {
      try {
        await write(uid, await getRunwayEncryption(uid));
        await waitUntil(() => !isStillHeld(), { timeoutMs: HOLD_TIMEOUT_MS });
        dispatch(releaseCardMoves(seq));
      } catch (error) {
        dispatch(releaseCardMoves(null));
        if (auth.currentUser?.uid !== uid) return;
        addToast({
          title: getErrorMessage(error, CARD_MOVE_WORDS.failed),
          type: 'error',
        });
        console.error('A card move was not saved', error);
      }
    };
    void writeInBackground();
    return true;
  };

  const toast = (title: string, onUndo: () => void) =>
    addToast({
      title,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: { label: CARD_MOVE_WORDS.undo, onClick: onUndo },
    });

  const putBack = (record: CardMoveRecord) =>
    run(
      (saved) => withCardMoveRecord(saved, record, todayAsUtcDate()),
      (uid, encryption) => addCardMoveRecord(uid, encryption, record),
    );
  const take = (recordId: string) =>
    run(
      (saved) => withoutCardMoveRecord(saved, recordId, todayAsUtcDate()),
      (uid, encryption) => removeCardMoveRecord(uid, encryption, recordId),
    );

  const record = (input: NewRecord, shownAmount: string) => {
    const saved: CardMoveRecord = {
      ...input,
      id: generateUuid(),
      createdAt: Date.now(),
    };
    const isSaved = putBack(saved);
    if (isSaved)
      toast(CARD_MOVE_WORDS.recordedToast(shownAmount), () => take(saved.id));
    return isSaved;
  };

  const takeBack = (saved: CardMoveRecord, shownAmount: string) => {
    const isTaken = take(saved.id);
    if (isTaken)
      toast(CARD_MOVE_WORDS.takenBackToast(shownAmount), () => putBack(saved));
    return isTaken;
  };

  const setDone = (cardId: string, dueOn: number, isDone: boolean): boolean => {
    const isSet = run(
      (saved) =>
        withCardMoveDone(saved, cardId, dueOn, isDone, todayAsUtcDate()),
      (uid, encryption) =>
        setCardMoveDone(uid, encryption, cardId, dueOn, isDone),
    );
    if (isSet && isDone)
      toast(CARD_MOVE_WORDS.allForNowToast, () =>
        setDone(cardId, dueOn, false),
      );
    return isSet;
  };

  return { record, takeBack, setDone };
}
