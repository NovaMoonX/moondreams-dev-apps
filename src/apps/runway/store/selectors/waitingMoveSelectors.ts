import { createSelector, lruMemoize } from '@reduxjs/toolkit';
import { shallowEqual } from 'react-redux';

import type { RootState } from '@/store';
import {
  hasBankBalance,
  resolvePayFromAccountId,
} from '@apps/runway/engine/accounts';
import {
  applyWaitingMoves,
  type AccountShares,
  type WaitingMoveInput,
} from '@apps/runway/engine/accountShares';
import { getHolderById } from '@apps/runway/engine/accounts';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  applyMovedMoney,
  toRecordedMove,
  type TickedMove,
} from '@apps/runway/engine/movedMoney';
import { toTickRef } from '@apps/runway/engine/payTransfers';
import { getCardName } from '@apps/runway/engine/cardNames';
import { getNotedCardCents } from '@apps/runway/utils/cardMoveText';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { selectAccountShares } from '@apps/runway/store/selectors/accountShareSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { createCardMoveRows } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectHolderMoveTodos } from '@apps/runway/store/selectors/holderMoveSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectDayMoveState,
  selectHomeMoves,
  selectOpenRecords,
  selectPayTransfers,
} from '@apps/runway/store/selectors/moveSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectIsLedgerReady,
  selectItemNames,
  selectListedDays,
  selectMainAccountId,
  selectOpenDay,
} from '@apps/runway/store/selectors/runwaySelectors';

const NO_WAITING: WaitingMoveInput[] = [];

const selectToday = (_state: RootState, today: number) => today;

const NO_TICKED: TickedMove[] = [];

const selectConfirmed = createSelector(
  [selectListedDays],
  (listed) => listed.confirmed,
);

const SHALLOW = {
  memoize: lruMemoize,
  memoizeOptions: { equalityCheck: shallowEqual },
};

const selectTickedMoves = createSelector(
  [
    selectConfirmed,
    selectAllCards,
    createSelector(
      [
        (state: RootState, today: number) =>
          selectConfirmed(state, today).map((entry) =>
            selectOpenDay(state, entry.dayKey),
          ),
      ],
      (days) => [...days],
      SHALLOW,
    ),
    createSelector(
      [
        (state: RootState, today: number) =>
          selectConfirmed(state, today).map((entry) =>
            selectDayMoveState(state, today, entry.dayKey),
          ),
      ],
      (states) => [...states],
      SHALLOW,
    ),
    createSelector(
      [
        (state: RootState, today: number) =>
          selectConfirmed(state, today).map((entry) =>
            selectPayTransfers(state, today, entry.dayKey),
          ),
      ],
      (plans) => [...plans],
      SHALLOW,
    ),
  ],
  (confirmed, cards, days, states, plans): TickedMove[] =>
    confirmed.flatMap((entry, index) => {
      const day = days[index];
      const { done, moved, matched, recorded } = states[index];
      return (day?.doneLineIds ?? []).flatMap((lineId): TickedMove[] => {
        const note = day?.moveNotes[lineId];
        const hop = plans[index].transfers.find(
          (transfer) => transfer.lineId === lineId,
        );
        const toAccountId = note?.toAccountId ?? hop?.toAccountId;
        const cents = note?.cents ?? hop?.cents;
        if (!done.has(lineId) || !toAccountId || cents === undefined) return [];
        const id = toTickRef(entry.dayKey, lineId);
        const recordedCards = recorded.get(id) ?? new Map<string, number>();
        return [
          {
            id,
            fromAccountId: note?.fromAccountId ?? hop?.fromAccountId ?? null,
            toAccountId,
            cents: Math.max(0, cents - (moved.get(id) ?? 0)),
            matchedCents: Math.min(cents, matched.get(id) ?? 0),
            tickedOn: note ? todayAsUtcDate(note.tickedAt) : entry.on,
            dayOn: entry.on,
            // What was ticked, so it never grows as the plan is worked again.
            cardParts: cards.flatMap((card) => {
              const held = note
                ? getNotedCardCents(note.parts, getCardName(card, cards))
                : (hop?.parts ?? []).reduce(
                    (total, part) =>
                      part.itemId === card.id ? total + part.cents : total,
                    0,
                  );
              // A recorded move carries its own money.
              const left = held - (recordedCards.get(card.id) ?? 0);
              return left > 0 ? [{ cardId: card.id, cents: left }] : [];
            }),
          },
        ];
      });
    }),
);

/** A recorded card move goes through the same path as a tick, so every screen leaves the same amount. */
const selectMovesWithRecords = createSelector(
  [selectTickedMoves, selectOpenRecords],
  (ticked, records): TickedMove[] => [
    ...ticked,
    ...records.map((record) =>
      toRecordedMove(record, todayAsUtcDate(record.createdAt)),
    ),
  ],
);

const selectAccountSharesMoved = createSelector(
  [
    selectLevel,
    selectAccountShares,
    selectAccounts,
    (state: RootState) => state.runway.accountBalances,
    selectAllPurchases,
    selectAllCards,
    (state: RootState) => state.runway.moves,
    (state: RootState, today: number) =>
      selectLevel(state) === 'link' && selectIsLedgerReady(state)
        ? selectMovesWithRecords(state, today)
        : NO_TICKED,
    selectMainAccountId,
    selectToday,
  ],
  (
    level,
    shares,
    accounts,
    balances,
    purchases,
    cards,
    moves,
    ticked,
    mainAccountId,
    today,
  ): AccountShares =>
    level !== 'link'
      ? shares
      : applyMovedMoney(shares, {
          accounts: accounts.map((account) => ({
            id: account.id,
            balanceOn: account.balanceOn,
            isFromBank: hasBankBalance(account, balances),
          })),
          purchases,
          ticked,
          recordedPayments: moves.flatMap((move) =>
            move.kind === 'cardPayment' &&
            move.refId !== null &&
            !move.reversesMoveId &&
            !moves.some((other) => other.reversesMoveId === move.id)
              ? [
                  {
                    cardId: move.refId,
                    cents: move.payload.amountCents,
                    on: move.date,
                  },
                ]
              : [],
          ),
          cards: cards.map((card) => ({
            id: card.id,
            payFromId: resolvePayFromAccountId(card.payFromAccountId, accounts),
          })),
          holderById: getHolderById(accounts),
          mainAccountId,
          today,
        }),
);

/** At Link, the transfers each card's money still needs, less what the bank shows and what has been ticked as moved. */
export const selectCardMoveRows = createCardMoveRows((state) =>
  selectAccountSharesMoved(state, todayAsUtcDate()),
);

/** The transfers between two accounts still to make at Link: a payday's hops not ticked inside their window and the moves of money between two accounts no bank transfer has reached. */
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
  ],
  (
    level,
    payday,
    todos,
    moves,
    itemNames,
    cardRows,
    cards,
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
    return [...paydayMoves, ...todoMoves, ...cardMoves];
  },
);

/** The account shares as they stand once money already moved is counted where it is, then the transfers still to make. */
export const selectAccountSharesWaiting = createSelector(
  [selectAccountSharesMoved, selectWaitingMoveInputs],
  applyWaitingMoves,
);
