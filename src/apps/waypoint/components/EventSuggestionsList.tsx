import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ThumbsUp } from 'lucide-react';
import { shallowEqual } from 'react-redux';

import { useAppDispatch, useAppSelector } from '@/store';
import { useUserInfo } from '@/hooks/useUserInfo';
import { getErrorMessage } from '@/utils/errorUtils';
import { useSwapInWithUndo } from '@apps/waypoint/hooks/useSwapInWithUndo';
import {
  deleteEventOption,
  voteOnOption,
} from '@apps/waypoint/store/actions/eventOptionActions';
import { selectEventOptionViews } from '@apps/waypoint/store/selectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getOptionTimeLabel } from '@apps/waypoint/utils/optionTime';
import {
  canDeleteOption,
  canSwapOption,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';

interface EventSuggestionsListProps {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  /** Pending options always show; the "+ Suggest a change" action only where the details are already open. */
  showSuggestAction: boolean;
  onSuggest: (event: TimelineEvent, option?: OptionView) => void;
}

function OptionRow({
  trip,
  event,
  view,
  views,
  currentUserId,
  onEdit,
}: {
  trip: TripSpace;
  event: TimelineEvent;
  view: OptionView;
  views: OptionView[];
  currentUserId: string;
  onEdit: (view: OptionView) => void;
}) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const voteCount = Object.keys(view.votes).length;
  const isUpvoted = currentUserId in view.votes;
  const isOwn = view.createdBy === currentUserId;
  const timeLabel = getOptionTimeLabel(trip, event, view);
  const authorName =
    useUserInfo([view.createdBy])?.map[view.createdBy]?.displayName ||
    'Someone';

  const swapIn = useSwapInWithUndo(trip, event, currentUserId);

  const fail = (title: string, failure: unknown) => {
    console.error(failure);
    addToast({
      title,
      description: getErrorMessage(failure, 'Please try again.'),
      type: 'error',
    });
  };

  const handleVote = async () => {
    try {
      await dispatch(
        voteOnOption({ uid: currentUserId, trip, event, target: view, views }),
      ).unwrap();
    } catch (voteError) {
      fail('Unable to save your vote', voteError);
    }
  };

  const handleSwapIn = async () => {
    const confirmed = await confirm({
      title: 'Swap in this option',
      message: `Swap "${view.title}" in for "${event.title}"? The current event becomes an option.`,
    });
    if (!confirmed) {
      return;
    }
    setIsSubmitting(true);
    try {
      await swapIn(view);
    } catch (swapError) {
      fail('Unable to swap this in', swapError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async () => {
    const confirmed = await confirm({
      title: 'Remove option',
      message: `Remove "${view.title}" from the other options?`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    setIsSubmitting(true);
    try {
      await dispatch(
        deleteEventOption({ uid: currentUserId, trip, option: view }),
      ).unwrap();
    } catch (removeError) {
      fail('Unable to remove this option', removeError);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className='border-border bg-background flex flex-wrap items-center justify-between gap-2 rounded-md border p-2'>
      <div className='min-w-0'>
        <p className='text-sm font-medium'>{view.title}</p>
        <p className='text-muted-foreground text-xs'>
          {timeLabel ? `${timeLabel} · ` : ''}
          {view.locationName ? `${view.locationName} · ` : ''}Added by{' '}
          {authorName}
        </p>
        {view.note && (
          <p className='text-muted-foreground/70 mt-1 text-xs italic'>
            {view.note}
          </p>
        )}
      </div>
      <div className='flex shrink-0 items-center gap-1.5'>
        <Button
          type='button'
          size='sm'
          variant='tertiary'
          aria-label={isUpvoted ? 'Remove upvote' : 'Upvote'}
          onClick={() => void handleVote()}
        >
          <ThumbsUp
            className={join(
              'h-3.5 w-3.5',
              isUpvoted && 'text-primary fill-current',
            )}
          />{' '}
          {voteCount}
        </Button>
        {isOwn && (
          <Button
            type='button'
            size='sm'
            variant='tertiary'
            onClick={() => onEdit(view)}
          >
            Edit
          </Button>
        )}
        {canDeleteOption(trip, currentUserId, view) && (
          <Button
            type='button'
            size='sm'
            variant='secondary'
            loading={isSubmitting}
            onClick={() => void handleRemove()}
          >
            Remove
          </Button>
        )}
        {canSwapOption(trip, currentUserId) && (
          <Button
            type='button'
            size='sm'
            loading={isSubmitting}
            onClick={() => void handleSwapIn()}
          >
            Swap in
          </Button>
        )}
      </div>
    </div>
  );
}

function EventSuggestionsList({
  trip,
  event,
  currentUserId,
  showSuggestAction,
  onSuggest,
}: EventSuggestionsListProps) {
  const views = useAppSelector(selectEventOptionViews(event.id), shallowEqual);

  if (
    !isTripMember(trip, currentUserId) ||
    event.isArchived ||
    (views.length === 0 && !showSuggestAction)
  ) {
    return null;
  }

  return (
    <div
      className={join(
        'relative ml-4 space-y-2 border-l-2 border-dashed pl-4',
        "before:absolute before:-top-2 before:-left-0.5 before:h-2 before:border-l-2 before:border-dashed before:content-['']",
        '[div:has([data-paid-tab])+&]:before:-top-8 [div:has([data-paid-tab])+&]:before:h-8',
      )}
    >
      {views.map((view) => (
        <OptionRow
          key={view.id}
          trip={trip}
          event={event}
          view={view}
          views={views}
          currentUserId={currentUserId}
          onEdit={(selected) => onSuggest(event, selected)}
        />
      ))}
      {showSuggestAction && (
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          className='h-auto p-0 text-xs'
          onClick={() => onSuggest(event)}
        >
          + Suggest a change
        </Button>
      )}
    </div>
  );
}

export default EventSuggestionsList;
