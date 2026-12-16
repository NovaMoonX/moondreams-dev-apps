import { createSelector } from '@reduxjs/toolkit';

import { resolvePayFromAccountId } from '@apps/runway/engine/accounts';
import { getCardName } from '@apps/runway/engine/cardNames';
import type { CardMoveInput } from '@apps/runway/engine/moves';
import { selectAccountShares } from '@apps/runway/store/selectors/accountShareSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectItemNames,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardMoveLabel } from '@apps/runway/utils/cardMoveText';
import type { Cents } from '@apps/runway/types';

export interface CardMoveRow {
  cardId: string;
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  /** The envelopes and goals whose charges the money is for. */
  envelopes: string[];
}

const NO_ROWS: CardMoveRow[] = [];

/** At Link, the transfers each card's money still needs from where it waits to the card's pay-from account (already less the moves the bank shows); empty below Link. */
export const selectCardMoveRows = createSelector(
  [selectLevel, selectAccountShares, selectItemNames],
  (level, shares, names): CardMoveRow[] =>
    level !== 'link'
      ? NO_ROWS
      : shares.cardNeeds.flatMap((need) =>
          need.transfers.map((transfer) => ({
            cardId: need.cardId,
            fromAccountId: transfer.fromAccountId,
            toAccountId: transfer.toAccountId,
            cents: transfer.cents,
            envelopes: transfer.itemIds.flatMap((id) => {
              const name = names.find((entry) => entry.id === id)?.name;
              return name === undefined ? [] : [name];
            }),
          })),
        ),
);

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
