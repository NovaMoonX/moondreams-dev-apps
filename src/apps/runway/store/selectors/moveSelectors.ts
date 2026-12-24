import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectAccountShares } from '@apps/runway/store/selectors/accountShareSelectors';
import { createSelector, lruMemoize } from '@reduxjs/toolkit';
import { shallowEqual } from 'react-redux';

import type { RootState } from '@/store';
import type { ListedDays } from '@apps/runway/engine/depositDays';
import {
  getDayMoveContext,
  getNextIncomeOn,
  type DayMovesInput,
} from '@apps/runway/engine/moveTick';
import {
  getDoneLines,
  getPaydayTransfers,
  getMovedByLine,
  getRecordedTicks,
  type DayTickLists,
  type PaydayMoves,
} from '@apps/runway/engine/moveDone';
import {
  getAccountMoves,
  getMoveWindow,
  type AccountMove,
} from '@apps/runway/engine/moves';
import {
  toTickRef,
  type PayTransfer,
  type PayTransfersPlan,
  getOpenTransfer,
} from '@apps/runway/engine/payTransfers';
import { selectLedgerOnlyBalances as selectBalances } from '@apps/runway/store/selectors/balanceSelectors';
import {
  selectCardDueOnByCard,
  selectCardMoveInputs,
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import {
  getExpiredRecordIds,
  getRecordedByLine,
} from '@apps/runway/engine/movedMoney';
import { hasBankBalance } from '@apps/runway/engine/accounts';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectCardsWithBankDue } from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { selectHolderClaimedPurchaseIds } from '@apps/runway/store/selectors/holderMoveSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccountPairs,
  selectAccounts,
  selectIsLedgerReady,
  selectBillPayments,
  selectEffectiveSplit,
  selectListedDays,
  selectMainAccountId,
  selectOpenDay,
  selectOpenRoutes,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { toHopView } from '@apps/runway/utils/moveText';
import type { DateOnly } from '@apps/runway/types';

const selectVersions = (state: RootState) => state.runway.versions;
const selectMoves = (state: RootState) => state.runway.moves;
const selectStartDate = (state: RootState) => state.runway.plan?.startDate ?? 0;
const selectBankDueInputs = createSelector(
  [
    selectBankOwedByCard,
    (state: RootState) => state.runway.cardStatements,
    (state: RootState) => state.runway.links,
    (state: RootState) => state.runway.startedPayments,
    (state: RootState) => state.runway.purchases,
  ],
  (owed, cardStatements, links, started, purchases) => ({
    owed,
    runway: { cardStatements, links },
    started,
    purchases,
  }),
);
const selectDayKey = (_state: RootState, _today: number, dayKey: string) =>
  dayKey;

const NO_MOVES: AccountMove[] = [];
const NO_TRANSFER_LIST: PayTransfer[] = [];
const NO_TICKS: DayTickLists = {
  doneLineIds: [],
  handDoneLineIds: [],
  handUndoneLineIds: [],
};

/** What every confirmed day's moves are worked out from. */
const selectDayMovesInput = createSelector(
  [
    selectListedDays,
    selectBillPayments,
    selectAccounts,
    selectCardsWithBankDue,
    selectBalances,
    selectLevel,
    selectVersions,
    selectMoves,
    selectStartDate,
    selectBankDueInputs,
    selectCardMoveInputs,
    (_state: RootState, today: number) => today,
  ],
  (
    listed,
    billPayments,
    accounts,
    allCards,
    balances,
    level,
    versions,
    moves,
    startDate,
    bankDue,
    cardMoves,
    today,
  ): DayMovesInput => ({
    listed,
    billPayments,
    accounts,
    allCards,
    reserveByCard: balances.reserveByCard,
    level,
    versions,
    moves,
    startDate,
    bankDue,
    cardMoves,
    today,
  }),
);

const selectMoveContext = createSelector(
  [selectDayMovesInput, selectDayKey],
  (input, dayKey) => getDayMoveContext(input, dayKey),
);

/** The money to move into each pull account after one confirmed income day, soonest needed first; empty when the day is not confirmed. */
export const selectAccountMoves = createSelector(
  [selectAccounts, selectMoveContext],
  (accounts, context): AccountMove[] =>
    context === null || accounts.length === 0
      ? NO_MOVES
      : getAccountMoves({
          accounts,
          dayOn: context.dayOn,
          nextIncomeOn: context.nextIncomeOn,
          payAccountId: context.payAccountId,
          today: context.today,
          bills: context.bills,
          cards: context.cards,
          cardMoves: context.cardMoves,
        }),
);
const getEntryWindow = (
  listed: ListedDays,
  entry: ListedDays['confirmed'][number],
) => getMoveWindow(entry.arrivedOn ?? entry.on, getNextIncomeOn(listed, entry));

const selectSplitOfDay = (state: RootState, _today: number, dayKey: string) =>
  selectEffectiveSplit(state, dayKey);

