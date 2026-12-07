import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ExternalLink, Images, Settings2 } from 'lucide-react';

import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';

import SharedAlbumLinkModal from '@apps/waypoint/components/SharedAlbumLinkModal';
import { setSharedAlbumLink } from '@apps/waypoint/store/actions/tripActions';
import { selectShouldShowAlbumReminder } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';

const ALBUM_BANNER_IMAGE = '/by-app/waypoint/photos-on-table.webp';

interface SharedAlbumSectionProps {
  trip: TripSpace;
  currentUserId: string;
  /** 'icon' collapses this down to a single header icon button that opens the same
   * modal — for an active trip's mobile header, where vertical space is scarce.
   * 'banner' is a prominent standalone prompt for once today's events are done. */
  variant?: 'full' | 'icon' | 'banner';
}

function SharedAlbumSection({ trip, currentUserId, variant = 'full' }: SharedAlbumSectionProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const now = useNow();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [startChanging, setStartChanging] = useState(false);
  const openModal = (changing = false) => {
    setStartChanging(changing);
    setIsModalOpen(true);
  };
  const [isSaving, setIsSaving] = useState(false);
  const shouldShowReminder = useAppSelector((state) =>
    selectShouldShowAlbumReminder(state, trip.id, currentUserId, now),
  );
  const canChangeExisting =
    trip.members[currentUserId]?.role === 'ADMIN' ||
    trip.members[currentUserId]?.role === 'EDITOR';
  const canSet = trip.sharedAlbumUrl === null || canChangeExisting;

  const handleSave = async (url: string) => {
    setIsSaving(true);
    try {
      await dispatch(
        setSharedAlbumLink({ uid: currentUserId, trip, url }),
      ).unwrap();
      setIsModalOpen(false);
      addToast({
        title: url.trim()
          ? 'Shared album link saved.'
          : 'Shared album link removed.',
      });
    } catch (error) {
      addToast({
        title: 'Unable to save album link',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const description = shouldShowReminder
    ? trip.sharedAlbumUrl
      ? "Add today's photos to the album so everyone can relive the day."
      : "Add an album link so everyone can share today's photos."
    : trip.sharedAlbumUrl
      ? "Keep everyone's trip photos together."
      : canSet
        ? 'Add a link (Google Photos works great) to start capturing memories together.'
        : "An Editor or Admin can start the shared album whenever they're ready.";

  if (variant === 'banner') {
    return (
      <>
        <Button
          type='button'
          variant='tertiary'
          className='border-border bg-background relative flex h-auto w-full items-center justify-start overflow-hidden rounded-xl border p-0 text-left'
          onClick={() => openModal()}
        >
          <img
            src={ALBUM_BANNER_IMAGE}
            alt=''
            aria-hidden
            className='absolute inset-0 h-full w-full object-cover opacity-50'
          />
          <div className='from-background via-background/90 absolute inset-0 bg-linear-to-r via-60% to-transparent' />
          <div className='relative flex min-w-0 flex-1 items-center gap-3 p-4'>
            <Images className='text-fuchsia-600/70 dark:text-fuchsia-300/70 h-5 w-5 shrink-0' />
            <div className='min-w-0 flex-1'>
              <p className='text-sm font-medium'>Catch any good moments today?</p>
              <p className='text-muted-foreground text-xs'>
                {trip.sharedAlbumUrl
                  ? "Add today's photos to the shared album"
                  : 'Start a shared album for the trip'}
              </p>
            </div>
          </div>
        </Button>
        <SharedAlbumLinkModal
          key={isModalOpen ? 'open' : 'closed'}
          isOpen={isModalOpen}
          tripId={trip.id}
          currentUrl={trip.sharedAlbumUrl}
          canChange={canChangeExisting}
          startChanging={startChanging}
          isSaving={isSaving}
          onSubmit={(url) => void handleSave(url)}
          onClose={() => setIsModalOpen(false)}
        />
      </>
    );
  }

  if (variant === 'icon') {
    return (
      <>
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          aria-label='Shared album'
          title='Shared album'
          className='px-2'
          onClick={() => openModal()}
        >
          <Images className='h-4 w-4' />
        </Button>
        <SharedAlbumLinkModal
          key={isModalOpen ? 'open' : 'closed'}
          isOpen={isModalOpen}
          tripId={trip.id}
          currentUrl={trip.sharedAlbumUrl}
          canChange={canChangeExisting}
          startChanging={startChanging}
          isSaving={isSaving}
          onSubmit={(url) => void handleSave(url)}
          onClose={() => setIsModalOpen(false)}
        />
      </>
    );
  }

  return (
    <>
      <div className='bg-muted/40 flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm'>
        <WaypointMark mark={toMark('misc', 'ALBUM')} className='mt-0.5' />
        <div className='flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2'>
          <div className='min-w-0'>
            <p className='font-medium'>Shared album</p>
            <p
              className={join(
                shouldShowReminder
                  ? 'text-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {description}
            </p>
          </div>
          <div className='flex shrink-0 flex-row-reverse items-center gap-1 sm:flex-row sm:gap-3'>
            {trip.sharedAlbumUrl && canSet && (
              <Button
                type='button'
                variant='link'
                size='sm'
                className='h-auto p-0'
                onClick={() => openModal(true)}
              >
                <span className='hidden sm:inline'>Change</span>
                <Settings2 className='h-3.5 w-3.5 sm:hidden' />
              </Button>
            )}
            {trip.sharedAlbumUrl ? (
              <Button
                href={trip.sharedAlbumUrl}
                target='_blank'
                rel='noreferrer'
                size='sm'
              >
                Open album <ExternalLink className='h-3.5 w-3.5' />
              </Button>
            ) : (
              canSet && (
                <Button
                  type='button'
                  variant='primary'
                  size='sm'
                  onClick={() => openModal()}
                  className='mr-1'
                >
                  Add link
                </Button>
              )
            )}
          </div>
        </div>
      </div>
      <SharedAlbumLinkModal
        key={isModalOpen ? 'open' : 'closed'}
        isOpen={isModalOpen}
        tripId={trip.id}
        currentUrl={trip.sharedAlbumUrl}
        canChange={canChangeExisting}
          startChanging={startChanging}
        isSaving={isSaving}
        onSubmit={(url) => void handleSave(url)}
        onClose={() => setIsModalOpen(false)}
      />
    </>
  );
}

export default SharedAlbumSection;
