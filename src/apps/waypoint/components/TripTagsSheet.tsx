import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import TripTagsField from '@apps/waypoint/components/TripTagsField';
import { setTripTags } from '@apps/waypoint/store/actions/tripActions';
import { selectTrips } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import { addTripTag, getOtherTripTags } from '@apps/waypoint/utils/tripTags';

interface TripTagsSheetProps {
  trip: TripSpace;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
}

const isSameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((tag, index) => tag === b[index]);

/** The host remounts it on each open, so the draft starts from the trip's tags. */
function TripTagsSheet({
  trip,
  currentUserId,
  isOpen,
  onClose,
}: TripTagsSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [tags, setTags] = useState<string[]>(trip.tags);
  const [text, setText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; raw: string } | null>(
    null,
  );
  const usedElsewhere = getOtherTripTags(
    useAppSelector(selectTrips),
    trip.id,
    [],
  );
  const next = addTripTag(tags, text, usedElsewhere);
  const isDirty = !isSameList(next, trip.tags);

  const requestClose = useDiscardGuard({ isDirty, isBusy: isSaving, onClose });

  const save = async () => {
    setError(null);
    setIsSaving(true);
    try {
      await dispatch(
        setTripTags({ uid: currentUserId, trip, tags: next }),
      ).unwrap();
      addToast({
        title: next.length === 0 ? 'Tags removed' : 'Tags saved',
        type: 'success',
      });
      onClose();
    } catch (saveError) {
      setError({
        message: getErrorMessage(saveError, "We couldn't save the tags."),
        raw: saveError instanceof Error ? saveError.message : String(saveError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Tags'>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm text-pretty'>
          Shows on the trip&apos;s card in My Trips.
        </p>
        <TripTagsField
          tripId={trip.id}
          tags={tags}
          text={text}
          onTagsChange={setTags}
          onTextChange={setText}
          isDisabled={isSaving}
        />
        {error !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm' role='alert'>
              {error.message}
            </p>
            <DebugDetails message={error.raw} />
          </div>
        )}
        <ModalFooterActions
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              disabled={isSaving}
              onClick={requestClose}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSaving}
              disabled={!isDirty || isSaving}
              onClick={() => void save()}
            >
              Save
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default TripTagsSheet;
