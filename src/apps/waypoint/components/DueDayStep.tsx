import { useState } from 'react';

import { Calendar, Label } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AppSelect from '@/components/AppSelect';
import { PillGroup } from '@/components/PillGroup';
import SkipQuestionButton from '@/components/SkipQuestionButton';
import { toLocalDateInputValue } from '@/utils/dateInputUtils';
import { getDayDateLabel, getDayInputValue } from '@/utils/dateRangeUtils';

type DuePick = 'DAY_BEFORE' | 'FIRST_DAY' | 'EVENT' | 'DATE';

export interface DueDayValue {
  enabled: boolean;
  /** A date input value (`YYYY-MM-DD`), date-only. */
  date: string;
  kind: 'DAY' | 'EVENT';
  eventId: string;
}

interface DueDayStepProps {
  value: DueDayValue;
  tripStartDate: number;
  /** The day the value sits on, counted from the trip's first day; null when it can't be read. */
  dayIndex: number | null;
  eventChoices: { id: string; text: string; dayIndex: number }[];
  /** What the picked day means for the trip, shown under the answers. */
  note: string | null;
  onChange: (value: DueDayValue) => void;
  onClear: () => void;
}

// The calendar's own selection is cleared so the picked day is drawn by each cell.
const CALENDAR_STYLES = {
  containerClassName: 'h-auto! w-full! border-0! bg-transparent!',
  headerClassName: 'border-border px-1',
  cellClassName: 'p-0 hover:bg-transparent focus:bg-transparent',
  selectedCellClassName: 'bg-transparent! text-foreground!',
  todayCellClassName: 'border-0',
  prevButtonClassName: 'relative after:absolute after:-inset-1',
  nextButtonClassName: 'relative after:absolute after:-inset-1',
};

const toCellDate = (dayKey: string) => {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
};

function getPick(value: DueDayValue, dayIndex: number | null): DuePick {
  if (value.kind === 'EVENT') return 'EVENT';
  if (dayIndex === -1) return 'DAY_BEFORE';
  if (dayIndex === 0) return 'FIRST_DAY';
  return 'DATE';
}

/** "When does it need doing?": quick picks for a to-do's due day, ending in any day on a calendar. */
function DueDayStep({
  value,
  tripStartDate,
  dayIndex,
  eventChoices,
  note,
  onChange,
  onClear,
}: DueDayStepProps) {
  const [isPickingDate, setIsPickingDate] = useState(false);
  const savedPick = getPick(value, dayIndex);
  const pick = isPickingDate ? 'DATE' : savedPick;
  const pickedDateLabel =
    savedPick === 'DATE' && dayIndex !== null
      ? getDayDateLabel(tripStartDate, dayIndex)
      : null;

  const options: { value: DuePick; label: string }[] = [
    { value: 'DAY_BEFORE', label: 'The day before the trip' },
    { value: 'FIRST_DAY', label: 'On the first day' },
    ...(eventChoices.length > 0
      ? [{ value: 'EVENT' as const, label: 'Before an event…' }]
      : []),
    { value: 'DATE', label: pickedDateLabel ?? 'Pick a date…' },
  ];

  const choose = (next: DuePick) => {
    setIsPickingDate(next === 'DATE');
    if (next === 'DAY_BEFORE' || next === 'FIRST_DAY') {
      const index = next === 'DAY_BEFORE' ? -1 : 0;
      onChange({
        ...value,
        kind: 'DAY',
        date: getDayInputValue(tripStartDate, index),
      });
    } else if (next === 'EVENT') {
      onChange({ ...value, kind: 'EVENT' });
    } else if (value.kind === 'EVENT') {
      onChange({ ...value, kind: 'DAY' });
    }
  };

  return (
    <div className='space-y-3'>
      <Label>When does it need doing?</Label>
      <PillGroup<DuePick>
        label='When does it need doing?'
        options={options}
        value={pick}
        isThin
        onChange={choose}
      />
      {pick === 'EVENT' && (
        <AppSelect
          searchable
          searchPlaceholder='Search events'
          placeholder='Pick an event'
          options={eventChoices.map(({ id, text }) => ({ text, value: id }))}
          value={value.eventId}
          onChange={(eventId) => {
            const choice = eventChoices.find(({ id }) => id === eventId);
            onChange({
              ...value,
              eventId,
              date: choice
                ? getDayInputValue(tripStartDate, choice.dayIndex)
                : value.date,
            });
          }}
        />
      )}
      {isPickingDate && (
        <Calendar
          mode='single'
          size='auto'
          className='w-full'
          initialDate={toCellDate(value.date)}
          customStyles={CALENDAR_STYLES}
          onDateSelect={(date) => {
            onChange({
              ...value,
              kind: 'DAY',
              date: toLocalDateInputValue(date.getTime()),
            });
            setIsPickingDate(false);
          }}
          renderCell={(date, _isSelected, _isDisabled, isToday) => {
            const isPicked =
              toLocalDateInputValue(date.getTime()) === value.date;
            return (
              <span
                className={join(
                  'relative mx-auto flex size-9 items-center justify-center rounded-full',
                  isPicked &&
                    'bg-primary text-primary-foreground font-semibold',
                  isToday &&
                    'after:absolute after:bottom-0.5 after:size-1.5 after:rounded-full after:bg-current',
                )}
              >
                {date.getDate()}
              </span>
            );
          }}
        />
      )}
      {note && !isPickingDate && (
        <p className='text-muted-foreground text-xs'>{note}</p>
      )}
      <SkipQuestionButton
        label='No due day'
        note='It stays on the checklist without a day.'
        onSkip={onClear}
      />
    </div>
  );
}

export default DueDayStep;
