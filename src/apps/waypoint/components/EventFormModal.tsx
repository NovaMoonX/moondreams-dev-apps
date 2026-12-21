import { useCallback, useMemo, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import {
  Bell,
  Clock,
  DoorOpen,
  Link2,
  ListChecks,
  MapPin,
  Route,
  Shirt,
  Sun,
  Type,
  Utensils,
} from 'lucide-react';

import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import SuggestionChips from '@/components/SuggestionChips';
import Pill from '@/components/Pill';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import { MultiPillGroup, PillGroup, PillRow } from '@/components/PillGroup';
import SectionDivider from '@/components/SectionDivider';
import LinkAttachField from '@/components/forms/LinkAttachField';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import TimezoneSelect from '@/components/forms/TimezoneSelect';
import type { LinkPreview } from '@/lib/linkMetadata/types';
import { UNLINKED_PLACE } from '@/lib/places/placesApi';
import { findTopPlace } from '@/lib/places/placesLookup';
import {
  canUseOutings,
  normalizeLabel,
} from '@apps/waypoint/utils/eventGroups';
import {
  airportsQueryOptions,
  type AirportOption,
} from '@/lib/airports/airportsQueries';
import type {
  PlaceRef,
  PlaceSelectionBias,
  PlaceSelectionResult,
} from '@/lib/places/types';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { store, useAppSelector } from '@/store';
import { canWriteTravel } from '@apps/waypoint/store/actions/travelInfoActions';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';
import {
  formatBookedName,
  getBookedMode,
} from '@apps/waypoint/utils/bookedLegs';
import {
  getDayCount,
  getDayDateLabel,
  getDayOptions,
} from '@/utils/dateRangeUtils';
import { formatTimezoneAbbreviation } from '@/utils/timezoneUtils';
import {
  fromDayMinutes,
  shiftRangeEnd,
  toDayMinutes,
} from '@/utils/dayTimeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime, formatTime } from '@/utils/formatUtils';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormScreen from '@/components/FormScreen';
import ModalFooterActions from '@/components/ModalFooterActions';
import DeleteEventChoices, {
  type LinkedItem,
} from '@apps/waypoint/components/DeleteEventChoices';
import ItineraryPlacePicks from '@apps/waypoint/components/ItineraryPlacePicks';
import TransitDetailsFields from '@apps/waypoint/components/TransitDetailsFields';
import { EventLinksField } from '@apps/waypoint/components/EventLinks';
import {
  createEventLink,
  readEventLinks,
  setFirstEventLink,
} from '@apps/waypoint/utils/eventLinks';
import UploadAutofill from '@apps/waypoint/components/UploadAutofill';
import { flightToPrefill } from '@apps/waypoint/utils/bookingImport';
import { getLiveLink, isLinkedTo } from '@apps/waypoint/utils/bookingItems';
import {
  canChangeExpense,
  canCreateItem,
  canEditExistingItem,
  hasTripRole,
  OWN_EVENT_TYPES,
} from '@apps/waypoint/utils/roleGuards';
import { TODO_TRACKED_EVENT_TYPES } from '@apps/waypoint/constants';
import {
  ACTIVITY_SETTING_LABELS,
  DEFAULT_REMINDER_MINUTES_BEFORE,
  MAX_DAYS_OUTSIDE_TRIP,
  EVENT_LINK_KIND_LABELS,
  EVENT_LINK_LIMIT,
  TRANSIT_ARRIVAL,
  TRANSIT_PLACE_PLACEHOLDERS,
  EVENT_LINK_KINDS_BY_TYPE,
  EVENT_TYPE_LABELS,
  MEAL_DEFAULT_TIMES,
  MEAL_TYPE_LABELS,
  MAX_REMINDER_MINUTES_BEFORE,
  REMINDER_STEP_MINUTES,
  TRANSIT_LOCATION_LABELS,
  TRANSIT_LOCATION_MIRROR_KEYS,
  TRANSIT_TYPE_LABELS,
  ARRIVE_BY_EVENT_TYPES,
  ATTIRE_EVENT_TYPES,
  ATTIRE_MAX_LENGTH,
  ATTIRE_SUGGESTIONS,
} from '@apps/waypoint/constants';
import type {
  ActivitySetting,
  EventAttendeeTargetType,
  EventDetails,
  EventLink,
  EventLinkKind,
  EventType,
  MealType,
  HoursSource,
  OpeningPeriod,
  TimelineEvent,
  TransitDetails,
  TransitType,
  TravelInfo,
  TripSpace,
} from '@apps/waypoint/types';
import {
  buildTransitDetails,
  EMPTY_TRANSIT_DRAFT,
  getDerivedTravelTitle,
  getInitialTransitDraft,
  type TransitDraft,
} from '@apps/waypoint/utils/transitDetails';
import {
  getDefaultDayIndex,
  buildEventTimeFields,
  getEventTime,
  isRelativeTrip,
  toTripMoment,
} from '@apps/waypoint/utils/tripTime';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { WhereItFits } from '@apps/waypoint/components/WhereItFits';
import {
  checkVenueHours,
  getHoursOn,
  getTripWeekday,
  getWeekdayLabel,
  withZone,
  type DayHours,
  type FitStop,
} from '@apps/waypoint/utils/timeFit';
import {
  askPlaceDetails,
  placeDetailsQueryOptions,
  type PlaceDetailsAnswer,
} from '@apps/waypoint/queries/placeDetailsQueries';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark, type MarkRef } from '@apps/waypoint/marks';

export type EventFormValues = Omit<
  TimelineEvent,
  | 'id'
  | 'tripId'
  | 'createdBy'
  | 'createdAt'
  | 'lastEditedAt'
  | 'lastJoin'
  | 'keepVotes'
>;

export interface NextLegSeed {
  previous: EventFormValues;
  /** Where the previous leg lands, looked up when it was saved. */
  arrivalPlace: PlaceSelectionResult | null;
}

export interface DeleteLinked {
  checklistItemIds: string[];
  expenseIds: string[];
  bookings: TravelInfo[];
}

export interface SubmitOptions {
  addLeg: boolean;
  arrivalPlace?: PlaceSelectionResult | null;
  /** The to-dos to link once the event is saved; left out when the form never offered them. */
  bookings?: { picked: string[]; initial: string[] };
}

/** Known fields to open a new event already filled in (from an idea, a travel prompt or an imported
 * booking); the form still lets the person change any of it. */
export interface EventPrefill {
  eventType: EventType;
  title: string;
  notes: string | null;
  linkUrl: string | null;
  cuisines: string[];
  settings: ActivitySetting[];
  dayIndex: number;
  time: string;
  /** Who the event is for; leave out to keep it for everyone. */
  attendeeUids?: string[];
  transitType?: TransitType;
  /** Transit field values by key (`airline`, `flightNumber`, `departureAirportCode`…). */
  transitValues?: Record<string, string>;
  endDayIndex?: number;
  endTime?: string;
  timezone?: string | null;
  endTimezone?: string | null;
  mealType?: MealType;
  locationName?: string;
  place?: PlaceSelectionResult;
  groupLabel?: string;
}

interface EventFormModalProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  memberOptions: { label: string; value: string }[];
  event?: TimelineEvent;
  prefill?: EventPrefill;
  initialDayIndex?: number;
  events?: TimelineEvent[];
  /** A rough center point (from an existing trip event/stay) to bias place search
   * results toward, so "starbucks" finds the one near this trip first. */
  placeBias?: PlaceSelectionBias;
  isSubmitting?: boolean;
  /** The leg just saved, when this form is opened to add the next one of the same flight. */
  legFrom?: NextLegSeed;
  /** `addLeg` saves this event and reopens the form for the next leg, departing from `arrivalPlace`. */
  onSubmit: (
    event: EventFormValues,
    options?: SubmitOptions,
  ) => Promise<void> | void;
  /** `linked` is what the person ticked to take along with the event. */
  onDelete?: (linked: DeleteLinked) => Promise<void> | void;
  onClose: () => void;
}

const EVENT_TYPES: EventType[] = [
  'ACTIVITY',
  'DINING',
  'ERRAND',
  'FREE_TIME',
  'TRAVEL',
];
const OWN_TYPE_CHOICES = EVENT_TYPES.filter((type) =>
  OWN_EVENT_TYPES.includes(type),
);
const CLASSIC_EVENT_TYPES: EventType[] = [
  'TRAVEL',
  'DINING',
  'ACTIVITY',
  'FREE_TIME',
  'OTHER',
];
const CLASSIC_OWN_TYPE_CHOICES = CLASSIC_EVENT_TYPES.filter((type) =>
  OWN_EVENT_TYPES.includes(type),
);

const getTypeChoices = (
  isEasierPlanning: boolean,
  isJustMine: boolean,
  current: EventType,
) => {
  const choices = isEasierPlanning
    ? isJustMine
      ? OWN_TYPE_CHOICES
      : EVENT_TYPES
    : isJustMine
      ? CLASSIC_OWN_TYPE_CHOICES
      : CLASSIC_EVENT_TYPES;
  return choices.includes(current) ? choices : [...choices, current];
};
const TRANSIT_TYPES = Object.keys(TRANSIT_TYPE_LABELS) as TransitType[];
const MEAL_TYPES = Object.keys(MEAL_TYPE_LABELS) as MealType[];
const reminderHourOptions = Array.from(
  { length: Math.floor(MAX_REMINDER_MINUTES_BEFORE / 60) + 1 },
  (_, hours) => ({ value: String(hours), text: `${hours} hr` }),
);

function getReminderMinuteOptions(hours: number) {
  const maxMinutes = Math.min(59, MAX_REMINDER_MINUTES_BEFORE - hours * 60);
  return Array.from(
    { length: Math.floor(maxMinutes / REMINDER_STEP_MINUTES) + 1 },
    (_, step) => step * REMINDER_STEP_MINUTES,
  )
    .filter((minutes) => hours > 0 || minutes > 0)
    .map((minutes) => ({ value: String(minutes), text: `${minutes} min` }));
}

function clampReminderMinutes(hours: number, minutes: number) {
  const total = Math.min(
    MAX_REMINDER_MINUTES_BEFORE,
    Math.max(REMINDER_STEP_MINUTES, hours * 60 + minutes),
  );
  return total;
}

interface EventDraft {
  eventType: EventType;
  /** The person's own name for an Other plan; blank falls back to "Other". */
  customTypeLabel: string;
  title: string;
  hasTitle: boolean;
  dayIndex: number | null;
  endDayIndex: number | null;
  hasEndTime: boolean;
  time: string;
  endTime: string;
  /** Override of the trip's time zone; `null` follows the trip. */
  timezone: string | null;
  /** Zone the end is in when it differs from the start's; `null` means the same zone. */
  endTimezone: string | null;
  /** Transit type for travel, meal type for dining; unused otherwise. */
  quickField: string;
  isMealTouched: boolean;
  /** False while the start is still the untouched default, so picking a meal may set it. */
  isTimeTouched: boolean;
  settings: ActivitySetting[];
  hasSettings: boolean;
  hasAddress: boolean;
  hasLocation: boolean;
  locationName: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  place: PlaceRef | null;
  linkUrl: string;
  linkPreview: LinkPreview | null;
  linkKind: EventLinkKind | null;
  /** Every link under Easier planning; outside it, the links the single field leaves alone after the first. */
  links: EventLink[];
  groupLabel: string;
  isGrouped: boolean;
  hasLink: boolean;
  /** Attendees were filled in by the form (travel is for just you by default), not chosen by the person. */
  isAttendeeAuto: boolean;
  /** Pick people was chosen, even if the only one picked so far is the signed-in user. */
  isPickingPeople: boolean;
  hasCuisines: boolean;
  transit: TransitDraft;
  cuisines: string;
  hasAttire: boolean;
  attire: string;
  attendeeTargetType: EventAttendeeTargetType;
  assignedMemberIds: string[];
  hasArriveBy: boolean;
  arriveByTime: string;
  arriveByNote: string;
  hasVenueHours: boolean;
  venueOpenTime: string;
  venueCloseTime: string;
  hoursSource: HoursSource | null;
  hoursWeekday: number | null;
  /** The picked place's week from Google Maps, held only while the form is open so the hours follow the day. */
  placeWeek: OpeningPeriod[] | null;
  /** The website the picked place filled in, so the link can say where it came from. */
  placeWebsite: string | null;
  /** Bumped when a pick fills the link, so the link field starts again from it. */
  linkFillCount: number;
  hasReminderOverride: boolean;
  reminderMinutesBefore: number;
  reminderEnabled: boolean;
}

