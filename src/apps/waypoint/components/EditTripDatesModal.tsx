import { useMemo, useState } from 'react';

import {
  Button,
  Form,
  FormFactories,
  Label,
  Modal,
} from '@moondreamsdev/dreamer-ui/components';

import DateRangeField, {
  type DateRangeValue,
} from '@/components/forms/DateRangeField';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import TimezoneSelect from '@/components/forms/TimezoneSelect';
import { useAppSelector } from '@/store';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { formatDateUTC } from '@/utils/formatUtils';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';

import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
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
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';

interface TripDatesFormData {
  dates: DateRangeValue;
  timezone: string;
  keepOriginalDates: boolean;
}

interface EditTripDatesModalProps {
  isOpen: boolean;
  trip: TripSpace | null;
  isSubmitting?: boolean;
  onSubmit: (values: EditTripValues) => Promise<void> | void;
  onClose: () => void;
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

const { custom } = FormFactories;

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

function EditTripDatesModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
}: EditTripDatesModalProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const initialData = useMemo<TripDatesFormData>(
    () => ({
      dates: {
        startDate: toDateInputValue(trip?.startDate),
        endDate: toDateInputValue(trip?.endDate),
      },
      timezone: trip?.timezone ?? '',
      keepOriginalDates: false,
    }),
    [trip?.startDate, trip?.endDate, trip?.timezone],
  );
  const [openedData] = useState(initialData);
  const [formData, setFormData] = useState<TripDatesFormData>(initialData);
  const [error, setError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty:
      formData.dates.startDate !== openedData.dates.startDate ||
      formData.dates.endDate !== openedData.dates.endDate ||
      formData.timezone !== openedData.timezone ||
      formData.keepOriginalDates !== openedData.keepOriginalDates,
    onClose,
    isBusy: isSubmitting,
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);
  const events = useAppSelector(selectTimelineEvents);
  const stays = useAppSelector(selectStays);
  const rentals = useAppSelector(selectRentals);
  const expenses = useAppSelector(selectTripExpenses);
  const checklistItems = useAppSelector(
    (state) => state.waypoint.checklist.items,
  );

  const { startDate, endDate } = formData.dates;
  const keepOriginalDates = formData.keepOriginalDates;

  const newStartDate = fromDateInputValue(startDate);
  const newEndDate = fromDateInputValue(endDate);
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

    const result =
      outOfRangeEvents.length +
      outOfRangeStays.length +
      outOfRangeRentals.length +
      outOfRangeExpenses.length;
    return result;
  };
  const outOfRangeCount = countItemsOutOfRange();
  const oldStartLabel = trip ? formatDateUTC(trip.startDate) : '';

  const fields = useMemo(
    () => [
      custom({
        name: 'dates',
        label: '',
        renderComponent: (props) => (
          <DateRangeField
            value={props.value as DateRangeValue}
            onChange={(value) => props.onValueChange(value)}
            disabled={isSubmitting}
          />
        ),
      }),
      ...(showKeepOriginalOption ||
      outOfRangeCount > 0 ||
      (hasDatedChecklistItems && deltaDays !== 0)
        ? [
            custom({
              name: 'keepOriginalDates',
              label: '',
              renderComponent: (props) => (
                <div className='space-y-2'>
                  {showKeepOriginalOption && (
                    <div className='space-y-1.5'>
                      <div className='flex items-center gap-1.5'>
                        <Label>What happens to your plans?</Label>
                        {hasDatedChecklistItems && <ChecklistHelp />}
                      </div>
                      <PillGroup
                        label='What happens to your plans'
                        options={[
                          {
                            value: 'move',
                            label: 'They move with the trip',
                            ...getPillMark(toMark('misc', 'MOVE'), hasEmoji),
                          },
                          {
                            value: 'keep',
                            label: 'They stay on their dates',
                            ...getPillMark(toMark('misc', 'PIN'), hasEmoji),
                          },
                        ]}
                        value={props.value ? 'keep' : 'move'}
                        onChange={(value) =>
                          props.onValueChange(value === 'keep')
                        }
                      />
                      <p className='text-muted-foreground text-xs'>
                        {props.value
                          ? `Anything on ${oldStartLabel} stays on that date, which is ${describeOldStart(deltaDays)} of the new dates.`
                          : `Everything slides ${describeShift(deltaDays)} with the trip and keeps its day number.`}
                      </p>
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
                    <p className='text-warning text-sm'>
                      {outOfRangeCount === 1
                        ? '1 item falls'
                        : `${outOfRangeCount} items fall`}{' '}
                      more than {MAX_DAYS_OUTSIDE_TRIP} days outside the new
                      dates and will show under Outside trip dates.
                    </p>
                  )}
                </div>
              ),
            }),
          ]
        : []),
      custom({
        name: 'timezone',
        label: '',
        renderComponent: (props) => (
          <TimezoneSelect
            pill
            value={props.value as string}
            onChange={(value) => props.onValueChange(value)}
            disabled={isSubmitting}
          />
        ),
      }),
    ],
    [
      showKeepOriginalOption,
      outOfRangeCount,
      hasDatedChecklistItems,
      deltaDays,
      isSubmitting,
      oldStartLabel,
      hasEmoji,
    ],
  );

  if (!trip) {
    return null;
  }

  const isFormComplete = newStartDate !== undefined && newEndDate !== undefined;

  const handleSubmit = async (data: TripDatesFormData) => {
    const nextStartDate = fromDateInputValue(data.dates.startDate);
    const nextEndDate = fromDateInputValue(data.dates.endDate);

    if (nextStartDate === undefined || nextEndDate === undefined) {
      setError('Enter both trip dates.');
      return;
    }

    setError(null);
    try {
      await onSubmit({
        title: trip.title,
        startDate: nextStartDate,
        endDate: nextEndDate,
        coverImageUrl: trip.coverImageUrl,
        coverImageFile: null,
        coverImageRemoved: false,
        defaultCurrency: trip.defaultCurrency,
        timezone: data.timezone,
        keepOriginalDates: isRebasing && data.keepOriginalDates,
      });
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to update the dates.'));
    }
  };

  return (
    <Modal
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      title='Trip dates'
    >
      <Form
        id='waypoint-trip-dates'
        form={fields}
        initialData={initialData}
        columns={1}
        onDataChange={(data) => setFormData(data as TripDatesFormData)}
        onSubmit={(data) => {
          void handleSubmit(data as TripDatesFormData);
        }}
        submitButton={
          <div className='space-y-3'>
            {error && <p className='text-destructive text-sm'>{error}</p>}
            <ModalFooterActions
              cancelAction={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={requestClose}
                >
                  Cancel
                </Button>
              }
              rightActions={
                <Button
                  type='submit'
                  loading={isSubmitting}
                  disabled={isSubmitting || !isFormComplete}
                >
                  {isSubmitting ? 'Saving…' : 'Save'}
                </Button>
              }
            />
          </div>
        }
      />
    </Modal>
  );
}

export default EditTripDatesModal;