const selectDayWindow = createSelector(
  [selectListedDays, selectDayKey],
  (listed, dayKey) => {
    const entry = listed.confirmed.find((day) => day.dayKey === dayKey);
    return entry ? getEntryWindow(listed, entry) : null;
  },
);

/**
 * The transfers one confirmed pay asks for, hop by hop with their codes, and what stays in the account it landed in;
 * empty when the day is not confirmed or no account is named. A hop's amount is what it asked before any matched
 * transfer reached the bank, so what is left is that less what has been matched to it.
 */
export const selectPayTransfers = createSelector(
  [
    selectDayMovesInput,
    selectDayWindow,
    selectOpenRoutes,
    selectMainAccountId,
    selectSplitOfDay,
    selectDayKey,
    selectAccountPairs,
    selectHolderClaimedPurchaseIds,
    selectAccountShares,
  ],
  (
    input,
    window,
    routes,
    mainAccountId,
    split,
    dayKey,
    pairs,
    claimedIds,
    shares,
  ): PayTransfersPlan =>
    getPaydayTransfers(input, {
      dayKey,
      window,
      routes,
      mainAccountId,
      split,
      accountNameById: Object.fromEntries(
        input.accounts.map((account) => [
          account.id,
          getAccountMoveName(account, input.accounts),
        ]),
      ),
      pairs,
      claimedIds,
      shares: shares.accounts,
    }),
);

export interface HomeMoves {
  dayKey: string;
  moves: PayTransfer[];
}

const selectLatestConfirmed = (state: RootState, today: number) =>
  selectListedDays(state, today).confirmed[0] ?? null;

const selectLatestMoves = (state: RootState, today: number) => {
  const latest = selectLatestConfirmed(state, today);
  return latest
    ? selectPayTransfers(state, today, latest.dayKey).transfers
    : NO_TRANSFER_LIST;
};

const selectLatestEnd = (state: RootState, today: number) => {
  const listed = selectListedDays(state, today);
  const latest = listed.confirmed[0];
  return latest ? getEntryWindow(listed, latest).end : null;
};

/** Each confirmed day's transfers with its window, newest first; the same array while none of them changed. */
const selectPaydayMoves = createSelector(
  [
    selectListedDays,
    (state: RootState, today: number) =>
      selectListedDays(state, today).confirmed.map((entry) =>
        selectPayTransfers(state, today, entry.dayKey),
      ),
  ],
  (listed, plans): (PaydayMoves & { hops: readonly PayTransfer[] })[] =>
    listed.confirmed.map((entry, index) => ({
      dayKey: entry.dayKey,
      ...getEntryWindow(listed, entry),
      hops: plans[index].transfers,
    })),
  { memoize: lruMemoize, memoizeOptions: { equalityCheck: shallowEqual } },
);

const selectMovedByLine = createSelector(
  [selectAccountPairs, selectPaydayMoves, selectHolderClaimedPurchaseIds],
  getMovedByLine,
);

const selectRecordedTicks = createSelector(
  [selectAllPurchases],
  getRecordedTicks,
);

const selectConfirmedDays = createSelector(
  [
    selectListedDays,
    (state: RootState) => state.runway.days,
    (state: RootState) => state.runway.historyDays,
  ],
  (listed, days, historyDays) =>
    listed.confirmed.map(({ dayKey, on }) => ({
      dayKey,
      on,
      day:
        days.find((entry) => entry.id === dayKey) ??
        historyDays.find((entry) => entry.id === dayKey) ??
        null,
    })),
);

/** The card moves recorded for the current due days that the bank has not shown and that have not run out. */
export const selectOpenRecords = createSelector(
  [
    selectCardMovesSaved,
    selectLandedMoveIds,
    selectCardDueOnByCard,
    selectConfirmedDays,
    selectAccounts,
    (state: RootState) => state.runway.accountBalances,
    selectAllPurchases,
    selectIsLedgerReady,
    (_state: RootState, today: number) => today,
  ],
  (
    saved,
    landed,
    dueOnByCard,
    days,
    accounts,
    balances,
    purchases,
    isReady,
    today,
  ) => {
    const open = saved.records.filter(
      (record) =>
        !landed.has(record.id) && record.dueOn === dueOnByCard[record.cardId],
    );
    if (!isReady) return open;
    const expired = getExpiredRecordIds(open, {
      accounts: accounts.map((account) => ({
        id: account.id,
        balanceOn: account.balanceOn,
        isFromBank: hasBankBalance(account, balances),
      })),
      purchases,
      today,
      ticked: days.flatMap(({ dayKey, on, day }) =>
        (day?.doneLineIds ?? []).flatMap((lineId) => {
          const note = day?.moveNotes[lineId];
          return note
            ? [
                {
                  id: toTickRef(dayKey, lineId),
                  fromAccountId: note.fromAccountId,
                  toAccountId: note.toAccountId,
                  cents: note.cents,
                  matchedCents: 0,
                  tickedOn: todayAsUtcDate(note.tickedAt),
                  dayOn: on,
                  cardParts: [],
                },
              ]
            : [];
        }),
      ),
    });
    return open.filter((record) => !expired.has(record.id));
  },
);

