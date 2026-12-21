import { useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { Armchair, CircleDashed, Lightbulb } from 'lucide-react';
import { useSelector, useStore } from 'react-redux';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import {
  createEvent,
  deleteEvent,
} from '@apps/waypoint/store/actions/eventActions';
import {
  isIdeaOnItinerary,
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';
import { offerIdeasForDay } from '@apps/waypoint/utils/ideaOffers';
import { buildPlaceholderEvent } from '@apps/waypoint/utils/placeholders';
import { buildEventTimeFields } from '@apps/waypoint/utils/tripTime';

interface FillDaySheetProps {
  trip: TripSpace;
  /** Null keeps the sheet closed. */
  dayIndex: number | null;
  currentUserId: string;
  canPencilIn: boolean;
  onClose: () => void;
  onPencilIn: (dayIndex: number) => void;
  onAddIdea: (idea: TripIdea, dayIndex: number) => void;
  onSeeIdeas: () => void;
}

const WEEKDAY = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const formatVotes = (count: number) =>
  count === 0 ? null : `${count} ${count === 1 ? 'vote' : 'votes'}`;

function FillDaySheet({
  trip,
  dayIndex,
  currentUserId,
  canPencilIn,
  onClose,
  onPencilIn,
  onAddIdea,
  onSeeIdeas,
}: FillDaySheetProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const ideas = useSelector((state: RootState) =>
    selectSortedIdeas(state, trip.id),
  );
  const liveIds = useSelector((state: RootState) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const [isKeeping, setIsKeeping] = useState(false);

  if (dayIndex === null) {
    return (
      <DetailSheet isOpen={false} onClose={onClose} title=''>
        {null}
      </DetailSheet>
    );
  }

  const weekday = WEEKDAY.format(
    new Date(trip.startDate + dayIndex * 86_400_000),
  );
  const offered = offerIdeasForDay(ideas, liveIds, {
    dayIndex,
    partOfDay: null,
    ideaType: null,
  });
  const hasOpenIdeas = ideas.some((idea) => !isIdeaOnItinerary(idea, liveIds));

  const getTiming = (idea: TripIdea) => {
    const block = idea.ideaDetails?.suggestedTimeBlocks[0];
    const blockLabel = block ? TIME_BLOCK_LABELS[block] : null;
    if (!(idea.ideaDetails?.suggestedDays ?? []).includes(dayIndex))
      return blockLabel;
    return blockLabel ? `${weekday} ${blockLabel.toLowerCase()}` : weekday;
  };

  const keepFree = async () => {
    const time = buildEventTimeFields(trip, {
      dayIndex,
      endDayIndex: dayIndex,
      startTime: '09:00',
      partOfDay: null,
      endTime: '21:00',
      timezone: null,
      endTimezone: null,
    });
    if (time === null) return;
    setIsKeeping(true);
    try {
      const base = buildPlaceholderEvent(
        {
          title: 'Free day',
          eventType: 'FREE_TIME',
          mealType: null,
          dayIndex,
          startTime: null,
          partOfDay: null,
          area: null,
          isJustMe: false,
        },
        currentUserId,
      );
      const saved = await dispatch(
        createEvent({
          uid: currentUserId,
          trip,
          event: {
            ...base,
            ...time,
            isPlaceholder: false,
            reminderEnabled: false,
          },
        }),
      ).unwrap();
      onClose();
      addToast({
        title: `${weekday} is kept free`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            const { events: liveEvents } = store.getState().waypoint;
            const live =
              liveEvents.tripId === trip.id
                ? liveEvents.items.find((item) => item.id === saved.id)
                : undefined;
            const isUnchanged =
              live !== undefined &&
              (
                [
                  'title',
                  'eventType',
                  'dayIndex',
                  'startTime',
                  'endTime',
                  'startAt',
                  'endAt',
                  'notes',
                  'locationName',
                ] as const
              ).every((key) => live[key] === saved[key]);
            if (!isUnchanged) {
              addToast({
                title: 'Changed since, so it stays',
                description: 'Someone edited the free day in the meantime.',
              });
              return;
            }
            void dispatch(
              deleteEvent({ uid: currentUserId, trip, eventId: saved.id }),
            )
              .unwrap()
              .catch((error: unknown) => {
                console.error('Undoing a kept-free day failed', error);
                addToast({
                  title: 'Unable to undo that',
                  description: getErrorMessage(
                    error,
                    'Someone may have changed it already.',
                  ),
                  type: 'error',
                });
              });
          },
        },
      });
    } catch (error) {
      console.error('Keeping a day free failed', error);
      addToast({
        title: `Couldn't keep ${weekday} free`,
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsKeeping(false);
    }
  };

  return (
    <DetailSheet isOpen onClose={onClose} title={`Fill ${weekday}`}>
      <div className='space-y-4'>
        {hasOpenIdeas && (
          <ActionGroup
            caption={offered.length > 0 ? 'From your ideas' : undefined}
          >
            {offered.map((idea) => (
              <ActionRow
                key={idea.id}
                isGrouped
                icon={<Lightbulb className='size-4' aria-hidden='true' />}
                label={idea.title}
                subtitle={[
                  `Add to ${weekday}`,
                  getTiming(idea),
                  formatVotes(idea.voterUids.length),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                hasChevron
                onClick={() => onAddIdea(idea, dayIndex)}
              />
            ))}
            <ActionRow
              isGrouped
              icon={<Lightbulb className='size-4' aria-hidden='true' />}
              label='See all ideas'
              hasChevron
              onClick={onSeeIdeas}
            />
          </ActionGroup>
        )}
        <ActionGroup>
          {canPencilIn && (
            <ActionRow
              isGrouped
              icon={<CircleDashed className='size-4' aria-hidden='true' />}
              label='Pencil something in'
              subtitle='A time now, the place later'
              hasChevron
              onClick={() => onPencilIn(dayIndex)}
            />
          )}
          <ActionRow
            isGrouped
            isDisabled={isKeeping}
            icon={<Armchair className='size-4' aria-hidden='true' />}
            label={isKeeping ? `Keeping ${weekday} free…` : 'Keep it free'}
            subtitle={`Marks ${weekday} as free time`}
            onClick={() => void keepFree()}
          />
        </ActionGroup>
        <p className='text-muted-foreground text-xs'>
          Arrivals, stays and errands don’t count toward a planned day.
        </p>
      </div>
    </DetailSheet>
  );
}

export default FillDaySheet;
