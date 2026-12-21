import { useMemo, useState } from 'react';

import {
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Lightbulb } from 'lucide-react';

import { useAppSelector } from '@/store';
import IdeaDetailsOverlay from '@apps/waypoint/components/IdeaDetailsOverlay';
import IdeaVoteButton from '@apps/waypoint/components/IdeaVoteButton';
import SectionEntryRow from '@apps/waypoint/components/SectionEntryRow';
import {
  IDEA_TYPE_PLURAL_LABELS,
  PLACE_IDEA_TYPES,
} from '@apps/waypoint/constants';
import {
  isIdeaOnItinerary,
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { IdeaType, TripSpace } from '@apps/waypoint/types';
import { getIdeaTimingSummary } from '@apps/waypoint/utils/ideaLabels';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';

interface IdeasOverviewProps {
  trip: TripSpace;
  currentUserId: string;
  canAdd: boolean;
  /** The big card with voting and an add button is for before the trip; during it, Ideas is a quiet row. */
  isProminent: boolean;
  onOpen: () => void;
  onAdd: (ideaType: IdeaType) => void;
}

const PREVIEW_COUNT = 3;

function IdeasOverview({
  trip,
  currentUserId,
  canAdd,
  isProminent,
  onOpen,
  onAdd,
}: IdeasOverviewProps) {
  const ideas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const liveIds = useAppSelector((state) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const [ideaType, setIdeaType] = useState<IdeaType>('ACTIVITY');
  const undecided = useMemo(
    () => ideas.filter((idea) => !isIdeaOnItinerary(idea, liveIds)),
    [ideas, liveIds],
  );
  const onItinerary = ideas.length - undecided.length;

  if (!canAdd || !isProminent) {
    const summary =
      ideas.length === 0
        ? 'No ideas yet'
        : `${ideas.length} ${ideas.length === 1 ? 'idea' : 'ideas'}${
            onItinerary > 0 ? `, ${onItinerary} on the itinerary` : ''
          }`;

    return (
      <SectionEntryRow
        heading='Ideas'
        icon={<Lightbulb className='h-5 w-5' />}
        title='Trip ideas'
        summary={summary}
        onOpen={onOpen}
      />
    );
  }

  const preview = undecided
    .filter((idea) => idea.ideaType === ideaType)
    .slice(0, PREVIEW_COUNT);
  const isAllScheduled =
    preview.length === 0 && ideas.some((idea) => idea.ideaType === ideaType);
  const pluralLabel = IDEA_TYPE_PLURAL_LABELS[ideaType].toLowerCase();

  return (
    <section className='border-accent-foreground/20 bg-accent/60 space-y-3 rounded-xl border p-4 [--color-primary-foreground:var(--color-background)] [--color-primary:var(--color-foreground)]'>
      <div className='flex items-start gap-3'>
        <span className='bg-accent text-accent-foreground flex h-8 w-8 shrink-0 items-center justify-center rounded-full'>
          <Lightbulb className='h-4 w-4' />
        </span>
        <div className='min-w-0'>
          <h3 className='font-semibold'>Ideas for the trip</h3>
          <p className='text-muted-foreground text-sm'>
            Drop a spot you&apos;re excited about and vote on the group&apos;s
            favorites.
          </p>
        </div>
      </div>
      <Tabs
        value={ideaType}
        onValueChange={(value) => setIdeaType(value as IdeaType)}
        variant='pills'
      >
        <TabsList>
          {PLACE_IDEA_TYPES.map((type) => (
            <TabsTrigger
              key={type}
              value={type}
              className='aria-selected:bg-accent! aria-selected:text-accent-foreground!'
            >
              {IDEA_TYPE_PLURAL_LABELS[type]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {preview.length === 0 ? (
        <div className='flex flex-col items-center gap-1 pt-2 pb-2 text-center'>
          <span className='text-4xl leading-none' aria-hidden='true'>
            <WaypointMark mark={toMark('idea', ideaType)} className='h-9 w-9' />
          </span>
          <p className='mt-1 font-semibold'>
            {isAllScheduled
              ? `All your ${pluralLabel} are on the itinerary`
              : `No ${pluralLabel} yet`}
          </p>
          <p className='text-muted-foreground text-sm'>
            {isAllScheduled
              ? 'Got another one in mind? Add it for the group.'
              : 'Be the first to suggest one for the group.'}
          </p>
          <Button
            type='button'
            size='sm'
            className='mt-2'
            onClick={() => onAdd(ideaType)}
          >
            + Add an idea
          </Button>
        </div>
      ) : (
        <div className='divide-border divide-y'>
          {preview.map((idea) => {
            const timing = getIdeaTimingSummary(trip, idea);
            return (
              <IdeaDetailsOverlay
                key={idea.id}
                trip={trip}
                idea={idea}
                currentUserId={currentUserId}
                renderTrigger={(openProps, anchor) => (
                  <div
                    {...openProps}
                    className='flex cursor-pointer items-center justify-between gap-3 px-3 py-2'
                  >
                    <span className='flex min-w-0 items-center gap-2 text-sm'>
                      <WaypointMark mark={toMark('idea', idea.ideaType)} />
                      {anchor(
                        <span className='block min-w-0'>
                          <span className='block truncate font-medium'>
                            {idea.title}
                          </span>
                          {timing && (
                            <span className='text-muted-foreground block truncate text-xs'>
                              {timing}
                            </span>
                          )}
                        </span>,
                      )}
                    </span>
                    <span
                      onClick={(clickEvent) => clickEvent.stopPropagation()}
                    >
                      <IdeaVoteButton
                        trip={trip}
                        idea={idea}
                        currentUserId={currentUserId}
                      />
                    </span>
                  </div>
                )}
              />
            );
          })}
        </div>
      )}
      {(preview.length > 0 || ideas.length > 0) && (
        <div className='flex items-center gap-3'>
          {preview.length > 0 && (
            <Button type='button' size='sm' onClick={() => onAdd(ideaType)}>
              + Add an idea
            </Button>
          )}
          {ideas.length > 0 && (
            <Button
              type='button'
              variant='link'
              size='sm'
              className='ml-auto h-auto p-0 text-sm'
              onClick={onOpen}
            >
              See all {ideas.length} <ChevronRight className='h-4 w-4' />
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export default IdeasOverview;
