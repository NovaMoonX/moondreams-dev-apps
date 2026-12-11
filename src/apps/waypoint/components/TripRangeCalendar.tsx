import { Calendar } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { toLocalDateInputValue } from '@/utils/dateInputUtils';

import {
  getRangeLine,
  hasFullRange,
  type DayRange,
} from '@apps/waypoint/utils/dayRange';

// The calendar's own selection is cleared: the cells draw the range the caller holds, so a preset range shows and survives a remount.
const RANGE_STYLES = {
  containerClassName: 'h-auto! w-full! border-0! bg-transparent!',
  headerClassName: 'border-border px-1',
  cellClassName: 'p-0 hover:bg-transparent focus:bg-transparent',
  selectedCellClassName: 'bg-transparent! text-foreground!',
  rangeCellClassName: 'bg-transparent!',
  rangeStartCellClassName: 'bg-transparent! text-foreground!',
  rangeEndCellClassName: 'bg-transparent! text-foreground!',
  todayCellClassName: 'border-0',
};

const toCellDate = (dayKey: string) => {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const getCellDayKey = (date: Date) => toLocalDateInputValue(date.getTime());

interface TripRangeCalendarProps {
  range: DayRange;
  onChange: (range: DayRange) => void;
  /** Runs once both days are picked, after the range is applied. */
  onComplete?: () => void;
  /** The line under the calendar, in place of the days it covers ("Thu to Sun · 3 nights"). */
  getLine?: (range: DayRange) => string;
}

/** A range calendar that draws the range it is given, with the line under it saying what it covers. */
function TripRangeCalendar({
  range,
  onChange,
  onComplete,
  getLine = getRangeLine,
}: TripRangeCalendarProps) {
  const isComplete = hasFullRange(range);

  return (
    <div className='space-y-3'>
      <Calendar
        mode='range'
        size='auto'
        className='w-full'
        initialDate={toCellDate(range.startKey || getCellDayKey(new Date()))}
        customStyles={RANGE_STYLES}
        onRangeSelect={({ start, end }) =>
          // The calendar reports a range from inside its own state update, so it is applied just after.
          queueMicrotask(() => {
            onChange({
              startKey: start ? getCellDayKey(start) : '',
              endKey: end ? getCellDayKey(end) : '',
            });
            if (end) onComplete?.();
          })
        }
        renderCell={(date, _isSelected, _isDisabled, isToday) => {
          const dayKey = getCellDayKey(date);
          const isEnd = dayKey === range.startKey || dayKey === range.endKey;
          const isInRange =
            range.endKey !== '' &&
            dayKey >= range.startKey &&
            dayKey <= range.endKey;
          return (
            <span
              className={join(
                'relative flex h-9 w-full items-center justify-center rounded-md',
                isInRange && !isEnd && 'bg-primary/15 dark:bg-primary/30',
                isEnd && 'bg-primary text-primary-foreground font-semibold',
                isToday && !isEnd && 'font-semibold',
                isToday &&
                  'after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-current',
              )}
            >
              {date.getDate()}
            </span>
          );
        }}
      />
      <p
        className={join(
          'text-sm',
          isComplete ? 'font-medium' : 'text-muted-foreground',
        )}
        aria-live='polite'
      >
        {getLine(range)}
      </p>
    </div>
  );
}

export default TripRangeCalendar;
