import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  coverBalances,
  getBillCover,
  planAllBillPayments,
  type CoveredBalances,
} from '@apps/runway/engine/figures';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  selectLedgerOnlyBalances,
  selectBankBacking,
} from '@apps/runway/store/selectors/balanceSelectors';
import { selectUsableSnapshot } from '@apps/runway/store/selectors/figuresSnapshotSelectors';
import {
  selectBillPayments,
  selectBillProgress,
  selectBills,
  selectComingDays,
  selectIsLedgerReady,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';

export type { CoveredBalances };

const selectToday = () => todayAsUtcDate();

/** The server's stored figures until the ledger is first read, while they still describe the plan; null otherwise, so every figure below is the phone's own from then on, even while a later window loads. */
export const selectHeadStart = (state: RootState) =>
  state.runway.isHeadStartOver || selectIsLedgerReady(state)
    ? null
    : (selectUsableSnapshot(state, todayAsUtcDate())?.figures ?? null);

/** What Free to Spend sets aside for bills its pays won't carry in time, from the phone's own ledger. */
export const selectOwnBillCover = createSelector(
  [
    selectLedgerOnlyBalances,
    (state: RootState) => selectBills(state, todayAsUtcDate()),
    (state: RootState) => selectBillPayments(state, todayAsUtcDate()),
    (state: RootState) => selectComingDays(state, todayAsUtcDate()),
    selectToday,
  ],
  getBillCover,
);

/** The plan as it reads once this pay is off it: the pays left, what they carry for each bill, and what Free to Spend then holds for the bills and keeps. */
export const selectPlanWithoutPay = createSelector(
  [
    (state: RootState) => selectBills(state, todayAsUtcDate()),
    (state: RootState) => selectComingDays(state, todayAsUtcDate()),
    selectStance,
    selectBillProgress,
    selectToday,
    (state: RootState) => state.runway.plan?.startDate ?? null,
    (state: RootState) => state.runway.days,
    (state: RootState) => state.runway.versions,
    selectLedgerOnlyBalances,
    (_state: RootState, dayKey: string) => dayKey,
  ],
  (
    bills,
    allDays,
    stance,
    progress,
    today,
    startDate,
    days,
    versions,
    balances,
    dayKey,
  ) => {
    const comingDays = allDays.filter((day) => day.dayKey !== dayKey);
    const payments = planAllBillPayments(
      bills,
      comingDays,
      stance,
      progress,
      today,
      startDate,
      days.filter((day) => day.id !== dayKey),
      versions,
    );
    const cover = getBillCover(balances, bills, payments, comingDays, today);
    return {
      comingDays,
      payments,
      cover,
      freeCents: balances.freeToSpendCents - cover.coveredCents,
    };
  },
);

const selectOwnBalances = createSelector(
  [selectLedgerOnlyBalances, selectOwnBillCover],
  coverBalances,
);

export const selectBillCover = (state: RootState) =>
  selectHeadStart(state)?.billCover ?? selectOwnBillCover(state);

/** Every balance summed from the ledger and never stored, with the bills Free to Spend covers held for them; until the ledger is read, the server's stored figures. */
export const selectBalances = (state: RootState): CoveredBalances =>
  selectHeadStart(state)?.balances ?? selectOwnBalances(state);

/** Whether Free to Spend comes from the account balances; until the ledger is read, the server's stored answer. */
export const selectDrawnBankBacking = (state: RootState) =>
  selectHeadStart(state)?.bankBacking ?? selectBankBacking(state);

export const selectAllMoneyCents = (state: RootState) =>
  selectBalances(state).moneyOnHandCents;

export const selectFreeToSpend = (state: RootState) =>
  selectBalances(state).freeToSpendCents;

/** Free to Spend as a mark's words may speak of it; null for a plan that never said what it holds. */
export const selectSpokenFree = (state: RootState) => {
  const { isStarted, hasMoney, freeToSpendCents } = selectBalances(state);
  return isStarted && hasMoney ? freeToSpendCents : null;
};

/** What one envelope has been assigned since the starting point. */
export const selectEnvelopeFigure = (state: RootState, itemId: string) =>
  selectLedgerOnlyBalances(state).assignedByItem[itemId] ?? 0;

/** What a place holds now; null is Free to Spend. */
export const selectHeldBy = (state: RootState, placeId: string | null) =>
  placeId === null
    ? selectFreeToSpend(state)
    : selectEnvelopeFigure(state, placeId);
