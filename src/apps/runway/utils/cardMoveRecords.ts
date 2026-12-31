import { DAY_MS } from '@apps/runway/engine/dates';
import type {
  Cents,
  CardMoveDone,
  CardMoveRecord,
  CardMovesSealed,
  DateOnly,
} from '@apps/runway/types';

/** Records and "that's all for now" marks for a due day older than this are dropped when the next one is written. */
export const CARD_MOVE_KEEP_DAYS = 60;

interface MoveKey {
  cardId: string;
  dueOn: DateOnly;
  fromAccountId: string;
  toAccountId: string;
}

const NO_LANDED: ReadonlySet<string> = new Set();

/** What a move still needs once the amounts recorded (and not yet landed) for the same card, due day and both accounts are taken off; several records add up, a record for another due day is ignored, and it never goes below 0. */
export const getOpenMoveCents = (
  needCents: Cents,
  records: readonly CardMoveRecord[],
  key: MoveKey,
  landed: ReadonlySet<string> = NO_LANDED,
): Cents =>
  Math.max(
    0,
    needCents -
      records
        .filter(
          (record) =>
            !landed.has(record.id) &&
            record.cardId === key.cardId &&
            record.dueOn === key.dueOn &&
            record.fromAccountId === key.fromAccountId &&
            record.toAccountId === key.toAccountId,
        )
        .reduce((sum, record) => sum + record.cents, 0),
  );

/** A card's records for one due day, oldest first. */
export const getMovedSoFar = (
  records: readonly CardMoveRecord[],
  cardId: string,
  dueOn: DateOnly,
) =>
  records
    .filter((record) => record.cardId === cardId && record.dueOn === dueOn)
    .sort((a, b) => a.movedOn - b.movedOn || a.createdAt - b.createdAt);

export const isMoveDone = (
  done: readonly CardMoveDone[],
  cardId: string,
  dueOn: DateOnly,
) => done.some((mark) => mark.cardId === cardId && mark.dueOn === dueOn);

/** The saved moves with what is more than the keep window past its due day dropped, so the list stays short. */
export const pruneCardMoves = (
  saved: CardMovesSealed | null,
  today: DateOnly,
): CardMovesSealed => {
  const floor = today - CARD_MOVE_KEEP_DAYS * DAY_MS;
  return {
    records: (saved?.records ?? []).filter((record) => record.dueOn >= floor),
    done: (saved?.done ?? []).filter((mark) => mark.dueOn >= floor),
  };
};

/** The saved moves with one record added, or replaced when it is already there. */
export const withCardMoveRecord = (
  saved: CardMovesSealed | null,
  record: CardMoveRecord,
  today: DateOnly,
): CardMovesSealed => {
  const kept = pruneCardMoves(saved, today);
  return {
    ...kept,
    records: [
      ...kept.records.filter((entry) => entry.id !== record.id),
      record,
    ],
  };
};

/** The saved moves with one record taken back; one already gone is left as it is. */
export const withoutCardMoveRecord = (
  saved: CardMovesSealed | null,
  recordId: string,
  today: DateOnly,
): CardMovesSealed => {
  const kept = pruneCardMoves(saved, today);
  return {
    ...kept,
    records: kept.records.filter((entry) => entry.id !== recordId),
  };
};

/** The saved moves with a card's due day marked as needing no more asking, or asked about again. */
export const withCardMoveDone = (
  saved: CardMovesSealed | null,
  cardId: string,
  dueOn: DateOnly,
  isDone: boolean,
  today: DateOnly,
): CardMovesSealed => {
  const kept = pruneCardMoves(saved, today);
  const others = kept.done.filter(
    (mark) => mark.cardId !== cardId || mark.dueOn !== dueOn,
  );
  return { ...kept, done: isDone ? [...others, { cardId, dueOn }] : others };
};
