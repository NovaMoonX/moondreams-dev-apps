import type { WeatherConditionId } from '@/lib/weather/weatherCodes';
import type { MapsApp } from '@/utils/mapUrlUtils';
import type {
  ActivitySetting,
  AnnouncementSeverity,
  ChecklistCategory,
  EventAttendeeTargetType,
  EventFieldChange,
  EventLinkKind,
  EventType,
  ExpenseCategory,
  ExpenseLinkKind,
  DayTotalKind,
  ExpenseSortBy,
  ExpenseTotalsView,
  IdeaType,
  MealType,
  RentalType,
  StayType,
  TimeBlock,
  TransitType,
  UserRole,
} from '@apps/waypoint/types';

// The roles an Admin can assign when approving a join request — everything
// except ADMIN itself, which is only ever granted via a separate promotion.
export const ASSIGNABLE_MEMBER_ROLES: readonly UserRole[] = [
  'EDITOR',
  'COMMENTER',
  'VIEWER',
];

export const MEMBER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  EDITOR: 'Editor',
  COMMENTER: 'Commenter',
  VIEWER: 'Viewer',
};

export const MEMBER_ROLE_EMOJIS: Record<UserRole, string> = {
  ADMIN: '👑',
  EDITOR: '✏️',
  COMMENTER: '💬',
  VIEWER: '👀',
};

export const MEMBER_ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  ADMIN:
    'Full control over this trip, including editing details and managing other members.',
  EDITOR: 'Can edit trip details and itinerary items.',
  COMMENTER: 'Can comment on the trip but cannot edit details.',
  VIEWER: 'Can view the trip but cannot comment or edit.',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  TRAVEL: 'Travel',
  DINING: 'Dining',
  ACTIVITY: 'Activity',
  FREE_TIME: 'Free time',
  ERRAND: 'Errand',
  OTHER: 'Other',
  OUTING: 'Outing',
};

export const EVENT_TYPE_EMOJIS: Record<EventType, string> = {
  TRAVEL: '✈️',
  DINING: '🍽️',
  ACTIVITY: '🎒',
  FREE_TIME: '🌤️',
  ERRAND: '🛍️',
  OTHER: '📌',
  OUTING: '🧭',
};

// Badge colors per event type — chosen so each stays legible in both themes with its mark on it.
export const EVENT_TYPE_BADGE_CLASSES: Record<EventType, string> = {
  TRAVEL: 'bg-blue-200 text-blue-900 dark:bg-blue-900 dark:text-blue-100',
  DINING: 'bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-100',
  ACTIVITY:
    'bg-emerald-200 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100',
  FREE_TIME:
    'bg-violet-200 text-violet-900 dark:bg-violet-900 dark:text-violet-100',
  ERRAND: 'bg-fuchsia-200 text-fuchsia-900 dark:bg-fuchsia-900 dark:text-fuchsia-100',
  OTHER: 'bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-100',
  OUTING: 'bg-stone-200 text-stone-900 dark:bg-stone-800 dark:text-stone-100',
};

export const ANNOUNCEMENT_SEVERITY_LABELS: Record<AnnouncementSeverity, string> = {
  INFO: 'Info',
  HEADS_UP: 'Heads up',
  URGENT: 'Urgent',
};

export const ANNOUNCEMENT_SEVERITY_BADGE_CLASSES: Record<AnnouncementSeverity, string> = {
  INFO: 'bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100',
  HEADS_UP: 'bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-100',
  URGENT: 'bg-red-200 text-red-900 dark:bg-red-900 dark:text-red-100',
};

export const EVENT_FIELD_LABELS: Record<EventFieldChange['field'], string> = {
  startAt: 'Start time',
  endAt: 'End time',
  startTime: 'Start time',
  endTime: 'End time',
  arriveByTime: 'Arrive by',
  locationName: 'Location',
  dayIndex: 'Day',
  endDayIndex: 'End day',
};

export const TRANSIT_TYPE_LABELS: Record<TransitType, string> = {
  FLIGHT: 'Flight',
  DRIVE: 'Drive',
  FERRY: 'Ferry',
  TRAIN: 'Train',
  WALK: 'Walk',
  BIKE: 'Bike',
  SCOOTER: 'Scooter',
  OTHER: 'Other',
};

