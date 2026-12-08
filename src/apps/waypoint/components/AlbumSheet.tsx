import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ExternalLink } from 'lucide-react';

import DetailSheet from '@/components/DetailSheet';
import LinkPreviewCard from '@/components/LinkPreviewCard';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import { pageContentQueryOptions } from '@/lib/pageContent/pageContentQueries';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';

import { setSharedAlbumLink } from '@apps/waypoint/store/actions/tripActions';
import type { TripSpace } from '@apps/waypoint/types';

const NEW_ALBUM_URL = 'https://photos.google.com/albums';
const ALBUM_LOOKUP_TIMEOUT_MS = 6000;

const albumPageQuery = (url: string) =>
  pageContentQueryOptions({ url, include: ['meta'] }, { timeoutMs: ALBUM_LOOKUP_TIMEOUT_MS });

interface AlbumSheetProps {
  trip: TripSpace;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
}

/** The trip's shared album: set its link, or open it and (for Admins and Editors) change or remove it. */
function AlbumSheet({ trip, currentUserId, isOpen, onClose }: AlbumSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [isChanging, setIsChanging] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const albumUrl = trip.sharedAlbumUrl;
  const role = trip.members[currentUserId]?.role;
  const canChange = role === 'ADMIN' || role === 'EDITOR';
  const isEditing = albumUrl === null || isChanging;
  const preview = useLinkPreview(albumUrl ?? '', {
    getQueryOptions: albumPageQuery,
    isEnabled: isOpen && !isEditing,
  });

  const close = () => {
    setIsChanging(false);
    setDraft('');
    onClose();
  };

  const save = async (url: string) => {
    setIsSaving(true);
    try {
      await dispatch(setSharedAlbumLink({ uid: currentUserId, trip, url })).unwrap();
      addToast({ title: url.trim() ? 'Album link saved' : 'Album link removed', type: 'success' });
      close();
    } catch (error) {
      addToast({
        title: 'Unable to save the album link',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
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
        disabled={draft.trim() === ''}
        onClick={() => void save(draft)}
      >
        Save link
      </Button>
      {isChanging && (
        <Button type='button' variant='tertiary' disabled={isSaving} onClick={() => setIsChanging(false)}>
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
      {canChange && (
        <div className='flex gap-2'>
          <Button
            type='button'
            variant='tertiary'
            className='flex-1'
            disabled={isSaving}
            onClick={() => {
              setDraft(albumUrl);
              setIsChanging(true);
            }}
          >
            Change link
          </Button>
          <Button
            type='button'
            variant='tertiary'
            className='text-destructive! flex-1'
            disabled={isSaving}
            onClick={() => void handleRemove()}
          >
            Remove
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={close}
      title='Shared album'
      viewKey={isEditing ? 'edit' : 'view'}
      footer={isEditing ? editFooter : viewFooter}
    >
      {isEditing ? (
        <div className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            Make an album in Google Photos or iCloud, then paste its link here. Everyone on the trip sees it.
          </p>
          <div className='space-y-1.5'>
            <Label htmlFor={`album-link-${trip.id}`}>Paste the album&apos;s link</Label>
            <Input
              id={`album-link-${trip.id}`}
              type='url'
              variant='outline'
              value={draft}
              placeholder='https://photos.app.goo.gl/…'
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <p className='text-muted-foreground text-xs'>
            Turn on sharing so others can add photos, not just view them.
          </p>
          <Button href={NEW_ALBUM_URL} target='_blank' rel='noreferrer' variant='secondary' size='sm'>
            <ExternalLink className='h-3.5 w-3.5' />
            Make one in Google Photos
          </Button>
        </div>
      ) : (
        <div className='space-y-3'>
          <p className='text-muted-foreground text-sm'>Everyone&apos;s trip photos in one place. Add yours from the album.</p>
          {preview && <LinkPreviewCard preview={preview} />}
        </div>
      )}
    </DetailSheet>
  );
}

export default AlbumSheet;
