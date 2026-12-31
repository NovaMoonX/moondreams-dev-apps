import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  applyWaitingMoves,
  type AccountShares,
  type WaitingMoveInput,
} from '@apps/runway/engine/accountShares';
import { getCardName } from '@apps/runway/engine/cardNames';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { selectAccountShares } from '@apps/runway/store/selectors/accountShareSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectCarriedMoves } from '@apps/runway/store/selectors/carriedMoveSelectors';
import { selectHolderMoveTodos } from '@apps/runway/store/selectors/holderMoveSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectHomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import {
  selectAllCards,
  selectIsLedgerReady,
  selectItemNames,
} from '@apps/runway/store/selectors/runwaySelectors';

const NO_WAITING: WaitingMoveInput[] = [];

const selectToday = (_state: RootState, today: number) => today;

/** The transfers between two accounts still to make at Link: a payday's hops not ticked inside their window and the moves of money between two accounts no bank transfer has reached, with the hops ticked that no balance shows yet. */
const selectWaitingMoveInputs = createSelector(
  [
    selectLevel,
    (state: RootState, today: number) =>
      selectIsLedgerReady(state) ? selectHomeMoves(state, today) : null,
    selectHolderMoveTodos,
    (state: RootState) => state.runway.moves,
    selectItemNames,
    selectCardMoveRows,
    selectAllCards,
    selectCarriedMoves,
  ],
  (
    level,
    payday,
    todos,
    moves,
    itemNames,
    cardRows,
    cards,
    { sentMoves },
  ): WaitingMoveInput[] => {
    if (level !== 'link') return NO_WAITING;
    const paydayMoves = (payday?.moves ?? []).flatMap(
      (hop): WaitingMoveInput[] =>
        hop.fromAccountId === null
          ? []
          : [
              {
                door: { kind: 'payday', dayKey: payday?.dayKey ?? '' },
                fromAccountId: hop.fromAccountId,
                toAccountId: hop.toAccountId,
                code: hop.code,
                parts: hop.parts.map((part) => ({
                  itemId: part.itemId,
                  name: part.name,
                  cents: part.cents,
                  finalAccountId: part.finalAccountId,
                })),
              },
            ],
    );
    const todoMoves = todos.flatMap((todo): WaitingMoveInput[] => {
      const found = moves.find((entry) => entry.id === todo.moveId);
      const toId =
        found?.kind === 'transfer' && todo.reached === null
          ? found.payload.toId
          : null;
      return toId === null
        ? []
        : [
            {
              door: { kind: 'todo', moveId: todo.moveId },
              fromAccountId: todo.route.fromAccountId,
              toAccountId: todo.route.toAccountId,
              code: todo.code,
              parts: [
                {
                  itemId: toId,
                  name: itemNames.find((item) => item.id === toId)?.name ?? '',
                  cents: todo.cents,
                  finalAccountId: todo.route.toAccountId,
                },
              ],
            },
          ];
    });
    const cardMoves = cardRows.map((row): WaitingMoveInput => {
      const card = cards.find((entry) => entry.id === row.cardId);
      return {
        door: { kind: 'card', cardId: row.cardId },
        fromAccountId: row.fromAccountId,
        toAccountId: row.toAccountId,
        code: row.code,
        parts: [
          {
            itemId: `card:${row.cardId}`,
            name: ACCOUNT_WORDS.cardMoney(card ? getCardName(card, cards) : ''),
            cents: row.cents,
            finalAccountId: row.toAccountId,
          },
        ],
      };
    });
    return [...sentMoves, ...paydayMoves, ...todoMoves, ...cardMoves];
  },
);

/** The account shares with the transfers still to make laid over them (see `applyWaitingMoves`); a card's money already drawn where it waits is not counted again. Link only: below it nothing is added. */
export const selectAccountSharesWaiting = createSelector(
  [selectAccountShares, selectWaitingMoveInputs, selectToday],
  (shares, waiting): AccountShares => applyWaitingMoves(shares, waiting),
);
