import {
  getHistory,
  type ClosingState,
  type History,
} from '@apps/runway/engine/closings';
import type { DateOnly } from '@apps/runway/types';

/** How the history stands: `loading` until the plan and the closing it points to are read, then what `getHistory` says. */
export type HistoryView = { status: 'loading' } | History;

export interface HistoryViewInput {
  isPlanLoaded: boolean;
  startDate: DateOnly | null;
  dirtyFrom: string | null;
  closing: ClosingState | null;
  closingFor: string | null;
  loadDay: DateOnly | null;
  failedRebuild: string | null;
}

const LOADING: HistoryView = { status: 'loading' };

/** The `dirtyFrom` a closing read is keyed on. */
export const toClosingKey = (dirtyFrom: string | null) => dirtyFrom ?? 'none';

/**
 * The history the app wants to read. A closing that is stale or behind is left to the server to rebuild while an
 * older one still applies: the window then starts after that one, wider but summing to the same figures, so only a
 * plan with no closing to fall back on waits for a rebuild here.
 */
export function readHistory(input: HistoryViewInput): HistoryView {
  if (
    !input.isPlanLoaded ||
    input.loadDay === null ||
    input.closingFor !== toClosingKey(input.dirtyFrom)
  ) {
    return LOADING;
  }
  const base = {
    startDate: input.startDate,
    dirtyFrom: input.dirtyFrom,
    closing: input.closing,
    today: input.loadDay,
  };
  const history = getHistory({ ...base, hasFailed: false });
  const isSettled =
    history.status !== 'building' ||
    (history.need.validMonth === null &&
      input.failedRebuild !== JSON.stringify(history.need));
  const result = isSettled ? history : getHistory({ ...base, hasFailed: true });
  return result;
}