// A travel event wears its transit type's color instead of the generic travel blue, kept
// clear of the dining, activity and free-time hues.
export const TRANSIT_TYPE_BADGE_CLASSES: Record<TransitType, string> = {
  FLIGHT: 'bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100',
  DRIVE: 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-slate-100',
  FERRY: 'bg-cyan-200 text-cyan-900 dark:bg-cyan-900 dark:text-cyan-100',
  TRAIN: 'bg-indigo-200 text-indigo-900 dark:bg-indigo-900 dark:text-indigo-100',
  WALK: 'bg-lime-200 text-lime-900 dark:bg-lime-900 dark:text-lime-100',
  BIKE: 'bg-orange-200 text-orange-900 dark:bg-orange-900 dark:text-orange-100',
  SCOOTER: 'bg-pink-200 text-pink-900 dark:bg-pink-900 dark:text-pink-100',
  OTHER: 'bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100',
};

export const TRANSIT_TYPE_EMOJIS: Record<TransitType, string> = {
  FLIGHT: '✈️',
  DRIVE: '🚗',
  FERRY: '⛴️',
  TRAIN: '🚆',
  WALK: '🚶',
  BIKE: '🚲',
  SCOOTER: '🛴',
  OTHER: '🧭',
};

/** Only trips on a schedule ask when they arrive; a drive, walk or ride just offers an optional end time. */
export const TRANSIT_ARRIVAL: Partial<Record<TransitType, { emoji: string; question: string; zoneLabel: string }>> = {
  FLIGHT: { emoji: '🛬', question: 'Know when you land?', zoneLabel: 'Lands in' },
  TRAIN: { emoji: '🚉', question: 'Know when you arrive?', zoneLabel: 'Arrives in' },
  FERRY: { emoji: '⚓', question: 'Know when you arrive?', zoneLabel: 'Arrives in' },
};

export const TRANSIT_PLACE_PLACEHOLDERS: Partial<Record<TransitType, string>> = {
  FLIGHT: 'Sea-Tac Airport',
  DRIVE: 'Pike Place Suites',
  FERRY: 'Seattle ferry terminal',
  TRAIN: 'King Street Station',
};

export interface TransitFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  /** Essential fields show up front, in their section; the rest wait behind a chip. */
  essential: boolean;
  /** Where an essential field sits; defaults to the carrier section. */
  section?: 'route';
  /** Stored with the leg but never shown as an input of its own. */
  hidden?: boolean;
}

const START_FIELDS: TransitFieldSpec[] = [
  { key: 'startLocation', label: 'Starting from', placeholder: 'Defaults to your previous event', essential: false },
  { key: 'endLocation', label: 'Destination', placeholder: '', essential: false, hidden: true },
];

export const TRANSIT_FIELD_SPECS: Record<TransitType, TransitFieldSpec[]> = {
  FLIGHT: [
    { key: 'airline', label: 'Airline', placeholder: 'Delta Air Lines', essential: true },
    { key: 'airlineIataCode', label: 'Airline IATA code', placeholder: '', essential: false, hidden: true },
    { key: 'airlineIcaoCode', label: 'Airline ICAO code', placeholder: '', essential: false, hidden: true },
    { key: 'flightNumber', label: 'Flight number', placeholder: 'DL 482', essential: true },
    { key: 'confirmationCode', label: 'Confirmation code', placeholder: 'XK7P2Q', essential: true },
    { key: 'departureAirportCode', label: 'Departing airport', placeholder: 'JFK', essential: true, section: 'route' },
    { key: 'arrivalAirportCode', label: 'Arriving airport', placeholder: 'LAX', essential: true, section: 'route' },
  ],
  TRAIN: [
    { key: 'operator', label: 'Operator', placeholder: 'Amtrak', essential: true },
    { key: 'trainNumber', label: 'Train number', placeholder: '171', essential: true },
    { key: 'confirmationCode', label: 'Confirmation code', placeholder: 'ABC123', essential: true },
    { key: 'departureStation', label: 'Departing station', placeholder: '', essential: false, hidden: true },
    { key: 'arrivalStation', label: 'Arriving station', placeholder: 'Union Station', essential: true, section: 'route' },
  ],
  FERRY: [
    { key: 'operator', label: 'Operator', placeholder: 'Washington State Ferries', essential: true },
    { key: 'confirmationCode', label: 'Confirmation code', placeholder: 'ABC123', essential: true },
    { key: 'departurePort', label: 'Departing port', placeholder: '', essential: false, hidden: true },
    { key: 'arrivalPort', label: 'Arriving port', placeholder: 'Bainbridge Island', essential: true, section: 'route' },
  ],
  DRIVE: [
    { key: 'vehicleInfo', label: 'Vehicle', placeholder: 'Blue Subaru Outback', essential: false },
    ...START_FIELDS,
  ],
  WALK: START_FIELDS,
  BIKE: [
    { key: 'operator', label: 'Bike share or shop', placeholder: 'Citi Bike', essential: false },
    ...START_FIELDS,
  ],
  SCOOTER: [
    { key: 'operator', label: 'Scooter company', placeholder: 'Lime', essential: false },
    ...START_FIELDS,
  ],
  OTHER: [],
};

