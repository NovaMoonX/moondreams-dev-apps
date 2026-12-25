import { DAY_MS } from '@apps/runway/engine/dates';
import {
  getMonthStart,
  getNextMonth,
  listMonths,
  toMonthKey,
} from '@apps/runway/engine/closings';
import type { SpendRange } from '@apps/runway/utils/spendPeriod';
import type { DateOnly } from '@apps/runway/types';

/** The days of one month the recent window does not already hold: the month, cut off where the recent window begins. */
export function getHistoryRange(
  month: string,
  recentFrom: DateOnly,
): SpendRange {
  const from = getMonthStart(month);
  const to = Math.min(getMonthStart(getNextMonth(month)), recentFrom);
  return { from, to, key: `${from}:${to}` };
}

const TAIL_DAYS = 92;

/** The months just before the recent window, read when it holds too few pays to show the last few. */
export function getTailRange(recentFrom: DateOnly): SpendRange {
  const from = getMonthStart(toMonthKey(recentFrom - TAIL_DAYS * DAY_MS));
  return { from, to: recentFrom, key: `${from}:${recentFrom}` };
}

/** Every month from the plan's start through the last one that starts before the recent window, newest first. */
export function listHistoryMonths(
  startDate: DateOnly | null,
  recentFrom: DateOnly,
): string[] {
  if (startDate === null) return [];
  return listMonths(
    toMonthKey(startDate),
    toMonthKey(recentFrom - DAY_MS),
  ).reverse();
}

/** The month (`yyyy-mm`) a day key's date stamp falls in, so a link to an older day can read its month. */
export const getDayKeyMonth = (dayKey: string) => {
  const stamp = dayKey.slice(-8);
  return /^\d{8}$/.test(stamp)
    ? `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}`
    : null;
};
