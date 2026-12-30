import { areSameBank } from '@apps/runway/engine/accounts';
import { DAY_MS } from '@apps/runway/engine/dates';
import { getHolderMoveCode, MATCH_DAYS } from '@apps/runway/engine/holderMoves';
import { readTickRef } from '@apps/runway/engine/payTransfers';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import type { OpenAccount, OpenMove } from '@apps/runway/types';
import type { NamedOwnAccountMove } from '@apps/runway/engine/ownAccountMoves';
import type { TickedNote } from '@apps/runway/utils/carriedMoves';

export interface PairCodesInput {
  /** Every paired transfer, so two that could be the same move give neither its code. */
  transfers: readonly NamedOwnAccountMove[];
  tickRefById: Readonly<Record<string, string | null>>;
  notes: readonly TickedNote[];
  moves: readonly OpenMove[];
  accounts: readonly Pick<OpenAccount, 'id' | 'institution'>[];
}

/** Each transfer's memo code by its money-out purchase, between two accounts at one bank only: the code in the bank's own text, else the payday move its pairing ticked, else the one payday or holder move on its route for exactly its amount in the days that move can take. */
export const getPairCodes = (input: PairCodesInput): Record<string, string> => {
  const reversed = new Set(input.moves.map((move) => move.reversesMoveId));
  const planned = [
    ...input.notes.map(({ note, start, end }) => ({
      code: note.code,
      fromAccountId: note.fromAccountId,
      toAccountId: note.toAccountId,
      cents: note.cents,
      start,
      end,
    })),
    ...input.moves.flatMap((move) => {
      const route = move.kind === 'transfer' ? move.payload.route : null;
      return move.kind !== 'transfer' ||
        route == null ||
        move.reversesMoveId !== null ||
        reversed.has(move.id)
        ? []
        : [
            {
              code: getHolderMoveCode(move.id, route, input.accounts),
              fromAccountId: route.fromAccountId,
              toAccountId: route.toAccountId,
              cents: move.payload.cents,
              start: move.date,
              end: move.date + (MATCH_DAYS + 1) * DAY_MS,
            },
          ];
    }),
  ];
  const isFor = (
    move: (typeof planned)[number],
    transfer: NamedOwnAccountMove,
  ) =>
    move.fromAccountId === transfer.fromAccountId &&
    move.toAccountId === transfer.toAccountId &&
    move.cents === transfer.cents &&
    transfer.on >= move.start &&
    transfer.on < move.end;
  const tickedCodeOf = (transfer: NamedOwnAccountMove) => {
    const ref = transfer.purchaseIds
      .map((id) => input.tickRefById[id] ?? null)
      .find((entry) => entry !== null);
    const tick = ref == null ? null : readTickRef(ref, transfer.toAccountId);
    return (
      input.notes.find(
        (entry) =>
          entry.dayKey === tick?.dayKey &&
          entry.lineId === tick.lineId &&
          entry.note.cents === transfer.cents,
      )?.note.code ?? null
    );
  };
  // Two codes in one transfer's text settle nothing, and neither is guessed at.
  const known = new Map(
    input.transfers.flatMap((transfer): [string, string | null][] => {
      const codes = findCodesIn(transfer.text);
      if (codes.length > 0) {
        return [[transfer.id, codes.length === 1 ? codes[0] : null]];
      }
      const ticked = tickedCodeOf(transfer);
      return ticked === null ? [] : [[transfer.id, ticked]];
    }),
  );
  const open = input.transfers.filter((transfer) => !known.has(transfer.id));
  const usedCodes = new Set(known.values());
  const codeOf = (transfer: NamedOwnAccountMove) => {
    const own = known.get(transfer.id);
    if (own !== undefined) return own;
    const matches = planned.filter(
      (move) =>
        move.code !== null &&
        !usedCodes.has(move.code) &&
        isFor(move, transfer),
    );
    const isShared = open.some(
      (other) =>
        other !== transfer && matches.some((move) => isFor(move, other)),
    );
    return matches.length === 1 && !isShared ? matches[0].code : null;
  };
  return Object.fromEntries(
    input.transfers.flatMap((transfer) => {
      const code = areSameBank(
        input.accounts,
        transfer.fromAccountId,
        transfer.toAccountId,
      )
        ? codeOf(transfer)
        : null;
      return code === null ? [] : [[transfer.id, code]];
    }),
  );
};