// What the event's location is for each kind of leg: where you head to catch it, or
// where a short trip ends. A flight takes its location from the departing airport instead.
export const TRANSIT_LOCATION_LABELS: Record<TransitType, string | null> = {
  FLIGHT: null,
  TRAIN: 'Departing station',
  FERRY: 'Departing port',
  DRIVE: 'Going to',
  WALK: 'Going to',
  BIKE: 'Going to',
  SCOOTER: 'Going to',
  OTHER: 'Where to navigate',
};

// Event types that can ask for an earlier arrival than their start.
export const ARRIVE_BY_EVENT_TYPES: readonly EventType[] = ['DINING', 'ACTIVITY'];

/** Kinds of event that can say what to wear. */
export const ATTIRE_EVENT_TYPES: readonly EventType[] = ['DINING', 'ACTIVITY'];
export const ATTIRE_MAX_LENGTH = 60;
/** Offered under the "What to wear" box; the person may type anything else. */
export const ATTIRE_SUGGESTIONS = ['Casual', 'Smart casual', 'Dressy', 'Formal', 'Active'] as const;

// Event types whose cost belongs on an expense: one without an attached expense reads "No expense yet".
export const EXPENSE_TRACKED_EVENT_TYPES: readonly EventType[] = ['ACTIVITY', 'DINING', 'OTHER'];

// Event types whose card shows the progress of the to-dos linked to it, and whose form can link them.
export const TODO_TRACKED_EVENT_TYPES: readonly EventType[] = ['ACTIVITY', 'DINING', 'OTHER'];

// Event types whose post-save sheet asks "Does anything need booking ahead?".
export const BOOKING_TRACKED_EVENT_TYPES: readonly EventType[] = ['ACTIVITY'];

export const BOOKING_VERBS = [
  { label: 'Book', prefix: 'Book' },
  { label: 'Reserve', prefix: 'Reserve' },
  { label: 'Buy tickets', prefix: 'Buy tickets for' },
] as const;

export const PLAN_COLLECTIONS: Record<ExpenseLinkKind, string> = { EVENT: 'events', STAY: 'stays', RENTAL: 'rentals' };

// The stored route field that mirrors the event's location, so the place is entered once.
export const TRANSIT_LOCATION_MIRROR_KEYS: Partial<Record<TransitType, string>> = {
  TRAIN: 'departureStation',
  FERRY: 'departurePort',
  DRIVE: 'endLocation',
  WALK: 'endLocation',
  BIKE: 'endLocation',
  SCOOTER: 'endLocation',
};

export const EVENT_LINK_KIND_LABELS: Record<EventLinkKind, string> = {
  WEBSITE: 'Website',
  RESERVATION: 'Reservation',
  TICKETS: 'Tickets',
  MENU: 'Menu',
  BOOKING: 'Booking',
  OTHER: 'Link',
};

export const EVENT_LINK_LIMIT = 10;
export const EVENT_LINK_LABEL_MAX = 40;

export const EVENT_LINK_KINDS_BY_TYPE: Record<EventType, readonly EventLinkKind[]> = {
  TRAVEL: ['BOOKING', 'WEBSITE'],
  DINING: ['MENU', 'RESERVATION', 'WEBSITE'],
  ACTIVITY: ['BOOKING', 'TICKETS', 'WEBSITE'],
  FREE_TIME: [],
  ERRAND: ['WEBSITE'],
  OTHER: ['BOOKING', 'WEBSITE'],
  OUTING: [],
};

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
  SNACK: 'Snack',
};

