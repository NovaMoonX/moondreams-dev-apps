import { useState } from 'react';

import {
  Button,
  DropdownMenuFactories,
  Input,
  Label,
} from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import {
  ExternalLink,
  MoreHorizontal,
  Pencil,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DetailSheet from '@/components/DetailSheet';
import EllipsisDropdown from '@/components/EllipsisDropdown';
import LinkPreviewCard from '@/components/LinkPreviewCard';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import { useNow } from '@/hooks/useNow';
import { pageContentQueryOptions } from '@/lib/pageContent/pageContentQueries';
import { useAppDispatch } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';

import {
  setPhotosAdded,
  setSharedAlbumLink,
} from '@apps/waypoint/store/actions/tripActions';
import type { TripSpace } from '@apps/waypoint/types';
import {
  AFTER_DAYS,
  formatPhotosAddedCount,
  getPhotosAddedCount,
  getPhotosSince,
  hasAddedPhotos,
} from '@apps/waypoint/utils/albumAsk';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';

const NEW_ALBUM_URL = 'https://photos.google.com/albums';
const ALBUM_LOOKUP_TIMEOUT_MS = 6000;

const albumPageQuery = (url: string) =>
  pageContentQueryOptions(
    { url, include: ['meta'] },
    { timeoutMs: ALBUM_LOOKUP_TIMEOUT_MS },
  );

interface AlbumSheetProps {
  trip: TripSpace;
  currentUserId: string;
  isOpen: boolean;
  /** Opens on the link field with the current link in it; the host remounts the sheet on each open. */
  startChanging?: boolean;
  onClose: () => void;
}

const { option } = DropdownMenuFactories;

function AlbumSheet({
  trip,
  currentUserId,
  isOpen,
  startChanging = false,
  onClose,
}: AlbumSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const albumUrl = trip.sharedAlbumUrl;
  const role = trip.members[currentUserId]?.role;
  const canChange = role === 'ADMIN' || role === 'EDITOR';
  const [isChanging, setIsChanging] = useState(startChanging && canChange);
  const [draft, setDraft] = useState(isChanging ? (albumUrl ?? '') : '');
  const [isSaving, setIsSaving] = useState(false);
  const isEditing = albumUrl === null || isChanging;
  const now = useNow();
  const isGateOpen = useIsGateOpen('waypoint', 'easier-planning');
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const { dayIndex } = toTripDayTime(trip, now);
  const canMarkPhotos =
    isGateOpen && dayIndex >= 0 && dayIndex < dayCount + AFTER_DAYS;
  const hasAdded = hasAddedPhotos(
    trip,
    currentUserId,
    getPhotosSince(trip, now),
  );
  const addedCountLine =
    canChange && dayIndex >= dayCount - 1
      ? formatPhotosAddedCount(getPhotosAddedCount(trip))
      : null;
  const markHint =
    dayIndex >= dayCount
      ? 'Stops the reminders to add your photos'
      : 'Clears today’s reminder to add your photos';
  const preview = useLinkPreview(isEditing ? draft : (albumUrl ?? ''), {
    getQueryOptions: albumPageQuery,
    isEnabled: isOpen,
  });

  const close = () => {
    setIsChanging(false);
    setDraft('');
    onClose();
  };

  const save = async (url: string) => {
    setIsSaving(true);
    try {
      await dispatch(
        setSharedAlbumLink({ uid: currentUserId, trip, url }),
      ).unwrap();
      addToast({
        title: url.trim() ? 'Album link saved' : 'Album link removed',
        type: 'success',
      });
      close();
    } catch (error) {
      console.error('Saving the album link failed', error);
      addToast({
        title: 'Unable to save the album link',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const markPhotosAdded = (isAdded: boolean) => {
    dispatch(setPhotosAdded({ tripId: trip.id, uid: currentUserId, isAdded }))
      .unwrap()
      .catch((error: unknown) => {
        addToast({
          title: 'Unable to save that',
          description: getErrorMessage(error, 'Please try again.'),
          type: 'error',
        });
      });
  };

  const handleRemove = async () => {
    const isConfirmed = await confirm({
      title: 'Remove the album link?',
      message: `Everyone on ${trip.title} stops seeing it here. The album itself and its photos stay where they are.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (isConfirmed) {
      void save('');
    }
  };

  const editFooter = (
    <div className='flex flex-col gap-2'>
      <Button
        type='button'
        size='lg'
        loading={isSaving}
        disabled={draft.trim() === '' || draft.trim() === albumUrl}
        onClick={() => void save(draft)}
      >
        Save link
      </Button>
      {isChanging && (
        <Button
          type='button'
          variant='tertiary'
          disabled={isSaving}
          className='gap-1.5'
          onClick={() => setIsChanging(false)}
        >
          <Undo2 className='h-4 w-4' />
          Keep the current link
        </Button>
      )}
    </div>
  );

  const viewFooter = albumUrl !== null && (
    <div className='flex flex-col gap-2'>
      <Button href={albumUrl} target='_blank' rel='noreferrer' size='lg'>
        <ExternalLink className='h-4 w-4' />
        Open album
      </Button>
    </div>
  );

  const menu = !isEditing && canChange && (
    <EllipsisDropdown
      ariaLabel='More for the album'
      variant='tertiary'
      className='size-10!'
      icon={<MoreHorizontal className='h-5 w-5' />}
      disabled={isSaving}
      items={[
        option({
          label: 'Change link',
          value: 'change',
          icon: <Pencil className='h-4 w-4' />,
        }),
        option({
          label: 'Remove the link',
          value: 'remove',
          icon: <Trash2 className='h-4 w-4' />,
        }),
      ]}
      onItemSelect={(value) => {
        if (value === 'change') {
          setDraft(albumUrl ?? '');
          setIsChanging(true);
        }
        if (value === 'remove') {
          void handleRemove();
        }
      }}
    />
  );

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={close}
      title='Shared album'
      viewKey={isEditing ? 'edit' : 'view'}
      actions={menu || undefined}
      footer={isEditing ? editFooter : viewFooter}
    >
      {isEditing ? (
        <div className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            Google Photos or iCloud. Turn on sharing so everyone can add photos.
          </p>
          <div className='space-y-1.5'>
            <Label htmlFor={`album-link-${trip.id}`}>Paste an album link</Label>
            <div className='relative'>
              <Input
                id={`album-link-${trip.id}`}
                type='url'
                inputMode='url'
                variant='outline'
                className='pr-11!'
                value={draft}
                placeholder='https://photos.app.goo.gl/…'
                onChange={(event) => setDraft(event.target.value)}
              />
              {draft !== '' && (
                <Button
                  type='button'
                  variant='tertiary'
                  aria-label='Clear link'
                  className='absolute top-1/2 right-0.5 size-10 -translate-y-1/2 rounded-full p-0!'
                  onClick={() => setDraft('')}
                >
                  <X className='h-4 w-4' />
                </Button>
              )}
            </div>
          </div>
          {preview && <LinkPreviewCard preview={preview} />}
          {albumUrl === null && (
            <Button
              href={NEW_ALBUM_URL}
              target='_blank'
              rel='noreferrer'
              variant='secondary'
              size='sm'
              className='gap-1.5 rounded-full'
            >
              <ExternalLink className='h-3.5 w-3.5' />
              Make one in Google Photos
            </Button>
          )}
        </div>
      ) : (
        <div className='space-y-3'>
          <p className='text-muted-foreground text-sm'>
            Everyone&apos;s trip photos in one place. Add yours from the album.
          </p>
          {preview && <LinkPreviewCard preview={preview} />}
          {canMarkPhotos && (
            <div className='space-y-1.5'>
              <label className='flex min-h-10 cursor-pointer items-center gap-3 text-sm'>
                <AppCheckbox
                  checked={hasAdded}
                  onCheckedChange={markPhotosAdded}
                />
                <span>
                  <span className='block'>I’ve added my photos</span>
                  <span className='text-muted-foreground block text-xs'>
                    {markHint}
                  </span>
                </span>
              </label>
              {addedCountLine !== null && (
                <p className='text-muted-foreground text-sm'>
                  {addedCountLine}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </DetailSheet>
  );
}

export default AlbumSheet;
