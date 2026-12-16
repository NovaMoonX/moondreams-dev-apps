import { createSelector } from '@reduxjs/toolkit';

import { resolvePayFromAccountId } from '@apps/runway/engine/accounts';
import { getCardName } from '@apps/runway/engine/cardNames';
import type { CardMoveInput } from '@apps/runway/engine/moves';
import { selectAccountShares } from '@apps/runway/store/selectors/accountShareSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import {
  getLandedRecordIds,
  getOwnAccountMoves,
} from '@apps/runway/utils/cardMoveRecords';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectItemNames,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardMoveLabel } from '@apps/runway/utils/cardMoveText';
import type { RootState } from '@/store';
import type { Cents, CardMovesSealed } from '@apps/runway/types';

export interface CardMoveRow {
  cardId: string;
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  /** The envelopes and goals whose charges the money is for. */
  envelopes: string[];
  /** The same envelopes and goals with their ids. */
  items: { id: string; name: string }[];
  /** Part of it is for charges with no envelope or goal. */
  hasOther: boolean;
}

const NO_ROWS: CardMoveRow[] = [];

/** At Link, the transfers each card's money still needs from where it waits to the card's pay-from account (already less the moves the bank shows); empty below Link. */
export const selectCardMoveRows = createSelector(
  [selectLevel, selectAccountShares, selectItemNames],
  (level, shares, names): CardMoveRow[] =>
    level !== 'link'
      ? NO_ROWS
      : shares.cardNeeds.flatMap((need) =>
          need.transfers.map((transfer) => {
            const items = transfer.itemIds.flatMap((id) => {
              const name = names.find((entry) => entry.id === id)?.name;
              return name === undefined ? [] : [{ id, name }];
            });
            return {
              cardId: need.cardId,
              fromAccountId: transfer.fromAccountId,
              toAccountId: transfer.toAccountId,
              cents: transfer.cents,
              envelopes: items.map((item) => item.name),
              items,
              hasOther: transfer.hasOther,
            };
          }),
        ),
);

const NO_SAVED: CardMovesSealed = { records: [], done: [] };

/** What the person recorded about card moves, read as empty from a plan sealed before it existed. */
export const selectCardMovesSaved = (state: RootState): CardMovesSealed =>
  state.runway.heldCardMoves?.moves ?? state.runway.plan?.cardMoves ?? NO_SAVED;

/** The same transfers worded for a payday's move list; undefined below Link, where a card's whole owed amount moves instead. */
export const selectCardMoveInputs = createSelector(
  [
    selectLevel,
    selectCardMoveRows,
    selectAllCards,
    selectAccountShares,
    selectAccounts,
  ],
  (level, rows, cards, shares, accounts): CardMoveInput[] | undefined =>
    level !== 'link'
      ? undefined
      : [
          ...rows.map((row) => {
            const card = cards.find((entry) => entry.id === row.cardId);
            return {
              cardId: row.cardId,
              label: getCardMoveLabel(
                card ? getCardName(card, cards) : '',
                row.envelopes,
                row.hasOther,
              ),
              fromAccountId: row.fromAccountId,
              toAccountId: row.toAccountId,
              cents: row.cents,
            };
          }),
          ...cards.flatMap((card) => {
            const payFromId = resolvePayFromAccountId(
              card.payFromAccountId,
              accounts,
            );
            return (
              shares.accounts
                .find((share) => share.accountId === payFromId)
                ?.cardMoney.filter((money) => money.cardId === card.id) ?? []
            ).map((money) => ({
              cardId: card.id,
              label: '',
              fromAccountId: payFromId ?? '',
              toAccountId: payFromId ?? '',
              cents: money.cents,
            }));
          }),
        ],
);

/** The recorded moves the bank's own transfer has since shown; they no longer count against what is left. */
export const selectLandedMoveIds = createSelector(
  [selectCardMovesSaved, selectAllPurchases],
  (saved, purchases) =>
    getLandedRecordIds(saved.records, getOwnAccountMoves(purchases)),
);
