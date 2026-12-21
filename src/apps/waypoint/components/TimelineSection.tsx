import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  memo,
} from 'react';

import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@moondreamsdev/dreamer-ui/components';
import ActionChips from '@/components/ActionChips';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import AppSelect from '@/components/AppSelect';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CalendarDays,
  ChevronsDown,
  ChevronsUp,
  CircleDashed,
  ClipboardCopy,
  ListChecks,
  Route,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import ActionRow from '@/components/ActionRow';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { shallowEqual, useStore } from 'react-redux';

import { airlinesQueryOptions } from '@/lib/airlines/airlinesQueries';
import { airportsQueryOptions } from '@/lib/airports/airportsQueries';
import FallbackImage from '@/components/FallbackImage';
import ExternalLinkText from '@/components/ExternalLinkText';
import DayWeather from '@apps/waypoint/components/DayWeather';
import EventCard from '@apps/waypoint/components/EventCard';
import EventGroupCard from '@apps/waypoint/components/EventGroupCard';
import EventGroupModal from '@apps/waypoint/components/EventGroupModal';
import EventStackCard from '@apps/waypoint/components/EventStackCard';
import EventStackModal from '@apps/waypoint/components/EventStackModal';
import OutingCard from '@apps/waypoint/components/OutingCard';
import OutingSheet from '@apps/waypoint/components/OutingSheet';
import OutingNameSheet from '@apps/waypoint/components/OutingNameSheet';
import OutingStartFlow from '@apps/waypoint/components/OutingStartFlow';
import { useEventEditor } from '@apps/waypoint/hooks/useEventEditor';
import {
  canShiftWithinDay,
  getStartMinutes,
  toClock,
} from '@apps/waypoint/utils/shift';
import { useShiftWithUndo } from '@apps/waypoint/hooks/useShiftWithUndo';
import ReplanToday from '@apps/waypoint/components/ReplanToday';
import { getRemainingToday } from '@apps/waypoint/utils/remainingToday';
import SelectionBar from '@/components/SelectionBar';
import { useSelection } from '@/hooks/useSelection';
import { formatClockTime } from '@/utils/formatUtils';
import { getExpenseLinkKey } from '@apps/waypoint/utils/relatedSubjects';
import EventSuggestionHost, {
  type EventSuggestionHandle,
} from '@apps/waypoint/components/EventSuggestionHost';
import EventSuggestionsList from '@apps/waypoint/components/EventSuggestionsList';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import DayHeader from '@apps/waypoint/components/DayHeader';
import {
  formatMissingMealsNote,
  getMealPrefill,
  getMissingMeals,
  getWatchedMeals,
} from '@apps/waypoint/utils/missingMeals';
import SectionDivider from '@/components/SectionDivider';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import DayTodoNotice from '@apps/waypoint/components/DayTodoNotice';
import QuickAdd from '@apps/waypoint/components/QuickAdd';
import EmptyDayRow from '@apps/waypoint/components/EmptyDayRow';
import FillDaySheet from '@apps/waypoint/components/FillDaySheet';
import FindPlaceSheet from '@apps/waypoint/components/FindPlaceSheet';
import IdeaToPlan from '@apps/waypoint/components/IdeaToPlan';
import PencilInFlow from '@apps/waypoint/components/PencilInFlow';
import PencilledStop from '@apps/waypoint/components/PencilledStop';
import {
  buildPlaceholderEvent,
  formatPencilledIn,
  isStillPencilledIn,
} from '@apps/waypoint/utils/placeholders';
import SectionHeader from '@/components/SectionHeader';
import TimelineDateStrip from '@apps/waypoint/components/TimelineDateStrip';
import TimelineViewOptions from '@apps/waypoint/components/TimelineViewOptions';
import WeatherAttribution from '@apps/waypoint/components/WeatherAttribution';
import DayDetailHost, {
  type DayDetailHandle,
} from '@apps/waypoint/components/DayDetailHost';
import LogisticsDetailHost, {
  type LogisticsDetailHandle,
} from '@apps/waypoint/components/LogisticsDetailHost';
import LegModeSheet from '@apps/waypoint/components/LegModeSheet';
import LegRow from '@apps/waypoint/components/LegRow';
import OrphanedBookingRow from '@apps/waypoint/components/OrphanedBookingRow';
import LogisticsRow from '@apps/waypoint/components/LogisticsRow';
import { useLegRoutes } from '@apps/waypoint/queries/legRouteQueries';
import {
  findBookingStops,
  getDayLegs,
  getLegLookups,
  getLegMinutes,
  type DayLeg,
} from '@apps/waypoint/utils/legs';
import ArrivalsSheet from '@apps/waypoint/components/ArrivalsSheet';
import TravelMarkerRow from '@apps/waypoint/components/TravelMarkerRow';
import {
  groupDayMarkers,
  type TravelRowGroup,
} from '@apps/waypoint/utils/travelRows';
import {
  canWriteTravel,
  reattachBetweenBooking,
  undoReattachBetweenBooking,
} from '@apps/waypoint/store/actions/travelInfoActions';
import { formatBookedName } from '@apps/waypoint/utils/bookedLegs';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import {
  getMarkerLabel,
  getTravelMarkers,
  type TravelMarker,
} from '@apps/waypoint/utils/travelInfo';
import {
  getLogisticsEntries,
  toMinutes,
  type LogisticsEntry,
} from '@apps/waypoint/utils/timelineLogistics';
import { getWeatherDayIndexes } from '@apps/waypoint/utils/weather';
import WeatherDayStrip from '@apps/waypoint/components/WeatherDayStrip';
import WeatherDetailSheet from '@apps/waypoint/components/WeatherDetailSheet';
import {
  createEvent,
  deleteEvent,
  makeOuting,
  setEventArchived,
  setEventsGroup,
  setEventsStack,
  splitOuting,
  updateEventNotes,
} from '@apps/waypoint/store/actions/eventActions';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { getTripStatus } from '@apps/waypoint/store/selectors';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useNow } from '@/hooks/useNow';
import { useTripWeather } from '@apps/waypoint/hooks/useTripWeather';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  getEventSortTime,
  isEventUntimed,
  isRelativeTrip,
} from '@apps/waypoint/utils/tripTime';
import {
  EXPENSE_TRACKED_EVENT_TYPES,
  MAX_DAYS_OUTSIDE_TRIP,
  MEAL_TYPE_LABELS,
} from '@apps/waypoint/constants';
import {
  selectOpenDueBeforeEvent,
  type DueBeforeEventRow,
} from '@apps/waypoint/store/dueBeforeEventSelectors';
import {
  getDayMarkTone,
  type DayMarkTone,
} from '@apps/waypoint/utils/eventTodoBlock';
import type {
  EventType,
  MealType,
  TimelineEvent,
  TravelInfo,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import {
  getBucketLabel,
  getDayCount,
  getDayDateLabel,
  getDayLabel,
  getIndexBucket,
  getLocalDayIndex,
  groupByIndexBucket,
  type IndexBucket,
} from '@/utils/dateRangeUtils';
import {
  canAddOwnEvent,
  canArchiveEvent,
  canChangeEvent,
  canCreateItem,
  canEditExistingItem,
  hasTripStarted,
  isTripAdmin,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';
import {
  buildTimelineItems,
  canUseOutings,
  getGroupMembers,
  getLiveOutingId,
  getOutingSpan,
  getStackMembers,
  selectOutings,
  type TimelineItem,
} from '@apps/waypoint/utils/eventGroups';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { getDisplayImage } from '@/utils/enrichmentUtils';
import {
  selectActiveStaysForDay,
  selectExpenseLinkKeys,
  selectNoExpenseKeys,
  selectRentals,
  selectStays,
} from '@apps/waypoint/store/selectors';
import type { Stay } from '@apps/waypoint/types';

const NO_DUE_ROWS: DueBeforeEventRow[] = [];
const OUTSIDE_TAB = 'outside';
const EAGER_DAYS = 2;
const NOT_PLANNING_TYPES: EventType[] = ['TRAVEL', 'ERRAND'];
const EMPTY_DAY_WEEKDAY = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});
const ESTIMATED_CARD_HEIGHT = 210;
const ESTIMATED_LOGISTICS_HEIGHT = 44;
const SEARCH_FROM_EVENTS = 25;
const STRIP_DAY = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  timeZone: 'UTC',
});
const getStripDayLabel = (startDate: number, dayIndex: number) => {
  const date = new Date(startDate + dayIndex * 86_400_000);
  return `${EMPTY_DAY_WEEKDAY.format(date)} ${STRIP_DAY.format(date)}`;
};
const getLiveDayIndex = (todayIndex: number, dayCount: number) =>
  todayIndex >= 0 && todayIndex < dayCount ? todayIndex : null;
const getItemHeight = (items: TimelineEvent[]) =>
  items.reduce(
    (total, item) =>
      total +
      (item.eventType === 'TRAVEL'
        ? ESTIMATED_LOGISTICS_HEIGHT
        : ESTIMATED_CARD_HEIGHT),
    0,
  );

