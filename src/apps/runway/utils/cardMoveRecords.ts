import { DAY_MS } from '@apps/runway/engine/dates';
import type {
  Cents,
  CardMoveDone,
  CardMoveRecord,
  CardMovesSealed,
  DateOnly,
  OpenPurchase,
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

/** A move between two of the person's own accounts the plan's purchases hold. */
export interface OwnAccountMove {
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  on: DateOnly;
}

/** The paired transfers between the person's own accounts, as the account shares read them: the money-out side names the from account, its partner the to account. */
export const getOwnAccountMoves = (
  purchases: readonly Pick<
    OpenPurchase,
    'id' | 'pairedWithId' | 'pairKind' | 'amountCents' | 'accountId' | 'date'
  >[],
): OwnAccountMove[] =>
  purchases.flatMap((into) => {
    const out = purchases.find((purchase) => purchase.id === into.pairedWithId);
    return into.pairKind === 'transfer' &&
      into.amountCents < 0 &&
      out !== undefined &&
      out.pairedWithId === into.id &&
      out.amountCents === -into.amountCents &&
      out.accountId !== null &&
      into.accountId !== null
      ? [
          {
            fromAccountId: out.accountId,
            toAccountId: into.accountId,
            cents: out.amountCents,
            on: out.date,
          },
        ]
      : [];
  });

/** A record has landed when an own-account move of the same route and cents sits from a day before it was moved to a week after; each move lands at most one record, the oldest first. */
export const getLandedRecordIds = (
  records: readonly CardMoveRecord[],
  moves: readonly OwnAccountMove[],
): Set<string> => {
  const used = new Set<number>();
  return new Set(
    [...records]
      .sort((a, b) => a.movedOn - b.movedOn || a.createdAt - b.createdAt)
      .flatMap((record) => {
        const index = moves.findIndex(
          (move, at) =>
            !used.has(at) &&
            move.fromAccountId === record.fromAccountId &&
            move.toAccountId === record.toAccountId &&
            move.cents === record.cents &&
            move.on >= record.movedOn - DAY_MS &&
            move.on <= record.movedOn + 7 * DAY_MS,
        );
        if (index === -1) return [];
        used.add(index);
        return [record.id];
      }),
  );
};
