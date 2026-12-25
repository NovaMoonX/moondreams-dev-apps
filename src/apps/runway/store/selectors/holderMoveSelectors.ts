import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  getHolderMoveTodos,
  getHolderClaimedIds,
  type HolderMoveTodo,
} from '@apps/runway/engine/holderMoves';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  getLandedMoveIds,
  getOwnAccountMoves,
} from '@apps/runway/utils/cardMoveRecords';
import type { CardMoveRecord } from '@apps/runway/types';

const NO_RECORDS: CardMoveRecord[] = [];

// Read from the plan directly: the card-move selectors depend on the account shares, which read this file's claims.
const selectSavedRecords = (state: RootState) =>
  (state.runway.heldCardMoves?.moves ?? state.runway.plan?.cardMoves)
    ?.records ?? NO_RECORDS;

const selectHolderMoveInput = createSelector(
  [
    selectLevel,
    (state: RootState) => state.runway.moves,
    (state: RootState) => state.runway.accounts,
    selectAllPurchases,
    selectSavedRecords,
    () => todayAsUtcDate(),
  ],
  (level, moves, accounts, purchases, records, today) => {
    const bankMoves = getOwnAccountMoves(purchases);
    // A move an older version ticked a payday with is that payday's, while it is still paired.
    const ticked = new Set(
      purchases.flatMap((purchase) =>
        (purchase.tickedDayKey ?? null) === null || !purchase.pairedWithId
          ? []
          : [purchase.id],
      ),
    );
    return {
      moves,
      level,
      today,
      accounts,
      zone: null,
      bankMoves,
      usedBankMoveIds: new Set([
        ...getLandedMoveIds(records, bankMoves, accounts),
        ...bankMoves.flatMap((move) =>
          move.purchaseIds.some((id) => ticked.has(id)) ? [move.id] : [],
        ),
      ]),
    };
  },
);

/** The bank transfers still to make for moves between two accounts, newest first. */
export const selectHolderMoveTodos: (state: RootState) => HolderMoveTodo[] =
  createSelector([selectHolderMoveInput], getHolderMoveTodos);

const NO_CLAIMS: ReadonlySet<string> = new Set();

/** The purchases of every bank transfer a move between two accounts has reached, so nothing else counts them. */
export const selectHolderClaimedPurchaseIds = createSelector(
  [selectHolderMoveInput],
  (input): ReadonlySet<string> => {
    const claimed = getHolderClaimedIds(input);
    return claimed.size === 0 ? NO_CLAIMS : claimed;
  },
);
