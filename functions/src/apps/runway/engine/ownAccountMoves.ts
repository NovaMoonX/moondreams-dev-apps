// Generated from src/apps/runway/engine/ownAccountMoves.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { getCardMoveCode } from './cardMoveCodes.js';
import { findCodesIn } from './transferCodes.js';
import type {
  CardMoveRecord,
  Cents,
  DateOnly,
  OpenAccount,
  OpenPurchase,
} from '../runwayTypes.js';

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