const selectRecordedByLine = createSelector(
  [selectOpenRecords, selectPaydayMoves, selectConfirmedDays],
  (records, paydays, days) =>
    getRecordedByLine(
      records,
      paydays.map((payday) => {
        const day = days.find((entry) => entry.dayKey === payday.dayKey)?.day;
        return {
          ...payday,
          tickedAt: Object.fromEntries(
            (day?.doneLineIds ?? []).flatMap((lineId) => {
              const note = day?.moveNotes[lineId];
              return note ? [[lineId, note.tickedAt]] : [];
            }),
          ),
        };
      }),
    ),
);

export interface DayMoveState {
  /** The lines of the day's checklist that are done. */
  done: ReadonlySet<string>;
  /** The money matched or recorded as moved toward each transfer, by `toTickRef`. */
  moved: ReadonlyMap<string, number>;
  /** The money matched alone. */
  matched: ReadonlyMap<string, number>;
  /** What was recorded as moved toward each transfer, by card. */
  recorded: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

export const selectDayMoveState = createSelector(
  [
    (state: RootState, _today: number, dayKey: string) =>
      selectOpenDay(state, dayKey),
    selectPayTransfers,
    selectMovedByLine,
    selectRecordedTicks,
    selectRecordedByLine,
    selectDayKey,
  ],
  (day, plan, matched, ticks, recorded, dayKey): DayMoveState => {
    // The bank may be showing the recorded money itself, so the two are never added.
    const moved = [...recorded].reduce(
      (byLine, [ref, cards]) =>
        byLine.set(
          ref,
          Math.max(
            byLine.get(ref) ?? 0,
            [...cards.values()].reduce((sum, cents) => sum + cents, 0),
          ),
        ),
      new Map(matched),
    );
    return {
      done: getDoneLines({
        dayKey,
        lists: day ?? NO_TICKS,
        hops: plan.transfers,
        moved,
        recorded: ticks,
      }),
      moved,
      matched,
      recorded,
    };
  },
);

/** The latest confirmed day's transfers still to do, only while the window to the next income day is open. */
export const selectHomeMoves = createSelector(
  [
    selectLatestConfirmed,
    selectLatestMoves,
    selectLatestEnd,
    (state: RootState, today: number) => {
      const latest = selectLatestConfirmed(state, today);
      return latest ? selectDayMoveState(state, today, latest.dayKey) : null;
    },
    (_state: RootState, today: number) => today,
  ],
  (latest, moves, end, state, today): HomeMoves | null => {
    if (!latest || !state || end === null || end <= today) return null;
    const open = moves.flatMap((move) => {
      if (state.done.has(move.lineId)) return [];
      const ref = toTickRef(latest.dayKey, move.lineId);
      const left = getOpenTransfer(
        move,
        state.moved.get(ref) ?? 0,
        state.recorded.get(ref),
      );
      return left === null ? [] : [left];
    });
    return open.length === 0 ? null : { dayKey: latest.dayKey, moves: open };
  },
);

export interface CodeHit {
  code: string;
  dayKey: string;
  /** The day the pay arrived, else its date. */
  dayOn: DateOnly;
  cents: number;
  fromName: string | null;
  toName: string;
}

const NO_HITS: CodeHit[] = [];

/** The paydays loaded whose transfers used one of these codes, newest first: a confirmed day's plan as it stands, or the note sealed when its transfer was ticked, which wins when both name the code. */
export const selectCodeHits = (
  state: RootState,
  today: number,
  codes: readonly string[],
): CodeHit[] => {
  if (codes.length === 0) return NO_HITS;
  const accounts = selectAccounts(state);
  const noted = [...state.runway.days, ...state.runway.historyDays]
    .filter((day) => day.status === 'confirmed')
    .flatMap((day) =>
      Object.values(day.moveNotes).flatMap((note): CodeHit[] =>
        note.code !== null && codes.includes(note.code)
          ? [
              {
                code: note.code,
                dayKey: day.id,
                dayOn: day.arrivedOn ?? day.expectedOn,
                cents: note.cents,
                fromName: note.fromName,
                toName: note.toName,
              },
            ]
          : [],
      ),
    );
  const live = selectListedDays(state, today).confirmed.flatMap((day) =>
    selectPayTransfers(state, today, day.dayKey)
      .transfers.flatMap((hop) =>
        hop.code !== null && codes.includes(hop.code)
          ? [{ ...hop, code: hop.code }]
          : [],
      )
      .map((hop): CodeHit => {
        const view = toHopView(hop, accounts);
        return {
          code: hop.code,
          dayKey: day.dayKey,
          dayOn: day.arrivedOn ?? day.on,
          cents: hop.cents,
          fromName: view.fromName,
          toName: view.toName,
        };
      }),
  );
  return [...noted, ...live]
    .filter(
      (hit, index, all) =>
        all.findIndex(
          (other) => other.dayKey === hit.dayKey && other.code === hit.code,
        ) === index,
    )
    .sort((a, b) => b.dayOn - a.dayOn);
};
