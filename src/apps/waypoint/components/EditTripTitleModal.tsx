import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { getErrorMessage } from '@/utils/errorUtils';
import type { EditTripValues } from '@apps/waypoint/store/actions/tripActions';
import type { TripSpace } from '@apps/waypoint/types';

interface EditTripTitleModalProps {
  isOpen: boolean;
  trip: TripSpace | null;
  isSubmitting?: boolean;
  onSubmit: (values: EditTripValues) => Promise<void> | void;
  onClose: () => void;
}

function EditTripTitleModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
}: EditTripTitleModalProps) {
  const [openedTitle] = useState(() => trip?.title ?? '');
  const [title, setTitle] = useState(openedTitle);
  const [error, setError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty: title !== openedTitle,
    onClose,
    isBusy: isSubmitting,
  });

  if (!trip) {
    return null;
  }

  const handleSubmit = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Give the trip a name.');
      return;
    }

    setError(null);
    try {
      await onSubmit({
        title: trimmed,
        startDate: trip.startDate,
        endDate: trip.endDate,
        coverImageUrl: trip.coverImageUrl,
        coverImageFile: null,
        coverImageRemoved: false,
        defaultCurrency: trip.defaultCurrency,
        timezone: trip.timezone,
        keepOriginalDates: false,
      });
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to change the name.'));
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Trip name'>
      <div className='space-y-4'>
        <div className='space-y-2'>
          <Label htmlFor={`trip-title-${trip.id}`}>Name</Label>
          <Input
            id={`trip-title-${trip.id}`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder='Tokyo Summer 2026'
            variant='outline'
          />
        </div>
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
              disabled={
                isSubmitting || !title.trim() || title.trim() === trip.title
              }
              onClick={() => void handleSubmit()}
            >
              {isSubmitting ? 'Saving…' : 'Save'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default EditTripTitleModal;
