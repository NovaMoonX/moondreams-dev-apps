import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import {
  Button,
  DropdownMenuFactories,
} from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  CircleDashed,
  Lightbulb,
  MapPin,
  Mic,
  Plane,
  Plus,
  Route,
  Users,
} from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DictationField from '@/components/DictationField';
import Drawer from '@/components/Drawer';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import MicrophoneAccess from '@/components/MicrophoneAccess';
import { appendDictated, useDictation } from '@/hooks/useDictation';
import DropdownMenu from '@/components/DropdownMenu';
import { useGrowingTextarea } from '@/hooks/useGrowingTextarea';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { reportFallback } from '@/lib/fallbacks/fallbacks';
import { buildNameHints } from '@/lib/speech/nameHints';
import type { VoiceIdentity } from '@/lib/speech/voice/types';
import { findTopPlace } from '@/lib/places/placesLookup';
import { isPlacesSearchAvailable } from '@/lib/places/placesApi';
import type {
  PlaceSelectionBias,
  PlaceSelectionResult,
} from '@/lib/places/types';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useAppDispatch, useAppSelector } from '@/store';
import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import {
  DEFAULT_REMINDER_MINUTES_BEFORE,
  EVENT_LINK_KINDS_BY_TYPE,
  EVENT_TYPE_BADGE_CLASSES,
  EVENT_TYPE_LABELS,
  MEAL_DEFAULT_TIMES,
  MEAL_TYPE_LABELS,
  TIME_BLOCK_LABELS,
  TIME_BLOCKS,
} from '@apps/waypoint/constants';
import { FitWarnings } from '@apps/waypoint/components/WhereItFits';
import TravelInfoFlow from '@apps/waypoint/components/TravelInfoFlow';
import { EVENT_TYPE_ICONS } from '@apps/waypoint/marks';
import {
  createEvent,
  deleteEvent,
  makeOuting,
  splitOuting,
  type EventFields,
} from '@apps/waypoint/store/actions/eventActions';
import {
  convertIdeaToEvent,
  createIdea,
  deleteIdea,
  pencilIdeaIn,
} from '@apps/waypoint/store/actions/ideaActions';
import type {
  EventDetails,
  EventType,
  MealType,
  TimeBlock,
  TimelineEvent,
  TravelInfo,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';
import { readDuringBooking } from '@apps/waypoint/utils/bookedLegs';
import { createEventLink } from '@apps/waypoint/utils/eventLinks';
import { canUseOutings } from '@apps/waypoint/utils/eventGroups';
import { getIdeaTiming } from '@apps/waypoint/utils/ideaLabels';
import { formatPencilledIn } from '@apps/waypoint/utils/placeholders';
import {
  checkTimeFit,
  getDayFitStops,
  getPastCheckNow,
  toFitStop,
} from '@apps/waypoint/utils/timeFit';
import { canEditExistingItem } from '@apps/waypoint/utils/roleGuards';
import { getEventTime } from '@apps/waypoint/utils/tripTime';
import {
  readQuickAdd,
  type QuickAddLine,
} from '@apps/waypoint/utils/quickAddReader';

const { option } = DropdownMenuFactories;

const KIND_CHOICES: EventType[] = ['ACTIVITY', 'DINING', 'ERRAND', 'FREE_TIME'];
const NO_LINK_TYPES: EventType[] = ['FREE_TIME'];
const SETTLE_MS = 600;
const NOT_TIMED = 'NOT_TIMED';

interface LineOverride {
  eventType?: EventType;
  dayIndex?: number;
  time?: {
    startTime: string | null;
    endTime: string | null;
    partOfDay: TimeBlock | null;
  };
  people?: QuickAddLine['people'];
  isPlaceDropped?: boolean;
  isPencilled?: boolean;
  isIdea?: boolean;
  isOuting?: boolean;
  isChecked?: boolean;
}

interface LineView {
  key: string;
  isDayCarried: boolean;
  raw: QuickAddLine;
  line: QuickAddLine;
  place: PlaceSelectionResult | null;
  title: string;
  isIdea: boolean;
  isPencilled: boolean;
  isOuting: boolean;
  isChecked: boolean;
  note: string | null;
  isLocked: boolean;
}

interface QuickAddProps {
  trip: TripSpace;
  events: TimelineEvent[];
  currentUserId: string;
  defaultDayIndex: number;
  todayIndex: number | null;
  canAddForEveryone: boolean;
  onOpenOuting?: (outingId: string) => void;
  /** Opens straight onto one idea's line in a sheet, with no typing: Add links the idea to what it makes. */
  preset?: QuickAddPreset;
}

export interface QuickAddPreset {
  idea: TripIdea;
  /** The day it is being added to, over the idea's own suggestion; `null` asks for one when the idea names none. */
  dayIndex: number | null;
  onClose: () => void;
}

interface Saved {
  event?: TimelineEvent;
  idea?: TripIdea;
  outing?: { id: string; name: string };
}

const normalizeTitle = (title: string) =>
  title.trim().toLowerCase().replace(/\s+/g, ' ');

const MEAL_FOR_PART: Record<TimeBlock, MealType> = {
  MORNING: 'BREAKFAST',
  AFTERNOON: 'LUNCH',
  EVENING: 'DINNER',
};

const getMealForTime = (
  time: string | null,
  partOfDay: TimeBlock | null,
): MealType => {
  if (time === null) {
    return partOfDay === null ? 'SNACK' : MEAL_FOR_PART[partOfDay];
  }
  const hour = Number(time.split(':')[0]);
  if (hour >= 5 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 15) return 'LUNCH';
  if (hour >= 15 && hour < 17) return 'SNACK';
  return 'DINNER';
};

const getEventDetails = (line: QuickAddLine): EventDetails => {
  if (line.eventType === 'DINING') {
    return {
      mealType: line.mealType ?? getMealForTime(line.startTime, line.partOfDay),
      cuisines: [],
    };
  }
  if (line.eventType === 'ACTIVITY') {
    return { settings: [] };
  }
  return {};
};

const buildIdeaLine = (
  trip: TripSpace,
  idea: TripIdea,
  dayIndex: number | null,
): QuickAddLine => {
  const day = dayIndex ?? getIdeaTiming(trip, idea).days[0] ?? null;
  const block = idea.ideaDetails?.suggestedTimeBlocks[0] ?? null;
  const isFood = idea.ideaType === 'RESTAURANT';
  const meal = MEAL_FOR_PART[block ?? 'EVENING'] as Exclude<MealType, 'SNACK'>;
  return {
    source: idea.id,
    title: idea.title.trim(),
    placeQuery: idea.title.trim(),
    linkUrl: idea.linkUrl?.trim() || null,
    eventType: isFood ? 'DINING' : 'ACTIVITY',
    mealType: isFood ? meal : null,
    dayIndex: day ?? 0,
    isDaySaid: day !== null,
    startTime: isFood ? MEAL_DEFAULT_TIMES[meal] : null,
    endTime: null,
    partOfDay: isFood ? null : block,
    people: 'EVERYONE',
    isFlight: false,
    isPlaceholder: false,
    placeholderArea: null,
    isOuting: false,
  };
};

const getHeldTitle = (line: QuickAddLine) => {
  if (line.eventType === 'DINING')
    return MEAL_TYPE_LABELS[
      line.mealType ?? getMealForTime(line.startTime, line.partOfDay)
    ];
  return line.eventType === 'ACTIVITY'
    ? 'Something to do'
    : EVENT_TYPE_LABELS[line.eventType];
};

const withIdeaDetails = (
  fields: ReturnType<typeof buildEvent>,
  idea: TripIdea,
): ReturnType<typeof buildEvent> => {
  const details = idea.ideaDetails;
  const notes = idea.notes?.trim() || null;
  if (fields.eventType === 'DINING') {
    const mealType =
      'mealType' in fields.eventDetails
        ? fields.eventDetails.mealType
        : 'SNACK';
    return {
      ...fields,
      notes,
      eventDetails: {
        mealType,
        cuisines: details && 'cuisines' in details ? details.cuisines : [],
      },
    };
  }
  if (fields.eventType === 'ACTIVITY') {
    return {
      ...fields,
      notes,
      eventDetails: {
        settings: details && 'settings' in details ? details.settings : [],
      },
    };
  }
  return { ...fields, notes };
};

const formatWhen = (line: QuickAddLine) => {
  if (line.startTime === null) {
    return line.partOfDay === null
      ? 'Not timed yet'
      : TIME_BLOCK_LABELS[line.partOfDay];
  }
  return line.endTime === null
    ? formatClockTime(line.startTime)
    : `${formatClockTime(line.startTime)} to ${formatClockTime(line.endTime)}`;
};

const getWeekday = (trip: TripSpace, dayIndex: number) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(trip.startDate + dayIndex * 86_400_000));

