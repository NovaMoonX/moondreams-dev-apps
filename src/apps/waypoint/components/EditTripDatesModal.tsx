import { useState } from 'react';

import { Button, Label } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CalendarClock, MoveRight, Pin } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import FormSheet from '@/components/FormSheet';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import TimezoneSelect from '@/components/forms/TimezoneSelect';
import InlineNotice from '@/components/InlineNotice';
import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { formatDateShortUTC, formatDateUTC } from '@/utils/formatUtils';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';

import TripRangeCalendar from '@apps/waypoint/components/TripRangeCalendar';
import { hasFullRange, type DayRange } from '@apps/waypoint/utils/dayRange';
import type { EditTripValues } from '@apps/waypoint/store/actions/tripActions';
import {
  selectRentals,
  selectStays,
  selectTimelineEvents,
  selectTripExpenses,
} from '@apps/waypoint/store/selectors';
import { MAX_DAYS_OUTSIDE_TRIP } from '@apps/waypoint/constants';
import type { TripSpace } from '@apps/waypoint/types';
import { getStayTime } from '@apps/waypoint/utils/tripTime';

interface EditTripDatesModalProps {
  isOpen: boolean;
  trip: TripSpace | null;
  isSubmitting?: boolean;
  onSubmit: (values: EditTripValues) => Promise<void> | void;
  onClose: () => void;
  /** Saves "These dates might change" on its own; absent for anyone but an Admin with Easier planning. */
  onSetTentative?: (areDatesTentative: boolean) => Promise<void>;
}

const DAY_MS = 86_400_000;

function describeOldStart(deltaDays: number) {
  const dayIndex = -deltaDays;
  const days = Math.abs(dayIndex);
  return dayIndex < 0
    ? `${days} ${days === 1 ? 'day' : 'days'} before the first day`
    : `Day ${dayIndex + 1}`;
}

function describeShift(deltaDays: number) {
  const days = Math.abs(deltaDays);
  return `${days} ${days === 1 ? 'day' : 'days'} ${deltaDays > 0 ? 'later' : 'earlier'}`;
}

function ChecklistHelp() {
  return (
    <HelpTip title='Checklist due dates' placement='top'>
      <p>
        Due dates on your checklist always move with the trip, however far ahead
        they are.
      </p>
    </HelpTip>
  );
}