/** The start a meal pick suggests while the person hasn't set a time; a snack leaves the time alone. */
export const MEAL_DEFAULT_TIMES: Record<Exclude<MealType, 'SNACK'>, string> = {
  BREAKFAST: '08:00',
  LUNCH: '12:30',
  DINNER: '19:00',
};

/** Meals a day is checked for when the trip hasn't chosen. */
export const DEFAULT_WATCHED_MEALS: readonly MealType[] = ['LUNCH', 'DINNER'];

/** Meals a trip can ask the Timeline to point out; a snack isn't one. */
export const WATCHABLE_MEALS = ['BREAKFAST', 'LUNCH', 'DINNER'] as const satisfies readonly MealType[];

export const MEAL_TYPE_EMOJIS: Record<MealType, string> = {
  BREAKFAST: '🥐',
  LUNCH: '🥪',
  DINNER: '🍝',
  SNACK: '🍿',
};

/** The marks on "Pencil something in"'s What pills. */
export const PENCIL_IN_EMOJIS = {
  BREAKFAST: MEAL_TYPE_EMOJIS.BREAKFAST,
  LUNCH: MEAL_TYPE_EMOJIS.LUNCH,
  DINNER: MEAL_TYPE_EMOJIS.DINNER,
  DRINKS: '🍹',
  SOMETHING: '✨',
  GROCERIES: '🛒',
} as const;

export const MEAL_TYPE_BADGE_CLASSES: Record<MealType, string> = {
  BREAKFAST: 'bg-yellow-200 text-yellow-900 dark:bg-yellow-900 dark:text-yellow-100',
  LUNCH: 'bg-orange-200 text-orange-900 dark:bg-orange-900 dark:text-orange-100',
  DINNER: 'bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-100',
  SNACK: 'bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-100',
};

export const ACTIVITY_SETTING_LABELS: Record<ActivitySetting, string> = {
  INDOOR: 'Indoor',
  OUTDOOR: 'Outdoor',
};

export const IDEA_TYPES: readonly IdeaType[] = ['RESTAURANT', 'ACTIVITY', 'STAY'];

/** The kinds the closed-gate Ideas screens know; stay ideas show only under the easier-planning gate. */
export const PLACE_IDEA_TYPES: readonly IdeaType[] = ['RESTAURANT', 'ACTIVITY'];

export const IDEA_TYPE_LABELS: Record<IdeaType, string> = {
  RESTAURANT: 'Restaurant',
  ACTIVITY: 'Activity',
  STAY: 'Stay',
};

export const IDEA_TYPE_PLURAL_LABELS: Record<IdeaType, string> = {
  RESTAURANT: 'Restaurants',
  ACTIVITY: 'Activities',
  STAY: 'Stays',
};

export const IDEA_GROUP_LABELS: Record<IdeaType, string> = {
  RESTAURANT: 'Food & drink',
  ACTIVITY: 'Activities',
  STAY: 'Stays',
};

export const IDEA_TYPE_EMOJIS: Record<IdeaType, string> = {
  RESTAURANT: '🍽️',
  ACTIVITY: '🎒',
  STAY: '🛏️',
};

export const IDEA_TYPE_CHIP_CLASSES: Record<IdeaType, string> = {
  RESTAURANT: EVENT_TYPE_BADGE_CLASSES.DINING,
  ACTIVITY: EVENT_TYPE_BADGE_CLASSES.ACTIVITY,
  STAY: 'bg-teal-200 text-teal-900 dark:bg-teal-900 dark:text-teal-100',
};

export const TIME_BLOCKS: readonly TimeBlock[] = ['MORNING', 'AFTERNOON', 'EVENING'];

export const TIME_BLOCK_LABELS: Record<TimeBlock, string> = {
  MORNING: 'Morning',
  AFTERNOON: 'Afternoon',
  EVENING: 'Evening',
};

export const TIME_BLOCK_EMOJIS: Record<TimeBlock, string> = {
  MORNING: '🌅',
  AFTERNOON: '☀️',
  EVENING: '🌙',
};

export const TIME_BLOCK_START_TIMES: Record<TimeBlock, string> = {
  MORNING: '09:00',
  AFTERNOON: '14:00',
  EVENING: '19:00',
};

/** Where a part-of-day event sorts among the day's timed items; never shown as a time. */
export const PART_OF_DAY_SORT_TIME: Record<TimeBlock, string> = {
  MORNING: '09:00',
  AFTERNOON: '13:00',
  EVENING: '18:00',
};