const getPlaceBias = (
  trip: TripSpace,
  events: TimelineEvent[],
): PlaceSelectionBias | undefined => {
  const located = events.find(
    (event) => event.latitude !== null && event.longitude !== null,
  );
  if (located)
    return {
      latitude: located.latitude as number,
      longitude: located.longitude as number,
    };
  return trip.city
    ? { latitude: trip.city.latitude, longitude: trip.city.longitude }
    : undefined;
};

const applyOverride = (
  line: QuickAddLine,
  override: LineOverride | undefined,
  canAddForEveryone: boolean,
): QuickAddLine => ({
  ...line,
  ...(override?.eventType
    ? {
        eventType: override.eventType,
        mealType: override.eventType === 'DINING' ? line.mealType : null,
      }
    : {}),
  ...(override?.dayIndex === undefined
    ? {}
    : { dayIndex: override.dayIndex, isDaySaid: true }),
  ...(override?.time ?? {}),
  people: canAddForEveryone ? (override?.people ?? line.people) : 'JUST_ME',
});

const buildEvent = (
  view: LineView,
  uid: string,
): EventFields & { eventDetails: EventDetails; eventType: EventType } => {
  const { line, place } = view;
  const linkUrl = NO_LINK_TYPES.includes(line.eventType) ? null : line.linkUrl;
  const isJustMe = line.people === 'JUST_ME';
  return {
    isPlaceholder: view.isPencilled,
    placeholderArea:
      view.isPencilled && line.placeholderArea
        ? { label: line.placeholderArea, latitude: null, longitude: null }
        : null,
    markEmoji: null,
    showPhotoOnRoute: null,
    travelFromPrevious: null,
    viaStayMinutes: null,
    attire: null,
    eventType: line.eventType,
    customTypeLabel: null,
    dayIndex: line.dayIndex,
    endDayIndex: line.dayIndex,
    title: view.title,
    startAt: null,
    endAt: null,
    startTime: line.startTime,
    endTime: line.endTime,
    partOfDay: line.startTime === null ? line.partOfDay : null,
    timezone: null,
    endTimezone: null,
    locationName: place?.name ?? null,
    address: place?.address ?? null,
    latitude: place?.latitude ?? null,
    longitude: place?.longitude ?? null,
    eventDetails: getEventDetails(line),
    notes: null,
    attendeeTargetType: isJustMe
      ? 'SPECIFIC_MEMBERS'
      : 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: isJustMe ? [uid] : [],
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
            kind: EVENT_LINK_KINDS_BY_TYPE[line.eventType][0] ?? null,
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

function Chip({
  label,
  icon,
  className,
  items,
}: {
  label: string;
  icon?: ReactNode;
  className?: string;
  items: ReturnType<typeof option>[];
}) {
  return (
    <DropdownMenu
      items={items}
      placement='bottom'
      alignment='start'
      trigger={
        <Button
          type='button'
          variant='outline'
          size='sm'
          className={join(CHIP_CLASS, className)}
        >
          {icon}
          <span className='max-w-[12rem] truncate'>{label}</span>
          <ChevronDown className='h-3 w-3 opacity-60' aria-hidden='true' />
        </Button>
      }
    />
  );
}

/** The amber lines for one previewed line at its read time, against what is already on that day. */
function getLineFit(
  trip: TripSpace,
  events: TimelineEvent[],
  travelInfos: TravelInfo[],
  event: ReturnType<typeof buildEvent>,
  id: string,
  now: number,
) {
  const stop = toFitStop(trip, { ...event, id }, Object.keys(trip.members));
  if (stop === null) return [];
  const zone = getEventTime(trip, event).timezone;
  const duringBooking = readDuringBooking(trip, travelInfos, stop.startMs);
  return [
    ...(duringBooking === null
      ? []
      : [{ kind: 'TRAVEL' as const, text: duringBooking }]),
    ...checkTimeFit({
      stop,
      others: getDayFitStops(trip, events, stop.startMs, zone, []),
      now: getPastCheckNow(trip, stop.startMs, zone, now),
    }),
  ];
}

/** Typed lines read into events on the device ("dinner Fri 7 Pizzeria Bianco"), previewed before anything is saved. */
const HOME_WORDS_RE = /\b(home|back|return|returning|leaving|leave)\b/i;

function FlightDoor({
  trip,
  currentUserId,
  isHome,
}: {
  trip: TripSpace;
  currentUserId: string;
  isHome: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className={CHIP_CLASS}
        onClick={() => setIsOpen(true)}
      >
        <Plane className='h-3 w-3' aria-hidden='true' />
        {isHome ? 'Add my trip home' : 'Add my arrival'}
      </Button>
      {isOpen && (
        <TravelInfoFlow
          isOpen
          trip={trip}
          currentUserId={currentUserId}
          direction={isHome ? 'HOME' : 'THERE'}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

const FIELD_MAX_LINES = 8;
const MAX_TEXT_LENGTH = 2000;
const VOICE_IDENTITY: VoiceIdentity = {
  id: 'waypoint-quick-add',
  label: 'Quick add',
  device: { naturalVoice: false, systemVoiceHints: [], rate: 1, pitch: 1 },
};
const DICTATION_COPY = {
  micLabel: 'Say what to add',
  stopLabel: 'Stop listening',
  listening: 'Listening',
  formatting: 'Writing it down…',
  nothingHeard: "Didn't catch that. Tap the mic to try again, or type it.",
  listenFailed: "Couldn't listen just now. Type it instead.",
  didNotFit: "Some of what you said didn't fit.",
};
const ROUND_HIT =
  "relative before:absolute before:-inset-0.5 before:content-['']";
const CHIP_HIT =
  "relative before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']";
const CHIP_CLASS = `${CHIP_HIT} h-7 gap-1 rounded-full px-2.5 text-xs font-medium`;

export default function QuickAdd({
  trip,
  events,
  currentUserId,
  defaultDayIndex,
  todayIndex,
  canAddForEveryone,
  onOpenOuting,
  preset,
}: QuickAddProps) {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const now = useNow(60_000);
  const travelInfos = useAppSelector(selectTravelInfos);
  const { addToast } = useToast();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  useGrowingTextarea(fieldRef, text, FIELD_MAX_LINES);
  const [settledText, setSettledText] = useState('');
  const [overrides, setOverrides] = useState<Record<string, LineOverride>>({});
  const [isSaving, setIsSaving] = useState(false);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const isPhone = useMediaQuery().isBelow('sm');
  const [isOpen, setIsOpen] = useState(false);
  const lang = useMemo(() => navigator.language || 'en-US', []);
  const dictation = useDictation({
    lang,
    identity: VOICE_IDENTITY,
    cloudListening: null,
    getNameHints: () =>
      buildNameHints(
        events.flatMap((event) =>
          [event.title, event.locationName ?? ''].map((text) => ({
            text,
            rank: 0,
            weight: 1,
          })),
        ),
        { exclude: (text) => text.includes('@') },
      ),
    onWords: (spoken) => {
      const next = appendDictated(text, spoken, MAX_TEXT_LENGTH);
      setText(next.text);
      return next.isCut;
    },
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, () => {
    dictation.cancel();
    setIsOpen(false);
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setSettledText(text), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  const context = useMemo(
    () => ({
      startDate: trip.startDate,
      dayCount,
      todayIndex,
      defaultDayIndex,
    }),
    [trip.startDate, dayCount, todayIndex, defaultDayIndex],
  );
  const presetIdea = preset?.idea ?? null;
  const presetDay = preset?.dayIndex ?? null;
  const presetLine = useMemo(
    () =>
      presetIdea === null ? null : buildIdeaLine(trip, presetIdea, presetDay),
    [trip, presetIdea, presetDay],
  );
  const [askCount, setAskCount] = useState(0);
  const lines = useMemo(
    () => (presetLine === null ? readQuickAdd(text, context) : [presetLine]),
    [presetLine, text, context],
  );
  const settledQueries = useMemo(
    () =>
      Array.from(
        new Set(
          (presetLine === null
            ? readQuickAdd(settledText, context)
            : [presetLine]
          ).flatMap((line) => (line.placeQuery ? [line.placeQuery] : [])),
        ),
      ),
    [presetLine, settledText, context],
  );
  const bias = getPlaceBias(trip, events);
  const placeResults = useQueries({
    queries: settledQueries.map((query) => ({
      queryKey: [
        'waypoint',
        'quick-add-place',
        query,
        bias?.latitude ?? null,
        bias?.longitude ?? null,
      ],
      queryFn: () =>
        findTopPlace(queryClient, query, bias).catch((error: unknown) => {
          reportFallback({
            key: 'waypoint-quick-add-place',
            feature: 'Quick add',
            wanted: 'the place your words name',
            used: 'your words as the title',
            reason: 'the place search failed',
            cause: {
              stage: 'findTopPlace',
              detail: getErrorMessage(error, 'Unknown error'),
            },
            facts: [`Words: ${query}`],
          });
          return null;
        }),
      enabled: isPlacesSearchAvailable(),
      staleTime: Infinity,
    })),
  });
  const placeByQuery = new Map(
    settledQueries.map((query, index) => [
      query,
      placeResults[index]?.data ?? null,
    ]),
  );

  const canMakeOutings =
    preset === undefined && canAddForEveryone && canUseOutings(trip);
  const views: LineView[] = lines.map((raw, index) => {
    const key = `${index}:${raw.source}`;
    const override = overrides[key];
    const line = applyOverride(raw, override, canAddForEveryone);
    const isIdea = override?.isIdea ?? false;
    const isPencilled =
      !line.isFlight && !isIdea && (override?.isPencilled ?? raw.isPlaceholder);
    const isOuting =
      canMakeOutings &&
      !isIdea &&
      !isPencilled &&
      !line.isFlight &&
      line.eventType === 'ACTIVITY' &&
      line.startTime !== null &&
      line.endTime !== null &&
      (override?.isOuting ?? raw.isOuting);
    const place =
      isPencilled || override?.isPlaceDropped || !raw.placeQuery
        ? null
        : (placeByQuery.get(raw.placeQuery) ?? null);
    const title = preset ? line.title : (place?.name ?? line.title);
    const isDuplicate = events.some(
      (event) =>
        !event.isArchived &&
        event.dayIndex === line.dayIndex &&
        normalizeTitle(event.title) === normalizeTitle(title),
    );
    const note = line.isFlight
      ? 'A flight is your travel, kept apart from the plan.'
      : isDuplicate && !isIdea
        ? `Already on ${getWeekday(trip, line.dayIndex)}`
        : null;
    return {
      key,
      raw,
      line,
      place,
      title,
      isDayCarried: index > 0 && !line.isDaySaid,
      isIdea,
      isPencilled,
      isOuting,
      isLocked: line.isFlight,
      isChecked:
        preset !== undefined ||
        (!line.isFlight && (override?.isChecked ?? !isDuplicate)),
      note,
    };
  });
  const picked = views.filter((view) => view.isChecked);

  const setOverride = (key: string, patch: LineOverride) =>
    setOverrides((current) => ({
      ...current,
      [key]: { ...current[key], ...patch },
    }));

  const saveOne = async (view: LineView): Promise<Saved> => {
    if (preset) {
      const fields = buildEvent(view, currentUserId);
      const event = view.isPencilled
        ? await dispatch(
            pencilIdeaIn({
              uid: currentUserId,
              trip,
              idea: preset.idea,
              event: {
                ...fields,
                title: getHeldTitle(view.line),
                links: [],
                linkUrl: null,
                linkKind: null,
                notes: null,
              },
            }),
          ).unwrap()
        : await dispatch(
            convertIdeaToEvent({
              uid: currentUserId,
              trip,
              idea: preset.idea,
              event: withIdeaDetails(fields, preset.idea),
            }),
          ).unwrap();
      return { event };
    }
    if (view.isOuting) {
      const outingId = await dispatch(
        makeOuting({
          tripId: trip.id,
          name: view.title,
          dayIndex: view.line.dayIndex,
          startTime: view.line.startTime,
          endTime: view.line.endTime,
          stopIds: [],
        }),
      ).unwrap();
      return { outing: { id: outingId, name: view.title } };
    }
    if (view.isIdea) {
      const isFood = view.line.eventType === 'DINING';
      const shared = {
        suggestedDays: view.line.isDaySaid ? [view.line.dayIndex] : [],
        suggestedTimeBlocks: view.line.partOfDay ? [view.line.partOfDay] : [],
      };
      const idea = await dispatch(
        createIdea({
          uid: currentUserId,
          trip,
          ideaType: isFood ? 'RESTAURANT' : 'ACTIVITY',
          title: view.title,
          linkUrl: view.line.linkUrl,
          notes: null,
          ideaDetails: isFood
            ? { ...shared, cuisines: [] }
            : { ...shared, settings: [] },
        }),
      ).unwrap();
      return { idea };
    }
    const event = await dispatch(
      createEvent({
        uid: currentUserId,
        trip,
        event: buildEvent(view, currentUserId),
      }),
    ).unwrap();
    return { event };
  };

  const undo = async (saved: Saved[]) => {
    const results = await Promise.allSettled(
      saved.map(({ event, idea, outing }) =>
        outing
          ? dispatch(
              splitOuting({ tripId: trip.id, outingId: outing.id }),
            ).unwrap()
          : event
            ? dispatch(
                deleteEvent({ uid: currentUserId, trip, eventId: event.id }),
              ).unwrap()
            : idea
              ? dispatch(
                  deleteIdea({ uid: currentUserId, trip, idea }),
                ).unwrap()
              : Promise.resolve(),
      ),
    );
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) {
      addToast({
        title:
          failed.length === saved.length
            ? 'Unable to undo that'
            : `Undid ${saved.length - failed.length} of ${saved.length}`,
        description: getErrorMessage(
          (failed[0] as PromiseRejectedResult).reason,
          'Someone may have changed it already.',
        ),
        type: 'error',
      });
    }
  };

  const getAddedTitle = (saved: Saved[]) => {
    if (saved.length > 1) return `Added ${saved.length} things`;
    const [{ event, idea, outing }] = saved;
    if (outing) return `Made ${outing.name} an outing`;
    if (idea) return `Added ${idea.title} to Ideas`;
    if (event?.isPlaceholder) {
      const pencilled = formatPencilledIn(trip, event);
      return preset
        ? `${pencilled}, with ${preset.idea.title} as the first option`
        : pencilled;
    }
    return event
      ? `Added ${event.title} to ${getWeekday(trip, event.dayIndex ?? 0)}`
      : 'Added';
  };

  const isDayAsked =
    preset !== undefined && views.some((view) => !view.line.isDaySaid);
  const handleAdd = async () => {
    if (isDayAsked) {
      setAskCount((count) => count + 1);
      return;
    }
    if (picked.length === 0 || isSaving) return;
    setIsSaving(true);
    const results = await Promise.allSettled(picked.map(saveOne));
    setIsSaving(false);
    const saved = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failure) {
      addToast({
        title:
          saved.length === 0
            ? 'Unable to add that'
            : `Added ${saved.length} of ${picked.length}`,
        description: getErrorMessage(failure.reason, 'Please try again.'),
        type: 'error',
      });
    }
    if (saved.length === 0) return;
    setText('');
    setSettledText('');
    setOverrides({});
    const [only] = saved;
    if (saved.length === 1 && only.outing) onOpenOuting?.(only.outing.id);
    if (preset) preset.onClose();
    else if (isPhone) setIsOpen(false);
    else fieldRef.current?.focus();
    addToast({
      title: getAddedTitle(saved),
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: { label: 'Undo', onClick: () => void undo(saved) },
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      window.matchMedia('(hover: hover)').matches
    ) {
      event.preventDefault();
      void handleAdd();
    }
  };

  const example = `try “dinner ${getWeekday(trip, 0)} 7” or “lunch ${getWeekday(trip, Math.min(1, dayCount - 1))}”`;

  const canPencilIdea =
    preset !== undefined && canEditExistingItem(trip, currentUserId);
  const body = (
    <div className='space-y-2'>
      {!preset && (
        <>
          <DictationField
            dictation={dictation}
            value={text}
            onChange={setText}
            onSend={() => void handleAdd()}
            onKeyDown={onKeyDown}
            fieldRef={fieldRef}
            placeholder='Add to the plan'
            ariaLabel='Quick add'
            maxLength={MAX_TEXT_LENGTH}
            isBusy={isSaving}
            canSend={picked.length > 0}
            copy={{
              ...DICTATION_COPY,
              sendLabel:
                picked.length > 1
                  ? `Add ${picked.length} to the plan`
                  : 'Add to the plan',
            }}
          />
          {dictation.needsMicrophone && (
            <MicrophoneAccess onAllowed={dictation.clearNeedsMicrophone} />
          )}
          <p className='text-muted-foreground text-xs'>
            Read on your device, no AI: {example}
          </p>
          {!canAddForEveryone && views.length > 0 && (
            <p className='text-muted-foreground text-xs'>
              What you add is yours: only you are listed as going.
            </p>
          )}
        </>
      )}
      {views.length > 0 && (
        <ul className='space-y-2' aria-label='What will be added'>
          {views.map((view) => {
            const { line } = view;
            const KindIcon = EVENT_TYPE_ICONS[line.eventType];
            return (
              <li
                key={view.key}
                className={join(
                  'bg-muted/40 flex items-start gap-3 rounded-lg',
                  preset ? 'px-4 py-3' : 'px-3 py-2',
                )}
              >
                {preset ? (
                  <KindIcon
                    className='text-muted-foreground h-5 w-5 shrink-0 p-0.5'
                    aria-hidden='true'
                  />
                ) : view.isLocked ? (
                  <Plane
                    className='text-muted-foreground mt-0.5 h-5 w-5 shrink-0 p-0.5'
                    aria-hidden='true'
                  />
                ) : (
                  <AppCheckbox
                    className="relative mt-0.5 before:absolute before:-inset-2.5 before:content-['']"
                    checked={view.isChecked}
                    aria-label={`Add ${view.title}`}
                    onCheckedChange={(checked) =>
                      setOverride(view.key, { isChecked: checked })
                    }
                  />
                )}
                <div className='min-w-0 flex-1 space-y-1.5'>
                  <p className='text-sm font-medium break-words'>
                    {view.title}
                    {view.isIdea && (
                      <span className='text-muted-foreground font-normal'>
                        {' '}
                        · as an idea
                      </span>
                    )}
                    {view.isOuting && (
                      <span className='text-muted-foreground font-normal'>
                        {' '}
                        · an outing, add its stops next
                      </span>
                    )}
                    {view.isPencilled && preset && (
                      <span className='text-muted-foreground font-normal'>
                        {' '}
                        · pencilled in as {getHeldTitle(line)}, with this as the
                        first option
                      </span>
                    )}
                    {view.isPencilled && !preset && (
                      <span className='text-muted-foreground font-normal'>
                        {' '}
                        · to decide
                        {line.placeholderArea
                          ? ` · around ${line.placeholderArea}`
                          : ''}
                      </span>
                    )}
                  </p>
                  {!line.isFlight && (
                    <div className='flex flex-wrap gap-x-1.5 gap-y-3'>
                      {canMakeOutings &&
                        view.raw.isOuting &&
                        !view.isIdea &&
                        !view.isPencilled && (
                          <Button
                            type='button'
                            variant='outline'
                            size='sm'
                            aria-pressed={view.isOuting}
                            className={CHIP_CLASS}
                            onClick={() =>
                              setOverride(view.key, {
                                isOuting: !view.isOuting,
                              })
                            }
                          >
                            <Route
                              className={join(
                                'h-3 w-3',
                                view.isOuting && 'text-primary fill-current',
                              )}
                              aria-hidden='true'
                            />
                            {view.isOuting ? 'An outing' : 'Make it an outing'}
                          </Button>
                        )}
                      {!view.isOuting && (
                        <Chip
                          label={EVENT_TYPE_LABELS[line.eventType]}
                          icon={
                            <KindIcon className='h-3 w-3' aria-hidden='true' />
                          }
                          className={join(
                            'border-transparent',
                            EVENT_TYPE_BADGE_CLASSES[line.eventType],
                          )}
                          items={KIND_CHOICES.map((kind) =>
                            option({
                              label: EVENT_TYPE_LABELS[kind],
                              value: kind,
                              onClick: () =>
                                setOverride(view.key, { eventType: kind }),
                            }),
                          )}
                        />
                      )}
                      <Chip
                        key={`day-${askCount}`}
                        className={
                          preset && !line.isDaySaid
                            ? 'waypoint-ask-ring border-primary'
                            : undefined
                        }
                        label={
                          preset && !line.isDaySaid
                            ? 'Pick a day'
                            : view.isDayCarried
                              ? `${getDayDateLabel(trip.startDate, line.dayIndex)}, as above`
                              : getDayDateLabel(trip.startDate, line.dayIndex)
                        }
                        items={Array.from({ length: dayCount }, (_, day) =>
                          option({
                            label: getDayDateLabel(trip.startDate, day),
                            value: String(day),
                            onClick: () =>
                              setOverride(view.key, { dayIndex: day }),
                          }),
                        )}
                      />
                      {!view.isIdea && (
                        <Chip
                          label={formatWhen(line)}
                          items={[
                            ...(view.raw.startTime === null
                              ? []
                              : [
                                  option({
                                    label: formatWhen(view.raw),
                                    value: 'read',
                                    onClick: () =>
                                      setOverride(view.key, {
                                        time: {
                                          startTime: view.raw.startTime,
                                          endTime: view.raw.endTime,
                                          partOfDay: null,
                                        },
                                      }),
                                  }),
                                ]),
                            ...TIME_BLOCKS.map((block) =>
                              option({
                                label: TIME_BLOCK_LABELS[block],
                                value: block,
                                onClick: () =>
                                  setOverride(view.key, {
                                    time: {
                                      startTime: null,
                                      endTime: null,
                                      partOfDay: block,
                                    },
                                  }),
                              }),
                            ),
                            option({
                              label: 'Not timed yet',
                              value: NOT_TIMED,
                              onClick: () =>
                                setOverride(view.key, {
                                  time: {
                                    startTime: null,
                                    endTime: null,
                                    partOfDay: null,
                                  },
                                }),
                            }),
                          ]}
                        />
                      )}
                      {view.place && (
                        <Chip
                          label={view.place.name}
                          icon={
                            <MapPin className='h-3 w-3' aria-hidden='true' />
                          }
                          items={[
                            option({
                              label: 'Not this place: keep my words',
                              value: 'drop',
                              onClick: () =>
                                setOverride(view.key, { isPlaceDropped: true }),
                            }),
                          ]}
                        />
                      )}
                      {!view.isIdea && canAddForEveryone && (
                        <Button
                          type='button'
                          variant='outline'
                          size='sm'
                          aria-pressed={line.people === 'JUST_ME'}
                          className={CHIP_CLASS}
                          onClick={() =>
                            setOverride(view.key, {
                              people:
                                line.people === 'JUST_ME'
                                  ? 'EVERYONE'
                                  : 'JUST_ME',
                            })
                          }
                        >
                          <Users
                            className={join(
                              'h-3 w-3',
                              line.people === 'JUST_ME' && 'fill-current',
                            )}
                            aria-hidden='true'
                          />
                          {line.people === 'JUST_ME' ? 'Just me' : 'Everyone'}
                        </Button>
                      )}
                      {!view.isIdea &&
                        !view.isOuting &&
                        (preset
                          ? canPencilIdea
                          : view.isPencilled ||
                            !view.raw.placeQuery ||
                            overrides[view.key]?.isPlaceDropped) && (
                          <Button
                            type='button'
                            variant='tertiary'
                            size='sm'
                            aria-pressed={view.isPencilled}
                            className={join(
                              CHIP_HIT,
                              'h-7 gap-1 rounded-full px-2.5 text-xs',
                            )}
                            onClick={() =>
                              setOverride(view.key, {
                                isPencilled: !view.isPencilled,
                              })
                            }
                          >
                            <CircleDashed
                              className={join(
                                'h-3 w-3',
                                view.isPencilled && 'text-primary',
                              )}
                              aria-hidden='true'
                            />
                            {view.isPencilled
                              ? 'Pencilled in'
                              : 'Pencil it in instead'}
                          </Button>
                        )}
                      {!view.isOuting && !preset && (
                        <Button
                          type='button'
                          variant='tertiary'
                          size='sm'
                          aria-pressed={view.isIdea}
                          className={join(
                            CHIP_HIT,
                            'h-7 gap-1 rounded-full px-2.5 text-xs',
                          )}
                          onClick={() =>
                            setOverride(view.key, {
                              isIdea: !view.isIdea,
                              isChecked: true,
                            })
                          }
                        >
                          <Lightbulb
                            className={join(
                              'h-3 w-3',
                              view.isIdea && 'text-primary fill-current',
                            )}
                            aria-hidden='true'
                          />
                          {view.isIdea
                            ? 'Saving as an idea'
                            : 'Save as an idea instead'}
                        </Button>
                      )}
                    </div>
                  )}
                  {view.note && (
                    <p className='text-muted-foreground text-xs'>{view.note}</p>
                  )}
                  {!view.isIdea && !line.isFlight && (
                    <FitWarnings
                      lines={getLineFit(
                        trip,
                        events,
                        travelInfos,
                        buildEvent(view, currentUserId),
                        view.key,
                        now,
                      )}
                      isCompact
                    />
                  )}
                  {line.isFlight && (
                    <FlightDoor
                      trip={trip}
                      currentUserId={currentUserId}
                      isHome={HOME_WORDS_RE.test(line.source)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  if (preset) {
    const isPencilling = views.some((view) => view.isPencilled);
    const closeSheet = () => {
      if (!isSaving) preset.onClose();
    };
    return (
      <FormSheet isOpen onClose={closeSheet} title='Add to the plan'>
        {body}
        <ModalFooterActions
          note={isDayAsked ? 'Pick a day to add it.' : undefined}
          cancelAction={
            <Button
              type='button'
              variant='tertiary'
              disabled={isSaving}
              onClick={closeSheet}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSaving}
              onClick={() => void handleAdd()}
            >
              {isPencilling ? 'Pencil it in' : 'Add'}
            </Button>
          }
        />
      </FormSheet>
    );
  }

  if (!isPhone) return body;

  return (
    <>
      <div className='flex items-center gap-2'>
        <Button
          type='button'
          variant='base'
          rounded='full'
          className={join(
            'border-border bg-background h-12 min-w-0 flex-1 justify-start gap-2 border px-4 text-left text-sm font-normal',
            text.trim() === '' && 'text-muted-foreground',
          )}
          aria-label='Quick add'
          onClick={() => setIsOpen(true)}
        >
          <Plus className='h-4 w-4 shrink-0' aria-hidden='true' />
          <span className='truncate'>
            {text.trim() === '' ? 'Add to the plan' : text}
          </span>
        </Button>
        {dictation.canListen && dictation.phase === 'idle' && (
          <Button
            type='button'
            variant='tertiary'
            size='icon'
            rounded='full'
            className={join(ROUND_HIT, 'size-10 shrink-0')}
            aria-label={DICTATION_COPY.micLabel}
            onClick={() => {
              setIsOpen(true);
              dictation.start();
            }}
          >
            <Mic className='h-4 w-4' aria-hidden='true' />
          </Button>
        )}
      </div>
      <Drawer
        id={dialogId}
        isOpen={isOpen}
        onClose={onDialogClose}
        title='Add to the plan'
        showCloseButton
      >
        <div className='pb-2'>{body}</div>
      </Drawer>
    </>
  );
}
