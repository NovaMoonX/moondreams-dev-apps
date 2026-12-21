import { useMemo, useState, type ReactNode } from 'react';

import {
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, ListChecks } from 'lucide-react';

import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import SelectionBar from '@/components/SelectionBar';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useSelection } from '@/hooks/useSelection';
import {
  rankCandidates,
  type CompareGroup,
  type RankItem,
} from '@/lib/compare/rank';
import { useAppSelector } from '@/store';
import { formatClockTime } from '@/utils/formatUtils';
import IdeaCard from '@apps/waypoint/components/IdeaCard';
import StayCompareScreen from '@apps/waypoint/components/StayCompareScreen';
import IdeaDropField from '@apps/waypoint/components/IdeaDropField';
import StayCriteriaRow from '@apps/waypoint/components/StayCriteriaRow';
import IdeasToPlanSheet from '@apps/waypoint/components/IdeasToPlanSheet';
import {
  IDEA_GROUP_LABELS,
  IDEA_TYPES,
  TIME_BLOCK_LABELS,
} from '@apps/waypoint/constants';
import {
  filterIdeasByType,
  isIdeaOnItinerary,
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { IdeaType, TripIdea, TripSpace } from '@apps/waypoint/types';
import { canCreateItem, isTripMember } from '@apps/waypoint/utils/roleGuards';
import { getStayPicks, toLiveStayNights } from '@apps/waypoint/utils/stayPick';
import { useStayTimes } from '@apps/waypoint/queries/stayTimeQueries';
import {
  getStayNightsLabel,
  getStayPrice,
  sortStayIdeas,
} from '@apps/waypoint/utils/stayCandidate';
import { readStayFact } from '@apps/waypoint/utils/stayCriteria';
import { getEventTime } from '@apps/waypoint/utils/tripTime';

const SEARCH_FROM = 8;
const MAX_COMPARED = 4;
const GROUP_ORDER: CompareGroup[] = ['MEETS', 'UNKNOWN', 'MISSES'];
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
  const optionsState = useAppSelector((state) => state.waypoint.eventOptions);
  const staysState = useAppSelector((state) => state.waypoint.stays);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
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
  const [isComparing, setIsComparing] = useState(false);
  const [isAtLimit, setIsAtLimit] = useState(false);
  const selection = useSelection();

  const ideaType = pickedType ?? lastType ?? 'RESTAURANT';
  const isStays = ideaType === 'STAY';
  const criteria = trip.stayCriteria;
  const stayIdeas = useMemo(
    () => sortStayIdeas(trip, filterIdeasByType(ideas, 'STAY')),
    [trip, ideas],
  );
  const liveStays = useMemo(
    () =>
      toLiveStayNights(staysState.tripId === trip.id ? staysState.items : []),
    [staysState, trip.id],
  );
  const { pickedIds, notChosenIds } = useMemo(
    () =>
      isEasierPlanning
        ? getStayPicks(trip, stayIdeas, liveStays)
        : { pickedIds: new Set<string>(), notChosenIds: new Set<string>() },
    [isEasierPlanning, trip, stayIdeas, liveStays],
  );
  const openStayIdeas = useMemo(
    () =>
      stayIdeas.filter(
        (idea) => !pickedIds.has(idea.id) && !notChosenIds.has(idea.id),
      ),
    [stayIdeas, pickedIds, notChosenIds],
  );
  const times = useStayTimes(trip.id, stayIdeas, criteria, isStays);
  const ranked = useMemo(() => {
    const stayById = new Map(openStayIdeas.map((idea) => [idea.id, idea]));
    return rankCandidates(
      openStayIdeas.flatMap((idea): RankItem[] =>
        idea.stay === null
          ? []
          : [
              {
                id: idea.id,
                candidate: idea.stay.candidate,
                votes: idea.voterUids.length,
              },
            ],
      ),
      criteria,
      {
        readFact: (item, key) => {
          const stay = stayById.get(item.id)?.stay;
          return stay == null ? null : readStayFact(trip, stay, key);
        },
        timeTo: times.minutes,
      },
      (item) => {
        const stay = stayById.get(item.id)?.stay;
        return stay == null
          ? null
          : (getStayPrice(trip, stay)?.perUnitEachMinor ?? null);
      },
    )
      .flatMap((entry) => {
        const idea = stayById.get(entry.item.id);
        return idea === undefined ? [] : [{ idea, ...entry }];
      })
      .sort(
        (a, b) =>
          GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
          (b.idea.stay?.candidate.isShortlisted === true ? 1 : 0) -
            (a.idea.stay?.candidate.isShortlisted === true ? 1 : 0),
      );
  }, [openStayIdeas, criteria, times.minutes, trip]);
  const groupIdeas = isStays
    ? [
        ...stayIdeas.filter((idea) => pickedIds.has(idea.id)),
        ...ranked.map((entry) => entry.idea),
        ...stayIdeas.filter((idea) => notChosenIds.has(idea.id)),
      ]
    : filterIdeasByType(ideas, ideaType);
  const needle = query.trim().toLowerCase();
  const matching = groupIdeas.filter(
    (idea) => needle === '' || idea.title.toLowerCase().includes(needle),
  );
  const bookedStays = matching.filter((idea) => pickedIds.has(idea.id));
  const notChosenStays = matching.filter((idea) => notChosenIds.has(idea.id));
  const undecided = isStays
    ? matching.filter(
        (idea) => !pickedIds.has(idea.id) && !notChosenIds.has(idea.id),
      )
    : matching.filter((idea) => !isIdeaOnItinerary(idea, liveIds));
  const onPlan = isStays
    ? []
    : matching.filter((idea) => isIdeaOnItinerary(idea, liveIds));
  const matchingMisses = isStays
    ? matching.filter(
        (idea) =>
          ranked.find((entry) => entry.idea.id === idea.id)?.group === 'MISSES',
      )
    : [];
  const canPlan = canCreateItem(trip, currentUserId) && !isStays;
  const canCompare =
    isStays && isEasierPlanning && isTripMember(trip, currentUserId);
  const canSelect = isStays
    ? canCompare && openStayIdeas.length >= 2
    : canPlan && groupIdeas.some((idea) => !isIdeaOnItinerary(idea, liveIds));
  const isSelecting = selection.isActive && canSelect;
  const picked = (
    isStays ? ranked.map((entry) => entry.idea) : undecided
  ).filter((idea) => selection.ids.has(idea.id));

  const getPlanLine = (idea: TripIdea) => {
    const option =
      optionsState.tripId === trip.id
        ? optionsState.items.find(
            (candidate) => candidate.id === idea.convertedToEntityId,
          )
        : undefined;
    const eventId = option?.eventId ?? idea.convertedToEntityId;
    const event =
      eventsState.tripId === trip.id
        ? eventsState.items.find((candidate) => candidate.id === eventId)
        : undefined;
    if (event === undefined) return null;
    const { dayIndex, startTime, partOfDay } = getEventTime(trip, event);
    const day =
      dayIndex === null
        ? null
        : WEEKDAY_FORMAT.format(new Date(trip.startDate + dayIndex * DAY_MS));
    const when =
      startTime !== null
        ? formatClockTime(startTime)
        : partOfDay !== null
          ? TIME_BLOCK_LABELS[partOfDay].toLowerCase()
          : 'Not timed yet';
    return `On the plan · ${[day, when].filter(Boolean).join(startTime !== null || partOfDay !== null ? ' ' : ' · ')}`;
  };

  const getBookedLine = (idea: TripIdea) =>
    idea.stay === null
      ? 'Booked'
      : `Booked · ${getStayNightsLabel(trip, idea.stay)}`;

  const toggleStay = (idea: TripIdea) => {
    const isAtMost =
      !selection.ids.has(idea.id) && picked.length >= MAX_COMPARED;
    setIsAtLimit(isAtMost);
    if (!isAtMost) selection.toggle([idea.id]);
  };

  const changeTab = (value: string) => {
    const next = parseIdeaType(value);
    if (next === null) return;
    selection.exit();
    setIsAtLimit(false);
    setQuery('');
    setPickedType(next);
    setLastType(next);
  };

  const getSelection = (idea: TripIdea) =>
    canPlan || canCompare
      ? {
          isActive: isSelecting,
          isSelected: selection.ids.has(idea.id),
          onToggle: () =>
            isStays ? toggleStay(idea) : selection.toggle([idea.id]),
          onHold: () => {
            if (selection.isActive) return;
            selection.start();
            selection.toggle([idea.id]);
          },
        }
      : undefined;

  const stayNote =
    picked.length < 2
      ? 'Pick 2 to 4'
      : isAtLimit
        ? 'Up to 4 at a time'
        : `${picked.length} selected`;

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

  const renderFold = (
    label: string,
    foldIdeas: TripIdea[],
    renderIdea: (idea: TripIdea) => ReactNode,
  ) => (
    <div className='space-y-3'>
      <Button
        type='button'
        variant='tertiary'
        size='sm'
        className='text-muted-foreground! h-10 w-full justify-between! px-1! font-medium'
        aria-expanded={isFoldOpen}
        onClick={() => setOpenFold(isFoldOpen ? null : ideaType)}
      >
        <span>
          {label} · {foldIdeas.length}
        </span>
        <ChevronDown
          className={isFoldOpen ? 'h-4 w-4 rotate-180' : 'h-4 w-4'}
          aria-hidden='true'
        />
      </Button>
      {isFoldOpen && foldIdeas.map(renderIdea)}
    </div>
  );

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
                  onClick={
                    isSelecting
                      ? () => {
                          selection.exit();
                          setIsAtLimit(false);
                        }
                      : selection.start
                  }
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
      {isStays && (
        <StayCriteriaRow
          trip={trip}
          currentUserId={currentUserId}
          skipped={times.skipped}
          skipDetail={times.error}
        />
      )}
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
      {bookedStays.length > 0 && (
        <div className='space-y-3'>
          {bookedStays.map((idea) => (
            <IdeaCard
              key={idea.id}
              trip={trip}
              idea={idea}
              currentUserId={currentUserId}
              planLine={getBookedLine(idea)}
            />
          ))}
        </div>
      )}
      {undecided.length > 0 && (
        <div className='space-y-3'>
          {undecided.map((idea) => {
            const entry = isStays
              ? ranked.find((candidate) => candidate.idea.id === idea.id)
              : undefined;
            const firstMiss = matchingMisses[0]?.id === idea.id;
            return (
              <div key={idea.id} className='space-y-3'>
                {firstMiss && (
                  <SectionDivider
                    label={`Misses a must · ${matchingMisses.length}`}
                  />
                )}
                <IdeaCard
                  trip={trip}
                  idea={idea}
                  currentUserId={currentUserId}
                  selection={getSelection(idea)}
                  stayRank={
                    entry === undefined
                      ? undefined
                      : { standing: entry.standing, criteria }
                  }
                />
              </div>
            );
          })}
        </div>
      )}
      {onPlan.length > 0 &&
        renderFold('On the plan', onPlan, (idea) => (
          <IdeaCard
            key={idea.id}
            trip={trip}
            idea={idea}
            currentUserId={currentUserId}
            planLine={getPlanLine(idea)}
          />
        ))}
      {notChosenStays.length > 0 &&
        renderFold("Didn't book", notChosenStays, (idea) => (
          <IdeaCard
            key={idea.id}
            trip={trip}
            idea={idea}
            currentUserId={currentUserId}
          />
        ))}
      {isSelecting && isStays && (
        <SelectionBar
          note={stayNote}
          actions={[]}
          primary={{
            key: 'compare',
            label: picked.length === 0 ? 'Compare' : `Compare ${picked.length}`,
            isDisabled: picked.length < 2,
            onClick: () => setIsComparing(true),
          }}
        />
      )}
      {isSelecting && !isStays && (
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
      {isComparing && isStays && picked.length >= 2 && (
        <StayCompareScreen
          trip={trip}
          currentUserId={currentUserId}
          ideas={picked}
          onClose={() => setIsComparing(false)}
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