// Reminders go out 5 minutes to 3 hours (airport time) before an event, in 5-minute steps.
export const REMINDER_STEP_MINUTES = 5;
export const MAX_REMINDER_MINUTES_BEFORE = 180;

export const DEFAULT_REMINDER_MINUTES_BEFORE = 20;

export const CHECKLIST_CATEGORIES: readonly ChecklistCategory[] = [
  'DOCUMENTS',
  'PACKING',
  'BOOKINGS',
  'LOGISTICS',
  'OTHER',
];

export const CHECKLIST_CATEGORY_EMOJIS: Record<ChecklistCategory, string> = {
  DOCUMENTS: '🛂',
  PACKING: '🧳',
  BOOKINGS: '🎟️',
  LOGISTICS: '🗺️',
  OTHER: '📌',
};

/** The overview's row for a category's open to-dos: "Book 2 things", "Pack 5 things". */
export const CHECKLIST_CATEGORY_VERBS: Record<ChecklistCategory, string> = {
  DOCUMENTS: 'Sort out',
  PACKING: 'Pack',
  BOOKINGS: 'Book',
  LOGISTICS: 'Arrange',
  OTHER: 'Finish',
};

export const CHECKLIST_CATEGORY_LABELS: Record<ChecklistCategory, string> = {
  DOCUMENTS: 'Documents',
  PACKING: 'Packing',
  BOOKINGS: 'Bookings',
  LOGISTICS: 'Logistics',
  OTHER: 'Other',
};

// OTHER is the storage bucket for user-added categories (named by
// customCategoryLabel), so it's never offered as a preset choice.
export const PRESET_EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'ACTIVITIES',
  'FOOD',
  'TRANSPORT',
  'LODGING',
  'SHOPPING',
];

/** How many days before the first day and after the last day an event, stay or rental may be dated,
 * for the travel days around a trip. */
export const MAX_DAYS_OUTSIDE_TRIP = 3;

export const EXPENSE_SORT_OPTIONS: { value: ExpenseSortBy; text: string }[] = [
  { value: 'day', text: 'Day' },
  { value: 'amount-desc', text: 'Amount (high to low)' },
  { value: 'amount-asc', text: 'Amount (low to high)' },
];

export const DAY_TOTAL_KIND_OPTIONS: { value: DayTotalKind; label: string }[] = [
  { value: 'paid', label: 'Paid' },
  { value: 'expected', label: 'Expected' },
  { value: 'total', label: 'Total' },
];

export const DAY_TOTAL_EMPTY_LINES: Record<'paid' | 'expected', string> = {
  paid: 'Nothing paid yet this day',
  expected: 'Nothing expected this day',
};

export const EXPENSE_TOTALS_VIEW_OPTIONS: { value: ExpenseTotalsView; label: string }[] = [
  { value: 'per-person', label: 'Per person' },
  { value: 'group', label: 'Group' },
  { value: 'me', label: 'Mine' },
];

export const EXPENSE_TOTALS_VIEW_HINTS: Record<ExpenseTotalsView, string> = {
  'per-person': 'Every cost split evenly across everyone on the trip.',
  group: 'What the whole trip costs, added up.',
  me: 'Your own share of every cost.',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  FOOD: 'Food',
  TRANSPORT: 'Transport',
  LODGING: 'Lodging',
  ACTIVITIES: 'Activities',
  SHOPPING: 'Shopping',
  OTHER: 'Other',
};

export const EXPENSE_CATEGORY_EMOJIS: Record<ExpenseCategory, string> = {
  FOOD: '🍽️',
  TRANSPORT: '🚗',
  LODGING: '🏨',
  ACTIVITIES: '🎟️',
  SHOPPING: '🛍️',
  OTHER: '🧾',
};

export const STAY_TYPES: readonly StayType[] = [
  'HOTEL',
  'RENTAL',
  'FRIEND_FAMILY',
  'OTHER',
];

export const STAY_TYPE_LABELS: Record<StayType, string> = {
  HOTEL: 'Hotel',
  RENTAL: 'Rental',
  FRIEND_FAMILY: 'Friend or family',
  OTHER: 'Other',
};

export const STAY_TYPE_EMOJIS: Record<StayType, string> = {
  HOTEL: '🏨',
  RENTAL: '🏡',
  FRIEND_FAMILY: '🛋️',
  OTHER: '🛏️',
};

