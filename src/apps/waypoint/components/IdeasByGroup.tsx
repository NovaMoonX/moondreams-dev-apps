import { useState } from 'react';

import {
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, ListChecks } from 'lucide-react';

import SearchInput from '@/components/SearchInput';
import SectionHeader from '@/components/SectionHeader';
import SelectionBar from '@/components/SelectionBar';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useSelection } from '@/hooks/useSelection';
import { useAppSelector } from '@/store';
import { formatClockTime } from '@/utils/formatUtils';
import IdeaCard from '@apps/waypoint/components/IdeaCard';
import IdeaDropField from '@apps/waypoint/components/IdeaDropField';
import IdeasToPlanSheet from '@apps/waypoint/components/IdeasToPlanSheet';
import { IDEA_GROUP_LABELS, IDEA_TYPES } from '@apps/waypoint/constants';
import {
  filterIdeasByType,
  isIdeaOnItinerary,
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { IdeaType, TripIdea, TripSpace } from '@apps/waypoint/types';
import { canCreateItem } from '@apps/waypoint/utils/roleGuards';
import { sortStayIdeas } from '@apps/waypoint/utils/stayCandidate';
import { getEventTime } from '@apps/waypoint/utils/tripTime';

const SEARCH_FROM = 8;
const DAY_MS = 86_400_000;

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

const parseIdeaType = (stored: unknown): IdeaType | null =>
  IDEA_TYPES.find((type) => type === stored) ?? null;

interface IdeasByGroupProps {
  trip: TripSpace;
  currentUserId: string;
  canAdd: boolean;
  /** The group the door that opened Ideas named. */
  initialIdeaType: IdeaType | null;
  onAdd: (ideaType: IdeaType) => void;
}

function IdeasByGroup({
  trip,
  currentUserId,
  canAdd,
  initialIdeaType,
  onAdd,
}: IdeasByGroupProps) {
  const ideas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const liveIds = useAppSelector((state) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const eventsState = useAppSelector((state) => state.waypoint.events);
  const [lastType, setLastType] = useLocalStorageState<IdeaType | null>(
    `waypoint:ideas-tab:${trip.id}`,
    null,
    parseIdeaType,
  );
  const [pickedType, setPickedType] = useState<IdeaType | null>(
    initialIdeaType,
  );
  const [query, setQuery] = useState('');
  const [openFold, setOpenFold] = useState<IdeaType | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const selection = useSelection();

  const ideaType = pickedType ?? lastType ?? 'RESTAURANT';
  const isStays = ideaType === 'STAY';
  const groupIdeas = isStays
    ? sortStayIdeas(trip, filterIdeasByType(ideas, ideaType))
    : filterIdeasByType(ideas, ideaType);
  const needle = query.trim().toLowerCase();
  const matching = groupIdeas.filter(
    (idea) => needle === '' || idea.title.toLowerCase().includes(needle),
  );
  const undecided = isStays
    ? matching
    : matching.filter((idea) => !isIdeaOnItinerary(idea, liveIds));
  const onPlan = isStays
    ? []
    : matching.filter((idea) => isIdeaOnItinerary(idea, liveIds));
  const canPlan = canCreateItem(trip, currentUserId) && !isStays;
  const canSelect =
    canPlan && groupIdeas.some((idea) => !isIdeaOnItinerary(idea, liveIds));
  const isSelecting = selection.isActive && canSelect;
  const picked = undecided.filter((idea) => selection.ids.has(idea.id));

  const getPlanLine = (idea: TripIdea) => {
    const event =
      eventsState.tripId === trip.id
        ? eventsState.items.find(
            (candidate) => candidate.id === idea.convertedToEntityId,
          )
        : undefined;
    if (event === undefined) return null;
    const { dayIndex, startTime } = getEventTime(trip, event);
    const day =
      dayIndex === null
        ? null
        : WEEKDAY_FORMAT.format(new Date(trip.startDate + dayIndex * DAY_MS));
    const when = [day, startTime === null ? null : formatClockTime(startTime)]
      .filter(Boolean)
      .join(' ');
    return when === '' ? 'On the plan' : `On the plan · ${when}`;
  };

  const changeTab = (value: string) => {
    const next = parseIdeaType(value);
    if (next === null) return;
    selection.exit();
    setQuery('');
    setPickedType(next);
    setLastType(next);
  };

  const getSelection = (idea: TripIdea) =>
    canPlan
      ? {
          isActive: isSelecting,
          isSelected: selection.ids.has(idea.id),
          onToggle: () => selection.toggle([idea.id]),
          onHold: () => {
            if (selection.isActive) return;
            selection.start();
            selection.toggle([idea.id]);
          },
        }
      : undefined;

  const renderEmpty = () => (
    <p className='text-muted-foreground text-sm'>
      {isStays
        ? 'Drop a listing link from Airbnb, Vrbo or a hotel to compare stays here.'
        : canAdd
          ? `No ${ideaType === 'RESTAURANT' ? 'food' : 'activity'} ideas yet. Paste a link or type a name; everyone on the trip can add and vote.`
          : `No ${ideaType === 'RESTAURANT' ? 'food' : 'activity'} ideas yet.`}
    </p>
  );

  const isFoldOpen = openFold === ideaType;

  return (
    <section className='space-y-4 pt-4'>
      <SectionHeader
        title='Ideas'
        subtitle={
          ideas.length > 0
            ? undefined
            : canAdd
              ? "Drop a spot you're excited about — the group votes on favorites."
              : 'Only members of this trip can add ideas.'
        }
        action={
          (canAdd || canSelect) && (
            <div className='flex items-center gap-3'>
              {canSelect && (
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  className="relative whitespace-nowrap before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-['']"
                  onClick={isSelecting ? selection.exit : selection.start}
                >
                  {!isSelecting && (
                    <ListChecks className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  {isSelecting ? 'Done' : 'Select'}
                </Button>
              )}
              {canAdd && (
                <Button
                  type='button'
                  className='shrink-0'
                  onClick={() => onAdd(ideaType)}
                >
                  Add
                </Button>
              )}
            </div>
          )
        }
      />
      {!isSelecting && (
        <IdeaDropField
          trip={trip}
          currentUserId={currentUserId}
          canAdd={canAdd}
          ideaType={ideaType}
        />
      )}
      <Tabs value={ideaType} onValueChange={changeTab} variant='pills'>
        <TabsList>
          {IDEA_TYPES.map((type) => {
            const count = filterIdeasByType(ideas, type).length;
            return (
              <TabsTrigger key={type} value={type}>
                {IDEA_GROUP_LABELS[type]}
                {count > 0 && ` ${count}`}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
      {groupIdeas.length >= SEARCH_FROM && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={`Search ${IDEA_GROUP_LABELS[ideaType].toLowerCase()}`}
        />
      )}
      {groupIdeas.length === 0 && renderEmpty()}
      {groupIdeas.length > 0 && matching.length === 0 && (
        <p className='text-muted-foreground text-sm'>Nothing matches that.</p>
      )}
      {undecided.length > 0 && (
        <div className='space-y-3'>
          {undecided.map((idea) => (
            <IdeaCard
              key={idea.id}
              trip={trip}
              idea={idea}
              currentUserId={currentUserId}
              selection={getSelection(idea)}
            />
          ))}
        </div>
      )}
      {onPlan.length > 0 && (
        <div className='space-y-3'>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className='text-muted-foreground! h-10 w-full justify-between! px-1! font-medium'
            aria-expanded={isFoldOpen}
            onClick={() => setOpenFold(isFoldOpen ? null : ideaType)}
          >
            <span>On the plan · {onPlan.length}</span>
            <ChevronDown
              className={isFoldOpen ? 'h-4 w-4 rotate-180' : 'h-4 w-4'}
              aria-hidden='true'
            />
          </Button>
          {isFoldOpen &&
            onPlan.map((idea) => (
              <IdeaCard
                key={idea.id}
                trip={trip}
                idea={idea}
                currentUserId={currentUserId}
                planLine={getPlanLine(idea)}
              />
            ))}
        </div>
      )}
      {isSelecting && (
        <SelectionBar
          note={`${picked.length} selected`}
          actions={[]}
          primary={{
            key: 'plan',
            label:
              picked.length === 0
                ? 'Add to the plan'
                : `Add ${picked.length} to the plan`,
            isDisabled: picked.length === 0,
            onClick: () => setIsAdding(true),
          }}
        />
      )}
      <IdeasToPlanSheet
        trip={trip}
        currentUserId={currentUserId}
        ideas={isAdding ? picked : null}
        onClose={() => setIsAdding(false)}
        onAdded={selection.exit}
      />
    </section>
  );
}

export default IdeasByGroup;
