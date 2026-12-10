import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  getDayAccountMoves,
  getMoveLineId,
  getMoveTick,
  getNextIncomeOn,
  type MoveTick,
} from '@apps/runway/engine/moveTick';
import { getMoveWindow, type AccountMove } from '@apps/runway/engine/moves';
import { selectLedgerOnlyBalances as selectBalances } from '@apps/runway/store/selectors/balanceSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectCardsWithBankDue } from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectBillPayments,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';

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
const NO_DONE: string[] = [];

/** The money to move into each pull account after one confirmed income day, soonest needed first; empty when the day is not confirmed. */
export const selectAccountMoves = createSelector(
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
    selectDayKey,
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
    bankDueInputs,
    dayKey,
    today,
  ): AccountMove[] =>
    getDayAccountMoves(
      {
        listed,
        billPayments,
        accounts,
        allCards,
        reserveByCard: balances.reserveByCard,
        level,
        versions,
        moves,
        startDate,
        bankDue: bankDueInputs,
        today,
      },
      dayKey,
    ),
);

export interface HomeMoves {
  dayKey: string;
  moves: AccountMove[];
}

const selectLatestConfirmed = (state: RootState, today: number) =>
  selectListedDays(state, today).confirmed[0] ?? null;

const selectLatestMoves = (state: RootState, today: number) => {
  const latest = selectLatestConfirmed(state, today);
  return latest ? selectAccountMoves(state, today, latest.dayKey) : NO_MOVES;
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

/** The latest confirmed day's moves still to do: unticked, and only while the window to the next income day is open. */
export const selectHomeMoves = createSelector(
  [
    selectLatestConfirmed,
    selectLatestMoves,
    selectLatestEnd,
    selectLatestDone,
    (_state: RootState, today: number) => today,
  ],
  (latest, moves, end, done, today): HomeMoves | null => {
    if (!latest || end === null || end <= today) return null;
    const open = moves.filter(
      (move) => !done.includes(getMoveLineId(move.accountId)),
    );
    return open.length === 0 ? null : { dayKey: latest.dayKey, moves: open };
  },
);

/** The checklist item that moving money into this account on this date is: the confirmed income day whose moves include the account and whose window holds the date. */
export const selectMoveTick = (
  state: RootState,
  today: number,
  accountId: string,
  on: number,
): MoveTick | null =>
  getMoveTick(
    {
      listed: selectListedDays(state, today),
      billPayments: selectBillPayments(state, today),
      accounts: selectAccounts(state),
      allCards: selectCardsWithBankDue(state),
      reserveByCard: selectBalances(state).reserveByCard,
      level: selectLevel(state),
      versions: selectVersions(state),
      moves: selectMoves(state),
      startDate: selectStartDate(state),
      bankDue: selectBankDueInputs(state),
      today,
    },
    state.runway.days,
    accountId,
    on,
  );
