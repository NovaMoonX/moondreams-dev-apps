import { getCardMoveCode } from '@apps/runway/engine/cardMoveCodes';
import { DAY_MS } from '@apps/runway/engine/dates';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import type { CardMoveRow } from '@apps/runway/store/selectors/cardMoveSelectors';
import type {
  Cents,
  CardMoveDone,
  CardMoveRecord,
  CardMovesSealed,
  DateOnly,
  OpenAccount,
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

/** A move between two of the person's own accounts the plan's purchases hold. */
export interface OwnAccountMove {
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  on: DateOnly;
  /** What the bank's two sides say, where a memo code may be. */
  text?: string;
}

/** An own-account move with what names it: the money-out purchase's id, both sides' ids and their bank text. */
export interface NamedOwnAccountMove extends OwnAccountMove {
  id: string;
  purchaseIds: readonly string[];
  text: string;
}

/** The paired transfers between the person's own accounts, as the account shares read them: the money-out side names the from account, its partner the to account. */
export const getOwnAccountMoves = (
  purchases: readonly Pick<
    OpenPurchase,
    | 'id'
    | 'pairedWithId'
    | 'pairKind'
    | 'amountCents'
    | 'accountId'
    | 'date'
    | 'merchant'
    | 'bankName'
  >[],
): NamedOwnAccountMove[] =>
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
            id: out.id,
            purchaseIds: [out.id, into.id],
            text: [out, into]
              .map((side) => `${side.merchant ?? ''} ${side.bankName ?? ''}`)
              .join(' '),
            fromAccountId: out.accountId,
            toAccountId: into.accountId,
            cents: out.amountCents,
            on: out.date,
          },
        ]
      : [];
  });

const matchLanded = (
  records: readonly CardMoveRecord[],
  moves: readonly OwnAccountMove[],
  accounts: readonly Pick<OpenAccount, 'id' | 'institution'>[],
): { recordId: string; moveIndex: number }[] => {
  const sorted = [...records].sort(
    (a, b) => a.movedOn - b.movedOn || a.createdAt - b.createdAt,
  );
  const isLate = (move: OwnAccountMove, record: CardMoveRecord) =>
    move.on >= record.movedOn;
  const byCode = sorted.reduce<Map<string, number>>((found, record) => {
    const code = getCardMoveCode(record.cardId, record.dueOn, record, accounts);
    const taken = new Set(found.values());
    const index =
      code === null
        ? -1
        : moves.findIndex(
            (move, at) =>
              !taken.has(at) &&
              isLate(move, record) &&
              findCodesIn(move.text ?? '').includes(code),
          );
    return index === -1 ? found : found.set(record.id, index);
  }, new Map());
  // A transfer that carries any code belongs to what that code names, so it is never matched by route alone.
  const byRoute = sorted.reduce((found, record) => {
    if (found.has(record.id)) return found;
    const taken = new Set(found.values());
    const index = moves.findIndex(
      (move, at) =>
        !taken.has(at) &&
        move.fromAccountId === record.fromAccountId &&
        move.toAccountId === record.toAccountId &&
        move.cents === record.cents &&
        isLate(move, record) &&
        findCodesIn(move.text ?? '').length === 0,
    );
    return index === -1 ? found : found.set(record.id, index);
  }, byCode);
  return [...byRoute].map(([recordId, moveIndex]) => ({ recordId, moveIndex }));
};

/** Records land on a transfer by code, or with no code by route and cents, dated on or after the record; one transfer lands one record. */
export const getLandedRecordIds = (
  records: readonly CardMoveRecord[],
  moves: readonly OwnAccountMove[],
  accounts: readonly Pick<OpenAccount, 'id' | 'institution'>[],
): Set<string> =>
  new Set(matchLanded(records, moves, accounts).map((match) => match.recordId));

/** The own-account moves the recorded card moves have landed on, by the money-out purchase's id. */
export const getLandedMoveIds = (
  records: readonly CardMoveRecord[],
  moves: readonly NamedOwnAccountMove[],
  accounts: readonly Pick<OpenAccount, 'id' | 'institution'>[],
): Set<string> =>
  new Set(
    matchLanded(records, moves, accounts).map(
      (match) => moves[match.moveIndex].id,
    ),
  );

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