interface TimelineSectionProps {
  trip: TripSpace;
  events: TimelineEvent[];
  currentUserId: string;
  activeDayTab: string;
  onActiveDayTabChange: (value: string) => void;
  /** Copies the timeline as Markdown; phones have it in the page header instead. */
  onCopyTimeline: () => void;
  onOpenIdeas: () => void;
  /** Opens one journey in the travel flow; `null` opens it to add one. */
  onOpenTravel?: (travelInfoId: string | null) => void;
  /** An Admin adding travel for a member who hasn't added theirs. */
  onAddTravelFor?: (uid: string, direction: TravelMarker['direction']) => void;
}

export function TimelineSection({
  trip,
  events,
  currentUserId,
  activeDayTab,
  onActiveDayTabChange,
  onCopyTimeline,
  onOpenIdeas,
  onOpenTravel,
  onAddTravelFor,
}: TimelineSectionProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const [showArchived, setShowArchived] = useState(false);
  const memberIds = Object.keys(trip.members);
  const [noExpenseChoice, setNoExpenseOnly] = useState(false);
  // Inside the gate the Timeline has three switches; the others' saved choices are left alone and not read.
  const noExpenseOnly = !isEasierPlanning && noExpenseChoice;
  const [hideCompact, setHideCompact] = useState(false);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const logisticsDetailRef = useRef<LogisticsDetailHandle>(null);
  const dayDetailRef = useRef<DayDetailHandle>(null);
  const suggestionRef = useRef<EventSuggestionHandle>(null);
  const isPhone = useMediaQuery().isBelow('sm');
  const stays = useAppSelector(selectStays);
  const rentals = useAppSelector(selectRentals);
  const travelInfos = useShownTravelInfos();
  const memberName = useMemberNames(trip);
  const nameOf = (uid: string) => memberName(uid) ?? 'Someone';
  const [arrivals, setArrivals] = useState<{
    dayIndex: number;
    direction: TravelMarker['direction'];
  } | null>(null);
  const openMarker = (group: TravelRowGroup) => {
    const [first] = group.markers;
    if (
      onOpenTravel &&
      canWriteTravel(trip, currentUserId, first.travellerIds)
    ) {
      onOpenTravel(first.travelInfoId);
      return;
    }
    setArrivals({ dayIndex: first.dayIndex, direction: group.direction });
  };
  const [openLegKey, setOpenLegKey] = useState<string | null>(null);
  const legsByDay = useMemo(
    () =>
      isEasierPlanning
        ? new Map(
            Array.from(
              { length: dayCount },
              (_, dayIndex) =>
                [
                  dayIndex,
                  getDayLegs({ trip, events, stays, dayIndex, travelInfos }),
                ] as const,
            ),
          )
        : new Map<number, DayLeg[]>(),
    [isEasierPlanning, trip, events, stays, travelInfos, dayCount],
  );
  const legLookups = useMemo(() => {
    const options = {
      readsLegacyOutings: canUseOutings(trip),
      allEvents: events,
      splitsStacks: canUseOutings(trip),
    };
    const shownIds = new Set(
      buildTimelineItems(
        events.filter((event) => !event.isArchived),
        options,
      ).flatMap((item) => (item.kind === 'event' ? [item.event.id] : [])),
    );
    return [...legsByDay.values()]
      .flat()
      .filter((leg) => shownIds.has(leg.toEvent.id))
      .flatMap((leg) => getLegLookups(leg));
  }, [legsByDay, events, trip]);
  const { answers: legAnswers } = useLegRoutes({
    tripId: trip.id,
    lookups: legLookups,
    isEnabled: isEasierPlanning,
  });
  const legByEventId = useMemo(
    () =>
      new Map(
        [...legsByDay.values()]
          .flat()
          .map((leg) => [leg.toEvent.id, leg] as const),
      ),
    [legsByDay],
  );
  const openLegEntry =
    openLegKey === null
      ? null
      : ([...legsByDay.entries()]
          .flatMap(([dayIndex, legs]) => legs.map((leg) => ({ dayIndex, leg })))
          .find((entry) => entry.leg.key === openLegKey) ?? null);
  const logisticsByDay = useMemo(
    () =>
      noExpenseOnly || hideCompact
        ? new Map<number, LogisticsEntry[]>()
        : getLogisticsEntries(trip, stays, rentals)
            .filter(
              (entry) =>
                entry.dayIndex >= -MAX_DAYS_OUTSIDE_TRIP &&
                entry.dayIndex < dayCount + MAX_DAYS_OUTSIDE_TRIP,
            )
            .filter(
              (entry) =>
                needle === '' ||
                `${entry.verb} ${entry.name}`.toLowerCase().includes(needle),
            )
            .reduce(
              (byDay, entry) =>
                byDay.set(entry.dayIndex, [
                  ...(byDay.get(entry.dayIndex) ?? []),
                  entry,
                ]),
              new Map<number, LogisticsEntry[]>(),
            ),
    [trip, stays, rentals, noExpenseOnly, hideCompact, needle, dayCount],
  );
  const travelByDay =
    noExpenseOnly || hideCompact
      ? new Map<number, TravelMarker[]>()
      : getTravelMarkers(travelInfos)
          .filter(
            (marker) =>
              marker.dayIndex >= -MAX_DAYS_OUTSIDE_TRIP &&
              marker.dayIndex < dayCount + MAX_DAYS_OUTSIDE_TRIP,
          )
          .filter(
            (marker) =>
              needle === '' ||
              getMarkerLabel(marker, nameOf).toLowerCase().includes(needle),
          )
          .reduce(
            (byDay, marker) =>
              byDay.set(marker.dayIndex, [
                ...(byDay.get(marker.dayIndex) ?? []),
                marker,
              ]),
            new Map<number, TravelMarker[]>(),
          );
  const orphansByDay = useMemo(() => {
    if (!isEasierPlanning || noExpenseOnly || hideCompact)
      return new Map<number, TravelInfo[]>();
    const attachedIds = new Set(
      [...legsByDay.values()]
        .flat()
        .flatMap((leg) => (leg.booking === null ? [] : [leg.booking.info.id])),
    );
    return travelInfos
      .filter(
        (info) =>
          info.direction === 'BETWEEN' &&
          !attachedIds.has(info.id) &&
          info.legs[0]?.departDayIndex != null,
      )
      .filter(
        (info) =>
          needle === '' ||
          formatBookedName(info).toLowerCase().includes(needle),
      )
      .reduce((byDay, info) => {
        const day = Math.min(
          Math.max(info.legs[0].departDayIndex ?? 0, 0),
          dayCount - 1,
        );
        return byDay.set(day, [...(byDay.get(day) ?? []), info]);
      }, new Map<number, TravelInfo[]>());
  }, [
    isEasierPlanning,
    noExpenseOnly,
    hideCompact,
    legsByDay,
    travelInfos,
    needle,
    dayCount,
  ]);
  const keptBookingIds = useMemo(() => {
    const pairs = new Set(
      [...legsByDay.values()]
        .flat()
        .map((leg) => `${leg.fromEventId}>${leg.toEvent.id}`),
    );
    return new Set(
      [...orphansByDay.values()]
        .flat()
        .filter(
          (info) =>
            info.betweenStops !== null &&
            pairs.has(
              `${info.betweenStops.fromEventId}>${info.betweenStops.toEventId}`,
            ),
        )
        .map((info) => info.id),
    );
  }, [legsByDay, orphansByDay]);
  const fixingRef = useRef(new Set<string>());
  const nameOfEvent = (id: string) => {
    const found = events.find((event) => event.id === id && !event.isArchived);
    return found === undefined ? null : formatEventTitle(found);
  };
  const fixBooking = async (info: TravelInfo) => {
    const pair = findBookingStops(trip, events, info);
    if (pair === null) {
      onOpenTravel?.(info.id);
      return;
    }
    if (fixingRef.current.has(info.id)) return;
    fixingRef.current.add(info.id);
    const target = events.find((event) => event.id === pair.toEventId);
    const previousLeg = target?.travelFromPrevious ?? null;
    const previousViaStayMinutes = target?.viaStayMinutes ?? null;
    try {
      await dispatch(
        reattachBetweenBooking({
          uid: currentUserId,
          trip,
          travelInfo: info,
          ...pair,
        }),
      ).unwrap();
      addToast({
        title: `Put ${formatBookedName(info)} back between ${nameOfEvent(pair.fromEventId)} and ${nameOfEvent(pair.toEventId)}`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void dispatch(
              undoReattachBetweenBooking({
                uid: currentUserId,
                trip,
                travelInfo: info,
                toEventId: pair.toEventId,
                previousLeg,
                previousViaStayMinutes,
              }),
            )
              .unwrap()
              .catch((error: unknown) => {
                console.error('Taking a fixed booking back failed', error);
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
      console.error('Putting a booking back between its stops failed', error);
      addToast({
        title: 'Couldn’t fix it',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      fixingRef.current.delete(info.id);
    }
  };
  const hasDayRows = (day: number) =>
    logisticsByDay.has(day) || travelByDay.has(day) || orphansByDay.has(day);
  const hasOutsideEvents = events.some(
    (event) =>
      getIndexBucket(
        event.dayIndex ?? null,
        dayCount,
        MAX_DAYS_OUTSIDE_TRIP,
      ) === 'outside' &&
      (showArchived || !event.isArchived),
  );
  // The tab disappears once nothing is outside the range anymore, so don't stay parked on it.
  const isMissingTab = (tab: string) =>
    tab === OUTSIDE_TAB
      ? !hasOutsideEvents
      : tab !== 'all' && !dayIndexes.includes(Number(tab));
  // The few days either side of the trip only get a tab when something is planned on them.
  const dayIndexes = Array.from(
    { length: dayCount + MAX_DAYS_OUTSIDE_TRIP * 2 },
    (_, offset) => offset - MAX_DAYS_OUTSIDE_TRIP,
  ).filter(
    (day) =>
      (day >= 0 && day < dayCount) ||
      hasDayRows(day) ||
      events.some(
        (event) =>
          event.dayIndex === day && (showArchived || !event.isArchived),
      ),
  );
  const selectedTab = isMissingTab(activeDayTab) ? 'all' : activeDayTab;
  const activeDayIndex =
    selectedTab === 'all' || selectedTab === OUTSIDE_TAB
      ? 0
      : Number(selectedTab);
  const activeStays = useAppSelector(
    selectActiveStaysForDay(activeDayIndex),
    shallowEqual,
  );
  const canEdit = canEditExistingItem(trip, currentUserId);
  const canAddEvents = canCreateItem(trip, currentUserId);
  const canAddOwnEvents = canAddEvents || canAddOwnEvent(trip, currentUserId);
  const {
    openEditor,
    openNew,
    openChangeTime,
    openMoveToDay,
    archiveEvents,
    deleteEvents,
    editor,
  } = useEventEditor(trip, currentUserId, events);
  const queryClient = useQueryClient();

  // The flight form's airline and airport pickers read these, so have them cached before it opens.
  useEffect(() => {
    if (canAddEvents || canEdit) {
      void queryClient.prefetchQuery(airlinesQueryOptions());
      void queryClient.prefetchQuery(airportsQueryOptions());
    }
  }, [canAddEvents, canEdit, queryClient]);
  const [showCovers, setShowCovers] = useLocalStoragePreference(
    'waypoint:showCovers',
    true,
  );
  const [showAttendeesChoice, setShowAttendees] = useLocalStoragePreference(
    'waypoint:showAttendees',
    true,
  );
  const showAttendees = isEasierPlanning || showAttendeesChoice;
  const [attendingOnly, setAttendingOnly] = useState(false);
  const [weatherDay, setWeatherDay] = useState<number | null>(null);
  const [isWeatherOpen, setIsWeatherOpen] = useState(false);
  const expenseLinkKeys = useAppSelector(selectExpenseLinkKeys);
  const noExpenseKeys = useAppSelector(selectNoExpenseKeys);
  const [compactAllDaysChoice, setCompactAllDaysWeather] =
    useLocalStoragePreference('waypoint:compactAllDaysWeather', true);
  const [compactSingleDayChoice, setCompactSingleDayWeather] =
    useLocalStoragePreference('waypoint:compactSingleDayWeather', false);
  const compactAllDaysWeather = isEasierPlanning || compactAllDaysChoice;
  const compactSingleDayWeather = !isEasierPlanning && compactSingleDayChoice;
  const now = useNow(60_000);
  const weather = useTripWeather(trip, events, now);
  const dueRows = useAppSelector((state) =>
    isEasierPlanning
      ? selectOpenDueBeforeEvent(state, currentUserId, trip.id, now)
      : NO_DUE_ROWS,
  );
  const dueDayRows = dueRows.map((row) => ({
    dayIndex: row.eventDue.event.dayIndex,
    dueAt: row.eventDue.dueAt,
  }));
  const todoTones = Object.fromEntries(
    dayIndexes
      .map((day) => [day, getDayMarkTone(dueDayRows, day, now)] as const)
      .filter(([, tone]) => tone !== 'none'),
  ) as Record<number, DayMarkTone>;
  const canPencilIn =
    isEasierPlanning && canAddOwnEvents && isRelativeTrip(trip);
  const readsOutings = isEasierPlanning && canUseOutings(trip);
  const selection = useSelection();
  const shiftWithUndo = useShiftWithUndo();
  const [isReplanOpen, setIsReplanOpen] = useState(false);
  const isSelectable = (event: TimelineEvent) =>
    isEasierPlanning &&
    event.isPlaceholder !== true &&
    !event.isArchived &&
    canChangeEvent(trip, currentUserId, event);
  const canSelect = events.some(isSelectable);
  const isSelecting = selection.isActive && canSelect;
  const selectedEvents = events.filter(
    (event) => selection.ids.has(event.id) && isSelectable(event),
  );
  const hasTimedSelection = selectedEvents.some(
    (event) => getStartMinutes(event) !== null,
  );
  const canMakeOuting =
    canPencilIn &&
    readsOutings &&
    canEdit &&
    canAddEvents &&
    selectedEvents.length >= 2 &&
    new Set(selectedEvents.map((event) => event.dayIndex)).size === 1 &&
    selectedEvents.every(
      (event) =>
        event.dayIndex !== null &&
        event.eventType !== 'TRAVEL' &&
        event.eventType !== 'OUTING' &&
        (event.outingId ?? null) === null,
    );
  const hasArchive =
    hasTripStarted(trip) && canArchiveEvent(trip, currentUserId);
  const todayDayIndex = getLocalDayIndex(trip.startDate, now);
  const canReplan =
    isEasierPlanning &&
    getTripStatus(trip, now) === 'ACTIVE' &&
    isTripAdmin(trip, currentUserId) &&
    !(selection.isActive && canSelect) &&
    getRemainingToday(trip, events, now).length > 0;
  const shiftEvent = (event: TimelineEvent, minutes: number) => {
    const start = getStartMinutes(event);
    if (start === null) return;
    if (!canShiftWithinDay(event, minutes)) {
      addToast({
        title: 'Can’t move past midnight',
        description: 'Use Move to day to put it on another day.',
        type: 'error',
      });
      return;
    }
    const clock = formatClockTime(toClock(start + minutes));
    shiftWithUndo({
      trip,
      uid: currentUserId,
      events: [event],
      minutes,
      getTitle: () => `Moved ${event.title} to ${clock}`,
    }).catch((error: unknown) =>
      addToast({
        title: 'Unable to move that',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      }),
    );
  };
  const makeOutingFromPicks = async (picks: TimelineEvent[], name: string) => {
    const restoreLabels = Object.fromEntries(
      picks.map(
        (event) =>
          [
            event.id,
            {
              groupLabel: event.groupLabel ?? null,
              stackLabel: event.stackLabel ?? null,
            },
          ] as const,
      ),
    );
    const ordered = [...picks].sort((first, second) =>
      (first.startTime ?? '99:99').localeCompare(second.startTime ?? '99:99'),
    );
    const outingId = await dispatch(
      makeOuting({
        tripId: trip.id,
        name,
        ...getOutingSpan(ordered),
        stopIds: ordered.map((event) => event.id),
      }),
    ).unwrap();
    setOutingPicks(null);
    addToast({
      title: `Made ${name.trim()} from ${ordered.length} events`,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          void dispatch(
            splitOuting({ tripId: trip.id, outingId, restoreLabels }),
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
            );
        },
      },
    });
  };
  const finishSelection = (run: () => void | Promise<void>) => {
    selection.exit();
    void run();
  };
  const [isPencilOpen, setIsPencilOpen] = useState(false);
  const [pencilDay, setPencilDay] = useState<number | null>(null);
  const [fillDay, setFillDay] = useState<number | null>(null);
  const [addingIdea, setAddingIdea] = useState<{
    idea: TripIdea;
    dayIndex: number;
  } | null>(null);
  const [findingId, setFindingId] = useState<string | null>(null);
  const [openOutingRef, setOpenOutingRef] = useState<{
    key: string;
    stopIds: string[];
  } | null>(null);
  const [isOutingStartOpen, setIsOutingStartOpen] = useState(false);
  const [outingPicks, setOutingPicks] = useState<TimelineEvent[] | null>(null);
  const outings = selectOutings(events, {
    readsLegacyOutings: canUseOutings(trip),
  });
  const openOuting =
    openOutingRef === null
      ? null
      : (outings.find((outing) => outing.key === openOutingRef.key) ??
        outings.find((outing) =>
          outing.stops.some((stop) => openOutingRef.stopIds.includes(stop.id)),
        ) ??
        null);
  const openOutingByKey = (key: string) =>
    setOpenOutingRef({
      key,
      stopIds:
        outings
          .find((outing) => outing.key === key)
          ?.stops.map((stop) => stop.id) ?? [],
    });
  const findingEvent =
    findingId === null
      ? null
      : (events.find((event) => event.id === findingId) ?? null);

  const attendanceFilteredEvents = events
    .filter((event) => showArchived || !event.isArchived)
    .filter(
      (event) =>
        !attendingOnly ||
        getEventAttendeeIds(event, memberIds).includes(currentUserId),
    )
    .filter((event) => !hideCompact || event.eventType !== 'TRAVEL')
    .filter(
      (event) =>
        needle === '' ||
        [event.title, event.locationName, event.address, event.notes].some(
          (text) => text?.toLowerCase().includes(needle),
        ),
    )
    .filter(
      (event) =>
        !noExpenseOnly ||
        (EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) &&
          !expenseLinkKeys.has(
            getExpenseLinkKey({ kind: 'EVENT', id: event.id }),
          ) &&
          !noExpenseKeys.has(
            getExpenseLinkKey({ kind: 'EVENT', id: event.id }),
          )),
    );

  const [stackingEvent, setStackingEvent] = useState<
    TimelineEvent | undefined
  >();
  const [isStackHeaderOrigin, setIsStackHeaderOrigin] = useState(false);
  const stackSuccessRef = useRef<(() => void) | undefined>(undefined);
  const pencillingRef = useRef(new Set<string>());
  const [isStackSubmitting, setIsStackSubmitting] = useState(false);

  const saveStack = async (
    targets: TimelineEvent[],
    stackName: string | null,
  ) => {
    setIsStackSubmitting(true);
    try {
      await dispatch(
        setEventsStack({
          uid: currentUserId,
          trip,
          events: targets,
          stackName,
        }),
      ).unwrap();
      setStackingEvent(undefined);
      stackSuccessRef.current?.();
      stackSuccessRef.current = undefined;
    } catch (stackError) {
      addToast({
        title: 'Unable to update this stack',
        description: getErrorMessage(stackError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsStackSubmitting(false);
    }
  };

  // Stacking moves a whole trip: the event's group of legs travels together.
  const getItinerary = (event: TimelineEvent) => getGroupMembers(events, event);

  const [groupingEvent, setGroupingEvent] = useState<
    TimelineEvent | undefined
  >();
  const [isGroupSubmitting, setIsGroupSubmitting] = useState(false);

  const saveGroup = async (
    targets: TimelineEvent[],
    groupName: string | null,
  ) => {
    setIsGroupSubmitting(true);
    try {
      await dispatch(
        setEventsGroup({
          uid: currentUserId,
          trip,
          events: targets,
          groupName,
        }),
      ).unwrap();
      setGroupingEvent(undefined);
    } catch (groupError) {
      addToast({
        title: 'Unable to update this group',
        description: getErrorMessage(groupError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsGroupSubmitting(false);
    }
  };

  const handleUnstackAll = async (event: TimelineEvent) => {
    const confirmed = await confirm({
      title: 'Unstack all',
      message: `Take every trip out of "${event.stackLabel}"? The events stay on the timeline.`,
      destructive: true,
    });
    if (confirmed) {
      await saveStack(getStackMembers(events, event), null);
    }
  };

  const handleToggleArchived = async (
    event: TimelineEvent,
    onSuccess?: () => void,
  ) => {
    if (!event.isArchived) {
      const confirmed = await confirm({
        title: 'Archive event',
        message:
          'Archive this event? It will stay available under Show archived and can be restored later.',
      });
      if (!confirmed) {
        return;
      }
    }

    try {
      await dispatch(
        setEventArchived({
          uid: currentUserId,
          trip,
          event,
          isArchived: !event.isArchived,
        }),
      ).unwrap();
      onSuccess?.();
    } catch (archiveError) {
      addToast({
        title: 'Unable to update this event',
        description: getErrorMessage(archiveError, 'Please try again.'),
        type: 'error',
      });
    }
  };
  const renderStayBanners = (dayIndex: number) => {
    if (
      dayIndex !== activeDayIndex ||
      selectedTab === 'all' ||
      selectedTab === OUTSIDE_TAB ||
      activeStays.length === 0
    ) {
      return null;
    }

    return (
      <div className='space-y-3'>
        {renderDivider('Stays')}
        <div className='space-y-2'>
          {activeStays.map((stay) => (
            <StayBanner key={stay.id} stay={stay} showCover={showCovers} />
          ))}
        </div>
        {renderDivider('Activities')}
      </div>
    );
  };
  const tabs = [
    { value: 'all', label: 'All', shortLabel: 'All' },
    ...dayIndexes.map((index) => ({
      value: String(index),
      label: getDayLabel(trip.startDate, index, dayCount),
      shortLabel: getStripDayLabel(trip.startDate, index),
    })),
    ...(hasOutsideEvents
      ? [
          {
            value: OUTSIDE_TAB,
            label: 'Outside trip dates',
            shortLabel: 'Outside the dates',
          },
        ]
      : []),
  ];

  const renderEventCard = (event: TimelineEvent) =>
    isEasierPlanning && event.isPlaceholder === true && !event.isArchived ? (
      <PencilledStop
        key={event.id}
        event={event}
        onOpen={(stop) => setFindingId(stop.id)}
      />
    ) : (
      <div key={event.id} className='space-y-2'>
        <EventCard
          trip={trip}
          event={event}
          currentUserId={currentUserId}
          canEdit={canEdit}
          canChange={canChangeEvent(trip, currentUserId, event)}
          canArchive={canArchiveEvent(trip, currentUserId)}
          showCover={showCovers}
          showAttendees={showAttendees}
          weather={weather.getEvent(event.id)}
          weatherPlace={weather.getEventPlace(event.id)}
          isEasierPlanning={isEasierPlanning}
          now={now}
          onSuggest={
            !isEasierPlanning &&
            isTripMember(trip, currentUserId) &&
            !event.isArchived &&
            (canEdit || !canChangeEvent(trip, currentUserId, event))
              ? (selectedEvent) => suggestionRef.current?.open(selectedEvent)
              : undefined
          }
          selection={
            isSelectable(event)
              ? {
                  isActive: isSelecting,
                  isSelected: selection.ids.has(event.id),
                  onToggle: () => selection.toggle([event.id]),
                  onHold: () => {
                    if (selection.isActive) return;
                    selection.start();
                    selection.toggle([event.id]);
                  },
                }
              : undefined
          }
          onShift={
            isSelectable(event) && getStartMinutes(event) !== null
              ? shiftEvent
              : undefined
          }
          onChangeTime={
            isEasierPlanning &&
            !event.isArchived &&
            getStartMinutes(event) !== null &&
            canChangeEvent(trip, currentUserId, event)
              ? openChangeTime
              : undefined
          }
          onMoveToDay={
            isEasierPlanning &&
            !event.isArchived &&
            canChangeEvent(trip, currentUserId, event)
              ? (selectedEvent) => openMoveToDay([selectedEvent])
              : undefined
          }
          isStacked={Boolean(event.stackLabel)}
          isGrouped={Boolean(event.groupLabel)}
          onStack={
            !canAddEvents || (readsOutings && event.eventType !== 'TRAVEL')
              ? undefined
              : (selectedEvent, onSuccess) => {
                  setIsStackHeaderOrigin(false);
                  setStackingEvent(selectedEvent);
                  stackSuccessRef.current = onSuccess;
                }
          }
          showArchiveToggle={hasTripStarted(trip)}
          onEdit={openEditor}
          onSaveNotes={async (selectedEvent, notes) => {
            await dispatch(
              updateEventNotes({
                uid: currentUserId,
                trip,
                event: selectedEvent,
                notes,
              }),
            ).unwrap();
          }}
          onToggleArchived={(selectedEvent, onSuccess) =>
            void handleToggleArchived(selectedEvent, onSuccess)
          }
        />
        {!isEasierPlanning && (
          <EventSuggestionsList
            trip={trip}
            event={event}
            currentUserId={currentUserId}
            showSuggestAction={!isPhone && event.eventType !== 'TRAVEL'}
            onSuggest={(selectedEvent, suggestion) =>
              suggestionRef.current?.open(selectedEvent, suggestion)
            }
          />
        )}
      </div>
    );

  const pencilInMeal = async (day: number, meal: MealType) => {
    const key = `${day}-${meal}`;
    if (pencillingRef.current.has(key)) return;
    pencillingRef.current.add(key);
    try {
      const event = await dispatch(
        createEvent({
          uid: currentUserId,
          trip,
          event: buildPlaceholderEvent(
            {
              title: MEAL_TYPE_LABELS[meal],
              eventType: 'DINING',
              mealType: meal,
              dayIndex: day,
              startTime: null,
              partOfDay: null,
              area: null,
              isJustMe: !canAddEvents,
            },
            currentUserId,
          ),
        }),
      ).unwrap();
      addToast({
        title: formatPencilledIn(trip, event),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            if (!isStillPencilledIn(store.getState(), trip.id, event.id)) {
              addToast({
                title: 'Already decided, so it stays',
                description: 'Someone picked the place in the meantime.',
              });
              return;
            }
            void dispatch(
              deleteEvent({ uid: currentUserId, trip, eventId: event.id }),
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
              );
          },
        },
      });
    } catch (error) {
      addToast({
        title: 'Unable to pencil that in',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      pencillingRef.current.delete(key);
    }
  };

  const renderTimelineItem = (item: TimelineItem) => {
    if (item.kind === 'outing') {
      return (
        <OutingCard
          key={item.outing.key}
          trip={trip}
          outing={item.outing}
          showAttendees={showAttendees}
          onOpen={(outing) => openOutingByKey(outing.key)}
        />
      );
    }
    if (item.kind === 'stack') {
      return (
        <EventStackCard
          key={item.key}
          trip={trip}
          stack={item}
          currentUserId={currentUserId}
          showAttendees={showAttendees}
          canEdit={canEdit && canAddEvents}
          onManage={(selectedEvent) => {
            setIsStackHeaderOrigin(true);
            setStackingEvent(selectedEvent);
          }}
          onManageGroup={
            readsOutings && item.eventType !== 'TRAVEL'
              ? undefined
              : (selectedEvent) => setGroupingEvent(selectedEvent)
          }
          renderEvent={renderEventCard}
        />
      );
    }
    if (item.kind === 'group') {
      return (
        <EventGroupCard
          key={item.key}
          trip={trip}
          group={item}
          showAttendees={showAttendees}
          canEdit={canEdit && canAddEvents}
          onManage={(selectedEvent) => setGroupingEvent(selectedEvent)}
          onStack={(selectedEvent) => {
            setIsStackHeaderOrigin(false);
            setStackingEvent(selectedEvent);
          }}
          renderEvent={renderEventCard}
        />
      );
    }
    return renderEventCard(item.event);
  };

  const getLogisticsHeight = (bucket: IndexBucket) =>
    typeof bucket === 'number'
      ? ((logisticsByDay.get(bucket)?.length ?? 0) +
          (travelByDay.get(bucket)?.length ?? 0) +
          (orphansByDay.get(bucket)?.length ?? 0)) *
        ESTIMATED_LOGISTICS_HEIGHT
      : 0;

  const renderEventItems = (items: TimelineEvent[], dayIndex?: number) => {
    const isUntimedRow = (event: TimelineEvent) => {
      const parentId =
        event.eventType === 'OUTING'
          ? event.id
          : getLiveOutingId(event, events);
      const parent =
        parentId === null
          ? event
          : events.find((candidate) => candidate.id === parentId);
      if (parent === undefined) return false;
      if (parent.eventType === 'OUTING') {
        return (
          isEventUntimed(trip, parent) &&
          !events.some(
            (candidate) =>
              !candidate.isArchived &&
              candidate.outingId === parent.id &&
              !isEventUntimed(trip, candidate),
          )
        );
      }
      return isEventUntimed(trip, parent);
    };
    const untimedItems =
      dayIndex === undefined ? [] : items.filter(isUntimedRow);
    const untimedNodes =
      untimedItems.length === 0
        ? []
        : [
            <SectionDivider
              key='not-timed-yet'
              label='Not timed yet'
              className='pt-1'
            />,
            ...buildTimelineItems(untimedItems, {
              readsLegacyOutings: canUseOutings(trip),
              allEvents: events,
              splitsStacks: readsOutings,
            }).map(renderTimelineItem),
          ];
    const timelineNodes = buildTimelineItems(
      items.filter((event) => !untimedItems.includes(event)),
      {
        readsLegacyOutings: canUseOutings(trip),
        allEvents: events,
        splitsStacks: readsOutings,
      },
    ).map((item) => {
      const first =
        item.kind === 'event'
          ? item.event
          : item.kind === 'outing'
            ? (item.outing.parent ?? item.outing.stops[0])
            : item.events[0];
      const outingMinutes =
        item.kind === 'outing' ? toMinutes(item.outing.startTime) : null;
      const leg =
        dayIndex !== undefined && item.kind === 'event'
          ? legByEventId.get(item.event.id)
          : undefined;
      const card = renderTimelineItem(item);
      const node =
        leg === undefined
          ? card
          : [
              <LegRow
                key={`leg-${leg.key}`}
                trip={trip}
                leg={leg}
                minutes={getLegMinutes(leg, legAnswers).minutes}
                onOpen={(opened) => setOpenLegKey(opened.key)}
              />,
              card,
            ];
      return {
        minutes: outingMinutes ?? toMinutes(getEventSortTime(trip, first)) ?? 0,
        node,
      };
    });
    const stayRows = (
      dayIndex === undefined ? [] : (logisticsByDay.get(dayIndex) ?? [])
    ).map((entry) => ({
      minutes: toMinutes(entry.time) ?? -1,
      node: (
        <LogisticsRow
          key={entry.key}
          entry={entry}
          onOpen={(opened) => logisticsDetailRef.current?.open(opened)}
        />
      ),
    }));
    const travelRows = groupDayMarkers(
      dayIndex === undefined ? [] : (travelByDay.get(dayIndex) ?? []),
    ).map((group) => ({
      minutes: group.minutes,
      node: (
        <TravelMarkerRow
          key={group.key}
          trip={trip}
          group={group}
          nameOf={nameOf}
          onOpen={openMarker}
        />
      ),
    }));
    const orphanRows = (
      dayIndex === undefined ? [] : (orphansByDay.get(dayIndex) ?? [])
    ).map((info) => ({
      minutes: toMinutes(info.legs[0].departTime ?? '') ?? -1,
      node: (
        <OrphanedBookingRow
          key={`orphan-${info.id}`}
          trip={trip}
          info={info}
          isKept={keptBookingIds.has(info.id)}
          stopNames={{
            from: nameOfEvent(info.betweenStops?.fromEventId ?? ''),
            to: nameOfEvent(info.betweenStops?.toEventId ?? ''),
          }}
          canFix={canWriteTravel(
            trip,
            currentUserId,
            info.travellerIds,
            info.direction,
          )}
          onOpen={(opened) => onOpenTravel?.(opened.id)}
          onFix={(opened) => void fixBooking(opened)}
        />
      ),
    }));
    const logisticsRows = [...stayRows, ...travelRows, ...orphanRows].sort(
      (first, second) => first.minutes - second.minutes,
    );
    const merged = timelineNodes.reduce<{
      nodes: ReactNode[];
      rest: typeof logisticsRows;
    }>(
      (acc, timelineNode) => {
        const before = acc.rest.filter(
          (row) => row.minutes <= timelineNode.minutes,
        );
        return {
          nodes: [
            ...acc.nodes,
            ...before.map((row) => row.node),
            timelineNode.node,
          ],
          rest: acc.rest.slice(before.length),
        };
      },
      { nodes: [], rest: logisticsRows },
    );
    const timedNodes = [...merged.nodes, ...merged.rest.map((row) => row.node)];
    const timedDivider =
      untimedNodes.length > 0 && timedNodes.length > 0
        ? [
            <SectionDivider
              key='through-the-day'
              label='By time of day'
              className='pt-1'
            />,
          ]
        : [];
    return [...untimedNodes, ...timedDivider, ...timedNodes];
  };

  const renderDivider = (label: string, trailing?: ReactNode, day?: number) => (
    <DayHeader
      isSticky={false}
      label={label}
      trailing={trailing}
      canOpen={canAddEvents && day !== undefined}
      onOpen={() => day !== undefined && dayDetailRef.current?.open(day)}
    />
  );

  const isOnDay = (event: TimelineEvent, day: number) =>
    event.dayIndex !== null &&
    event.dayIndex <= day &&
    day <= (event.endDayIndex ?? event.dayIndex);

  const isKeptFree = (day: number) =>
    isEasierPlanning &&
    events.some(
      (event) =>
        isOnDay(event, day) &&
        !event.isArchived &&
        event.eventType === 'FREE_TIME' &&
        (event.endDayIndex !== event.dayIndex ||
          (event.startTime !== null && event.endTime !== null
            ? event.startTime <= '12:00' && event.endTime >= '18:00'
            : event.startAt !== null &&
              event.endAt !== null &&
              event.endAt - event.startAt >= 6 * 3_600_000)),
    );

  const getDayMissingMeals = (day: number) =>
    !canAddEvents ||
    day < weather.todayIndex ||
    day >= dayCount ||
    isKeptFree(day)
      ? []
      : getMissingMeals(events, day, getWatchedMeals(trip));

  const isEmptyDay = (day: number) =>
    isEasierPlanning &&
    needle === '' &&
    !attendingOnly &&
    !noExpenseOnly &&
    day >= Math.max(0, weather.todayIndex) &&
    day < dayCount &&
    !events.some(
      (event) =>
        isOnDay(event, day) &&
        (showArchived || !event.isArchived) &&
        !NOT_PLANNING_TYPES.includes(event.eventType),
    );

  const renderEmptyDay = (day: number, lastDay = day) => {
    const weekday = (index: number) =>
      EMPTY_DAY_WEEKDAY.format(new Date(trip.startDate + index * 86_400_000));
    const title =
      lastDay === day
        ? `Nothing on ${weekday(day)} yet`
        : `${weekday(day)} ${lastDay === day + 1 ? 'and' : 'to'} ${weekday(lastDay)}: nothing yet`;
    return (
      <EmptyDayRow
        key={`empty-${day}`}
        title={title}
        onOpen={canAddEvents ? () => setFillDay(day) : undefined}
      />
    );
  };

  const renderMissingMeals = (day: number) => {
    if (isEmptyDay(day)) return null;
    const missing = getDayMissingMeals(day);
    if (missing.length === 0) return null;
    return (
      <div className='bg-muted/50 flex flex-col items-start gap-2 rounded-lg px-3 py-2'>
        <p className='text-muted-foreground text-sm'>
          {formatMissingMealsNote(missing, trip.startDate, day)}
        </p>
        <ActionChips
          label='Meals to add'
          actions={missing.flatMap((meal) => [
            {
              key: meal,
              icon: (
                <UtensilsCrossed className='h-3.5 w-3.5' aria-hidden='true' />
              ),
              label: `Add ${MEAL_TYPE_LABELS[meal].toLowerCase()}`,
              onClick: () => openNew(day, getMealPrefill(day, meal)),
            },
            ...(canPencilIn
              ? [
                  {
                    key: `${meal}-pencil`,
                    icon: (
                      <CircleDashed
                        className='h-3.5 w-3.5'
                        aria-hidden='true'
                      />
                    ),
                    label: `Pencil in ${MEAL_TYPE_LABELS[meal].toLowerCase()}`,
                    onClick: () => void pencilInMeal(day, meal),
                  },
                ]
              : []),
          ])}
        />
      </div>
    );
  };

  const replanDoor = (
    <Button
      type='button'
      variant='tertiary'
      size='sm'
      className="relative shrink-0 whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
      onClick={() => setIsReplanOpen(true)}
    >
      <Route className='h-3.5 w-3.5' aria-hidden='true' />
      <span className='min-[360px]:hidden'>Replan today</span>
      <span className='max-[359px]:hidden'>Replan the rest of today</span>
    </Button>
  );

  const renderDayTodoNotice = (dayIndex: number) =>
    isEasierPlanning && needle === '' ? (
      <DayTodoNotice
        trip={trip}
        dayIndex={dayIndex}
        rows={dueRows}
        currentUserId={currentUserId}
        now={now}
      />
    ) : null;

  const renderDayWeather = (dayIndex: number, isMinimized: boolean) => {
    const forecast = weather.getDay(dayIndex);
    const also = weather.getAlso(dayIndex);
    const placeName = weather.getPlaceName(dayIndex);
    return forecast ? (
      <DayWeather
        forecast={forecast}
        also={also}
        placeName={
          also.length > 0 || placeName !== (trip.city?.name ?? null)
            ? placeName
            : null
        }
        isMinimized={isMinimized}
        onOpen={() => {
          setWeatherDay(dayIndex);
          setIsWeatherOpen(true);
        }}
      />
    ) : null;
  };

  const renderEvents = (scope: 'all' | 'outside' | number = 'all') => {
    const visibleEvents = attendanceFilteredEvents.filter((event) => {
      if (scope === 'all') return true;
      if (scope === 'outside') {
        return (
          getIndexBucket(
            event.dayIndex ?? null,
            dayCount,
            MAX_DAYS_OUTSIDE_TRIP,
          ) === 'outside'
        );
      }
      return event.dayIndex === scope;
    });

    const hasLogistics =
      scope === 'all'
        ? logisticsByDay.size > 0 ||
          travelByDay.size > 0 ||
          orphansByDay.size > 0
        : typeof scope === 'number' && hasDayRows(scope);
    if (
      typeof scope === 'number' &&
      visibleEvents.length === 0 &&
      !hasLogistics &&
      isEmptyDay(scope)
    ) {
      return <div className='py-2'>{renderEmptyDay(scope)}</div>;
    }
    if (
      visibleEvents.length === 0 &&
      !hasLogistics &&
      (scope !== 'all' || !weather.hasWeather || needle !== '') &&
      !(scope === 'all' && dayIndexes.some(isEmptyDay))
    ) {
      return (
        <div className='space-y-2 py-6'>
          <p className='text-muted-foreground text-sm'>
            {needle !== ''
              ? 'Nothing in the itinerary matches that.'
              : 'No events planned yet.'}
          </p>
          {typeof scope === 'number' &&
            needle === '' &&
            renderMissingMeals(scope)}
        </div>
      );
    }

    if (scope === 'outside') {
      return (
        <div className='space-y-3'>
          {Array.from(
            new Set(visibleEvents.map((event) => event.dayIndex as number)),
          )
            .sort((first, second) => first - second)
            .map((day) => (
              <div key={day} className='space-y-3'>
                {renderDivider(
                  getDayDateLabel(trip.startDate, day),
                  compactAllDaysWeather
                    ? renderDayWeather(day, true)
                    : undefined,
                  day,
                )}
                {!compactAllDaysWeather && renderDayWeather(day, false)}
                {renderEventItems(
                  visibleEvents.filter((event) => event.dayIndex === day),
                  day,
                )}
              </div>
            ))}
        </div>
      );
    }

    if (scope !== 'all') {
      return (
        <div className='space-y-3'>
          {renderMissingMeals(scope)}
          {renderEventItems(visibleEvents, scope)}
          {isEmptyDay(scope) && renderEmptyDay(scope)}
        </div>
      );
    }

    const eventDays = groupByIndexBucket(
      visibleEvents,
      (event) => event.dayIndex ?? null,
      dayCount,
      MAX_DAYS_OUTSIDE_TRIP,
    );
    const weatherOnlyDays = dayIndexes
      .filter(
        (day) =>
          ((needle === '' &&
            (weather.getDay(day) ||
              getDayMissingMeals(day).length > 0 ||
              isEmptyDay(day))) ||
            hasDayRows(day)) &&
          !eventDays.some(({ bucket }) => bucket === day),
      )
      .map((day) => ({
        bucket: day as IndexBucket,
        items: [] as TimelineEvent[],
      }));
    const getBucketOrder = (bucket: IndexBucket) =>
      typeof bucket === 'number'
        ? bucket
        : bucket === 'outside'
          ? dayCount + MAX_DAYS_OUTSIDE_TRIP
          : dayCount + MAX_DAYS_OUTSIDE_TRIP + 1;
    const isFoldable = (bucket: IndexBucket, items: TimelineEvent[]) =>
      typeof bucket === 'number' &&
      items.length === 0 &&
      isEmptyDay(bucket) &&
      !hasDayRows(bucket) &&
      !weather.getDay(bucket);
    const days = [...eventDays, ...weatherOnlyDays]
      .sort(
        (first, second) =>
          getBucketOrder(first.bucket) - getBucketOrder(second.bucket),
      )
      .reduce<
        {
          bucket: IndexBucket;
          items: TimelineEvent[];
          lastDay: number | null;
        }[]
      >((runs, day) => {
        const previous = runs[runs.length - 1];
        const canJoin =
          previous !== undefined &&
          previous.lastDay !== null &&
          typeof day.bucket === 'number' &&
          day.bucket === previous.lastDay + 1 &&
          isFoldable(day.bucket, day.items);
        if (canJoin) {
          return [
            ...runs.slice(0, -1),
            { ...previous, lastDay: day.bucket as number },
          ];
        }
        return [
          ...runs,
          {
            ...day,
            lastDay: isFoldable(day.bucket, day.items)
              ? (day.bucket as number)
              : null,
          },
        ];
      }, []);

    return (
      <div>
        {days.map(({ bucket, items, lastDay }, dayPosition) => (
          <div
            key={bucket}
            data-day-section=''
            className='defer-offscreen space-y-3'
            style={
              {
                '--defer-size': `${getItemHeight(items) + getLogisticsHeight(bucket)}px`,
              } as CSSProperties
            }
          >
            <DayHeader
              isSticky={isPhone}
              label={
                lastDay !== null && lastDay !== bucket
                  ? `${getDayDateLabel(trip.startDate, bucket as number)} to ${getDayDateLabel(trip.startDate, lastDay)}`
                  : getBucketLabel(bucket, trip.startDate, dayCount)
              }
              trailing={
                bucket === todayDayIndex && canReplan ? (
                  <div className='flex min-w-0 items-center gap-2'>
                    {replanDoor}
                    {compactAllDaysWeather && (
                      <span className='max-sm:hidden'>
                        {renderDayWeather(bucket, true)}
                      </span>
                    )}
                  </div>
                ) : typeof bucket === 'number' && compactAllDaysWeather ? (
                  renderDayWeather(bucket, true)
                ) : undefined
              }
              canOpen={typeof bucket === 'number' && canAddEvents}
              onOpen={() =>
                typeof bucket === 'number' && dayDetailRef.current?.open(bucket)
              }
            />
            {typeof bucket === 'number' && renderDayTodoNotice(bucket)}
            {typeof bucket === 'number' && renderMissingMeals(bucket)}
            {typeof bucket === 'number' &&
              !compactAllDaysWeather &&
              renderDayWeather(bucket, false)}
            <div className='space-y-3 pb-3'>
              <LazyMount
                eager={dayPosition < EAGER_DAYS}
                estimatedHeight={
                  getItemHeight(items) + getLogisticsHeight(bucket)
                }
              >
                {renderEventItems(
                  items,
                  typeof bucket === 'number' ? bucket : undefined,
                )}
              </LazyMount>
              {typeof bucket === 'number' &&
                isEmptyDay(bucket) &&
                renderEmptyDay(bucket, lastDay ?? bucket)}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const weatherDays = dayIndexes
    .map((dayIndex) => ({
      dayIndex,
      forecast: weather.getDay(dayIndex),
      extra: weather.getAlso(dayIndex).length,
      placeName: weather.getPlaceName(dayIndex),
    }))
    .flatMap(({ dayIndex, forecast, extra, placeName }) =>
      forecast ? [{ dayIndex, forecast, extra, placeName }] : [],
    );
  const selectedDayIndex =
    selectedTab === 'all' || selectedTab === OUTSIDE_TAB
      ? null
      : Number(selectedTab);

  const viewOptionGroups = [
    {
      heading: 'On each card',
      options: [
        {
          label: 'Show covers',
          checked: showCovers,
          onChange: setShowCovers,
          defaultChecked: true,
          isCustomized: !showCovers,
        },
        {
          label: "Show who's attending",
          checked: showAttendees,
          onChange: setShowAttendees,
          defaultChecked: true,
          isCustomized: !showAttendees,
        },
      ],
    },
    ...(weather.hasWeather
      ? [
          {
            heading: 'Weather',
            options: [
              {
                label: 'Compact weather on the full timeline',
                checked: compactAllDaysWeather,
                onChange: setCompactAllDaysWeather,
                defaultChecked: true,
                isCustomized: !compactAllDaysWeather,
              },
              {
                label: 'Compact weather on a single day',
                checked: compactSingleDayWeather,
                onChange: setCompactSingleDayWeather,
                defaultChecked: false,
                isCustomized: compactSingleDayWeather,
              },
            ],
          },
        ]
      : []),
    {
      heading: 'Filters',
      options: [
        {
          label: "Only events I'm attending",
          checked: attendingOnly,
          onChange: setAttendingOnly,
          defaultChecked: false,
          isCustomized: attendingOnly,
        },
        {
          label: 'Only activities and dining with no expense yet',
          checked: noExpenseOnly,
          onChange: setNoExpenseOnly,
          defaultChecked: false,
          isCustomized: noExpenseOnly,
        },
        {
          label: 'Hide travel, stays and rentals',
          checked: hideCompact,
          onChange: setHideCompact,
          defaultChecked: false,
          isCustomized: hideCompact,
        },
        {
          label: 'Show archived',
          checked: showArchived,
          onChange: setShowArchived,
          defaultChecked: false,
          isCustomized: showArchived,
        },
      ],
    },
  ];

  const copyMarkdownButton = (
    <Button
      type='button'
      variant='tertiary'
      size='sm'
      className="relative gap-2 whitespace-nowrap before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-['']"
      aria-label='Copy timeline as Markdown'
      title='Copy as Markdown'
      onClick={onCopyTimeline}
    >
      <ClipboardCopy className='h-4 w-4' />
      Copy as Markdown
    </Button>
  );

  return (
    <>
      <section className='space-y-4 pt-4'>
        <SectionHeader
          title='Timeline'
          action={
            (canAddOwnEvents || canSelect) && (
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
                {canAddOwnEvents && (
                  <Button
                    type='button'
                    onClick={() => openNew(selectedDayIndex ?? undefined)}
                  >
                    Add
                  </Button>
                )}
              </div>
            )
          }
        />
        {canPencilIn && !isSelecting && (
          <QuickAdd
            trip={trip}
            events={events}
            currentUserId={currentUserId}
            defaultDayIndex={
              selectedDayIndex ??
              getLiveDayIndex(weather.todayIndex, dayCount) ??
              0
            }
            todayIndex={getLiveDayIndex(weather.todayIndex, dayCount)}
            canAddForEveryone={canAddEvents}
            onOpenOuting={openOutingByKey}
          />
        )}
        {canPencilIn && !isSelecting && (
          <ActionRow
            icon={<CircleDashed className='size-4' aria-hidden='true' />}
            label='Pencil something in'
            subtitle='A time now, the place later'
            onClick={() => {
              setPencilDay(null);
              setIsPencilOpen(true);
            }}
          />
        )}
        {canPencilIn &&
          readsOutings &&
          canEdit &&
          canAddEvents &&
          !isSelecting && (
            <ActionRow
              icon={<Route className='size-4' aria-hidden='true' />}
              label='Make an outing'
              subtitle='A stretch of time with a few stops'
              onClick={() => setIsOutingStartOpen(true)}
            />
          )}
        {canEdit &&
          !trip.city &&
          getWeatherDayIndexes(trip, weather.todayIndex, events).some(
            (day) => day >= 0 && day < dayCount && !weather.getDay(day),
          ) && (
            <p className='text-muted-foreground text-sm'>
              Some days have no weather. Set a city from the trip menu (⋯, then
              Set city) to see it every day.
            </p>
          )}
        {weatherDays.length > 0 && (
          <WeatherDayStrip
            days={weatherDays}
            startDate={trip.startDate}
            todayIndex={weather.todayIndex}
            selectedDayIndex={selectedDayIndex}
            todoTones={todoTones}
            onSelectDay={(day) => {
              setWeatherDay(day);
              setIsWeatherOpen(true);
            }}
          />
        )}
        {isEasierPlanning ? (
          <>
            <TimelineDateStrip
              tabs={tabs.map((tab) => ({
                value: tab.value,
                label: tab.shortLabel,
                fullLabel: tab.label,
                todoTone:
                  tab.value === 'all' || tab.value === OUTSIDE_TAB
                    ? undefined
                    : todoTones[Number(tab.value)],
              }))}
              selectedTab={selectedTab}
              onSelectTab={onActiveDayTabChange}
              switches={[
                {
                  key: 'mine',
                  label: "Only what I'm in",
                  subtitle: "Hides what you're not part of",
                  checked: attendingOnly,
                  onChange: setAttendingOnly,
                },
                {
                  key: 'travel',
                  label: 'Hide travel, stays and rentals',
                  subtitle: 'Keeps meals, activities and outings',
                  checked: hideCompact,
                  onChange: setHideCompact,
                },
                {
                  key: 'archived',
                  label: 'Show archived',
                  subtitle: null,
                  checked: showArchived,
                  onChange: setShowArchived,
                },
              ]}
              trailing={!isPhone && copyMarkdownButton}
            />
            {(query !== '' ||
              events.filter((event) => !event.isArchived).length >=
                SEARCH_FROM_EVENTS) && (
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder='Search the itinerary'
              />
            )}
          </>
        ) : (
          <>
            <div className='flex items-center justify-between gap-3'>
              <p className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
                View by day
              </p>
              <div className='flex items-center gap-1'>
                {!isPhone && copyMarkdownButton}
                <TimelineViewOptions groups={viewOptionGroups} />
              </div>
            </div>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder='Search the itinerary'
            />
            <AppSelect
              className='sm:hidden'
              options={tabs.map((tab) => ({
                value: tab.value,
                text: tab.label,
              }))}
              value={selectedTab}
              onChange={onActiveDayTabChange}
            />
          </>
        )}
        <Tabs
          value={selectedTab}
          onValueChange={onActiveDayTabChange}
          tabsWidth='full'
          variant='pills'
        >
          <TabsList className={isEasierPlanning ? 'hidden' : 'hidden sm:flex'}>
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
                {todoTones[Number(tab.value)] !== undefined &&
                  tab.value !== 'all' && (
                    <>
                      <span
                        aria-hidden='true'
                        className={join(
                          'ml-1.5 inline-block size-1.5 rounded-full align-middle',
                          todoTones[Number(tab.value)] === 'warning'
                            ? 'dark:bg-warning bg-amber-800'
                            : 'bg-muted-foreground',
                        )}
                      />
                      <span className='sr-only'>
                        {todoTones[Number(tab.value)] === 'warning'
                          ? '(to-do due soon)'
                          : '(to-do due)'}
                      </span>
                    </>
                  )}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value='all' className='pt-4'>
            {renderEvents()}
          </TabsContent>
          {dayIndexes.map((index) => (
            <TabsContent
              key={index}
              value={String(index)}
              className='space-y-2 pt-4'
            >
              {renderDayTodoNotice(index)}
              {renderDayWeather(index, compactSingleDayWeather)}
              {renderStayBanners(index)}
              {index === todayDayIndex && canReplan && (
                <div className='flex justify-end'>{replanDoor}</div>
              )}
              {renderEvents(index)}
            </TabsContent>
          ))}
          {hasOutsideEvents && (
            <TabsContent value={OUTSIDE_TAB} className='pt-4'>
              {renderEvents('outside')}
            </TabsContent>
          )}
        </Tabs>
        {weather.hasWeather && <WeatherAttribution />}
      </section>
      <LogisticsDetailHost trip={trip} handleRef={logisticsDetailRef} />
      {arrivals !== null && (
        <ArrivalsSheet
          key={`${arrivals.dayIndex}-${arrivals.direction}`}
          trip={trip}
          dayIndex={arrivals.dayIndex}
          initialDirection={arrivals.direction}
          isOpen
          onClose={() => setArrivals(null)}
          onOpenTravel={onOpenTravel}
          onAddTravelFor={onAddTravelFor}
          currentUserId={currentUserId}
        />
      )}
      {canPencilIn && isPencilOpen && (
        <PencilInFlow
          isOpen
          onClose={() => setIsPencilOpen(false)}
          trip={trip}
          currentUserId={currentUserId}
          dayCount={dayCount}
          firstDayIndex={getLiveDayIndex(weather.todayIndex, dayCount) ?? 0}
          defaultDayIndex={
            pencilDay ??
            Math.max(
              selectedDayIndex ?? 0,
              getLiveDayIndex(weather.todayIndex, dayCount) ?? 0,
            )
          }
          canAddForEveryone={canAddEvents}
        />
      )}
      {isEasierPlanning && canAddEvents && (
        <FillDaySheet
          key={`fill-${fillDay ?? 'none'}`}
          trip={trip}
          dayIndex={fillDay}
          currentUserId={currentUserId}
          canPencilIn={canPencilIn}
          onClose={() => setFillDay(null)}
          onPencilIn={(day) => {
            setFillDay(null);
            setPencilDay(day);
            setIsPencilOpen(true);
          }}
          onAddIdea={(idea, day) => {
            setFillDay(null);
            setAddingIdea({ idea, dayIndex: day });
          }}
          onSeeIdeas={() =>
            afterBackLayersClose(() => {
              setFillDay(null);
              onOpenIdeas();
            })
          }
        />
      )}
      {addingIdea !== null && (
        <IdeaToPlan
          trip={trip}
          idea={addingIdea.idea}
          dayIndex={addingIdea.dayIndex}
          currentUserId={currentUserId}
          onClose={() => setAddingIdea(null)}
        />
      )}
      {isEasierPlanning && (
        <FindPlaceSheet
          key={findingId ?? 'none'}
          event={findingEvent}
          onClose={() => setFindingId(null)}
          trip={trip}
          events={events}
          currentUserId={currentUserId}
          canChange={
            findingEvent !== null &&
            canChangeEvent(trip, currentUserId, findingEvent)
          }
          onEdit={(event) => openEditor(event)}
        />
      )}
      <DayDetailHost
        trip={trip}
        events={events}
        logisticsByDay={logisticsByDay}
        handleRef={dayDetailRef}
        onAdd={openNew}
      />
      <EventSuggestionHost
        trip={trip}
        currentUserId={currentUserId}
        handleRef={suggestionRef}
      />
      <WeatherDetailSheet
        isOpen={isWeatherOpen}
        onClose={() => setIsWeatherOpen(false)}
        title={
          weatherDay === null
            ? 'Weather'
            : getDayLabel(trip.startDate, weatherDay, dayCount)
        }
        details={weatherDay === null ? null : weather.getDayDetails(weatherDay)}
      />
      {stackingEvent && (
        <EventStackModal
          key={`${stackingEvent.id}-${stackingEvent.stackLabel ?? 'none'}`}
          trip={trip}
          isOpen
          isReadOnly={readsOutings && stackingEvent.eventType !== 'TRAVEL'}
          event={stackingEvent}
          events={events}
          isSubmitting={isStackSubmitting}
          canRemoveTrip={!isStackHeaderOrigin}
          group={
            stackingEvent.groupLabel
              ? {
                  label: stackingEvent.groupLabel,
                  size: getGroupMembers(events, stackingEvent).length,
                }
              : null
          }
          onStack={(name) => void saveStack(getItinerary(stackingEvent), name)}
          onRename={(name) =>
            void saveStack(getStackMembers(events, stackingEvent), name)
          }
          onRemove={() => void saveStack(getItinerary(stackingEvent), null)}
          onUnstackAll={() => void handleUnstackAll(stackingEvent)}
          onClose={() => {
            setStackingEvent(undefined);
            stackSuccessRef.current = undefined;
          }}
        />
      )}
      {groupingEvent && (
        <EventGroupModal
          key={`${groupingEvent.id}-${groupingEvent.groupLabel ?? 'none'}`}
          isOpen
          event={groupingEvent}
          legCount={getGroupMembers(events, groupingEvent).length}
          isSubmitting={isGroupSubmitting}
          onRename={(name) =>
            void saveGroup(getGroupMembers(events, groupingEvent), name)
          }
          onUngroup={() =>
            void saveGroup(getGroupMembers(events, groupingEvent), null)
          }
          onClose={() => setGroupingEvent(undefined)}
        />
      )}
      {isOutingStartOpen &&
        canPencilIn &&
        readsOutings &&
        canEdit &&
        canAddEvents && (
          <OutingStartFlow
            trip={trip}
            dayCount={dayCount}
            defaultDayIndex={
              selectedDayIndex ??
              getLiveDayIndex(weather.todayIndex, dayCount) ??
              0
            }
            onClose={() => setIsOutingStartOpen(false)}
            onMade={(outingId) => {
              setIsOutingStartOpen(false);
              openOutingByKey(outingId);
            }}
          />
        )}
      {outingPicks !== null && (
        <OutingNameSheet
          title='Make an outing'
          submitLabel='Make it'
          onSubmit={(name) => makeOutingFromPicks(outingPicks, name)}
          onClose={() => setOutingPicks(null)}
        />
      )}
      {openOuting !== null && (
        <OutingSheet
          trip={trip}
          currentUserId={currentUserId}
          outing={openOuting}
          canEdit={canEdit}
          onClose={() => setOpenOutingRef(null)}
          onOpenStop={(stop) => {
            setOpenOutingRef(null);
            openEditor(stop);
          }}
          onConverted={(key) =>
            setOpenOutingRef((current) =>
              current === null ? null : { ...current, key },
            )
          }
        />
      )}
      {isReplanOpen && canReplan && (
        <ReplanToday
          trip={trip}
          events={events}
          currentUserId={currentUserId}
          now={now}
          onClose={() => setIsReplanOpen(false)}
          onChangeTime={openChangeTime}
          onMoveToDay={(event) => openMoveToDay([event])}
          onArchive={(event) => void archiveEvents([event])}
          onOpenEvent={(event) => openEditor(event)}
        />
      )}
      {isSelecting && (
        <SelectionBar
          note={`${selectedEvents.length} selected`}
          isStackedOnPhone
          actions={[
            {
              key: 'earlier',
              label: 'Earlier',
              isIconOnPhone: canMakeOuting && hasArchive,
              icon: <ChevronsUp className='h-4 w-4' />,
              isDisabled: !hasTimedSelection,
              onClick: () =>
                finishSelection(() =>
                  openChangeTime(selectedEvents[0], selectedEvents),
                ),
            },
            {
              key: 'later',
              label: 'Later',
              isIconOnPhone: canMakeOuting && hasArchive,
              icon: <ChevronsDown className='h-4 w-4' />,
              isDisabled: !hasTimedSelection,
              onClick: () =>
                finishSelection(() =>
                  openChangeTime(selectedEvents[0], selectedEvents),
                ),
            },
            ...(canMakeOuting
              ? [
                  {
                    key: 'outing',
                    label: 'Make an outing',
                    shortLabel: 'Make outing',
                    icon: <Route className='h-4 w-4' />,
                    onClick: () => {
                      const picks = selectedEvents;
                      selection.exit();
                      setOutingPicks(picks);
                    },
                  },
                ]
              : []),
            ...(hasArchive
              ? [
                  {
                    key: 'archive',
                    label: 'Archive',
                    icon: <Archive className='h-4 w-4' />,
                    isIconOnPhone: canMakeOuting,
                    isDisabled: selectedEvents.length === 0,
                    onClick: () =>
                      finishSelection(() => archiveEvents(selectedEvents)),
                  },
                ]
              : []),
            ...(hasTripStarted(trip)
              ? []
              : [
                  {
                    key: 'delete',
                    label: 'Delete',
                    icon: <Trash2 className='h-4 w-4' />,
                    isIconOnPhone: true,
                    isDestructive: true,
                    isDisabled: selectedEvents.length === 0,
                    onClick: () =>
                      finishSelection(() => deleteEvents(selectedEvents)),
                  },
                ]),
          ]}
          primary={{
            key: 'move',
            label: 'Move to day',
            icon: <CalendarDays className='h-4 w-4' />,
            isDisabled: selectedEvents.length === 0,
            onClick: () => finishSelection(() => openMoveToDay(selectedEvents)),
          }}
        />
      )}
      {editor}
      {openLegEntry !== null && (
        <LegModeSheet
          key={openLegEntry.leg.key}
          trip={trip}
          currentUserId={currentUserId}
          leg={openLegEntry.leg}
          dayIndex={openLegEntry.dayIndex}
          stays={stays}
          onClose={() => setOpenLegKey(null)}
          onChangeTime={() => openChangeTime(openLegEntry.leg.toEvent)}
        />
      )}
    </>
  );
}

function StayBanner({ stay, showCover }: { stay: Stay; showCover: boolean }) {
  const imageUrl = showCover ? getDisplayImage(stay) : null;

  return (
    <div className='border-border bg-card flex overflow-hidden rounded-lg border'>
      {imageUrl && (
        <FallbackImage
          src={imageUrl}
          alt=''
          className='w-28 shrink-0 object-cover sm:w-44'
        />
      )}
      <div className='min-w-0 flex-1 px-4 py-3'>
        <p className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
          Staying at
        </p>
        <p className='mt-1 font-semibold'>{stay.name}</p>
        <p className='text-muted-foreground text-sm'>{stay.address}</p>
        {stay.linkUrl && (
          <div className='mt-1'>
            <ExternalLinkText href={stay.linkUrl} />
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(TimelineSection);