export const STAY_TYPE_OPTION_LABELS: Record<StayType, string> = {
  ...STAY_TYPE_LABELS,
  RENTAL: 'Rental (e.g., Airbnb)',
};

export const RENTAL_TYPE_LABELS: Record<RentalType, string> = {
  CAR: 'Car rental',
};

export const EVENT_ATTENDEE_TARGET_LABELS: Record<EventAttendeeTargetType, string> = {
  EVERYONE_CURRENT: 'Everyone present',
  EVERYONE_INCLUDING_FUTURE: 'Everyone, including future members',
  SPECIFIC_MEMBERS: 'Specific members',
};

export const TRIP_SECTION_TABS = [
  'overview',
  'members',
  'expenses',
  'stays',
  'rentals',
  'checklist',
  'ideas',
] as const;

export type TripSectionTab = (typeof TRIP_SECTION_TABS)[number];

/** Desktop keys that switch the trip's tab; `''` is Overview and `'overview'` is the Timeline tab. */
export const TRIP_TAB_SHORTCUTS: readonly { key: string; tab: '' | TripSectionTab; label: string }[] = [
  { key: 'o', tab: '', label: 'Overview' },
  { key: 't', tab: 'overview', label: 'Timeline' },
  { key: 'm', tab: 'members', label: 'Members' },
  { key: 'e', tab: 'expenses', label: 'Expenses' },
  { key: 's', tab: 'stays', label: 'Stays' },
  { key: 'r', tab: 'rentals', label: 'Rentals' },
  { key: 'c', tab: 'checklist', label: 'Checklist' },
  { key: 'i', tab: 'ideas', label: 'Ideas' },
];

/** Desktop keys that act on the Timeline and the help sheet, listed with the tab keys in "Keyboard shortcuts". */
export const OTHER_SHORTCUTS: readonly { key: string; label: string }[] = [
  { key: 'j', label: 'Jump to the next day on the Timeline' },
  { key: 'k', label: 'Jump to the previous day on the Timeline' },
  { key: '?', label: 'Show keyboard shortcuts' },
];

/** Sections that are not in a phone's bottom nav: each opens from Overview as a subview. */
export const TRIP_SUBVIEW_LABELS: Partial<Record<TripSectionTab, string>> = {
  members: 'Members',
  stays: 'Stays',
  rentals: 'Rentals',
  checklist: 'Before the Road',
  ideas: 'Ideas',
};

export const WEATHER_BANNER_IMAGES: Record<WeatherConditionId, string | null> = {
  clear: '/by-app/waypoint/weather/clear.webp',
  'partly-sunny': '/by-app/waypoint/weather/partly-sunny.webp',
  overcast: '/by-app/waypoint/weather/overcast.webp',
  foggy: '/by-app/waypoint/weather/foggy.webp',
  drizzle: '/by-app/waypoint/weather/drizzle.webp',
  rain: '/by-app/waypoint/weather/rain.webp',
  'heavy-rain': '/by-app/waypoint/weather/heavy-rain.webp',
  snow: '/by-app/waypoint/weather/snow.webp',
  thunderstorms: '/by-app/waypoint/weather/thunderstorms.webp',
  unknown: null,
};

/** Lists with at least this many rows (members, checklist items) get a search field. */
export const LIST_SEARCH_THRESHOLD = 8;

/** The feature switch for starting new trips (`FEATURE_GATES`). */
export const CREATE_TRIPS_GATE_ID = 'create-trips';

export const SEVERITY_EMOJIS: Record<AnnouncementSeverity, string> = { INFO: '💬', HEADS_UP: '👀', URGENT: '🚨' };

export const PACKING_REASON_EMOJIS = {
  rain: '🌧️',
  storm: '⛈️',
  shower: '🌦️',
  snow: '🌨️',
  cold: '🧥',
  chilly: '🧣',
  sun: '😎',
  hot: '🥵',
  swing: '🌡️',
} as const;

export const MISC_MARK_EMOJIS = {
  AUDIENCE_EVERYONE: '👥',
  AUDIENCE_ME: '🙋',
  AUDIENCE_PICK: '🎯',
  AUDIENCE_HERE: '📸',
  INDOOR: '🏛️',
  OUTDOOR: '🌲',
  EXPENSE: '💸',
  TODO: '📝',
  DONE: '✅',
  BOOKED: '🔖',
  RENTAL: '🚘',
  CAR: '🚗',
  PLANE: '✈️',
  ARRIVAL: '🛬',
  HOME: '🏠',
  MOVE: '➡️',
  PIN: '📌',
  LUGGAGE: '🧳',
  ALBUM: '📷',
  PENDING: '⏳',
  RECEIPT: '🧾',
  TICKET: '🎟️',
} as const;

