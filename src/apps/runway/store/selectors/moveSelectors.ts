import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { keepOpenAccountId } from '@apps/runway/engine/accounts';
import type { ListedDays } from '@apps/runway/engine/depositDays';
import {
  getDayMoveContext,
  getNextIncomeOn,
  type DayMovesInput,
} from '@apps/runway/engine/moveTick';
import {
  getAccountMoves,
  getMoveWindow,
  type AccountMove,
} from '@apps/runway/engine/moves';
import {
  getPayTransfers,
  NO_TRANSFERS,
  type PayTransfer,
  type PayTransfersPlan,
} from '@apps/runway/engine/payTransfers';
import { selectLedgerOnlyBalances as selectBalances } from '@apps/runway/store/selectors/balanceSelectors';
import { selectCardMoveInputs } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectCardsWithBankDue } from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccountPairs,
  selectAccounts,
  selectBillPayments,
  selectEffectiveSplit,
  selectListedDays,
  selectMainAccountId,
  selectOpenRoutes,
  type AccountPairEntry,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { toHopView } from '@apps/runway/utils/moveText';
import type { Cents, DateOnly } from '@apps/runway/types';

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
const NO_DONE: string[] = [];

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
const selectSplitOfDay = (state: RootState, _today: number, dayKey: string) =>
  selectEffectiveSplit(state, dayKey);

/** The transfers one confirmed pay asks for, hop by hop with their codes, and what stays in the account it landed in; empty when the day is not confirmed or no account is named. */
export const selectPayTransfers = createSelector(
  [
    selectAccounts,
    selectAccountMoves,
    selectMoveContext,
    selectOpenRoutes,
    selectMainAccountId,
    selectSplitOfDay,
    selectDayKey,
  ],
  (
    accounts,
    moves,
    context,
    routes,
    mainAccountId,
    split,
    dayKey,
  ): PayTransfersPlan => {
    if (!context || accounts.length === 0) return NO_TRANSFERS;
    const landingAccountId =
      keepOpenAccountId(context.payAccountId, accounts) ?? mainAccountId;
    return getPayTransfers({
      dayKey,
      accounts,
      routes,
      landingAccountId,
      mainAccountId,
      moves,
      windowBillPayFrom: context.windowBillPayFrom,
      lines: (split?.lines ?? [])
        .filter((line) => !line.repaysFree)
        .map((line) => ({
          itemId: line.itemId,
          name: line.costName ?? line.name,
          cents: line.cents,
        })),
      freeToSpendCents: split?.freeToSpendCents ?? 0,
      accountNameById: Object.fromEntries(
        accounts.map((account) => [
          account.id,
          getAccountMoveName(account, accounts),
        ]),
      ),
    });
  },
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
  return latest
    ? getMoveWindow(
        latest.arrivedOn ?? latest.on,
        getNextIncomeOn(listed, latest),
      ).end
    : null;
};

const selectLatestDone = (state: RootState, today: number) => {
  const latest = selectLatestConfirmed(state, today);
  return (
    state.runway.days.find((day) => day.id === latest?.dayKey)?.doneLineIds ??
    NO_DONE
  );
};

export const getDayWindow = (listed: ListedDays, dayKey: string) => {
  const entry = listed.confirmed.find((day) => day.dayKey === dayKey);
  return entry
    ? getMoveWindow(entry.arrivedOn ?? entry.on, getNextIncomeOn(listed, entry))
    : null;
};

/** What paired moves along a transfer's route have already carried inside its payday's window. */
export const getMovedCents = (
  pairs: readonly AccountPairEntry[],
  window: { start: number; end: number } | null,
  hop: Pick<PayTransfer, 'fromAccountId' | 'toAccountId'>,
  exceptId: string | null = null,
): Cents =>
  window === null
    ? 0
    : pairs
        .filter(
          ({ out, into, kind }) =>
            kind === 'transfer' &&
            into.id !== exceptId &&
            into.accountId === hop.toAccountId &&
            (hop.fromAccountId === null ||
              out.accountId === hop.fromAccountId) &&
            into.date >= window.start &&
            into.date < window.end,
        )
        .reduce((sum, { into }) => sum - into.amountCents, 0);

// Moved in full yet unticked is the person's untick, so the whole amount stands.
export const getLeftCents = (cents: Cents, movedCents: Cents): Cents =>
  movedCents < cents ? cents - movedCents : cents;

/** The latest confirmed day's transfers still to do: unticked, and only while the window to the next income day is open. */
export const selectHomeMoves = createSelector(
  [
    selectLatestConfirmed,
    selectLatestMoves,
    selectLatestEnd,
    selectLatestDone,
    (_state: RootState, today: number) => today,
    selectListedDays,
    selectAccountPairs,
  ],
  (latest, moves, end, done, today, listed, pairs): HomeMoves | null => {
    if (!latest || end === null || end <= today) return null;
    const window = getDayWindow(listed, latest.dayKey);
    const open = moves
      .filter((move) => !done.includes(move.lineId))
      .map((move) => ({
        ...move,
        cents: getLeftCents(move.cents, getMovedCents(pairs, window, move)),
      }));
    return open.length === 0 ? null : { dayKey: latest.dayKey, moves: open };
  },
);

export interface MoveTick {
  dayKey: string;
  lineId: string;
  /** Ticks already on the day, which a tick is added to. */
  doneIds: readonly string[];
  isDone: boolean;
  /** The transfer as it stands, for the note sealed with the tick. */
  transfer: PayTransfer;
}

const toTick = (
  state: RootState,
  dayKey: string,
  transfer: PayTransfer,
): MoveTick => {
  const doneIds =
    state.runway.days.find((entry) => entry.id === dayKey)?.doneLineIds ??
    NO_DONE;
  return {
    dayKey,
    lineId: transfer.lineId,
    doneIds,
    isDone: doneIds.includes(transfer.lineId),
    transfer,
  };
};

/** The checklist item that moving money into this account on this date is: the confirmed income day whose transfers include a hop into the account (from `fromAccountId` when it fits) and whose window holds the date. */
export const selectMoveTick = (
  state: RootState,
  today: number,
  accountId: string,
  on: number,
  fromAccountId: string | null = null,
): MoveTick | null => {
  const listed = selectListedDays(state, today);
  const found = listed.confirmed.flatMap((entry) => {
    const { start, end } = getMoveWindow(
      entry.arrivedOn ?? entry.on,
      getNextIncomeOn(listed, entry),
    );
    if (on < start || on >= end) return [];
    const hops = selectPayTransfers(state, today, entry.dayKey).transfers;
    const hop =
      hops.find(
        (candidate) =>
          candidate.toAccountId === accountId &&
          candidate.fromAccountId === fromAccountId,
      ) ??
      hops.find(
        (candidate) =>
          candidate.toAccountId === accountId &&
          (fromAccountId === null || candidate.fromAccountId === null),
      );
    return hop ? [toTick(state, entry.dayKey, hop)] : [];
  });
  return found[0] ?? null;
};

/** The checklist item a transfer code names, among the confirmed days loaded; the newest day first. */
export const selectCodeTick = (
  state: RootState,
  today: number,
  codes: readonly string[],
): MoveTick | null =>
  selectListedDays(state, today)
    .confirmed.flatMap((entry) =>
      selectPayTransfers(state, today, entry.dayKey)
        .transfers.filter(
          (hop) => hop.code !== null && codes.includes(hop.code),
        )
        .map((hop) => toTick(state, entry.dayKey, hop)),
    )
    .at(0) ?? null;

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