const HOURS_EVENT_TYPES: readonly EventType[] = [
  'DINING',
  'ACTIVITY',
  'ERRAND',
  'OTHER',
];

const LINK_ATTACHABLE_EVENT_TYPES: readonly EventType[] = [
  'DINING',
  'ACTIVITY',
  'ERRAND',
  'TRAVEL',
  'OTHER',
];

/** What a picked place's hours and website change in the draft: Google's fill replaces its own, never typed values. */
function getPlaceFill(
  trip: TripSpace,
  draft: EventDraft,
  answer: PlaceDetailsAnswer,
  isEasierPlanning: boolean,
): Partial<EventDraft> {
  const isOwnHours =
    draft.hoursSource === 'GOOGLE_MAPS' ||
    (!draft.venueOpenTime && !draft.venueCloseTime);
  const today =
    draft.dayIndex === null
      ? null
      : getHoursOn(answer.periods, getTripWeekday(trip, draft.dayIndex).day);
  const hasWeek =
    answer.periods.length > 0 && getHoursOn(answer.periods, 0) !== null;
  const hours: Partial<EventDraft> =
    !HOURS_EVENT_TYPES.includes(draft.eventType) || !isOwnHours
      ? {}
      : hasWeek
        ? {
            hasVenueHours: true,
            hoursSource: 'GOOGLE_MAPS',
            placeWeek: answer.periods,
            venueOpenTime: today?.kind === 'OPEN' ? today.open : '',
            venueCloseTime: today?.kind === 'OPEN' ? today.close : '',
          }
        : draft.hoursSource === 'GOOGLE_MAPS'
          ? {
              hasVenueHours: false,
              hoursSource: null,
              hoursWeekday: null,
              placeWeek: null,
              venueOpenTime: '',
              venueCloseTime: '',
            }
          : {};
  if (isEasierPlanning) {
    return { ...hours, ...getPlaceLinks(draft, answer) };
  }
  const isOwnLink =
    !draft.linkUrl.trim() ||
    (draft.placeWebsite !== null && draft.linkUrl === draft.placeWebsite);
  const link: Partial<EventDraft> =
    !LINK_ATTACHABLE_EVENT_TYPES.includes(draft.eventType) || !isOwnLink
      ? {}
      : answer.website
        ? {
            hasLink: true,
            linkUrl: answer.website,
            linkPreview: null,
            linkKind: 'WEBSITE',
            placeWebsite: answer.website,
            linkFillCount: draft.linkFillCount + 1,
          }
        : draft.placeWebsite !== null
          ? {
              linkUrl: '',
              linkPreview: null,
              linkKind: null,
              placeWebsite: null,
              linkFillCount: draft.linkFillCount + 1,
            }
          : {};
  return { ...hours, ...link };
}

/** Under Easier planning a pick's website joins the links, replacing an earlier pick's, unless the person added their own website. */
function getPlaceLinks(
  draft: EventDraft,
  answer: PlaceDetailsAnswer,
): Partial<EventDraft> {
  if (!LINK_ATTACHABLE_EVENT_TYPES.includes(draft.eventType)) return {};
  const own = draft.links.filter((link) => !link.isFromGoogleMaps);
  const hasOwnWebsite = own.some((link) => link.kind === 'WEBSITE');
  if (answer.website && !hasOwnWebsite && own.length < EVENT_LINK_LIMIT) {
    return {
      hasLink: true,
      links: [
        ...own,
        createEventLink(answer.website, own, {
          kind: 'WEBSITE',
          isFromGoogleMaps: true,
        }),
      ],
    };
  }
  return own.length === draft.links.length ? {} : { links: own };
}

const NO_PLACE_DETAILS: PlaceDetailsAnswer = { website: null, periods: [] };

const NO_DAY_VALUE = 'none';

function getMealForTime(time: string): MealType {
  const hour = Number(time.split(':')[0]);
  if (hour >= 5 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 15) return 'LUNCH';
  if (hour >= 15 && hour < 17) return 'SNACK';
  return 'DINNER';
}

function getClockMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function fromClockMinutes(total: number) {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Moving the start moves a chosen arrival with it, keeping its lead; it is dropped when nothing earlier fits. */
function getShiftedArriveBy(
  draft: EventDraft,
  nextTime: string,
): Partial<EventDraft> {
  if (!draft.hasArriveBy || !draft.arriveByTime || !draft.time || !nextTime) {
    return {};
  }
  const latest = getClockMinutes(nextTime) - 1;
  if (latest < 0) {
    return { hasArriveBy: false, arriveByTime: '', arriveByNote: '' };
  }
  const shifted =
    getClockMinutes(draft.arriveByTime) +
    getClockMinutes(nextTime) -
    getClockMinutes(draft.time);
  return {
    arriveByTime: fromClockMinutes(Math.min(Math.max(shifted, 0), latest)),
  };
}

/** Half an hour before the start, kept on the same day; empty when the start is too early to fit one. */
function getSuggestedArriveBy(startTime: string) {
  const total = getClockMinutes(startTime) - 30;
  return Number.isNaN(total) || total < 0 ? '' : fromClockMinutes(total);
}

function getDefaultSubtype(eventType: EventType, time: string): string {
  if (eventType === 'TRAVEL') return 'DRIVE';
  if (eventType === 'DINING') return getMealForTime(time);
  return '';
}

function getDayChoices(
  trip: TripSpace,
  current: number | null,
  allowNoDay: boolean,
) {
  const days = getDayOptions(
    trip.startDate,
    trip.endDate,
    current,
    MAX_DAYS_OUTSIDE_TRIP,
  ).map(({ value, label }) => ({
    value,
    text: label,
  }));
  const none = allowNoDay
    ? [{ text: 'No specific day', value: NO_DAY_VALUE }]
    : [];
  return [...none, ...days];
}

function getDayNeighbors(
  trip: TripSpace,
  events: TimelineEvent[],
  ownId: string | undefined,
  dayIndex: number | null,
  time: string,
  timezone: string | null,
) {
  if (dayIndex === null || !time) return null;
  const draftMs = toTripMoment(trip, dayIndex, time, timezone);
  const dayStartMs = toTripMoment(trip, dayIndex, '00:00', timezone);
  const dayEndMs = toTripMoment(trip, dayIndex + 1, '00:00', timezone);
  if (draftMs === null || dayStartMs === null || dayEndMs === null) return null;
  const sameDay = events
    .filter((other) => other.id !== ownId && !other.isArchived)
    .map((other) => ({ title: other.title, ...getEventTime(trip, other) }))
    .filter(
      (other) =>
        other.startMs !== null &&
        other.startTime !== null &&
        other.startMs < dayEndMs &&
        (other.impliedEndMs ?? other.startMs) > dayStartMs,
    )
    .sort((first, second) => (first.startMs ?? 0) - (second.startMs ?? 0));
  const before =
    sameDay.filter((other) => (other.startMs ?? 0) < draftMs).at(-1) ?? null;
  const after =
    sameDay.find((other) => (other.startMs ?? 0) >= draftMs) ?? null;
  const result = { before, after, isEmpty: sameDay.length === 0 };
  return result;
}

function describeNeighbor(
  trip: TripSpace,
  dayIndex: number,
  other: NonNullable<ReturnType<typeof getDayNeighbors>>['before'],
) {
  if (!other?.startTime) return null;
  const otherDay =
    other.dayIndex !== null && other.dayIndex !== dayIndex
      ? `Day ${other.dayIndex + 1} `
      : '';
  const zone =
    other.timezone && other.timezone !== trip.timezone
      ? ` ${formatTimezoneAbbreviation(other.timezone, other.startMs ?? undefined)}`
      : '';
  return `${otherDay}${formatClockTime(other.startTime)}${zone} ${other.title}`;
}

/** The draft at its chosen time as the fit checks see it; `null` without a day and a clock time, or for free time. */
function getDraftStop(
  trip: TripSpace,
  id: string,
  draft: EventDraft,
): FitStop | null {
  if (draft.dayIndex === null || !draft.time || draft.eventType === 'FREE_TIME')
    return null;
  const startMs = toTripMoment(
    trip,
    draft.dayIndex,
    draft.time,
    draft.timezone,
  );
  if (startMs === null) return null;
  const endMs =
    draft.hasEndTime && draft.endTime
      ? toTripMoment(
          trip,
          draft.endDayIndex ?? draft.dayIndex,
          draft.endTime,
          draft.endTimezone ?? draft.timezone,
        )
      : null;
  return {
    id,
    title:
      draft.hasTitle && draft.title.trim()
        ? draft.title.trim()
        : getDerivedTitle(draft),
    eventType: draft.eventType,
    startMs,
    endMs,
    uids:
      draft.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE'
        ? Object.keys(trip.members)
        : draft.assignedMemberIds,
    startLabel: withZone(
      trip,
      formatClockTime(draft.time),
      draft.timezone,
      startMs,
    ),
    endLabel:
      endMs === null
        ? null
        : withZone(
            trip,
            formatClockTime(draft.endTime),
            draft.endTimezone ?? draft.timezone,
            endMs,
          ),
  };
}

function getDerivedTitle(draft: EventDraft): string {
  if (draft.eventType === 'TRAVEL') {
    const transitType = draft.quickField as TransitType;
    return getDerivedTravelTitle(
      transitType,
      buildTransitDetails(transitType, draft.transit),
    );
  }
  if (draft.locationName.trim()) {
    return draft.locationName.trim();
  }
  if (draft.eventType === 'DINING') {
    return (
      MEAL_TYPE_LABELS[draft.quickField as MealType] ?? EVENT_TYPE_LABELS.DINING
    );
  }
  if (draft.eventType === 'OTHER') {
    return draft.customTypeLabel.trim() || EVENT_TYPE_LABELS.OTHER;
  }
  return EVENT_TYPE_LABELS[draft.eventType];
}

/** The next leg of a flight starts where the last one landed, with the same airline, booking
 * and travelers; only the flight itself still needs entering. */
function getNextLegDraft(
  trip: TripSpace,
  { previous, arrivalPlace }: NextLegSeed,
): EventDraft {
  const base = getBaseDraft(trip, undefined);
  const time = getEventTime(trip, previous);
  const details =
    previous.eventDetails && 'transitDetails' in previous.eventDetails
      ? (previous.eventDetails.transitDetails as unknown as Record<
          string,
          string | null
        > | null)
      : null;
  const carried = [
    'airline',
    'airlineIataCode',
    'airlineIcaoCode',
    'confirmationCode',
  ];
  return {
    ...base,
    eventType: 'TRAVEL',
    quickField: 'FLIGHT',
    dayIndex: time.endDayIndex ?? time.dayIndex,
    endDayIndex: time.endDayIndex ?? time.dayIndex,
    time: time.endTime ?? time.startTime ?? base.time,
    timezone: previous.endTimezone ?? previous.timezone,
    endTimezone: null,
    locationName: arrivalPlace?.name ?? '',
    address: arrivalPlace?.address ?? '',
    hasAddress: Boolean(arrivalPlace?.address),
    latitude: arrivalPlace?.latitude ?? null,
    longitude: arrivalPlace?.longitude ?? null,
    place: arrivalPlace?.place ?? null,
    isGrouped: true,
    groupLabel: previous.groupLabel ?? '',
    attendeeTargetType: previous.attendeeTargetType,
    assignedMemberIds: previous.assignedMemberIds,
    transit: {
      ...EMPTY_TRANSIT_DRAFT,
      values: {
        ...Object.fromEntries(
          carried.map((key) => [key, details?.[key] ?? '']),
        ),
        departureAirportCode: details?.arrivalAirportCode ?? '',
      },
    },
  };
}

function getPrefilledDraft(trip: TripSpace, prefill: EventPrefill): EventDraft {
  const base = getBaseDraft(trip, undefined);
  const hasEnd = prefill.endTime !== undefined;
  const isSpecific = prefill.attendeeUids !== undefined;
  return {
    ...base,
    eventType: prefill.eventType,
    hasTitle: Boolean(prefill.title),
    title: prefill.title,
    dayIndex: prefill.dayIndex,
    endDayIndex: prefill.endDayIndex ?? prefill.dayIndex,
    hasEndTime: hasEnd,
    endTime: prefill.endTime ?? '',
    time: prefill.time,
    timezone: prefill.timezone ?? null,
    endTimezone: prefill.endTimezone ?? null,
    quickField:
      prefill.transitType ??
      prefill.mealType ??
      getDefaultSubtype(prefill.eventType, prefill.time),
    isMealTouched: Boolean(prefill.mealType),
    isTimeTouched: !prefill.mealType,
    settings: prefill.settings,
    hasSettings: prefill.settings.length > 0,
    cuisines: prefill.cuisines.join(', '),
    hasCuisines: prefill.cuisines.length > 0,
    linkUrl: prefill.linkUrl ?? '',
    links: prefill.linkUrl ? [createEventLink(prefill.linkUrl, [])] : [],
    hasLink: Boolean(prefill.linkUrl),
    locationName: prefill.place?.name ?? prefill.locationName ?? '',
    hasLocation: Boolean(prefill.place ?? prefill.locationName),
    address: prefill.place?.address ?? '',
    hasAddress: Boolean(prefill.place?.address),
    latitude: prefill.place?.latitude ?? null,
    longitude: prefill.place?.longitude ?? null,
    place: prefill.place?.place ?? null,
    isGrouped: Boolean(prefill.groupLabel),
    groupLabel: prefill.groupLabel ?? '',
    attendeeTargetType: isSpecific
      ? 'SPECIFIC_MEMBERS'
      : base.attendeeTargetType,
    assignedMemberIds: prefill.attendeeUids ?? [],
    transit: prefill.transitValues
      ? { ...EMPTY_TRANSIT_DRAFT, values: prefill.transitValues }
      : EMPTY_TRANSIT_DRAFT,
  };
}

function getInitialDraft(
  trip: TripSpace,
  event: TimelineEvent | undefined,
  legFrom?: NextLegSeed,
  prefill?: EventPrefill,
  initialDayIndex?: number,
): EventDraft {
  if (legFrom) {
    return getNextLegDraft(trip, legFrom);
  }
  if (prefill && !event) {
    return getPrefilledDraft(trip, prefill);
  }
  const draft = getBaseDraft(trip, event, initialDayIndex);
  const mirrorKey =
    event?.eventType === 'TRAVEL'
      ? TRANSIT_LOCATION_MIRROR_KEYS[draft.quickField as TransitType]
      : undefined;
  const withLocation = {
    ...draft,
    locationName:
      draft.locationName ||
      (mirrorKey ? (draft.transit.values[mirrorKey] ?? '') : ''),
  };
  const hasTitle =
    Boolean(event) && event?.title !== getDerivedTitle(withLocation);
  return {
    ...withLocation,
    hasTitle,
    title: hasTitle ? (event?.title ?? '') : '',
  };
}

// A relative trip's untimed or part-of-day event opens with no time, so saving another edit never invents one.
function getDraftStartTime(
  trip: TripSpace,
  event: TimelineEvent | undefined,
  time: ReturnType<typeof getEventTime> | null,
) {
  if (time?.startTime) return time.startTime;
  return event && isRelativeTrip(trip) && time?.dayIndex !== null
    ? ''
    : '09:00';
}

function getBaseDraft(
  trip: TripSpace,
  event: TimelineEvent | undefined,
  initialDayIndex?: number,
): EventDraft {
  const time = event ? getEventTime(trip, event) : null;
  const newDayIndex = initialDayIndex ?? getDefaultDayIndex(trip);
  const savedLinks = event ? readEventLinks(event) : [];
  const firstLink = savedLinks[0] ?? null;
  return {
    eventType: event?.eventType ?? 'ACTIVITY',
    customTypeLabel: event?.customTypeLabel ?? '',
    title: '',
    hasTitle: false,
    dayIndex: event ? (time?.dayIndex ?? null) : newDayIndex,
    endDayIndex: event ? (time?.endDayIndex ?? null) : newDayIndex,
    hasEndTime: Boolean(time?.endTime),
    time: getDraftStartTime(trip, event, time),
    endTime: time?.endTime ?? '',
    timezone: event?.timezone ?? null,
    endTimezone: event?.endTimezone ?? null,
    quickField:
      event?.eventType === 'TRAVEL' &&
      event.eventDetails &&
      'transitType' in event.eventDetails
        ? event.eventDetails.transitType
        : event?.eventType === 'DINING' &&
            event.eventDetails &&
            'mealType' in event.eventDetails
          ? event.eventDetails.mealType
          : event
            ? ''
            : getDefaultSubtype('ACTIVITY', '09:00'),
    isMealTouched: Boolean(event),
    isTimeTouched: Boolean(event),
    settings:
      event?.eventType === 'ACTIVITY' &&
      event.eventDetails &&
      'settings' in event.eventDetails
        ? (event.eventDetails.settings ?? [])
        : [],
    hasSettings: Boolean(
      event?.eventType === 'ACTIVITY' &&
      event.eventDetails &&
      'settings' in event.eventDetails &&
      event.eventDetails.settings?.length,
    ),
    hasAddress: Boolean(event?.address),
    hasLocation: Boolean(event?.locationName),
    locationName: event?.locationName ?? '',
    address: event?.address ?? '',
    latitude: event?.latitude ?? null,
    longitude: event?.longitude ?? null,
    place: event?.place ?? null,
    linkUrl: firstLink?.url ?? '',
    linkPreview: firstLink?.preview ?? null,
    linkKind: firstLink?.kind ?? null,
    links: savedLinks,
    groupLabel: event?.groupLabel ?? '',
    isGrouped: Boolean(event?.groupLabel),
    isAttendeeAuto: false,
    isPickingPeople: false,
    hasLink: savedLinks.length > 0,
    hasCuisines: Boolean(
      event?.eventType === 'DINING' &&
      event.eventDetails &&
      'cuisines' in event.eventDetails &&
      event.eventDetails.cuisines?.length,
    ),
    transit:
      event?.eventType === 'TRAVEL' &&
      event.eventDetails &&
      'transitType' in event.eventDetails
        ? getInitialTransitDraft(
            event.eventDetails.transitType,
            event.eventDetails.transitDetails,
          )
        : EMPTY_TRANSIT_DRAFT,
    cuisines:
      event?.eventType === 'DINING' &&
      event.eventDetails &&
      'mealType' in event.eventDetails
        ? (event.eventDetails.cuisines ?? []).join(', ')
        : '',
    hasAttire: Boolean(event?.attire),
    attire: event?.attire ?? '',
    attendeeTargetType:
      event?.attendeeTargetType ?? 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: event?.assignedMemberIds ?? [],
    hasArriveBy: Boolean(event?.arriveByTime),
    arriveByTime: event?.arriveByTime ?? '',
    arriveByNote: event?.arriveByNote ?? '',
    hasVenueHours: Boolean(event?.venueOpenTime || event?.venueCloseTime),
    venueOpenTime: event?.venueOpenTime ?? '',
    venueCloseTime: event?.venueCloseTime ?? '',
    hoursSource: event?.hoursSource ?? null,
    hoursWeekday: event?.hoursWeekday ?? null,
    placeWeek: null,
    placeWebsite: null,
    linkFillCount: 0,
    hasReminderOverride: Boolean(
      event &&
      (event.reminderEnabled === false ||
        event.reminderMinutesBefore !== DEFAULT_REMINDER_MINUTES_BEFORE),
    ),
    reminderMinutesBefore:
      event?.reminderMinutesBefore ?? DEFAULT_REMINDER_MINUTES_BEFORE,
    reminderEnabled: event?.reminderEnabled ?? true,
  };
}

interface ZoneFieldProps {
  label: string;
  zone: string;
  at: number;
  isTripDefault: boolean;
  onChange: (zone: string) => void;
}

function ZoneField({
  label,
  zone,
  at,
  isTripDefault,
  onChange,
}: ZoneFieldProps) {
  return (
    <div className='flex flex-wrap items-center gap-x-2 gap-y-1 pl-4'>
      <span className='text-muted-foreground text-xs'>{label}</span>
      <TimezoneSelect pill value={zone} at={at} onChange={onChange} />
      {isTripDefault && (
        <span className='text-muted-foreground text-xs'>Trip default</span>
      )}
    </div>
  );
}

const ATTENDEE_CHOICES: {
  type: EventAttendeeTargetType | 'ME';
  label: string;
  mark: MarkRef;
}[] = [
  {
    type: 'EVERYONE_INCLUDING_FUTURE',
    label: 'Everyone',
    mark: toMark('misc', 'AUDIENCE_EVERYONE'),
  },
  { type: 'ME', label: 'Just me', mark: toMark('misc', 'AUDIENCE_ME') },
  {
    type: 'SPECIFIC_MEMBERS',
    label: 'Pick people',
    mark: toMark('misc', 'AUDIENCE_PICK'),
  },
  {
    type: 'EVERYONE_CURRENT',
    label: 'Everyone here now',
    mark: toMark('misc', 'AUDIENCE_HERE'),
  },
];

function toOwnDraft(initial: EventDraft, ownerUid: string | null): EventDraft {
  if (!ownerUid) return initial;
  return {
    ...initial,
    eventType: OWN_EVENT_TYPES.includes(initial.eventType)
      ? initial.eventType
      : 'ACTIVITY',
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [ownerUid],
  };
}

function EventFormModal({
  isOpen,
  trip,
  currentUserId,
  memberOptions,
  event,
  prefill,
  initialDayIndex,
  events = [],
  legFrom,
  placeBias,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
}: EventFormModalProps) {
  const { confirm } = useActionModal();
  const deleteChoiceRef = useRef({
    todos: false,
    expenses: false,
    booking: false,
  });
  const queryClient = useQueryClient();
  const isPhone = useMediaQuery().isBelow('sm');
  const [error, setError] = useState<string | null>(null);
  // Someone outside the plan's stewards adds or changes only an event that is just theirs.
  const isJustMine = event
    ? !canEditExistingItem(trip, currentUserId)
    : !canCreateItem(trip, currentUserId);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const [openedDraft] = useState<EventDraft>(() =>
    toOwnDraft(
      getInitialDraft(trip, event, legFrom, prefill, initialDayIndex),
      isJustMine && !event ? currentUserId : null,
    ),
  );
  const hasEmoji = useWaypointOwnEmoji();
  const [draft, setDraft] = useState<EventDraft>(openedDraft);
  const hidesGroup =
    Boolean(event?.outingId) ||
    (isEasierPlanning && canUseOutings(trip) && draft.eventType !== 'TRAVEL');
  const checklistItems = useAppSelector(
    (state) => state.waypoint.checklist.items,
  );
  const bookingEventIds = useMemo(
    () => new Set(events.map((other) => other.id)),
    [events],
  );
  const bookingChoices = useMemo(
    () =>
      checklistItems
        .filter(
          (item) =>
            (event &&
              isLinkedTo(
                item,
                { kind: 'EVENT', id: event.id },
                bookingEventIds,
              )) ||
            getLiveLink(item, bookingEventIds) === null,
        )
        .sort(
          (first, second) =>
            Number(first.isCompleted) - Number(second.isCompleted) ||
            Number(second.category === 'BOOKINGS') -
              Number(first.category === 'BOOKINGS'),
        ),
    [checklistItems, event, bookingEventIds],
  );
  const [initialBookingIds] = useState(() =>
    event
      ? checklistItems
          .filter((item) =>
            isLinkedTo(item, { kind: 'EVENT', id: event.id }, bookingEventIds),
          )
          .map((item) => item.id)
      : [],
  );
  const [bookingItemIds, setBookingItemIds] = useState<string[] | null>(() =>
    initialBookingIds.length > 0 ? initialBookingIds : null,
  );
  const [openedBookingItemIds] = useState(bookingItemIds);
  const requestClose = useDiscardGuard({
    isDirty:
      JSON.stringify({ ...draft, linkPreview: null }) !==
        JSON.stringify({ ...openedDraft, linkPreview: null }) ||
      JSON.stringify(bookingItemIds) !== JSON.stringify(openedBookingItemIds),
    onClose,
    isBusy: isSubmitting,
  });
  const isRelative = isRelativeTrip(trip);
  const sameTypeGroupLabels = useMemo(
    () =>
      events
        .filter(
          (other) => other.eventType === draft.eventType && other.groupLabel,
        )
        .map((other) => other.groupLabel as string)
        .filter(
          (label, index, all) =>
            all.findIndex(
              (candidate) =>
                normalizeLabel(candidate) === normalizeLabel(label),
            ) === index,
        ),
    [events, draft.eventType],
  );
  const isTravel = draft.eventType === 'TRAVEL';
  const canArriveEarly =
    isRelative &&
    ARRIVE_BY_EVENT_TYPES.includes(draft.eventType) &&
    draft.dayIndex !== null &&
    draft.time !== '';
  const arrival = isTravel
    ? TRANSIT_ARRIVAL[draft.quickField as TransitType]
    : undefined;
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const lastDayWithBuffer = dayCount + MAX_DAYS_OUTSIDE_TRIP - 1;
  const startZone = draft.timezone ?? trip.timezone;
  const endZone = draft.endTimezone ?? startZone;
  const dayNeighbors = useMemo(
    () =>
      getDayNeighbors(
        trip,
        events,
        event?.id,
        draft.dayIndex,
        draft.time,
        draft.timezone,
      ),
    [trip, events, event?.id, draft.dayIndex, draft.time, draft.timezone],
  );
  const now = useNow(60_000);
  const [initialDraft] = useState(draft);
  const fitStop = isEasierPlanning
    ? getDraftStop(trip, event?.id ?? 'new', draft)
    : null;
  const wasStop =
    isEasierPlanning && event
      ? getDraftStop(trip, event.id, initialDraft)
      : null;
  const placeLookupRef = useRef<string | null>(null);
  const weekday =
    draft.dayIndex === null ? null : getTripWeekday(trip, draft.dayIndex);
  const isOtherDaysHours =
    draft.hoursSource === 'GOOGLE_MAPS' &&
    draft.placeWeek === null &&
    draft.hoursWeekday !== null &&
    weekday !== null &&
    draft.hoursWeekday !== weekday.day;
  const refreshedWeek = useQuery(
    placeDetailsQueryOptions(
      trip.id,
      draft.place?.placeId ?? null,
      isEasierPlanning && isOtherDaysHours,
    ),
  ).data?.periods;
  const week =
    draft.placeWeek ??
    (isOtherDaysHours && refreshedWeek?.length ? refreshedWeek : null);
  const placeDay =
    week && draft.hoursSource === 'GOOGLE_MAPS' && weekday
      ? getHoursOn(week, weekday.day)
      : null;
  const isStaleHours = isOtherDaysHours && placeDay === null;
  const shownOpenTime = placeDay
    ? placeDay.kind === 'OPEN'
      ? placeDay.open
      : ''
    : draft.venueOpenTime;
  const shownCloseTime = placeDay
    ? placeDay.kind === 'OPEN'
      ? placeDay.close
      : ''
    : draft.venueCloseTime;
  const venueDay: DayHours | null =
    placeDay ??
    (draft.hasVenueHours && !isStaleHours && shownOpenTime && shownCloseTime
      ? { kind: 'OPEN', open: shownOpenTime, close: shownCloseTime }
      : null);
  const closedLine =
    fitStop && weekday && venueDay
      ? checkVenueHours({
          hours: venueDay,
          startTime: draft.time,
          endTime: draft.hasEndTime && draft.endTime ? draft.endTime : null,
          eventType: draft.eventType,
          weekdayLabel: weekday.label,
        })
      : null;
  const outingParent = event?.outingId
    ? (events.find(
        (other) =>
          other.id === event.outingId &&
          other.eventType === 'OUTING' &&
          !other.isArchived,
      ) ?? null)
    : null;
  const leavingOuting =
    outingParent && event && draft.dayIndex !== event.dayIndex
      ? outingParent
      : null;
  const startDayAt = trip.startDate + (draft.dayIndex ?? 0) * 86_400_000;
  const endDayAt =
    trip.startDate + (draft.endDayIndex ?? draft.dayIndex ?? 0) * 86_400_000;

  const updateDraft = (changes: Partial<EventDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  // Moving the start keeps the same start->end window by shifting the end by the same delta.
  const updateStart = (
    nextDayIndex: number | null,
    nextTime: string,
    extra: Partial<EventDraft> = {},
  ) => {
    const applyChanges = (changes: Partial<EventDraft>) =>
      updateDraft({
        ...(draft.eventType === 'DINING' && !draft.isMealTouched
          ? { quickField: getMealForTime(nextTime) }
          : {}),
        ...getShiftedArriveBy(draft, nextTime),
        ...changes,
        ...extra,
      });
    if (nextDayIndex === null) {
      applyChanges({
        dayIndex: null,
        endDayIndex: null,
        time: nextTime,
        hasEndTime: false,
        endTime: '',
      });
      return;
    }
    if (draft.dayIndex === null) {
      applyChanges({
        dayIndex: nextDayIndex,
        endDayIndex: nextDayIndex,
        time: nextTime,
      });
      return;
    }
    if (!draft.hasEndTime || draft.endTime === '') {
      applyChanges({
        dayIndex: nextDayIndex,
        endDayIndex: nextDayIndex,
        time: nextTime,
      });
      return;
    }

    const nextEnd = shiftRangeEnd({
      start: { day: draft.dayIndex, time: draft.time },
      end: { day: draft.endDayIndex ?? draft.dayIndex, time: draft.endTime },
      nextStart: { day: nextDayIndex, time: nextTime },
      max:
        nextDayIndex <= lastDayWithBuffer
          ? { day: lastDayWithBuffer, time: '23:59' }
          : undefined,
    });
    applyChanges({
      dayIndex: nextDayIndex,
      time: nextTime,
      endDayIndex: nextEnd.day,
      endTime: nextEnd.time,
    });
  };

  const selectMeal = (meal: MealType) => {
    const mealChanges = { quickField: meal, isMealTouched: true };
    if (draft.isTimeTouched || meal === 'SNACK') {
      updateDraft(mealChanges);
      return;
    }
    updateStart(draft.dayIndex, MEAL_DEFAULT_TIMES[meal], mealChanges);
  };

  const selectEventType = (eventType: EventType) => {
    const isNewEvent =
      !event && (!prefill || Boolean(prefill.mealType)) && !legFrom;
    const becomesTravel =
      eventType === 'TRAVEL' &&
      isNewEvent &&
      draft.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE';
    const leavesTravel = eventType !== 'TRAVEL' && draft.isAttendeeAuto;
    const becomesErrand =
      eventType === 'ERRAND' &&
      (draft.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE' ||
        draft.isAttendeeAuto);
    updateDraft({
      eventType,
      quickField: getDefaultSubtype(eventType, draft.time),
      isMealTouched: false,
      isGrouped: false,
      groupLabel: '',
      ...(becomesTravel
        ? {
            isAttendeeAuto: true,
            attendeeTargetType: 'SPECIFIC_MEMBERS' as const,
            assignedMemberIds: [currentUserId],
          }
        : {}),
      ...(leavesTravel
        ? {
            isAttendeeAuto: false,
            attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE' as const,
            assignedMemberIds: [],
          }
        : {}),
      ...(becomesErrand
        ? {
            isAttendeeAuto: true,
            attendeeTargetType: 'SPECIFIC_MEMBERS' as const,
            assignedMemberIds: [currentUserId],
          }
        : {}),
    });
  };

  const setStartZone = (zone: string) =>
    updateDraft({ timezone: zone === trip.timezone ? null : zone });
  const setEndZone = (zone: string) =>
    updateDraft({
      endTimezone: zone === (draft.timezone ?? trip.timezone) ? null : zone,
    });

  const fillLocationFromAirport = useCallback(
    async (airport: AirportOption) => {
      const result = await findTopPlace(
        queryClient,
        `${airport.name} ${airport.iataCode}`,
        { latitude: airport.latitude, longitude: airport.longitude },
        ['airport'],
      ).catch(() => null);
      if (result) {
        setDraft((current) => ({
          ...current,
          locationName: result.name,
          address: result.address,
          hasAddress: Boolean(result.address) || current.hasAddress,
          latitude: result.latitude,
          longitude: result.longitude,
          place: result.place,
        }));
      }
    },
    [queryClient],
  );

  // An airport knows its own zone, so a flight lands in the right one without anyone looking it up.
  const handleDepartureAirport = (airport: AirportOption) => {
    void fillLocationFromAirport(airport);
    if (isRelative && airport.timezone) {
      setStartZone(airport.timezone);
    }
  };
  const handleArrivalAirport = (airport: AirportOption) => {
    if (isRelative && airport.timezone) {
      setDraft((current) => {
        const suggested = fromDayMinutes(
          toDayMinutes(current.dayIndex ?? 0, current.time || '09:00') + 60,
        );
        return {
          ...current,
          hasEndTime: true,
          endDayIndex: current.hasEndTime ? current.endDayIndex : suggested.day,
          endTime:
            current.hasEndTime && current.endTime
              ? current.endTime
              : suggested.time,
          endTimezone:
            airport.timezone === (current.timezone ?? trip.timezone)
              ? null
              : airport.timezone,
        };
      });
    }
  };

  const timeFields = buildEventTimeFields(trip, {
    dayIndex: draft.dayIndex,
    endDayIndex: draft.endDayIndex,
    startTime: draft.time || null,
    partOfDay: draft.time ? null : (event?.partOfDay ?? null),
    endTime: draft.hasEndTime ? draft.endTime : null,
    timezone: draft.timezone,
    endTimezone: draft.endTimezone,
  });

  const getTimeError = () => {
    if (draft.dayIndex === null && !isRelative) {
      return 'Pick a day and a start time.';
    }
    if (!draft.time) {
      return isRelative && draft.dayIndex !== null && !draft.hasEndTime
        ? null
        : 'Pick a day and a start time.';
    }
    if (canArriveEarly && draft.hasArriveBy) {
      if (!draft.arriveByTime) {
        return 'Pick an arrival time, or remove it.';
      }
      if (draft.arriveByTime >= draft.time) {
        return 'The arrival needs to be before the start time.';
      }
    }
    if (!draft.hasEndTime) {
      return null;
    }
    if (!draft.endTime) {
      return 'Pick an end time, or remove it.';
    }
    const resolved = timeFields ? getEventTime(trip, timeFields) : null;
    if (resolved?.startMs != null && resolved.endMs != null) {
      return resolved.endMs > resolved.startMs
        ? null
        : 'The end needs to come after the start.';
    }
    const isSameDay = (draft.endDayIndex ?? draft.dayIndex) === draft.dayIndex;
    return isSameDay && draft.endTime <= draft.time
      ? 'The end needs to come after the start.'
      : null;
  };
  const timeError = getTimeError();

  const canLinkBookings =
    TODO_TRACKED_EVENT_TYPES.includes(draft.eventType) &&
    bookingChoices.length > 0;

  const getSavedAttire = () => {
    if (!ATTIRE_EVENT_TYPES.includes(draft.eventType)) return null;
    if (!isEasierPlanning) return event?.attire ?? null;
    return draft.hasAttire
      ? draft.attire.trim().slice(0, ATTIRE_MAX_LENGTH) || null
      : null;
  };
  const getBookingPicks = () => {
    if (!canLinkBookings) {
      const wasTracked =
        event !== undefined &&
        TODO_TRACKED_EVENT_TYPES.includes(event.eventType);
      return wasTracked && initialBookingIds.length > 0
        ? { picked: [], initial: initialBookingIds }
        : undefined;
    }
    return bookingItemIds !== null || initialBookingIds.length > 0
      ? { picked: bookingItemIds ?? [], initial: initialBookingIds }
      : undefined;
  };

  const handleSubmit = async (addLeg = false) => {
    if (!timeFields || timeError) {
      setError(timeError ?? 'Choose a valid day and start time.');
      return;
    }

    const transitType = draft.quickField as TransitType;
    const getTransitDetails = () => {
      const built = buildTransitDetails(transitType, draft.transit);
      const mirrorKey = TRANSIT_LOCATION_MIRROR_KEYS[transitType];
      return {
        ...built,
        ...(mirrorKey
          ? { [mirrorKey]: draft.locationName.trim() || null }
          : {}),
        ...(draft.hasEndTime ? { estimatedTravelTimeMs: null } : {}),
      } as TransitDetails;
    };
    const transitDetails = isTravel ? getTransitDetails() : null;
    const getEventDetails = (): EventDetails => {
      if (draft.eventType === 'TRAVEL') {
        return { transitType, transitDetails };
      }
      if (draft.eventType === 'DINING') {
        const cuisines = draft.cuisines
          .split(',')
          .map((cuisine) => cuisine.trim())
          .filter(Boolean);
        return { mealType: draft.quickField as MealType, cuisines };
      }
      if (draft.eventType === 'ACTIVITY') {
        return { settings: draft.hasSettings ? draft.settings : [] };
      }
      return {};
    };
    const eventDetails = getEventDetails();
    const title =
      draft.hasTitle && draft.title.trim()
        ? draft.title
        : getDerivedTitle(draft);
    const linkKinds = EVENT_LINK_KINDS_BY_TYPE[draft.eventType];
    const getSavedLinks = () => {
      if (isEasierPlanning) return draft.links;
      const kind =
        draft.linkKind && linkKinds.includes(draft.linkKind)
          ? draft.linkKind
          : (linkKinds[0] ?? null);
      const links = setFirstEventLink(draft.links, {
        url: draft.linkUrl,
        preview: draft.linkPreview,
        kind,
      });
      const first = links[0];
      return first &&
        first.url !== draft.links[0]?.url &&
        first.url === draft.placeWebsite
        ? [{ ...first, isFromGoogleMaps: true }, ...links.slice(1)]
        : links;
    };
    const getGroupLabel = () => {
      if (draft.isGrouped && draft.groupLabel.trim()) {
        return draft.groupLabel.trim();
      }
      if (!addLeg) {
        return null;
      }

      const arrival = draft.transit.values.arrivalAirportCode;
      const base = arrival ? `Flights to ${arrival}` : 'Flight legs';
      const pick = (attempt: number): string => {
        const candidate = attempt === 1 ? base : `${base} (${attempt})`;
        return sameTypeGroupLabels.some(
          (label) => normalizeLabel(label) === normalizeLabel(candidate),
        )
          ? pick(attempt + 1)
          : candidate;
      };
      return pick(1);
    };
    const groupLabel = getGroupLabel();
    const getArrivalPlace = async () => {
      const code = draft.transit.values.arrivalAirportCode;
      if (!addLeg || !code) {
        return null;
      }

      const airports = await queryClient
        .fetchQuery(airportsQueryOptions())
        .catch(() => []);
      const airport = airports.find((candidate) => candidate.iataCode === code);
      return airport
        ? findTopPlace(
            queryClient,
            `${airport.name} ${airport.iataCode}`,
            { latitude: airport.latitude, longitude: airport.longitude },
            ['airport'],
          ).catch(() => null)
        : null;
    };
    const arrivalPlace = await getArrivalPlace();

    const assignedMemberIds =
      draft.attendeeTargetType === 'SPECIFIC_MEMBERS'
        ? draft.assignedMemberIds
        : draft.attendeeTargetType === 'EVERYONE_CURRENT'
          ? memberOptions.map((member) => member.value)
          : [];

    try {
      await onSubmit(
        {
          eventType: draft.eventType,
          customTypeLabel:
            draft.eventType === 'OTHER'
              ? draft.customTypeLabel.trim() || null
              : null,
          ...timeFields,
          title,
          locationName: draft.locationName,
          address: draft.address,
          latitude: draft.latitude,
          longitude: draft.longitude,
          eventDetails,
          notes: event?.notes ?? prefill?.notes ?? null,
          attendeeTargetType: draft.attendeeTargetType,
          assignedMemberIds,
          arriveByTime:
            canArriveEarly && draft.hasArriveBy
              ? draft.arriveByTime || null
              : null,
          arriveByNote:
            canArriveEarly && draft.hasArriveBy && draft.arriveByTime
              ? draft.arriveByNote.trim() || null
              : null,
          venueOpenTime: draft.hasVenueHours ? shownOpenTime || null : null,
          venueCloseTime: draft.hasVenueHours ? shownCloseTime || null : null,
          hoursSource:
            draft.hasVenueHours && (shownOpenTime || shownCloseTime)
              ? draft.hoursSource
              : null,
          hoursWeekday:
            draft.hasVenueHours &&
            (shownOpenTime || shownCloseTime) &&
            draft.hoursSource === 'GOOGLE_MAPS'
              ? placeDay && weekday
                ? weekday.day
                : draft.hoursWeekday
              : null,
          changeHistory: event?.changeHistory ?? [],
          place: draft.place,
          links: isLinkable ? getSavedLinks() : [],
          linkUrl: null,
          linkPreview: null,
          linkKind: null,
          groupLabel,
          stackLabel: event?.stackLabel ?? legFrom?.previous.stackLabel ?? null,
          outingId: event?.outingId ?? null,
          outingOrder: event?.outingOrder ?? null,
          reminderMinutesBefore: draft.reminderMinutesBefore,
          reminderEnabled: draft.reminderEnabled,
          reminderId: event?.reminderId ?? null,
          isArchived: event?.isArchived ?? false,
          archivedBy: event?.archivedBy ?? null,
          archivedAt: event?.archivedAt ?? null,
          seenBy: event?.seenBy ?? {},
          isPlaceholder: event?.isPlaceholder ?? null,
          placeholderArea: event?.placeholderArea ?? null,
          markEmoji: event?.markEmoji ?? null,
          showPhotoOnRoute: event?.showPhotoOnRoute ?? null,
          travelFromPrevious: event?.travelFromPrevious ?? null,
          viaStayMinutes: event?.viaStayMinutes ?? null,
          attire: getSavedAttire(),
          historyBatchId: null,
          historyBatchKind: null,
          historyRelatedId: null,
        },
        { addLeg, arrivalPlace, bookings: getBookingPicks() },
      );
      setError(null);
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to save this event.'));
    }
  };

  /** What hangs off this event that the person is allowed to delete with it; read at the tap so it is never stale. */
  const getLinkedToDelete = (): {
    todos: LinkedItem[];
    expenses: LinkedItem[];
    blockedExpenseCount: number;
    bookings: { info: TravelInfo; noun: string }[];
  } => {
    if (!event) {
      return { todos: [], expenses: [], blockedExpenseCount: 0, bookings: [] };
    }
    const { checklist, expenses } = store.getState().waypoint;
    const link = { kind: 'EVENT' as const, id: event.id };
    const canDeleteTodos = canEditExistingItem(trip, currentUserId);
    const canDeleteExpenses = hasTripRole(trip, currentUserId, [
      'ADMIN',
      'EDITOR',
    ]);
    const linkedExpenses = expenses.items.filter(
      (expense) =>
        expense.tripId === trip.id &&
        expense.linkedTo?.kind === link.kind &&
        expense.linkedTo.id === link.id,
    );
    const removableExpenses = canDeleteExpenses
      ? linkedExpenses.filter(
          (expense) =>
            Object.keys(expense.earlyPayments ?? {}).length === 0 &&
            canChangeExpense(trip, currentUserId, expense),
        )
      : [];
    const bookedInfos = selectTravelInfos(store.getState()).filter(
      (info) =>
        info.tripId === trip.id &&
        info.direction === 'BETWEEN' &&
        (info.betweenStops?.fromEventId === event.id ||
          info.betweenStops?.toEventId === event.id) &&
        canWriteTravel(trip, currentUserId, info.travellerIds, info.direction),
    );
    return {
      bookings: bookedInfos.map((info) => ({
        info,
        noun: getBookedMode(info) === 'BOAT' ? 'boat' : 'flight',
      })),
      todos: canDeleteTodos
        ? checklist.items
            .filter(
              (item) =>
                checklist.tripId === trip.id &&
                isLinkedTo(item, link, bookingEventIds),
            )
            .map(({ id, title }) => ({ id, title }))
        : [],
      expenses: removableExpenses.map(({ id, title, status }) => ({
        id,
        title: status === 'PAID' ? `${title} (paid)` : title,
      })),
      blockedExpenseCount: canDeleteExpenses
        ? linkedExpenses.length - removableExpenses.length
        : 0,
    };
  };

  const handleDelete = async () => {
    if (!onDelete) {
      return;
    }

    const { todos, expenses, blockedExpenseCount, bookings } =
      getLinkedToDelete();
    deleteChoiceRef.current = { todos: false, expenses: false, booking: false };
    const confirmed = await confirm({
      title: 'Delete timeline event',
      message:
        todos.length + expenses.length + blockedExpenseCount + bookings.length >
        0 ? (
          <DeleteEventChoices
            eventTitle={event?.title ?? ''}
            todos={todos}
            expenses={expenses}
            bookings={bookings.map(({ info, noun }) => ({
              id: info.id,
              title: formatBookedName(info),
              noun,
              dayLabel: getDayDateLabel(
                trip.startDate,
                info.legs[0]?.departDayIndex ?? 0,
              ),
            }))}
            blockedExpenseCount={blockedExpenseCount}
            onChange={(choice) => (deleteChoiceRef.current = choice)}
          />
        ) : (
          `Delete "${event?.title}"?`
        ),
      confirmText: 'Delete',
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    const {
      todos: deleteTodos,
      expenses: deleteExpenses,
      booking: deleteBooking,
    } = deleteChoiceRef.current;
    await onDelete({
      checklistItemIds: deleteTodos ? todos.map((item) => item.id) : [],
      expenseIds: deleteExpenses ? expenses.map((item) => item.id) : [],
      bookings: deleteBooking ? bookings.map(({ info }) => info) : [],
    });
  };

  const getReminderText = () => {
    if (
      !draft.reminderEnabled ||
      !timeFields ||
      timeFields.dayIndex === null ||
      !draft.time
    ) {
      return null;
    }
    if (isRelative) {
      const { time } = fromDayMinutes(
        toDayMinutes(
          timeFields.dayIndex,
          canArriveEarly && draft.hasArriveBy && draft.arriveByTime
            ? draft.arriveByTime
            : draft.time,
        ) - draft.reminderMinutesBefore,
      );
      return formatClockTime(time);
    }

    const startMs = getEventTime(trip, timeFields).startMs;
    return startMs === null
      ? null
      : formatTime(startMs - draft.reminderMinutesBefore * 60_000);
  };
  const reminderText = getReminderText();
  // A held time with no place sends no reminder until the place is picked.
  const isStillPencilled =
    event?.isPlaceholder === true &&
    draft.place === null &&
    !draft.locationName.trim() &&
    !draft.address.trim() &&
    draft.latitude === null;

  const isLinkable = LINK_ATTACHABLE_EVENT_TYPES.includes(draft.eventType);
  const isPlaceEvent = HOURS_EVENT_TYPES.includes(draft.eventType);
  const attendeesLabel = isTravel ? "Who's traveling" : "Who's coming";
  const transitType = draft.quickField as TransitType;
  const isLocationVisible = isTravel
    ? transitType === 'FLIGHT'
      ? Boolean(draft.transit.values.departureAirportCode) && !draft.place
      : true
    : isPlaceEvent || (draft.eventType === 'FREE_TIME' && draft.hasLocation);
  const isAddressShown = draft.hasAddress;
  const detailChips = [
    {
      key: 'title',
      label: 'Title',
      icon: <Type className='h-4 w-4' />,
      isShown: draft.hasTitle,
    },
    {
      key: 'link',
      label: 'Link',
      icon: <Link2 className='h-4 w-4' />,
      isShown: !isLinkable || draft.hasLink,
    },
    {
      key: 'cuisines',
      label: 'Cuisine',
      icon: <Utensils className='h-4 w-4' />,
      isShown: draft.eventType !== 'DINING' || draft.hasCuisines,
    },
    {
      key: 'attire',
      label: 'What to wear',
      icon: <Shirt className='h-4 w-4' />,
      isShown:
        !isEasierPlanning ||
        !ATTIRE_EVENT_TYPES.includes(draft.eventType) ||
        draft.hasAttire,
    },
    {
      key: 'settings',
      label: isPhone ? 'Setting' : 'Indoor / outdoor',
      icon: <Sun className='h-4 w-4' />,
      isShown: draft.eventType !== 'ACTIVITY' || draft.hasSettings,
    },
    {
      key: 'location',
      label: 'Location',
      icon: <MapPin className='h-4 w-4' />,
      isShown: draft.eventType !== 'FREE_TIME' || draft.hasLocation,
    },
    {
      key: 'address',
      label: 'Address',
      icon: <MapPin className='h-4 w-4' />,
      isShown: !isLocationVisible || isAddressShown,
    },
    {
      key: 'venueHours',
      label: 'Business hours',
      icon: <Clock className='h-4 w-4' />,
      isShown: !isPlaceEvent || draft.hasVenueHours,
    },
    // Groups and linked to-dos shape the shared plan, which stays with its stewards.
    {
      key: 'group',
      label: 'Group',
      icon: <Route className='h-4 w-4' />,
      isShown: hidesGroup || isJustMine || draft.isGrouped,
    },
    {
      key: 'bookings',
      label: 'To-dos',
      icon: <ListChecks className='h-4 w-4' />,
      isShown: isJustMine || !canLinkBookings || bookingItemIds !== null,
    },
    {
      key: 'reminder',
      label: 'Reminder',
      icon: <Bell className='h-4 w-4' />,
      isShown:
        draft.dayIndex === null ||
        isStillPencilled ||
        (draft.hasReminderOverride && draft.reminderEnabled),
    },
  ].filter((chip) => !chip.isShown);

  const revealDetail = (key: string) =>
    key === 'bookings'
      ? setBookingItemIds(initialBookingIds)
      : updateDraft(
          {
            title: { hasTitle: true },
            link: { hasLink: true },
            cuisines: { hasCuisines: true },
            attire: { hasAttire: true },
            settings: { hasSettings: true },
            location: { hasLocation: true },
            address: { hasAddress: true },
            group: { isGrouped: true },
            reminder: { hasReminderOverride: true, reminderEnabled: true },
            venueHours: { hasVenueHours: true },
          }[key] ?? {},
        );

  const locationField = (label: string) => (
    <div className='space-y-4'>
      <PlaceAutocompleteInput
        label={label}
        quickSearch={{
          label: 'Search by title',
          value: draft.hasTitle ? draft.title : '',
        }}
        placeholder={
          isTravel
            ? (TRANSIT_PLACE_PLACEHOLDERS[draft.quickField as TransitType] ??
              'Pike Place Market')
            : 'Ichiran Shibuya'
        }
        value={draft.locationName}
        onChange={(locationName) => {
          placeLookupRef.current = null;
          updateDraft({
            locationName,
            ...UNLINKED_PLACE,
            ...getPlaceFill(trip, draft, NO_PLACE_DETAILS, isEasierPlanning),
          });
        }}
        bias={placeBias}
        onSelect={(result: PlaceSelectionResult) => {
          updateDraft({
            locationName: result.name,
            address: result.address,
            hasAddress: Boolean(result.address) || draft.hasAddress,
            latitude: result.latitude,
            longitude: result.longitude,
            place: result.place,
            ...getPlaceFill(trip, draft, NO_PLACE_DETAILS, isEasierPlanning),
          });
          const placeId = result.place?.placeId ?? null;
          placeLookupRef.current = placeId;
          if (!isEasierPlanning || !placeId) return;
          void askPlaceDetails(trip.id, placeId).then((answer) => {
            if (answer === null || placeLookupRef.current !== placeId) return;
            setDraft((current) => ({
              ...current,
              ...getPlaceFill(trip, current, answer, isEasierPlanning),
            }));
          });
        }}
        className='mb-0' // overwrite space-y-4
      />
      {isTravel && TRANSIT_LOCATION_LABELS[transitType] !== null && (
        <ItineraryPlacePicks
          current={{ name: draft.locationName, address: draft.address }}
          excludeEventId={event?.id}
          onPick={(pick) =>
            updateDraft({
              locationName: pick.name,
              address: pick.address,
              hasAddress: true,
              latitude: pick.latitude,
              longitude: pick.longitude,
              place: pick.place,
            })
          }
        />
      )}
      {isAddressShown && (
        <RemovableField
          label='Address'
          removeLabel='Remove address'
          onRemove={() => updateDraft({ hasAddress: false, address: '' })}
        >
          <Input
            placeholder='Street address'
            value={draft.address}
            onChange={(event) =>
              updateDraft({ address: event.target.value, ...UNLINKED_PLACE })
            }
          />
        </RemovableField>
      )}
    </div>
  );
  const travelLocationLabel = TRANSIT_LOCATION_LABELS[transitType];
  const attendeeChoice: EventAttendeeTargetType | 'ME' =
    draft.attendeeTargetType === 'SPECIFIC_MEMBERS' &&
    !draft.isPickingPeople &&
    draft.assignedMemberIds.length === 1 &&
    draft.assignedMemberIds[0] === currentUserId
      ? 'ME'
      : draft.attendeeTargetType;

  const chooseAttendees = (choice: EventAttendeeTargetType | 'ME') =>
    updateDraft({
      isAttendeeAuto: false,
      isPickingPeople: choice === 'SPECIFIC_MEMBERS',
      attendeeTargetType: choice === 'ME' ? 'SPECIFIC_MEMBERS' : choice,
      assignedMemberIds:
        choice === 'ME'
          ? [currentUserId]
          : choice === 'SPECIFIC_MEMBERS'
            ? draft.assignedMemberIds
            : [],
    });

  // Turning an end on starts it an hour after the start (a quick default, never left blank).
  const startEndTime = () => {
    const suggested = fromDayMinutes(
      toDayMinutes(draft.dayIndex ?? 0, draft.time || '09:00') + 60,
    );
    updateDraft({
      hasEndTime: true,
      endDayIndex: suggested.day,
      endTime: draft.endTime || suggested.time,
    });
  };

  const endFields = (
    <div className='space-y-2'>
      <div className='grid gap-3 sm:grid-cols-2'>
        <AppSelect
          options={getDayChoices(trip, draft.endDayIndex, false)}
          value={String(draft.endDayIndex ?? draft.dayIndex)}
          onChange={(value) => updateDraft({ endDayIndex: Number(value) })}
        />
        <Input
          type='time'
          aria-label='End time'
          value={draft.endTime}
          onChange={(changeEvent) =>
            updateDraft({ endTime: changeEvent.target.value })
          }
        />
      </div>
      {isRelative && endZone && (
        <ZoneField
          label={arrival ? arrival.zoneLabel : 'Ends in'}
          zone={endZone}
          at={endDayAt}
          isTripDefault={false}
          onChange={setEndZone}
        />
      )}
      {isRelative && draft.endTimezone !== null && (
        <p className='text-muted-foreground text-xs'>
          {formatTimezoneAbbreviation(startZone ?? endZone ?? '', startDayAt)}{' '}
          to {formatTimezoneAbbreviation(endZone ?? '', endDayAt)}: the clock
          times are each in their own zone.
        </p>
      )}
    </div>
  );

  const addAnotherFlightButton = isTravel && transitType === 'FLIGHT' && (
    <Button
      type='button'
      variant='tertiary'
      className='max-sm:w-full'
      disabled={isSubmitting || timeError !== null}
      onClick={() => void handleSubmit(true)}
    >
      Add another flight
    </Button>
  );

  return (
    <FormScreen isOpen={isOpen} onClose={requestClose} title='Timeline event'>
      <div className='space-y-5'>
        {legFrom && (
          <p className='text-muted-foreground text-xs'>
            Next leg of {legFrom.previous.groupLabel ?? 'this flight'}: the
            airline, booking and travelers carry over.
          </p>
        )}
        <div className='space-y-3'>
          {!(isJustMine && event) && (
            <PillRow label='Event type'>
              {getTypeChoices(
                isEasierPlanning,
                isJustMine,
                draft.eventType,
              ).map((type) => (
                <Pill
                  key={type}
                  {...getPillMark(toMark('eventType', type), hasEmoji)}
                  isSelected={draft.eventType === type}
                  onClick={() => selectEventType(type)}
                >
                  {EVENT_TYPE_LABELS[type]}
                </Pill>
              ))}
            </PillRow>
          )}
          {isTravel && (
            <PillRow label='Transit type'>
              {TRANSIT_TYPES.map((type) => (
                <Pill
                  key={type}
                  {...getPillMark(toMark('transit', type), hasEmoji)}
                  isSelected={draft.quickField === type}
                  onClick={() => updateDraft({ quickField: type })}
                >
                  {TRANSIT_TYPE_LABELS[type]}
                </Pill>
              ))}
            </PillRow>
          )}
          {draft.eventType === 'OTHER' && (
            <div className='space-y-1.5'>
              <Label>What kind of plan?</Label>
              <Input
                placeholder='Spa day'
                maxLength={40}
                value={draft.customTypeLabel}
                onChange={(changeEvent) =>
                  updateDraft({ customTypeLabel: changeEvent.target.value })
                }
              />
            </div>
          )}
          {draft.eventType === 'DINING' && (
            <PillRow label='Meal'>
              {MEAL_TYPES.map((meal) => (
                <Pill
                  key={meal}
                  {...getPillMark(toMark('meal', meal), hasEmoji)}
                  isSelected={draft.quickField === meal}
                  onClick={() => selectMeal(meal)}
                >
                  {MEAL_TYPE_LABELS[meal]}
                </Pill>
              ))}
            </PillRow>
          )}
        </div>
        {isTravel &&
          draft.quickField === 'FLIGHT' &&
          !event &&
          !legFrom &&
          isRelative && (
            <UploadAutofill
              kind='flight'
              trip={trip}
              noun='flight confirmation'
              convert={(extracted, { airports, airlines }) => {
                const result = flightToPrefill(
                  trip,
                  currentUserId,
                  extracted,
                  airports,
                  airlines,
                );
                if (!result) {
                  return null;
                }
                const note =
                  result.extraFlights > 0
                    ? `Found ${result.extraFlights} more ${result.extraFlights === 1 ? 'flight' : 'flights'} on it. This fills the first; add the rest after you save.`
                    : undefined;
                return { ...result, note };
              }}
              onFilled={({ value }) =>
                setDraft((current) => ({
                  ...getPrefilledDraft(trip, value),
                  title: current.title,
                  hasTitle: current.hasTitle,
                  linkUrl: current.linkUrl,
                  linkPreview: current.linkPreview,
                  linkKind: current.linkKind,
                  links: current.links,
                  hasLink: current.hasLink,
                  groupLabel: current.groupLabel,
                  isGrouped: current.isGrouped,
                }))
              }
            />
          )}

        <SectionDivider label='When' />
        <div className='space-y-2'>
          <Label>{isTravel ? 'Departs' : 'Starts'}</Label>
          <div className='grid gap-3 sm:grid-cols-2'>
            <AppSelect
              options={getDayChoices(trip, draft.dayIndex, isRelative)}
              value={
                draft.dayIndex === null ? NO_DAY_VALUE : String(draft.dayIndex)
              }
              onChange={(value) =>
                updateStart(
                  value === NO_DAY_VALUE ? null : Number(value),
                  draft.time,
                )
              }
            />
            <Input
              type='time'
              aria-label='Start time'
              value={draft.time}
              onChange={(changeEvent) =>
                updateStart(draft.dayIndex, changeEvent.target.value, {
                  isTimeTouched: true,
                })
              }
            />
          </div>
          {leavingOuting ? (
            <p className='text-muted-foreground text-xs'>
              Moving it to another day takes it out of {leavingOuting.title}.
            </p>
          ) : null}
          {fitStop && draft.dayIndex !== null ? (
            <WhereItFits
              trip={trip}
              events={events}
              ownId={event?.id ?? null}
              stop={fitStop}
              zone={startZone}
              dayIndex={draft.dayIndex}
              extraLines={closedLine ? [closedLine] : []}
              was={
                wasStop && initialDraft.dayIndex !== null
                  ? {
                      startMs: wasStop.startMs,
                      startLabel: wasStop.startLabel,
                      dayIndex: initialDraft.dayIndex,
                      zone: initialDraft.timezone ?? trip.timezone,
                    }
                  : null
              }
              now={now}
            />
          ) : (
            dayNeighbors && (
              <div className='text-muted-foreground space-y-0.5 text-xs'>
                {dayNeighbors.isEmpty ? (
                  <p>Nothing else is planned this day.</p>
                ) : (
                  <>
                    <p className='truncate'>
                      Before:{' '}
                      {describeNeighbor(
                        trip,
                        draft.dayIndex ?? 0,
                        dayNeighbors.before,
                      ) ?? 'nothing earlier'}
                    </p>
                    <p className='truncate'>
                      After:{' '}
                      {describeNeighbor(
                        trip,
                        draft.dayIndex ?? 0,
                        dayNeighbors.after,
                      ) ?? 'nothing later'}
                    </p>
                  </>
                )}
              </div>
            )
          )}
          {isRelative && startZone && (
            <ZoneField
              label={draft.hasEndTime ? 'Leaves in' : 'In'}
              zone={startZone}
              at={startDayAt}
              isTripDefault={draft.timezone === null}
              onChange={setStartZone}
            />
          )}
        </div>
        {draft.dayIndex === null ? null : arrival ? (
          <div className='space-y-3'>
            <div className='space-y-2'>
              <Label>
                <WaypointMark
                  mark={toMark('arrival', draft.quickField as TransitType)}
                >
                  {arrival.question}
                </WaypointMark>
              </Label>
              <PillGroup
                label='Arrival time'
                options={[
                  { value: 'yes', label: 'Yes, I know' },
                  { value: 'no', label: 'Not yet' },
                ]}
                value={draft.hasEndTime ? 'yes' : 'no'}
                onChange={(value) =>
                  value === 'yes'
                    ? startEndTime()
                    : updateDraft({
                        hasEndTime: false,
                        endDayIndex: draft.dayIndex,
                        endTime: '',
                        endTimezone: null,
                      })
                }
              />
            </div>
            {draft.hasEndTime && endFields}
          </div>
        ) : draft.hasEndTime ? (
          <RemovableField
            label='Ends'
            removeLabel='Remove end time'
            onRemove={() =>
              updateDraft({
                hasEndTime: false,
                endDayIndex: draft.dayIndex,
                endTime: '',
                endTimezone: null,
              })
            }
          >
            {endFields}
          </RemovableField>
        ) : null}

        {canArriveEarly && draft.hasArriveBy ? (
          <RemovableField
            label='Arrive by'
            removeLabel='Remove arrival time'
            onRemove={() =>
              updateDraft({
                hasArriveBy: false,
                arriveByTime: '',
                arriveByNote: '',
              })
            }
          >
            <div className='space-y-3'>
              <Input
                type='time'
                aria-label='Arrival time'
                value={draft.arriveByTime}
                onChange={(changeEvent) =>
                  updateDraft({ arriveByTime: changeEvent.target.value })
                }
              />
              <p
                className={join(
                  'text-xs',
                  draft.arriveByTime &&
                    draft.time &&
                    draft.arriveByTime >= draft.time
                    ? 'text-destructive'
                    : 'text-muted-foreground',
                )}
              >
                {draft.arriveByTime &&
                draft.time &&
                draft.arriveByTime >= draft.time
                  ? `The arrival needs to be before the start time, ${formatClockTime(draft.time)}.`
                  : `Starts at ${draft.time ? formatClockTime(draft.time) : 'the start time'}. Arrive before that.`}
              </p>
              <Input
                aria-label='Why arrive early'
                placeholder='Why? Parking fills up early'
                maxLength={500}
                value={draft.arriveByNote}
                onChange={(changeEvent) =>
                  updateDraft({ arriveByNote: changeEvent.target.value })
                }
              />
            </div>
          </RemovableField>
        ) : null}

        <AddFieldChips
          heading='Add a time'
          chips={[
            ...(draft.dayIndex === null || arrival || draft.hasEndTime
              ? []
              : [
                  {
                    key: 'end',
                    label: 'End time',
                    icon: <Clock className='h-4 w-4' />,
                  },
                ]),
            ...(canArriveEarly && !draft.hasArriveBy
              ? [
                  {
                    key: 'arrive',
                    label: 'Arrival time',
                    icon: <DoorOpen className='h-4 w-4' />,
                  },
                ]
              : []),
          ]}
          onAdd={(key) =>
            key === 'end'
              ? startEndTime()
              : updateDraft({
                  hasArriveBy: true,
                  arriveByTime:
                    draft.arriveByTime || getSuggestedArriveBy(draft.time),
                })
          }
        />

        {isTravel && (
          <TransitDetailsFields
            transitType={transitType}
            value={draft.transit}
            onChange={(transit) => updateDraft({ transit })}
            onDepartureAirportPicked={handleDepartureAirport}
            onArrivalAirportPicked={handleArrivalAirport}
            hasEndTime={draft.hasEndTime}
            routeLocation={
              transitType === 'FLIGHT'
                ? isLocationVisible
                  ? locationField('Departure location')
                  : undefined
                : locationField(travelLocationLabel ?? 'Where to navigate')
            }
          />
        )}
        {isPlaceEvent && (
          <>
            <SectionDivider label='Where' />
            {locationField('Location')}
          </>
        )}
        {draft.eventType === 'FREE_TIME' && draft.hasLocation && (
          <>
            <SectionDivider label='Where' />
            <RemovableField
              label='Location'
              removeLabel='Remove location'
              onRemove={() =>
                updateDraft({
                  hasLocation: false,
                  hasAddress: false,
                  locationName: '',
                  address: '',
                  ...UNLINKED_PLACE,
                })
              }
            >
              {locationField('')}
            </RemovableField>
          </>
        )}

        <div className='space-y-2'>
          <SectionDivider label={attendeesLabel} />
          {isJustMine ? (
            <p className='text-muted-foreground text-sm'>
              {event
                ? 'People join or leave it themselves with “I’m in.”'
                : 'Just you. Anyone on the trip can join with “I’m in.”'}
            </p>
          ) : (
            <PillRow label={attendeesLabel}>
              {ATTENDEE_CHOICES.map((choice) => (
                <Pill
                  key={choice.type}
                  {...getPillMark(choice.mark, hasEmoji)}
                  isSelected={attendeeChoice === choice.type}
                  onClick={() => chooseAttendees(choice.type)}
                >
                  {choice.label}
                </Pill>
              ))}
            </PillRow>
          )}
          {!isJustMine &&
            draft.attendeeTargetType === 'SPECIFIC_MEMBERS' &&
            attendeeChoice !== 'ME' && (
              <MultiPillGroup
                label='People'
                options={memberOptions.map((member) => ({
                  value: member.value,
                  label: member.label,
                }))}
                values={draft.assignedMemberIds}
                onChange={(assignedMemberIds) =>
                  updateDraft({ assignedMemberIds })
                }
              />
            )}
          {!isJustMine && (
            <p className='text-muted-foreground text-xs'>
              Your Overview shows only the events you&apos;re part of.
            </p>
          )}
        </div>
        <SectionDivider label='More details' />
        {draft.hasTitle && (
          <RemovableField
            label='Title'
            removeLabel='Remove title'
            onRemove={() => updateDraft({ hasTitle: false, title: '' })}
          >
            <Input
              value={draft.title}
              placeholder={getDerivedTitle(draft)}
              onChange={(changeEvent) =>
                updateDraft({ title: changeEvent.target.value })
              }
            />
          </RemovableField>
        )}
        {isLinkable && draft.hasLink && isEasierPlanning && (
          <RemovableField
            label='Links'
            removeLabel='Remove links'
            onRemove={() => {
              const names = draft.links.map((link) => link.label);
              if (names.length < 2) {
                updateDraft({ hasLink: false, links: [] });
                return;
              }
              void confirm({
                title: `Remove all ${names.length} links?`,
                message:
                  names.length > 3
                    ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
                    : names.join(', '),
                confirmText: 'Remove links',
                destructive: true,
              }).then((isConfirmed) => {
                if (isConfirmed) updateDraft({ hasLink: false, links: [] });
              });
            }}
          >
            <EventLinksField
              links={draft.links}
              onChange={(links) => updateDraft({ links })}
            />
          </RemovableField>
        )}
        {isLinkable && draft.hasLink && !isEasierPlanning && (
          <RemovableField
            label='Link'
            removeLabel='Remove link'
            onRemove={() =>
              updateDraft({
                hasLink: false,
                linkUrl: '',
                linkPreview: null,
                linkKind: null,
              })
            }
          >
            <LinkAttachField
              key={draft.linkFillCount}
              url={draft.linkUrl}
              preview={draft.linkPreview}
              label=''
              startRevealed
              placeholder='https://…'
              onChange={(linkUrl, linkPreview) =>
                updateDraft({ linkUrl, linkPreview })
              }
              currentTitle={draft.hasTitle ? draft.title : ''}
              onUseTitle={(title) => updateDraft({ title, hasTitle: true })}
            />
            {draft.placeWebsite !== null &&
              draft.linkUrl === draft.placeWebsite && (
                <p className='text-muted-foreground text-xs'>
                  From Google Maps
                </p>
              )}
            {draft.linkUrl.trim() && (
              <PillRow label='Link type'>
                {EVENT_LINK_KINDS_BY_TYPE[draft.eventType].map((kind) => (
                  <Pill
                    key={kind}
                    isSelected={
                      (draft.linkKind ??
                        EVENT_LINK_KINDS_BY_TYPE[draft.eventType][0]) === kind
                    }
                    onClick={() => updateDraft({ linkKind: kind })}
                  >
                    {EVENT_LINK_KIND_LABELS[kind]}
                  </Pill>
                ))}
              </PillRow>
            )}
          </RemovableField>
        )}
        {draft.eventType === 'DINING' && draft.hasCuisines && (
          <RemovableField
            label='Cuisine'
            removeLabel='Remove cuisine'
            onRemove={() => updateDraft({ hasCuisines: false, cuisines: '' })}
          >
            <Input
              placeholder='Ramen, Japanese'
              value={draft.cuisines}
              onChange={(changeEvent) =>
                updateDraft({ cuisines: changeEvent.target.value })
              }
            />
          </RemovableField>
        )}
        {isEasierPlanning &&
          ATTIRE_EVENT_TYPES.includes(draft.eventType) &&
          draft.hasAttire && (
            <RemovableField
              label='What to wear'
              removeLabel='Remove what to wear'
              onRemove={() => updateDraft({ hasAttire: false, attire: '' })}
            >
              <Input
                placeholder='Smart casual'
                maxLength={ATTIRE_MAX_LENGTH}
                value={draft.attire}
                onChange={(changeEvent) =>
                  updateDraft({ attire: changeEvent.target.value })
                }
              />
              <SuggestionChips
                label='Ideas'
                suggestions={ATTIRE_SUGGESTIONS.filter(
                  (suggestion) =>
                    suggestion.toLowerCase() !==
                    draft.attire.trim().toLowerCase(),
                )}
                onPick={(attire) => updateDraft({ attire })}
              />
            </RemovableField>
          )}
        {draft.isGrouped && !hidesGroup && (
          <RemovableField
            label='Group'
            removeLabel='Remove from group'
            onRemove={() => updateDraft({ isGrouped: false, groupLabel: '' })}
          >
            <PickOrCreate
              label='Group'
              options={sameTypeGroupLabels.map((groupLabel) => ({
                value: groupLabel,
                label: groupLabel,
              }))}
              choice={
                sameTypeGroupLabels.find(
                  (groupLabel) =>
                    normalizeLabel(groupLabel) ===
                    normalizeLabel(draft.groupLabel),
                ) ?? (draft.groupLabel === '' ? '' : NEW_CHOICE)
              }
              newText={draft.groupLabel}
              newPillLabel='New group'
              newPlaceholder={isTravel ? 'Flights to Lisbon' : 'Group name'}
              onChange={(choice, newText) =>
                updateDraft({
                  groupLabel: choice === NEW_CHOICE ? newText : choice,
                })
              }
            />
          </RemovableField>
        )}
        {draft.dayIndex !== null &&
          !isStillPencilled &&
          draft.hasReminderOverride &&
          draft.reminderEnabled && (
            <RemovableField
              label='Reminder'
              removeLabel="Don't remind me"
              onRemove={() =>
                updateDraft({
                  hasReminderOverride: false,
                  reminderEnabled: false,
                  reminderMinutesBefore: DEFAULT_REMINDER_MINUTES_BEFORE,
                })
              }
            >
              <div className='flex items-center gap-2'>
                <AppSelect
                  className='flex-1'
                  options={reminderHourOptions}
                  value={String(Math.floor(draft.reminderMinutesBefore / 60))}
                  onChange={(value) =>
                    updateDraft({
                      reminderMinutesBefore: clampReminderMinutes(
                        Number(value),
                        draft.reminderMinutesBefore % 60,
                      ),
                    })
                  }
                />
                <AppSelect
                  className='flex-1'
                  options={getReminderMinuteOptions(
                    Math.floor(draft.reminderMinutesBefore / 60),
                  )}
                  value={String(draft.reminderMinutesBefore % 60)}
                  onChange={(value) =>
                    updateDraft({
                      reminderMinutesBefore: clampReminderMinutes(
                        Math.floor(draft.reminderMinutesBefore / 60),
                        Number(value),
                      ),
                    })
                  }
                />
                <span className='text-muted-foreground shrink-0 text-sm'>
                  before
                </span>
              </div>
              {reminderText !== null && (
                <p className='text-muted-foreground text-xs'>
                  Will remind at {reminderText}
                </p>
              )}
            </RemovableField>
          )}
        {draft.eventType === 'ACTIVITY' && draft.hasSettings && (
          <RemovableField
            label='Indoor / outdoor'
            removeLabel='Remove indoor / outdoor'
            onRemove={() => updateDraft({ hasSettings: false, settings: [] })}
          >
            <PillRow label='Indoor or outdoor'>
              {(Object.keys(ACTIVITY_SETTING_LABELS) as ActivitySetting[]).map(
                (setting) => (
                  <Pill
                    key={setting}
                    {...getPillMark(
                      toMark(
                        'misc',
                        setting === 'INDOOR' ? 'INDOOR' : 'OUTDOOR',
                      ),
                      hasEmoji,
                    )}
                    isSelected={draft.settings.includes(setting)}
                    onClick={() =>
                      updateDraft({
                        settings: draft.settings.includes(setting)
                          ? draft.settings.filter(
                              (existing) => existing !== setting,
                            )
                          : [...draft.settings, setting],
                      })
                    }
                  >
                    {ACTIVITY_SETTING_LABELS[setting]}
                  </Pill>
                ),
              )}
            </PillRow>
          </RemovableField>
        )}
        {draft.hasVenueHours && (
          <RemovableField
            label='Business hours'
            removeLabel='Remove venue hours'
            onRemove={() =>
              updateDraft({
                hasVenueHours: false,
                venueOpenTime: '',
                venueCloseTime: '',
                hoursSource: null,
                hoursWeekday: null,
                placeWeek: null,
              })
            }
          >
            <div className='grid gap-3 sm:grid-cols-2'>
              <Input
                type='time'
                aria-label='Opens at'
                value={shownOpenTime}
                onChange={(changeEvent) =>
                  updateDraft({
                    venueOpenTime: changeEvent.target.value,
                    venueCloseTime: shownCloseTime,
                    hoursSource: 'TYPED',
                    hoursWeekday: null,
                    placeWeek: null,
                  })
                }
              />
              <Input
                type='time'
                aria-label='Closes at'
                value={shownCloseTime}
                onChange={(changeEvent) =>
                  updateDraft({
                    venueOpenTime: shownOpenTime,
                    venueCloseTime: changeEvent.target.value,
                    hoursSource: 'TYPED',
                    hoursWeekday: null,
                    placeWeek: null,
                  })
                }
              />
            </div>
            {draft.hoursSource === 'GOOGLE_MAPS' && (
              <p className='text-muted-foreground text-xs'>
                {isStaleHours && draft.hoursWeekday !== null
                  ? `${getWeekdayLabel(draft.hoursWeekday)}’s hours · From Google Maps`
                  : placeDay?.kind === 'CLOSED' && weekday
                    ? `Closed on ${weekday.label} · From Google Maps`
                    : placeDay && weekday
                      ? `${weekday.label}’s hours · From Google Maps`
                      : 'From Google Maps'}
              </p>
            )}
          </RemovableField>
        )}
        {canLinkBookings && bookingItemIds !== null && (
          <RemovableField
            label='To-dos'
            removeLabel='Remove to-dos'
            onRemove={() => setBookingItemIds(null)}
          >
            <div className='space-y-2'>
              <MultiPillGroup
                label='To-dos for this event'
                options={bookingChoices.map((item) => ({
                  value: item.id,
                  label: item.isCompleted ? `✓ ${item.title}` : item.title,
                }))}
                values={bookingItemIds}
                onChange={setBookingItemIds}
              />
              <p className='text-muted-foreground text-xs'>
                Pick what needs doing before this event. Unpicking one only
                unlinks it; it stays on your checklist.
              </p>
            </div>
          </RemovableField>
        )}
        <AddFieldChips
          heading='Add to this event'
          chips={detailChips}
          onAdd={revealDetail}
        />

        {(error ?? timeError) && (
          <p className='text-destructive text-sm'>{error ?? timeError}</p>
        )}
        {isPhone && addAnotherFlightButton}
        <ModalFooterActions
          leftActions={
            event &&
            onDelete && (
              <DeleteIconButton
                onClick={() => void handleDelete()}
                disabled={isSubmitting}
              />
            )
          }
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              Cancel
            </Button>
          }
          rightActions={
            <>
              {!isPhone && addAnotherFlightButton}
              <Button
                type='button'
                loading={isSubmitting}
                disabled={isSubmitting || timeError !== null}
                onClick={() => void handleSubmit()}
              >
                {isSubmitting ? 'Saving…' : event ? 'Save' : 'Add'}
              </Button>
            </>
          }
        />
      </div>
    </FormScreen>
  );
}

export default EventFormModal;
