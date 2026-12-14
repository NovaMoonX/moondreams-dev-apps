import {
  getHistory,
  getLastClosableMonth,
  getMonthStart,
  type ClosingState,
  type History,
} from '@apps/runway/engine/closings';
import { DAY_MS } from '@apps/runway/engine/dates';
import { RECENT_DAYS_WINDOW } from '@apps/runway/engine/engineConstants';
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

/** How far a guessed read may start before the wanted window and still be kept, so a right guess never restarts the reads. */
export const GUESS_SLACK_DAYS = 62;

/**
 * Where the reads start before the history is known: the window this device last showed, else the start of the last
 * month a closing may cover, which is on or before where a plan whose closings are current starts.
 */
export function guessListenFrom(
  remembered: DateOnly | null,
  today: DateOnly,
): DateOnly {
  const isUsable =
    remembered !== null &&
    remembered <= today &&
    today - remembered <= (RECENT_DAYS_WINDOW + GUESS_SLACK_DAYS) * DAY_MS;
  return isUsable ? remembered : getMonthStart(getLastClosableMonth(today));
}

/**
 * Where the listeners read from. Before the history is known it is the window shown, else the guess; once it is known,
 * a guess that starts on or a little before the wanted window is kept, since reading from it holds all of the window.
 */
export function pickListenFrom(
  history: HistoryView,
  shownFrom: DateOnly | null,
  guessFrom: DateOnly | null,
): DateOnly | null {
  if (history.status !== 'ready') return shownFrom ?? guessFrom;
  const isGuessKept =
    guessFrom !== null &&
    guessFrom <= history.from &&
    history.from - guessFrom <= GUESS_SLACK_DAYS * DAY_MS;
  return isGuessKept ? guessFrom : history.from;
}
