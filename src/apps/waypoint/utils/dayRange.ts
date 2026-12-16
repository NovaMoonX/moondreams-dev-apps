import { fromDateInputValue } from '@/utils/dateInputUtils';
import { getDayCount } from '@/utils/dateRangeUtils';

/** Two date-only day keys ("2027-03-11"); either is '' while not yet picked. */
export interface DayRange {
  startKey: string;
  endKey: string;
}

const dayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const formatDay = (dayKey: string) =>
  dayFormatter.format(fromDateInputValue(dayKey) ?? 0);

export const hasFullRange = ({ startKey, endKey }: DayRange) =>
  startKey !== '' && endKey !== '';

export const getRangeLine = ({ startKey, endKey }: DayRange) => {
  if (startKey === '') return 'Tap the first and last day';
  if (endKey === '')
    return 'Now tap the last day, or this day again for just one';
  const start = fromDateInputValue(startKey) ?? 0;
  const end = fromDateInputValue(endKey) ?? 0;
  const count = getDayCount(start, end);
  const days = `${count} ${count === 1 ? 'day' : 'days'}`;
  return startKey === endKey
    ? `${formatDay(startKey)} · ${days}`
    : `${formatDay(startKey)} to ${formatDay(endKey)} · ${days}`;
};
