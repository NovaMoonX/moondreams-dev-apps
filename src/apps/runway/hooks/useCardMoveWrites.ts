import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { getErrorMessage } from '@/utils/errorUtils';
import { generateUuid } from '@/utils/idUtils';
import { CARD_MOVE_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  addCardMoveRecord,
  removeCardMoveRecord,
  setCardMoveDone,
} from '@apps/runway/store/actions/planActions';
import type { CardMoveRecord, RunwayEncryption } from '@apps/runway/types';

type NewRecord = Omit<CardMoveRecord, 'id' | 'createdAt'>;

/** Writes the person's card moves to the plan (record, take back, "That's all for now"), each with the toast and Undo that reverses it. Amounts passed in are already masked. */
export function useCardMoveWrites() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const run = async (
    write: (uid: string, encryption: RunwayEncryption) => Promise<void>,
  ) => {
    if (!user) return false;
    try {
      await write(user.uid, await getRunwayEncryption(user.uid));
      return true;
    } catch (error) {
      addToast({
        title: getErrorMessage(error, CARD_MOVE_WORDS.failed),
        type: 'error',
      });
      return false;
    }
  };

  const toast = (title: string, onUndo: () => void) =>
    addToast({
      title,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: { label: CARD_MOVE_WORDS.undo, onClick: onUndo },
    });

  const putBack = (record: CardMoveRecord) =>
    run((uid, encryption) => addCardMoveRecord(uid, encryption, record));
  const take = (recordId: string) =>
    run((uid, encryption) => removeCardMoveRecord(uid, encryption, recordId));

  const record = async (input: NewRecord, shownAmount: string) => {
    const saved: CardMoveRecord = {
      ...input,
      id: generateUuid(),
      createdAt: Date.now(),
    };
    const isSaved = await putBack(saved);
    if (isSaved)
      toast(
        CARD_MOVE_WORDS.recordedToast(shownAmount),
        () => void take(saved.id),
      );
    return isSaved;
  };

  const takeBack = async (saved: CardMoveRecord, shownAmount: string) => {
    const isTaken = await take(saved.id);
    if (isTaken)
      toast(
        CARD_MOVE_WORDS.takenBackToast(shownAmount),
        () => void putBack(saved),
      );
    return isTaken;
  };

  const setDone = async (cardId: string, dueOn: number, isDone: boolean) => {
    const isSet = await run((uid, encryption) =>
      setCardMoveDone(uid, encryption, cardId, dueOn, isDone),
    );
    if (isSet && isDone)
      toast(
        CARD_MOVE_WORDS.allForNowToast,
        () => void setDone(cardId, dueOn, false),
      );
    return isSet;
  };

  return { record, takeBack, setDone };
}
