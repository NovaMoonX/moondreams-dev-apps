import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Image as ImageIcon } from 'lucide-react';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import FallbackImage from '@/components/FallbackImage';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import PhotoPicker from '@/components/forms/PhotoPicker';
import { useImageUpload } from '@/hooks/useImageUpload';
import { getErrorMessage, getStorageErrorMessage } from '@/utils/errorUtils';
import type { EditTripValues } from '@apps/waypoint/store/actions/tripActions';
import type { TripSpace } from '@apps/waypoint/types';

interface EditTripCoverModalProps {
  isOpen: boolean;
  trip: TripSpace | null;
  isSubmitting?: boolean;
  onSubmit: (values: EditTripValues) => Promise<void> | void;
  onClose: () => void;
}

function EditTripCoverModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
}: EditTripCoverModalProps) {
  const [openedCoverUrl] = useState(() => trip?.coverImageUrl ?? null);
  const coverUpload = useImageUpload(openedCoverUrl, 'cover');
  const [error, setError] = useState<string | null>(null);
  const [isWaiting, setIsWaiting] = useState(false);
  const requestClose = useDiscardGuard({
    isDirty:
      coverUpload.file !== null || coverUpload.previewUrl !== openedCoverUrl,
    onClose,
    isBusy: isSubmitting || isWaiting,
    title: 'Discard your changes?',
  });
  const isSavingRef = useRef(false);

  if (!trip) {
    return null;
  }

  const handleSubmit = async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsWaiting(true);
    setError(null);
    try {
      const coverImageFile = await coverUpload.readyFile();
      await onSubmit({
        title: trip.title,
        startDate: trip.startDate,
        endDate: trip.endDate,
        coverImageUrl: trip.coverImageUrl,
        coverImageFile,
        coverImageRemoved:
          coverUpload.previewUrl === null && Boolean(trip.coverImageUrl),
        defaultCurrency: trip.defaultCurrency,
        timezone: trip.timezone,
        keepOriginalDates: false,
      });
    } catch (submitError) {
      setError(
        getStorageErrorMessage(
          submitError,
          getErrorMessage(submitError, 'Unable to update the cover photo.'),
        ),
      );
    } finally {
      isSavingRef.current = false;
      setIsWaiting(false);
    }
  };

  const isBusy = isSubmitting || isWaiting;
  const hasChanged = coverUpload.previewUrl !== (trip.coverImageUrl ?? null);

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Cover photo'>
      <div className='space-y-4'>
        {coverUpload.previewUrl ? (
          <FallbackImage
            src={coverUpload.previewUrl}
            alt='Cover preview'
            className='aspect-video w-full rounded-xl object-cover'
          />
        ) : (
          <div className='border-border text-muted-foreground flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm'>
            <ImageIcon className='size-6' aria-hidden='true' />
            Shown at the top of the trip
          </div>
        )}
        <PhotoPicker
          photoUrl={coverUpload.previewUrl}
          error={coverUpload.error}
          disabled={isBusy}
          loading={coverUpload.isPreparing}
          showPreview={false}
          onSelect={(file) => void coverUpload.pick(file)}
          onRemove={() => coverUpload.clear()}
        />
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
              loading={isBusy}
              disabled={isBusy || !hasChanged || coverUpload.isPreparing}
              onClick={() => void handleSubmit()}
            >
              {isBusy ? 'Saving…' : 'Save'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default EditTripCoverModal;
