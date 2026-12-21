import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Lightbulb, Search } from 'lucide-react';
import { useSelector } from 'react-redux';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackLink from '@/components/BackLink';
import DetailSheet from '@/components/DetailSheet';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import { findTopPlace } from '@/lib/places/placesLookup';
import type {
  PlaceSelectionBias,
  PlaceSelectionResult,
} from '@/lib/places/types';
import { useUserInfo } from '@/hooks/useUserInfo';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useStore } from 'react-redux';
import { useAppDispatch, type RootState } from '@/store';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import {
  DEFAULT_REMINDER_MINUTES_BEFORE,
  EVENT_LINK_KINDS_BY_TYPE,
  TIME_BLOCK_LABELS,
} from '@apps/waypoint/constants';
import {
  createEvent,
  deleteEvent,
  updateEvent,
  type EventFields,
} from '@apps/waypoint/store/actions/eventActions';
import { convertIdeaToEvent } from '@apps/waypoint/store/actions/ideaActions';
import {
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type {
  MealType,
  TimeBlock,
  TimelineEvent,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import {
  createEventLink,
  readEventLinks,
} from '@apps/waypoint/utils/eventLinks';
import { offerIdeasForDay } from '@apps/waypoint/utils/ideaOffers';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import {
  buildEventTimeFields,
  getEventSortTime,
} from '@apps/waypoint/utils/tripTime';

type View = 'main' | 'search' | 'ideas';

/** A new stop for the rest of today, found near a point, rather than a pencilled-in one being decided. */
export interface NearbyRequest {
  dayIndex: number;
  startTime: string;
  bias: { lat: number; lng: number } | null;
  biasLabel: string | null;
}

interface FindPlaceSheetProps {
  event: TimelineEvent | null;
  /** Runs the sheet with no event: ideas first, then a place search near the point, and a pick adds a new stop at `startTime`. */
  nearby?: NearbyRequest | null;
  onClose: () => void;
  trip: TripSpace;
  events: TimelineEvent[];
  currentUserId: string;
  canChange: boolean;
  onEdit: (event: TimelineEvent) => void;
}

interface Choice {
  name: string;
  place: PlaceSelectionResult | null;
  idea: TripIdea | null;
}

const getWhen = (event: TimelineEvent) => {
  if (event.startTime) return formatClockTime(event.startTime);
  if (event.partOfDay) return TIME_BLOCK_LABELS[event.partOfDay].toLowerCase();
  return null;
};

const MEAL_PARTS: Partial<Record<MealType, TimeBlock>> = {
  BREAKFAST: 'MORNING',
  LUNCH: 'AFTERNOON',
  DINNER: 'EVENING',
};

const getDecidedLinks = (event: TimelineEvent, ideaUrl: string | null) => {
  const existing = readEventLinks(event);
  if (existing.length > 0 || !ideaUrl) return existing;
  return [
    createEventLink(ideaUrl, [], {
      kind: EVENT_LINK_KINDS_BY_TYPE[event.eventType][0] ?? null,
    }),
  ];
};

/** A meal held with no time keeps its place in the day once decided, as the part of day the meal falls in. */
const getMealPart = (event: TimelineEvent) =>
  event.eventDetails && 'mealType' in event.eventDetails
    ? (MEAL_PARTS[event.eventDetails.mealType] ?? null)
    : null;

/** The stop before this one on its day that has a place: where "near" means when no area was said. */
const getStopBefore = (
  trip: TripSpace,
  events: TimelineEvent[],
  event: TimelineEvent,
) => {
  const time = getEventSortTime(trip, event) ?? '23:59';
  const before = events
    .filter(
      (other) =>
        other.id !== event.id &&
        !other.isArchived &&
        other.dayIndex === event.dayIndex &&
        other.latitude !== null &&
        other.longitude !== null &&
        (getEventSortTime(trip, other) ?? '') <= time,
    )
    .sort((a, b) =>
      (getEventSortTime(trip, a) ?? '').localeCompare(
        getEventSortTime(trip, b) ?? '',
      ),
    );
  return before[before.length - 1] ?? null;
};

/** Decides a pencilled-in spot in place: a searched place or one of the trip's ideas, keeping the stop's id, day and time. */
function PlaceholderSheet({
  event,
  onClose,
  trip,
  events,
  currentUserId,
  canChange,
  onEdit,
}: FindPlaceSheetProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const [view, setView] = useState<View>('main');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const ideas = useSelector((state: RootState) =>
    selectSortedIdeas(state, trip.id),
  );
  const liveIds = useSelector((state: RootState) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const authorInfo =
    useUserInfo(event === null ? [] : [event.createdBy])?.map ?? {};

  const close = () => {
    setView('main');
    setQuery('');
    onClose();
  };

  if (event === null) {
    return (
      <DetailSheet isOpen={false} onClose={close} title=''>
        {null}
      </DetailSheet>
    );
  }

  if (event.isPlaceholder !== true && busyId === null) {
    return (
      <DetailSheet isOpen onClose={close} title={event.title}>
        <p className='text-muted-foreground text-sm'>
          {`Someone already picked the place${event.locationName ? `: ${event.locationName}` : ''}.`}
        </p>
      </DetailSheet>
    );
  }

  const stopBefore = getStopBefore(trip, events, event);
  const bias: PlaceSelectionBias | undefined = stopBefore
    ? {
        latitude: stopBefore.latitude as number,
        longitude: stopBefore.longitude as number,
      }
    : trip.city
      ? { latitude: trip.city.latitude, longitude: trip.city.longitude }
      : undefined;
  const nearLabel =
    event.placeholderArea?.label ??
    stopBefore?.locationName ??
    stopBefore?.title ??
    null;
  const offered = offerIdeasForDay(ideas, liveIds, {
    dayIndex: event.dayIndex,
    partOfDay: event.partOfDay,
    ideaType: event.eventType === 'DINING' ? 'RESTAURANT' : 'ACTIVITY',
  });
  const canOfferIdeas =
    event.eventType === 'DINING' || event.eventType === 'ACTIVITY';
  const when = getWhen(event);
  const meta = [
    event.dayIndex === null
      ? null
      : getDayDateLabel(trip.startDate, event.dayIndex),
    when,
    'To decide',
  ]
    .filter(Boolean)
    .join(' · ');

  const decide = async (choice: Choice) => {
    const { events: liveEvents } = store.getState().waypoint;
    const live =
      liveEvents.tripId === trip.id
        ? liveEvents.items.find((item) => item.id === event.id)
        : undefined;
    if (live?.isPlaceholder !== true)
      throw new Error('Someone already picked the place.');
    const placed = choice.place;
    const next: TimelineEvent = {
      ...event,
      title: choice.name,
      locationName: placed?.name ?? null,
      address: placed?.address ?? null,
      latitude: placed?.latitude ?? null,
      longitude: placed?.longitude ?? null,
      place: placed?.place ?? null,
      links: getDecidedLinks(event, choice.idea?.linkUrl ?? null),
      linkUrl: null,
      linkPreview: null,
      linkKind: null,
      partOfDay:
        event.startTime === null
          ? (event.partOfDay ?? getMealPart(event))
          : event.partOfDay,
      isPlaceholder: false,
      placeholderArea: null,
    };
    const saved = await dispatch(
      updateEvent({
        uid: currentUserId,
        trip,
        eventId: event.id,
        event: next,
        previousEvent: event,
        ideaToMark: choice.idea?.id ?? null,
      }),
    ).unwrap();
    close();
    addToast({
      title: `Decided ${event.title}: ${choice.name}`,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: 'Undo',
        onClick: () =>
          void dispatch(
            updateEvent({
              uid: currentUserId,
              trip,
              eventId: event.id,
              event,
              previousEvent: saved,
              ideasToClear: choice.idea ? [choice.idea.id] : [],
            }),
          )
            .unwrap()
            .catch((error: unknown) =>
              addToast({
                title: 'Unable to undo that',
                description: getErrorMessage(
                  error,
                  'Someone may have changed it already.',
                ),
                type: 'error',
              }),
            ),
      },
    });
  };

  const run = async (key: string, getChoice: () => Promise<Choice>) => {
    if (busyId !== null) return;
    setBusyId(key);
    try {
      await decide(await getChoice());
    } catch (error) {
      addToast({
        title: "Couldn't decide that",
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pickIdea = (idea: TripIdea) =>
    void run(idea.id, async () => {
      const place = await findTopPlace(queryClient, idea.title, bias).catch(
        () => null,
      );
      return { name: idea.title, place, idea };
    });

  const ideaLine =
    offered.length === 0
      ? null
      : offered.length === 1
        ? offered[0].title
        : `${offered[0].title} and ${offered.length - 1} more`;

  const renderMain = () =>
    canChange ? (
      <div className='space-y-4'>
        <ActionGroup caption='Pick the place'>
          <ActionRow
            isGrouped
            icon={<Search className='size-4' aria-hidden='true' />}
            label={
              nearLabel ? `Search near ${nearLabel}` : 'Search for a place'
            }
            onClick={() => setView('search')}
          />
          {canOfferIdeas && ideaLine && (
            <ActionRow
              isGrouped
              icon={<Lightbulb className='size-4' aria-hidden='true' />}
              label='From your ideas'
              subtitle={ideaLine}
              onClick={() => setView('ideas')}
            />
          )}
        </ActionGroup>
        <ActionRow
          icon={<CalendarClock className='size-4' aria-hidden='true' />}
          label='Change the day, time or details'
          onClick={() => {
            close();
            onEdit(event);
          }}
        />
      </div>
    ) : (
      <p className='text-muted-foreground text-sm'>
        {event.createdBy === currentUserId
          ? 'You held the time. Someone planning the trip will pick the place.'
          : `${getMemberFirstName(authorInfo[event.createdBy]?.displayName)} held the time. Someone planning the trip will pick the place.`}
      </p>
    );

  const renderSearch = () => (
    <div className='space-y-4'>
      <BackLink onBack={() => setView('main')} />
      <PlaceAutocompleteInput
        label={nearLabel ? `Search near ${nearLabel}` : 'Search for a place'}
        placeholder='A name or address'
        value={query}
        onChange={setQuery}
        bias={bias}
        onSelect={(place) =>
          void run('search', async () => ({
            name: place.name,
            place,
            idea: null,
          }))
        }
      />
      {query.trim() !== '' && (
        <Button
          type='button'
          variant='secondary'
          loading={busyId === 'search'}
          disabled={busyId !== null}
          onClick={() =>
            void run('search', async () => ({
              name: query.trim(),
              place: null,
              idea: null,
            }))
          }
        >
          Use “{query.trim()}”
        </Button>
      )}
    </div>
  );

  const renderIdeas = () => (
    <div className='space-y-4'>
      <BackLink onBack={() => setView('main')} />
      <ActionGroup caption={`Ideas that fit ${event.title.toLowerCase()}`}>
        {offered.map((idea) => (
          <ActionRow
            key={idea.id}
            isGrouped
            isDisabled={busyId !== null}
            icon={<Lightbulb className='size-4' aria-hidden='true' />}
            label={busyId === idea.id ? `Deciding ${idea.title}…` : idea.title}
            subtitle={
              idea.voterUids.length > 0
                ? `${idea.voterUids.length} ${idea.voterUids.length === 1 ? 'vote' : 'votes'}`
                : undefined
            }
            onClick={() => pickIdea(idea)}
          />
        ))}
      </ActionGroup>
    </div>
  );

  return (
    <DetailSheet isOpen onClose={close} title={event.title} viewKey={view}>
      <div className='space-y-4'>
        <p className='text-muted-foreground -mt-2 text-sm'>{meta}</p>
        {view === 'search'
          ? renderSearch()
          : view === 'ideas'
            ? renderIdeas()
            : renderMain()}
      </div>
    </DetailSheet>
  );
}

const getNearbyMeal = (startTime: string): MealType => {
  const hour = Number(startTime.slice(0, 2));
  return hour < 11 ? 'BREAKFAST' : hour < 16 ? 'LUNCH' : 'DINNER';
};

const buildNearbyEvent = (
  trip: TripSpace,
  { dayIndex, startTime }: NearbyRequest,
  { name, place, idea }: Choice,
): EventFields => {
  const time = buildEventTimeFields(trip, {
    dayIndex,
    endDayIndex: dayIndex,
    startTime,
    partOfDay: null,
    endTime: null,
    timezone: null,
    endTimezone: null,
  });
  if (time === null) throw new Error("That time doesn't fit the trip.");
  const isFood = idea?.ideaType === 'RESTAURANT';
  const eventType = isFood ? 'DINING' : 'ACTIVITY';
  const linkUrl = idea?.linkUrl ?? null;
  return {
    ...time,
    isPlaceholder: false,
    placeholderArea: null,
    markEmoji: null,
    showPhotoOnRoute: null,
    travelFromPrevious: null,
    viaStayMinutes: null,
    attire: null,
    eventType,
    customTypeLabel: null,
    title: name,
    locationName: place?.name ?? null,
    address: place?.address ?? null,
    latitude: place?.latitude ?? null,
    longitude: place?.longitude ?? null,
    eventDetails: isFood
      ? { mealType: getNearbyMeal(startTime), cuisines: [] }
      : { settings: [] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    hoursSource: null,
    hoursWeekday: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: place?.place ?? null,
    links: linkUrl
      ? [
          createEventLink(linkUrl, [], {
            kind: EVENT_LINK_KINDS_BY_TYPE[eventType][0] ?? null,
          }),
        ]
      : [],
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: null,
    stackLabel: null,
    outingId: null,
    outingOrder: null,
    reminderMinutesBefore: DEFAULT_REMINDER_MINUTES_BEFORE,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
  };
};

/** Adds a new stop to the rest of today from the trip's ideas or a place search near a point. */
function NearbySheet({
  nearby,
  onClose,
  trip,
  currentUserId,
}: {
  nearby: NearbyRequest;
  onClose: () => void;
  trip: TripSpace;
  currentUserId: string;
}) {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const [view, setView] = useState<'main' | 'search'>('main');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const ideas = useSelector((state: RootState) =>
    selectSortedIdeas(state, trip.id),
  );
  const liveIds = useSelector((state: RootState) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const bias: PlaceSelectionBias | undefined = nearby.bias
    ? { latitude: nearby.bias.lat, longitude: nearby.bias.lng }
    : trip.city
      ? { latitude: trip.city.latitude, longitude: trip.city.longitude }
      : undefined;
  const slot = { dayIndex: nearby.dayIndex, partOfDay: null };
  const offered = [
    ...offerIdeasForDay(ideas, liveIds, { ...slot, ideaType: 'RESTAURANT' }),
    ...offerIdeasForDay(ideas, liveIds, { ...slot, ideaType: 'ACTIVITY' }),
  ];
  const label = nearby.biasLabel
    ? `Search near ${nearby.biasLabel}`
    : 'Search for a place';

  const undo = (eventId: string) =>
    void dispatch(deleteEvent({ uid: currentUserId, trip, eventId }))
      .unwrap()
      .catch((error: unknown) =>
        addToast({
          title: 'Unable to undo that',
          description: getErrorMessage(
            error,
            'Someone may have changed it already.',
          ),
          type: 'error',
        }),
      );

  const run = async (key: string, getChoice: () => Promise<Choice>) => {
    if (busyId !== null) return;
    setBusyId(key);
    try {
      const choice = await getChoice();
      const event = buildNearbyEvent(trip, nearby, choice);
      const saved = choice.idea
        ? await dispatch(
            convertIdeaToEvent({
              uid: currentUserId,
              trip,
              idea: choice.idea,
              event,
            }),
          ).unwrap()
        : await dispatch(
            createEvent({ uid: currentUserId, trip, event }),
          ).unwrap();
      onClose();
      addToast({
        title: `Added ${saved.title} at ${formatClockTime(nearby.startTime)}`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: { label: 'Undo', onClick: () => undo(saved.id) },
      });
    } catch (error) {
      addToast({
        title: "Couldn't add that",
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pickIdea = (idea: TripIdea) =>
    void run(idea.id, async () => {
      const place = await findTopPlace(queryClient, idea.title, bias).catch(
        () => null,
      );
      return { name: idea.title, place, idea };
    });

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title='Find something nearby'
      viewKey={view}
    >
      <div className='space-y-4'>
        <p className='text-muted-foreground -mt-2 text-sm'>{`Today · ${formatClockTime(nearby.startTime)}`}</p>
        {view === 'search' ? (
          <div className='space-y-4'>
            <BackLink onBack={() => setView('main')} />
            <PlaceAutocompleteInput
              label={label}
              placeholder='A name or address'
              value={query}
              onChange={setQuery}
              bias={bias}
              onSelect={(place) =>
                void run('search', async () => ({
                  name: place.name,
                  place,
                  idea: null,
                }))
              }
            />
          </div>
        ) : (
          <>
            {offered.length > 0 && (
              <ActionGroup caption='From your ideas'>
                {offered.map((idea) => (
                  <ActionRow
                    key={idea.id}
                    isGrouped
                    isDisabled={busyId !== null}
                    icon={<Lightbulb className='size-4' aria-hidden='true' />}
                    label={
                      busyId === idea.id ? `Adding ${idea.title}…` : idea.title
                    }
                    subtitle={[
                      `Add at ${formatClockTime(nearby.startTime)}`,
                      idea.voterUids.length > 0
                        ? `${idea.voterUids.length} ${idea.voterUids.length === 1 ? 'vote' : 'votes'}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={() => pickIdea(idea)}
                  />
                ))}
              </ActionGroup>
            )}
            <ActionRow
              icon={<Search className='size-4' aria-hidden='true' />}
              label={label}
              hasChevron
              onClick={() => setView('search')}
            />
          </>
        )}
      </div>
    </DetailSheet>
  );
}

function FindPlaceSheet(props: FindPlaceSheetProps) {
  return props.nearby ? (
    <NearbySheet
      nearby={props.nearby}
      onClose={props.onClose}
      trip={props.trip}
      currentUserId={props.currentUserId}
    />
  ) : (
    <PlaceholderSheet {...props} />
  );
}

export default FindPlaceSheet;