function TentativeRow({
  trip,
  startDate,
  endDate,
  onSetTentative,
}: {
  trip: TripSpace;
  startDate: number;
  endDate: number;
  onSetTentative: (areDatesTentative: boolean) => Promise<void>;
}) {
  const { addToast } = useToast();
  const [savingValue, setSavingValue] = useState<boolean | null>(null);
  const isTentative = savingValue ?? trip.areDatesTentative === true;
  const sample =
    startDate === endDate
      ? formatDateShortUTC(startDate)
      : `${formatDateShortUTC(startDate)} to ${formatDateShortUTC(endDate)}`;

  const flip = async (next: boolean) => {
    setSavingValue(next);
    try {
      await onSetTentative(next);
    } catch (flipError) {
      addToast({
        title: "Couldn't save that",
        description: getErrorMessage(flipError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setSavingValue(null);
    }
  };

  return (
    <label className='border-border flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3'>
      <CalendarClock
        className='text-muted-foreground size-5 shrink-0'
        aria-hidden='true'
      />
      <div className='min-w-0 flex-1'>
        <p className='font-medium'>These dates might change</p>
        <p className='text-muted-foreground truncate text-sm'>
          {sample} · dates not final
        </p>
      </div>
      <AppToggle
        checked={isTentative}
        disabled={savingValue !== null}
        onCheckedChange={(next) => void flip(next)}
      />
    </label>
  );
}

function PlansAnswer({
  isKeeping,
  moveLine,
  keepLine,
  onPick,
}: {
  isKeeping: boolean;
  moveLine: string;
  keepLine: string;
  onPick: (isKeeping: boolean) => void;
}) {
  const cards = [
    {
      isKeep: false,
      icon: <MoveRight className='size-6 shrink-0' aria-hidden='true' />,
      title: 'Move them with the trip',
      line: moveLine,
    },
    {
      isKeep: true,
      icon: <Pin className='size-6 shrink-0' aria-hidden='true' />,
      title: 'Keep them on their dates',
      line: keepLine,
    },
  ];
  return (
    <div
      role='group'
      aria-label='What happens to your plans'
      className='grid gap-3'
    >
      {cards.map((card) => (
        <Button
          key={card.title}
          type='button'
          variant={isKeeping === card.isKeep ? 'secondary' : 'tertiary'}
          aria-pressed={isKeeping === card.isKeep}
          className={join(
            'border-border h-auto min-h-22 w-full justify-start gap-4 rounded-2xl border p-4 text-left whitespace-normal !transition-none',
            isKeeping === card.isKeep && 'border-primary',
          )}
          onClick={() => onPick(card.isKeep)}
        >
          {card.icon}
          <span className='min-w-0'>
            <span className='block font-semibold'>{card.title}</span>
            <span className='text-muted-foreground block text-sm font-normal'>
              {card.line}
            </span>
          </span>
        </Button>
      ))}
    </div>
  );
}

function EditTripDatesModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
  onSetTentative,
}: EditTripDatesModalProps) {
  const [range, setRange] = useState<DayRange>({
    startKey: toDateInputValue(trip?.startDate),
    endKey: toDateInputValue(trip?.endDate),
  });
  const [timezone, setTimezone] = useState(trip?.timezone ?? '');
  const [keepOriginalDates, setKeepOriginalDates] = useState(false);
  const [openedRange] = useState(range);
  const [openedTimezone] = useState(timezone);
  const [error, setError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty:
      range.startKey !== openedRange.startKey ||
      range.endKey !== openedRange.endKey ||
      timezone !== openedTimezone ||
      keepOriginalDates,
    onClose,
    isBusy: isSubmitting,
  });
  const events = useAppSelector(selectTimelineEvents);
  const stays = useAppSelector(selectStays);
  const rentals = useAppSelector(selectRentals);
  const expenses = useAppSelector(selectTripExpenses);
  const checklistItems = useAppSelector(
    (state) => state.waypoint.checklist.items,
  );

  const newStartDate = fromDateInputValue(range.startKey);
  const newEndDate = fromDateInputValue(range.endKey);
  const deltaDays =
    trip && newStartDate !== undefined
      ? Math.round((newStartDate - trip.startDate) / DAY_MS)
      : 0;

  const hasDatedItems =
    events.some((event) => event.dayIndex !== null) ||
    stays.length > 0 ||
    rentals.length > 0 ||
    expenses.some((expense) => expense.dayIndex !== null);
  // Before-the-road items are due a set distance from the trip's start (any distance, including months
  // before), so they always travel with the trip: never rebased, and never "outside" the dates.
  const hasDatedChecklistItems = checklistItems.some(
    (item) => item.completeByDayIndex !== null,
  );
  const showKeepOriginalOption = hasDatedItems && deltaDays !== 0;
  const isRebasing = showKeepOriginalOption && keepOriginalDates;

  const countItemsOutOfRange = () => {
    if (!trip || newStartDate === undefined || newEndDate === undefined) {
      return 0;
    }

    const newDayCount = getDayCount(newStartDate, newEndDate);
    const shift = isRebasing ? deltaDays : 0;
    const isOutOfRange = (dayIndex: number | null) =>
      dayIndex !== null &&
      (dayIndex - shift < -MAX_DAYS_OUTSIDE_TRIP ||
        dayIndex - shift >= newDayCount + MAX_DAYS_OUTSIDE_TRIP);

    const outOfRangeEvents = events.filter(
      (event) =>
        isOutOfRange(event.dayIndex) || isOutOfRange(event.endDayIndex),
    );
    const outOfRangeStays = stays.filter((stay) => {
      const { checkIn, checkOut, plannedArrival, plannedDeparture } =
        getStayTime(trip, stay);
      return [checkIn, checkOut, plannedArrival, plannedDeparture].some(
        (point) => isOutOfRange(point.dayIndex),
      );
    });
    const outOfRangeRentals = rentals.filter(
      (rental) =>
        isOutOfRange(rental.pickupDayIndex) ||
        isOutOfRange(rental.returnDayIndex),
    );
    const outOfRangeExpenses = expenses.filter((expense) =>
      isOutOfRange(expense.dayIndex),
    );

    return (
      outOfRangeEvents.length +
      outOfRangeStays.length +
      outOfRangeRentals.length +
      outOfRangeExpenses.length
    );
  };

  if (!trip) {
    return null;
  }

  const outOfRangeCount = countItemsOutOfRange();
  const oldStartLabel = formatDateUTC(trip.startDate);
  const isFormComplete = hasFullRange(range);
  const hasChanged =
    newStartDate !== trip.startDate ||
    newEndDate !== trip.endDate ||
    timezone !== (trip.timezone ?? '');

  const handleSubmit = async () => {
    if (newStartDate === undefined || newEndDate === undefined) {
      setError('Tap the first and last day.');
      return;
    }

    setError(null);
    try {
      await onSubmit({
        title: trip.title,
        startDate: newStartDate,
        endDate: newEndDate,
        coverImageUrl: trip.coverImageUrl,
        coverImageFile: null,
        coverImageRemoved: false,
        defaultCurrency: trip.defaultCurrency,
        timezone,
        keepOriginalDates: isRebasing,
      });
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to update the dates.'));
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Trip dates'>
      <div className='space-y-5'>
        <TripRangeCalendar range={range} onChange={setRange} />
        <div className='flex flex-wrap items-center gap-2'>
          <span className='text-muted-foreground text-sm'>Time zone</span>
          <TimezoneSelect
            pill
            value={timezone}
            onChange={setTimezone}
            disabled={isSubmitting}
          />
        </div>
        {onSetTentative && (
          <TentativeRow
            trip={trip}
            startDate={newStartDate ?? trip.startDate}
            endDate={newEndDate ?? trip.endDate}
            onSetTentative={onSetTentative}
          />
        )}
        {showKeepOriginalOption && (
          <div className='space-y-2'>
            <div className='flex items-center gap-1.5'>
              <Label>What happens to your plans?</Label>
              {hasDatedChecklistItems && <ChecklistHelp />}
            </div>
            <PlansAnswer
              isKeeping={keepOriginalDates}
              moveLine={`Everything slides ${describeShift(deltaDays)} and keeps its day number.`}
              keepLine={`Anything on ${oldStartLabel} stays there, ${describeOldStart(deltaDays)} of the new dates.`}
              onPick={setKeepOriginalDates}
            />
          </div>
        )}
        {!showKeepOriginalOption &&
          hasDatedChecklistItems &&
          deltaDays !== 0 && (
            <div className='flex items-center gap-1.5'>
              <Label>Checklist due dates</Label>
              <ChecklistHelp />
            </div>
          )}
        {outOfRangeCount > 0 && (
          <InlineNotice tone='warning'>
            {outOfRangeCount === 1 ? '1 plan' : `${outOfRangeCount} plans`} will
            sit over {MAX_DAYS_OUTSIDE_TRIP} days outside the trip, under
            Outside trip dates.
          </InlineNotice>
        )}
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={isSubmitting || !isFormComplete || !hasChanged}
              onClick={() => void handleSubmit()}
            >
              {isSubmitting ? 'Saving…' : 'Save dates'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default EditTripDatesModal;
