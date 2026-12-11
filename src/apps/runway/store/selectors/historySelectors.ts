import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import type { ClosingState } from '@apps/runway/engine/closings';
import {
  pickListenFrom,
  readHistory,
  type HistoryView,
} from '@apps/runway/store/historyView';
import type { DateOnly } from '@apps/runway/types';

/** The history the app wants: what `readHistory` makes of the plan and the closing read for it. */
export const selectHistory = createSelector(
  [
    (state: RootState) => state.runway.isLoaded && state.runway.plan !== null,
    (state: RootState) => state.runway.plan?.startDate ?? null,
    (state: RootState) => state.runway.plan?.dirtyFrom ?? null,
    (state: RootState) => state.runway.closing,
    (state: RootState) => state.runway.closingFor,
    (state: RootState) => state.runway.loadDay,
    (state: RootState) => state.runway.failedRebuild,
  ],
  (
    isPlanLoaded,
    startDate,
    dirtyFrom,
    closing,
    closingFor,
    loadDay,
    failedRebuild,
  ): HistoryView =>
    readHistory({
      isPlanLoaded,
      startDate,
      dirtyFrom,
      closing,
      closingFor,
      loadDay,
      failedRebuild,
    }),
);

/** Where the shown window starts, or null until one is read. */
export const selectRecentFrom = (state: RootState): DateOnly | null =>
  state.runway.shown?.from ?? null;

/** The closing the shown window is added to; null when none applies or none is shown yet. */
export const selectClosingBase = (state: RootState): ClosingState | null =>
  state.runway.shown?.closing ?? null;

/** True once a window and its closing are read and shown; it stays true while a later one loads. */
export const selectIsWindowLoaded = (state: RootState) =>
  state.runway.shown !== null;

/** Where the listeners read from (`pickListenFrom`), so neither the plan nor a closing read holds them up. */
export const selectListenFrom = (state: RootState): DateOnly | null =>
  pickListenFrom(
    selectHistory(state),
    state.runway.shown?.from ?? null,
    state.runway.guessFrom,
  );

/** The rebuild the history is waiting for as a string that changes only when the work does, or '' when none is. */
export const selectRebuildNeedKey = (state: RootState): string => {
  const history = selectHistory(state);
  return history.status === 'building' ? JSON.stringify(history.need) : '';
};
