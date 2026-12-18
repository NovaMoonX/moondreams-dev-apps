import { useEffect, useState } from 'react';

import { Button, Form } from '@moondreamsdev/dreamer-ui/components';

import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import {
  fromLocalDateAndTimeInputValues,
  toDateInputValue,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '@/utils/dateInputUtils';
import { formatDateUTC } from '@/utils/formatUtils';
import {
  createDateInputField,
  createTimeInputField,
} from '@/utils/formFactoryHelpers';
import StarRating from '@/components/StarRating';
import TheaterPills from '@apps/a-list/components/viewing/TheaterPills';
import type { TheatreSnapshot, Viewing } from '@apps/a-list/types';

interface ShowtimeValues {
  date: string;
  time: string;
}

const SHOWTIME_FIELDS = [
  createDateInputField({ name: 'date', label: 'Date', variant: 'outline' }),
  createTimeInputField({ name: 'time', label: 'Showtime', variant: 'outline' }),
];

interface EditViewingFormProps {
  viewing: Viewing;
  /** Date-only: the membership start date, the earliest a viewing can be dated. */
  startDate: number;
  now: number;
  isSaving: boolean;
  onCancel: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  /** `rating` is only passed for a seen viewing. */
  onSave: (changes: {
    showtimeAt: number;
    rating?: number | null;
    theatre: TheatreSnapshot | null;
  }) => void;
}

function EditViewingForm({
  viewing,
  startDate,
  now,
  isSaving,
  onCancel,
  onDirtyChange,
  onSave,
}: EditViewingFormProps) {
  const [openedValues] = useState<ShowtimeValues>(() => ({
    date: toLocalDateInputValue(viewing.showtimeAt),
    time: toLocalTimeInputValue(viewing.showtimeAt),
  }));
  const [values, setValues] = useState<ShowtimeValues>(openedValues);
  const [rating, setRating] = useState<number | null>(viewing.rating ?? null);
  const [theatre, setTheatre] = useState<TheatreSnapshot | null>(
    viewing.theatre ?? null,
  );
  const isSeen = viewing.status === 'SEEN';
  const showtimeAt = values.time
    ? fromLocalDateAndTimeInputValues(values.date, values.time)
    : undefined;
  // A seen movie can't be moved to a showing that hasn't started yet (the rules enforce it too).
  const isTooEarlyForSeen =
    viewing.status === 'SEEN' && showtimeAt !== undefined && showtimeAt > now;
  const isBeforeStart =
    values.date !== '' && values.date < toDateInputValue(startDate);
  const hasChanged =
    showtimeAt !== undefined &&
    (showtimeAt !== viewing.showtimeAt ||
      theatre?.theatreId !== viewing.theatre?.theatreId ||
      (isSeen && rating !== (viewing.rating ?? null)));
  const canSave = hasChanged && !isTooEarlyForSeen && !isBeforeStart;
  const isDirty =
    values.date !== openedValues.date ||
    values.time !== openedValues.time ||
    theatre?.theatreId !== viewing.theatre?.theatreId ||
    (isSeen && rating !== (viewing.rating ?? null));
  const requestCancel = useDiscardGuard({
    isDirty,
    onClose: onCancel,
    isBusy: isSaving,
    title: 'Discard your changes?',
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  return (
    <div className='space-y-3'>
      <Form
        id='a-list-edit-viewing'
        form={SHOWTIME_FIELDS}
        initialData={values}
        columns={2}
        spacing='normal'
        onDataChange={(data) => setValues(data as ShowtimeValues)}
      />
      <TheaterPills
        label='📍 Which theater?'
        value={theatre}
        onChange={setTheatre}
      />
      {isSeen && (
        <div className='space-y-1'>
          <p className='text-sm font-medium'>Your rating</p>
          <StarRating value={rating} onChange={setRating} size='lg' />
        </div>
      )}
      {isBeforeStart && (
        <p className='text-destructive text-sm'>
          Your membership started {formatDateUTC(startDate)}, so pick that day
          or later.
        </p>
      )}
      {isTooEarlyForSeen && (
        <p className='text-destructive text-sm'>
          You've already seen this one, so pick a time that has already started.
        </p>
      )}
      <ModalFooterActions
        rightActions={
          <>
            <Button
              type='button'
              variant='secondary'
              disabled={isSaving}
              onClick={requestCancel}
            >
              Cancel
            </Button>
            <Button
              type='button'
              loading={isSaving}
              disabled={!canSave || isSaving}
              onClick={() =>
                showtimeAt !== undefined &&
                onSave({
                  showtimeAt,
                  rating: isSeen ? rating : undefined,
                  theatre,
                })
              }
            >
              Save
            </Button>
          </>
        }
      />
    </div>
  );
}

export default EditViewingForm;
