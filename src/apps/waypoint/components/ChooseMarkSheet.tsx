import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { Check } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import EmojiPicker from '@/components/EmojiPicker';
import FormSheet from '@/components/FormSheet';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import EventMark from '@apps/waypoint/components/EventMark';
import { EVENT_MARK_EMOJI } from '@apps/waypoint/constants';
import { setEventMark } from '@apps/waypoint/store/actions/eventActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventPhoto, getMarkCategory, getMarkSuggestions } from '@apps/waypoint/utils/eventMark';

interface ChooseMarkSheetProps {
  isOpen: boolean;
  onClose: () => void;
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
}

function ChooseMarkSheet({ isOpen, onClose, trip, event, currentUserId }: ChooseMarkSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const hasPhoto = getEventPhoto(event) !== null;
  const showsPhoto = event.showPhotoOnRoute !== false;

  const write = (change: { markEmoji: string | null } | { showPhotoOnRoute: boolean | null }) =>
    dispatch(setEventMark({ uid: currentUserId, trip, event, change })).unwrap();

  const showFailure = (error: unknown) => {
    console.error(error);
    addToast({ title: 'Couldn’t change the mark', description: getErrorMessage(error, 'Please try again.'), type: 'error' });
  };

  const choose = (markEmoji: string | null) => {
    const previousMark = event.markEmoji ?? null;
    onClose();
    void write({ markEmoji })
      .then(() =>
        addToast({
          title: 'Changed the mark',
          description: hasPhoto && showsPhoto ? 'The photo still shows on the route' : undefined,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: 'Undo',
            onClick: () => void write({ markEmoji: previousMark }).catch(showFailure),
          },
        }),
      )
      .catch(showFailure);
  };

  return (
    <FormSheet isOpen={isOpen} onClose={onClose} title='Choose a mark' isDrawerWhenShort>
      <div className='space-y-4'>
        {hasPhoto ? (
          <label className='flex min-h-16 items-center gap-3 px-3'>
            <EventMark event={{ ...event, showPhotoOnRoute: null }} />
            <span className='min-w-0 flex-1'>
              <span className='block font-medium'>Show the photo on the route</span>
              <span className='text-muted-foreground block text-sm'>Your mark shows when it’s off</span>
            </span>
            <AppToggle
              checked={showsPhoto}
              onCheckedChange={(checked) => void write({ showPhotoOnRoute: checked }).catch(showFailure)}
              aria-label='Show the photo on the route'
            />
          </label>
        ) : (
          <p className='text-muted-foreground text-sm'>Shows on the route and the Overview</p>
        )}
        <Button
          type='button'
          variant='tertiary'
          className='h-16 w-full justify-start gap-3 px-3 text-left font-normal'
          onClick={() => choose(null)}
        >
          <EventMark event={{ ...event, markEmoji: null, links: [], linkPreview: null, place: null, isPlaceholder: null }} />
          <span className='min-w-0 flex-1'>
            <span className='block font-medium'>Use the default</span>
            <span className='text-muted-foreground block text-sm'>Picked from the title</span>
          </span>
          {(event.markEmoji ?? null) === null && <Check aria-hidden='true' className='text-primary size-5' />}
        </Button>
        <EmojiPicker
          categories={EVENT_MARK_EMOJI}
          suggested={getMarkSuggestions(event)}
          value={event.markEmoji ?? null}
          initialCategoryId={getMarkCategory(event)}
          onPick={choose}
        />
      </div>
    </FormSheet>
  );
}

export default ChooseMarkSheet;