export type MiscMark = keyof typeof MISC_MARK_EMOJIS;

/** The lead-ins "Copy trip as Markdown" wrote before it used words. */
export const COPY_FACT_EMOJIS = {
  dates: '📅',
  city: '📍',
  zone: '🕒',
  people: '👥',
} as const;

/** The only emoji a person can choose as an event's mark; one never appears in two categories. */
export const EVENT_MARK_EMOJI = [
  { id: 'FOOD', label: 'Food & drink', emojis: ['☕', '🥐', '🥞', '🥪', '🍽️', '🍕', '🌮', '🍣', '🍔', '🍜', '🥗', '🍦', '🍷', '🍺', '🍸'] },
  { id: 'OUTDOORS', label: 'Outdoors', emojis: ['🥾', '🚶', '🚴', '🏊', '🏖️', '⛰️', '🌵', '🌅', '🏕️', '🛶', '⛳', '🐾'] },
  { id: 'CULTURE', label: 'Culture and fun', emojis: ['🏛️', '🎨', '🎭', '🎵', '🎟️', '⚾', '🏀', '🎳', '🎢', '🛍️', '💆', '📸'] },
  { id: 'GETTING_AROUND', label: 'Getting around', emojis: ['🚗', '✈️', '🚆', '⛴️', '🚌', '🛵'] },
  { id: 'ERRANDS', label: 'Errands', emojis: ['🛒', '💊', '🔑', '🧺', '⛽', '🏧', '📦'] },
  { id: 'REST', label: 'Rest and celebrate', emojis: ['🛋️', '😴', '📖', '🎉', '🎂', '🥂'] },
] as const;

export type EventMarkCategoryId = (typeof EVENT_MARK_EMOJI)[number]['id'];

/** Emoji offered first in "Choose a mark" when the event's words contain one of `words`. */
export const EVENT_MARK_SUGGESTIONS: readonly { words: readonly string[]; emojis: readonly string[] }[] = [
  { words: ['hike', 'hiking', 'trail'], emojis: ['🥾', '⛰️', '🌵'] },
  { words: ['coffee', 'brunch', 'breakfast'], emojis: ['☕', '🥐', '🥞'] },
  { words: ['taco', 'tacos'], emojis: ['🌮'] },
  { words: ['pizza'], emojis: ['🍕'] },
  { words: ['grocer', 'grocery', 'groceries', 'market'], emojis: ['🛒'] },
  { words: ['game', 'spring training'], emojis: ['⚾'] },
  { words: ['kayak', 'kayaking', 'canoe', 'paddle', 'paddling'], emojis: ['🛶'] },
  { words: ['beach'], emojis: ['🏖️'] },
  { words: ['swim', 'pool'], emojis: ['🏊'] },
  { words: ['bike', 'biking', 'cycling'], emojis: ['🚴'] },
  { words: ['museum', 'gallery'], emojis: ['🏛️', '🎨'] },
  { words: ['concert', 'show'], emojis: ['🎵', '🎭'] },
  { words: ['dinner', 'lunch'], emojis: ['🍽️'] },
  { words: ['drinks', 'bar', 'wine'], emojis: ['🍷', '🍺', '🍸'] },
  { words: ['sunrise', 'sunset'], emojis: ['🌅'] },
  { words: ['camp', 'camping', 'campground'], emojis: ['🏕️'] },
  { words: ['birthday'], emojis: ['🎂', '🎉'] },
  { words: ['spa', 'massage'], emojis: ['💆'] },
];

export const MAPS_APP_LABELS: Record<MapsApp, string> = {
  GOOGLE: 'Google Maps',
  APPLE: 'Apple Maps',
  WAZE: 'Waze',
};

/** How long before a booked flight or boat leaves the stop before it should end (minutes). */
export const BOOKED_LEG_LEAD_MINUTES = { FLIGHT: 90, BOAT: 30 } as const;
/** How long after a booked flight or boat arrives the stop after it should start (minutes). */
export const BOOKED_LEG_AFTER_MINUTES = 30;
