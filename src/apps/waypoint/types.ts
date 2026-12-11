import type {
  CompareCandidate,
  CompareCriterion,
} from '@/lib/compare/types';
import type { LinkPreview } from '@/lib/linkMetadata/types';
import type { PlaceRef } from '@/lib/places/types';
import type { MapsApp } from '@/utils/mapUrlUtils';

export type UserRole = 'ADMIN' | 'EDITOR' | 'COMMENTER' | 'VIEWER';
export type ExpenseTargetType =
  | 'EVERYONE_CURRENT'
  | 'EVERYONE_INCLUDING_FUTURE'
  /** @deprecated Only older expenses carry it (shared with just the payer); the split editor now saves it as `SPECIFIC_MEMBERS`. */
  | 'JUST_ME'
  | 'SPECIFIC_MEMBERS';
export type ExpenseStatus = 'PAID' | 'EXPECTED';
export type ExpenseSortBy = 'day' | 'amount-desc' | 'amount-asc';
export type DayTotalKind = 'paid' | 'expected' | 'total';
export type ExpenseTotalsView = 'per-person' | 'group' | 'me';
export type ExpenseCategory =
  | 'FOOD'
  | 'TRANSPORT'
  | 'LODGING'
  | 'ACTIVITIES'
  | 'SHOPPING'
  | 'OTHER';
/** A list's pick: a category, everything, the person's own, or a saved label (`LABEL:Gifts`). */
export type ChecklistPick = ChecklistCategory | 'ALL' | 'MINE' | `LABEL:${string}`;

export type ChecklistCategory =
  | 'DOCUMENTS'
  | 'PACKING'
  | 'BOOKINGS'
  | 'LOGISTICS'
  | 'OTHER';
export type StayType = 'HOTEL' | 'RENTAL' | 'FRIEND_FAMILY' | 'OTHER';
export type RentalType = 'CAR';

export interface TripMember {
  uid: string;
  role: UserRole;
  joinedAt: number;
}

export type TripDateShiftStatus = 'IDLE' | 'PENDING';

/** `ABSOLUTE` trips (created before relative times) store events and stays as real timestamps
 * and can't have their dates changed. `RELATIVE` trips store a day number + "HH:mm" instead, so
 * changing the trip's dates moves everything with it. A trip document with no `timeModel` is `ABSOLUTE`. */
export type TripTimeModel = 'RELATIVE' | 'ABSOLUTE';

/** Where the trip is based, for the weather. Chosen from a city search; `null` until someone sets one. */
export interface TripCity {
  name: string;
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
}

export type StayCriterion = CompareCriterion;

export type LegMode = 'WALK' | 'DRIVE' | 'BIKE' | 'SCOOTER' | 'TRANSIT' | 'BOAT' | 'FLIGHT';

/** The way between two stops someone chose. `fromEventId` is the stop before (`stay:<id>` when the leg starts at the stay). */
export interface StoredLeg {
  mode: LegMode;
  fromEventId: string;
  /** The person's own minutes for this leg, any mode; `null` uses Google's or the estimate. */
  typedMinutes: number | null;
  /** The booked flight or boat (a `BETWEEN` journey) this leg rides; `null` for every other leg and on older documents. */
  travelInfoId: string | null;
}

export interface RouteSettings {
  usualMode: 'DRIVE' | 'TRANSIT';
  avoidTolls: boolean;
  avoidHighways: boolean;
}

export interface TripSpace {
  id: string;
  title: string;
  coverImageUrl: string | null;
  startDate: number;
  endDate: number;
  defaultCurrency: string | null;
  isArchived: boolean;
  members: Record<string, TripMember>;
  inviteCode: string | null;
  sharedAlbumUrl: string | null;
  sharedAlbumSetByUid: string | null;
  sharedAlbumSetAt: number | null;
  /** Each member's uid to when they last said "I've added my photos" after the trip. */
  photosAddedBy: Record<string, number>;
  /** Absent on trips created before relative times — read it through `getTimeModel`. */
  timeModel: TripTimeModel;
  /** IANA zone the trip's wall-clock times default to; an event or stay can override it.
   * `null` on `ABSOLUTE` trips, which never had one. */
  timezone: string | null;
  /** Older documents lack it. */
  city: TripCity | null;
  /** Link keys (`getExpenseLinkKey`) of plans whose owner said no expense is needed. Older documents lack it. */
  noExpenseKeys: string[];
  /** Meals the Timeline points out when a day has none; `null` means the default (lunch and dinner), `[]` means off. Older documents lack it. */
  watchedMeals: MealType[] | null;
  /** Labels typed on shared to-dos, offered as pills to everyone. Older documents lack it. */
  checklistLabels: string[];
  /** What the group compares stay ideas on, at most 12. Older documents lack it. */
  stayCriteria: StayCriterion[];
  /** The dates are a guess for now ('Mar 11 to 14 · dates not final'); `null` and older documents read as false. */
  areDatesTentative: boolean | null;
  /** What kind of trip it is ('For the guys', 'Birthday'), set by Admins: at most 3, each at most 24 characters. Older documents lack it. */
  tags: string[];
  /** How the group usually gets around and what the drives avoid; `null` reads as driving with nothing avoided. Older documents lack it. */
  routeSettings: RouteSettings | null;
  /** When an Admin tapped "Start planning"; set and cleared together with `planningStartedBy`. */
  planningStartedAt: number | null;
  planningStartedBy: string | null;
  /**
   * @deprecated The date-shift lock no longer exists; kept so trips that already carry the
   * field keep their history. New trips write `null`.
   */
  dateShiftStatus: TripDateShiftStatus | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

export interface TripJoinRequest {
  uid: string;
  tripId: string;
  requestedAt: number;
}

/** An admin's standing "yes" for an email address: whoever signs in with it can join the trip as `role`
 * without asking. Lives at `apps/waypoint/emailInvites/{tripId}_{email}`. */
export interface TripEmailInvite {
  tripId: string;
  /** Lower-cased. */
  email: string;
  role: Exclude<UserRole, 'ADMIN'>;
  invitedBy: string;
  invitedAt: number;
  /** When the person turned it down; they stay off the inviter's list from then on. */
  declinedAt: number | null;
}

/** An Admin's standing "yes" for someone from an earlier trip, by uid so no email is ever shown.
 * Lives at `apps/waypoint/uidInvites/{tripId}_{uid}`. */
export interface TripUidInvite {
  tripId: string;
  uid: string;
  role: 'EDITOR';
  invitedBy: string;
  invitedAt: number;
  declinedAt: number | null;
}

export interface StayFieldChange {
  field:
    | 'checkInAt'
    | 'checkOutAt'
    | 'checkInDayIndex'
    | 'checkInTime'
    | 'checkOutDayIndex'
    | 'checkOutTime';
  previousValue: number | string | null;
  changedBy: string;
  changedAt: number;
}

export interface StayChangeSnapshot {
  changes: StayFieldChange[];
  latestChangedBy: string;
  latestChangedAt: number;
}

export interface Stay {
  id: string;
  tripId: string;
  name: string;
  stayType: StayType;
  address: string;
  latitude: number | null;
  longitude: number | null;
  /** @deprecated `ABSOLUTE` trips only (`null` on `RELATIVE` ones) — superseded by `checkInDayIndex` + `checkInTime`. */
  checkInAt: number | null;
  /** @deprecated `ABSOLUTE` trips only — superseded by `checkOutDayIndex` + `checkOutTime`. */
  checkOutAt: number | null;
  /** Zone override for this stay's times; `null` uses the trip's `timezone`. */
  checkInTimezone: string | null;
  /** @deprecated `ABSOLUTE` trips only — superseded by `plannedArrivalDayIndex` + `plannedArrivalTime`. */
  plannedArrivalAt: number | null;
  /** @deprecated `ABSOLUTE` trips only — superseded by `plannedDepartureDayIndex` + `plannedDepartureTime`. */
  plannedDepartureAt: number | null;
  /** `RELATIVE` trips: a trip day offset plus "HH:mm" for each of the four stay times. */
  checkInDayIndex: number | null;
  checkInTime: string | null;
  checkOutDayIndex: number | null;
  checkOutTime: string | null;
  plannedArrivalDayIndex: number | null;
  plannedArrivalTime: string | null;
  plannedDepartureDayIndex: number | null;
  plannedDepartureTime: string | null;
  confirmationCode: string | null;
  notes: string | null;
  place: PlaceRef | null;
  linkUrl: string | null;
  linkPreview: LinkPreview | null;
  changeHistory: StayChangeSnapshot[];
  /** uid -> ms timestamp of when that member last viewed this stay, used to flag
   * unseen post-start creations/edits in the "What's new" notifications panel. */
  seenBy: Record<string, number>;
  /** Marks a write that is part of a batch (a shift, a selection, an undo) so History shows it as one row. `null` on a single change; absent on items saved before History. */
  historyBatchId: string | null;
  historyBatchKind: HistoryBatchKind | null;
  /** The entry or batch an undo or redo acts on. */
  historyRelatedId: string | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

export type CarSize = 'COMPACT' | 'MIDSIZE' | 'MINIVAN' | 'SUV' | 'PICKUP' | 'VAN';

/** How far the car may go: unlimited, a distance each day, or a distance for the whole rental. */
export type MileageAllowance = 'UNLIMITED' | 'PER_DAY' | 'TOTAL';

export type DistanceUnit = 'MI' | 'KM';

export type FuelPolicy = 'FULL_TO_FULL' | 'SAME_LEVEL' | 'PREPAID';

/** A vehicle (for now, a car) rented for part of the trip. Its pickup and return are trip-relative
 * times on every trip, absolute-model ones included, since those trips' dates never move. */
export interface Rental {
  id: string;
  tripId: string;
  rentalType: RentalType;
  /** The rental company, e.g. "Hertz". */
  name: string;
  /** Free-text vehicle, e.g. "Toyota RAV4 or similar". */
  vehicle: string | null;
  /** The car's size, picked or read from `vehicle`; it picks the photo the rental shows. `null` (or absent on older rentals) when nobody said. */
  carSize: CarSize | null;
  /** `null` (or absent on older rentals) when nobody said. */
  mileageAllowance: MileageAllowance | null;
  /** The distance allowed, in `mileageUnit`; set only for `PER_DAY` and `TOTAL`. */
  mileageLimit: number | null;
  mileageUnit: DistanceUnit | null;
  /** How the gas tank is handled; `null` (or absent on older rentals) when nobody said. */
  fuelPolicy: FuelPolicy | null;
  pickupAddress: string;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
  pickupPlace: PlaceRef | null;
  /** `null` means the car goes back to the pickup location. */
  returnAddress: string | null;
  returnLatitude: number | null;
  returnLongitude: number | null;
  returnPlace: PlaceRef | null;
  pickupDayIndex: number;
  pickupTime: string;
  returnDayIndex: number;
  returnTime: string;
  /** Zone override for this rental's times; `null` uses the trip's `timezone`. */
  timezone: string | null;
  confirmationCode: string | null;
  notes: string | null;
  linkUrl: string | null;
  linkPreview: LinkPreview | null;
  /** Marks a write that is part of a batch (a shift, a selection, an undo) so History shows it as one row. `null` on a single change; absent on items saved before History. */
  historyBatchId: string | null;
  historyBatchKind: HistoryBatchKind | null;
  /** The entry or batch an undo or redo acts on. */
  historyRelatedId: string | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

/** Money one member sent another ahead of an expected expense, so the Dues summary can offset it
 * once the expense is paid, or show it owed back if the plan falls through. */
export interface EarlyPayment {
  toUid: string;
  amount: number;
  paidAt: number;
  /** The recipient sent it back (or it was settled outside the app), so it no longer offsets anything. */
  isReturned: boolean;
  returnedAt: number | null;
}

export type ExpenseLinkKind = 'EVENT' | 'STAY' | 'RENTAL';

/** The event, stay or rental an expense is linked to. A target that was deleted since reads as no link. */
export interface ExpenseLink {
  kind: ExpenseLinkKind;
  id: string;
}

/** One flip of a member's "paid back" mark, kept so the screen can say who marked what. */
export interface RepaidLogEntry {
  isPaid: boolean;
  byUid: string;
  at: number;
  /** True for the entry written when the whole expense is put back to expected; missing on older entries. */
  isReset: boolean;
}

export interface RepaidStatus {
  isPaid: boolean;
  paidAt: number | null;
  markedByUid: string | null;
  /** Newest last, capped at `MAX_REPAID_LOG`. */
  log: RepaidLogEntry[];
}

export interface TripExpense {
  id: string;
  tripId: string;
  dayIndex: number | null;
  title: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  paidAmount: number | null;
  currency: string;
  /** When true, the amount fields are per person and scale by the split's headcount. */
  isPerPerson: boolean;
  /** Who fronted the money. `null` means "paid by each person" — no single
   * payer, so nobody is owed anything for this expense. */
  payerUid: string | null;
  status: ExpenseStatus;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  targetType: ExpenseTargetType;
  targetMemberIds: string[];
  splitAmounts: Record<string, number> | null;
  /** `markedByUid` and `log` are missing on older documents: read through `getRepaidStatus`. */
  paidMemberStatus: Record<string, RepaidStatus>;
  /** Keyed by the member who paid early; older documents lack it. */
  earlyPayments: Record<string, EarlyPayment>;
  note: string | null;
  groupLabel: string | null;
  /** Older documents lack it. */
  linkedTo: ExpenseLink | null;
  /** When someone put it back after it closed; see expenseCloseOut. Older documents lack it. */
  reopenedAt: number | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

/** Private to the person who wrote it: stored under their own uid, never shared with the trip's totals or dues. */
export interface PersonalExpense {
  id: string;
  tripId: string;
  dayIndex: number | null;
  title: string;
  /** A known amount; `null` while it is an estimate held in `amountMin` and `amountMax`. */
  amount: number | null;
  /** Older documents lack the pair; read through `readPersonalAmount`. */
  amountMin: number | null;
  amountMax: number | null;
  currency: string;
  status: ExpenseStatus;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
  /** When someone put it back after it closed; see expenseCloseOut. Older documents lack it. */
  reopenedAt: number | null;
  createdAt: number;
  lastEditedAt: number;
}

export type EventType =
  | 'TRAVEL'
  | 'DINING'
  | 'ACTIVITY'
  | 'FREE_TIME'
  | 'ERRAND'
  | 'OTHER'
  | 'OUTING';
export type TransitType =
  | 'FLIGHT'
  | 'DRIVE'
  | 'FERRY'
  | 'TRAIN'
  | 'WALK'
  | 'BIKE'
  | 'SCOOTER'
  | 'OTHER';
export type MealType = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';
export type ActivitySetting = 'INDOOR' | 'OUTDOOR';
export type IdeaType = 'RESTAURANT' | 'ACTIVITY' | 'STAY';
export type TimeBlock = 'MORNING' | 'AFTERNOON' | 'EVENING';
export type EventStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED';
export type TripStatus = 'UPCOMING' | 'ACTIVE' | 'PAST';
export type EventAttendeeTargetType =
  | 'EVERYONE_CURRENT'
  | 'EVERYONE_INCLUDING_FUTURE'
  | 'SPECIFIC_MEMBERS';

export type EventLinkKind = 'WEBSITE' | 'RESERVATION' | 'TICKETS' | 'MENU' | 'BOOKING' | 'OTHER';

export interface EventLink {
  id: string;
  /** An http(s) address (rules). */
  url: string;
  /** "Reservation", "yelp.com": from the address, renameable, at most 40 characters. */
  label: string;
  kind: EventLinkKind;
  preview: LinkPreview | null;
  /** The website a place pick filled in. */
  isFromGoogleMaps: boolean;
}

export interface TransitDetailsBase {
  notes: string | null;
  /** A duration (ms), not a point in time. */
  estimatedTravelTimeMs: number | null;
}

/** `null` start/end means "from the previous event" / "to the next event". */
export interface PointToPointTransitDetails extends TransitDetailsBase {
  startLocation: string | null;
  endLocation: string | null;
}

export interface FlightTransitDetails extends TransitDetailsBase {
  airline: string | null;
  airlineIataCode: string | null;
  airlineIcaoCode: string | null;
  flightNumber: string | null;
  confirmationCode: string | null;
  departureAirportCode: string | null;
  arrivalAirportCode: string | null;
}

export interface DriveTransitDetails extends PointToPointTransitDetails {
  vehicleInfo: string | null;
}

export interface FerryTransitDetails extends TransitDetailsBase {
  operator: string | null;
  confirmationCode: string | null;
  departurePort: string | null;
  arrivalPort: string | null;
}

export interface TrainTransitDetails extends TransitDetailsBase {
  operator: string | null;
  trainNumber: string | null;
  confirmationCode: string | null;
  departureStation: string | null;
  arrivalStation: string | null;
}

export type WalkTransitDetails = PointToPointTransitDetails;

export interface BikeTransitDetails extends PointToPointTransitDetails {
  operator: string | null;
}

export interface ScooterTransitDetails extends PointToPointTransitDetails {
  operator: string | null;
}

export interface OtherTransitDetails extends TransitDetailsBase {
  customFields: Record<string, string> | null;
}

/** Which variant applies is read off the sibling `transitType`. */
export type TransitDetails =
  | FlightTransitDetails
  | DriveTransitDetails
  | FerryTransitDetails
  | TrainTransitDetails
  | WalkTransitDetails
  | BikeTransitDetails
  | ScooterTransitDetails
  | OtherTransitDetails;

export interface TravelEventDetails {
  transitType: TransitType;
  transitDetails: TransitDetails | null;
}

export interface DiningEventDetails {
  mealType: MealType;
  cuisines: string[];
}

export interface ActivityEventDetails {
  settings: ActivitySetting[];
}

export type FreeTimeEventDetails = Record<string, never>;

export type EventDetails =
  | TravelEventDetails
  | DiningEventDetails
  | ActivityEventDetails
  | FreeTimeEventDetails;

export interface EventFieldChange {
  field:
    | 'startAt'
    | 'endAt'
    | 'startTime'
    | 'endTime'
    | 'arriveByTime'
    | 'locationName'
    | 'dayIndex'
    | 'endDayIndex';
  previousValue: number | string | null;
  changedBy: string;
  changedAt: number;
}

export interface EventChangeSnapshot {
  changes: EventFieldChange[];
  latestChangedBy: string;
  latestChangedAt: number;
}

export type HoursSource = 'GOOGLE_MAPS' | 'TYPED';

/** One opening span from Google Maps, held only while a form is open and never stored: days 0 (Sunday) to 6, "HH:mm", no close for around the clock. */
export interface OpeningPeriod {
  openDay: number;
  openTime: string;
  closeDay: number | null;
  closeTime: string | null;
}

export interface TimelineEvent {
  id: string;
  tripId: string;
  eventType: EventType;
  /** The person's own name for an `OTHER` event ("Spa day"); `null` otherwise. Absent on events saved before it existed. */
  customTypeLabel: string | null;
  /** `null` means "no specific day" (`RELATIVE` trips only). `dayIndex` and `endDayIndex` are both set or both null. */
  dayIndex: number | null;
  endDayIndex: number | null;
  title: string;
  /** @deprecated `ABSOLUTE` trips only (`null` on `RELATIVE` ones) — superseded by `dayIndex` + `startTime`. */
  startAt: number | null;
  /** @deprecated `ABSOLUTE` trips only — superseded by `endDayIndex` + `endTime`. */
  endAt: number | null;
  /** "HH:mm" wall-clock time on `dayIndex`, floating — shown the same to every viewer. `RELATIVE` trips only. */
  startTime: string | null;
  /** A part of day kept as a word, never a clock time. Set only while `startTime` is `null`; absent on events saved before it existed. */
  partOfDay: TimeBlock | null;
  endTime: string | null;
  /** Zone override for this event's start (and its end, unless `endTimezone` says otherwise); `null` uses the trip's `timezone`. */
  timezone: string | null;
  /** Zone the end time is in when it differs from the start's, like a flight landing in another zone;
   * `null` means the same zone as the start. Absent on events saved before it existed. */
  endTimezone: string | null;
  locationName: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  eventDetails: EventDetails | null;
  notes: string | null;
  /** Who this event is for. `SPECIFIC_MEMBERS`/`EVERYONE_CURRENT` snapshot their
   * members into `assignedMemberIds`; `EVERYONE_INCLUDING_FUTURE` resolves dynamically
   * against the trip's current members instead. */
  attendeeTargetType: EventAttendeeTargetType;
  assignedMemberIds: string[];
  /** Venue open/close time for the event's day, as "HH:mm" — e.g. a museum's hours. */
  venueOpenTime: string | null;
  venueCloseTime: string | null;
  /** Where the venue hours came from, so the details can say "From Google Maps"; `TYPED` once the person edits them. Absent on events saved before it existed. */
  hoursSource: HoursSource | null;
  /** The weekday (0 Sunday to 6) Google's hours were filled for, so a stop moved to another day doesn't pass them off as that day's; `null` for typed hours. Absent on events saved before it existed. */
  hoursWeekday: number | null;
  /** "HH:mm" when the group wants to be there, on `dayIndex` and in the start's zone, strictly before `startTime`.
   * Dining and activities on `RELATIVE` trips only. Absent on events saved before it existed. */
  arriveByTime: string | null;
  /** Why they want to be early; only set alongside `arriveByTime`. */
  arriveByNote: string | null;
  changeHistory: EventChangeSnapshot[];
  place: PlaceRef | null;
  /** Up to 10, in order. Read through `readEventLinks`, which falls back to the deprecated single link. Absent on events saved before it existed. */
  links: EventLink[];
  /** @deprecated Read through `readEventLinks`; written null. */
  linkUrl: string | null;
  /** @deprecated Read through `readEventLinks`; written null. */
  linkPreview: LinkPreview | null;
  /** @deprecated Read through `readEventLinks`; written null. */
  linkKind: EventLinkKind | null;
  /** @deprecated Still written for travel until travel is rebuilt; outings replace non-travel groups. */
  groupLabel: string | null;
  /** @deprecated Still written for travel until travel is rebuilt; outings replace non-travel stacks. */
  stackLabel: string | null;
  /** The `OUTING` event this event is a stop of; `null` on everything else. Absent on events saved before it existed. */
  outingId: string | null;
  /** 0-based order among the outing's stops; set only with `outingId`. Absent on events saved before it existed. */
  outingOrder: number | null;
  /** Minutes before `startAt` to send a reminder. Always a real value (defaults to
   * `DEFAULT_REMINDER_MINUTES_BEFORE`) — an event with no reminder configured yet
   * reads as "default lead time, enabled" rather than "no reminder." */
  reminderMinutesBefore: number;
  /** Whether the reminder is active; `false` disables it without losing the chosen lead time. */
  reminderEnabled: boolean;
  /** Id of the currently-scheduled `reminders/{id}` doc, or `null` if none is scheduled. */
  reminderId: string | null;
  /** Superseded by an accepted suggestion, or manually archived once the trip is live —
   * excluded from the default Timeline view. */
  isArchived: boolean;
  /** Who archived this event and when — cleared back to `null` on unarchive, so these only
   * ever describe the current archived state, not archive history. */
  archivedBy: string | null;
  archivedAt: number | null;
  /** uid -> ms timestamp of when that member last viewed this event, used to flag
   * unseen post-start creations/edits in the Overview section. */
  seenBy: Record<string, number>;
  /** The latest "I'm in": who joined and when, so the author hears of it. Cleared when that member leaves. */
  lastJoin: EventJoin | null;
  /** Votes to keep the event as it is over its Other options: uid → when they voted. Read with `?? {}`; always `{}` on a placeholder. */
  keepVotes: Record<string, number> | null;
  /** A time held for something not chosen yet: a day and a time, part of day or meal, and no place. `null` reads as false; absent on events saved before it existed. */
  isPlaceholder: boolean | null;
  /** Where a placeholder's place should be looked for ("downtown"); cleared once it is decided. Absent on events saved before it existed. */
  placeholderArea: PlaceholderArea | null;
  /** An emoji from `EVENT_MARK_EMOJI` the person chose as this event's mark; `null` uses the default icon. Absent on events saved before it existed. */
  markEmoji: string | null;
  /** `false` keeps the event's photo off the route so its emoji or icon shows; `null` reads as true. Absent on events saved before it existed. */
  showPhotoOnRoute: boolean | null;
  /** How the group gets here from the stop before it (or from the stay, for a day's first stop). It holds only while `fromEventId` is still that stop; otherwise the distance default applies. `null` uses the default. Absent on events saved before it existed. */
  travelFromPrevious: StoredLeg | null;
  /** "Stop at the stay first" on the way here: the minutes spent there, `0` for a quick stop; `null` goes straight. Absent on events saved before it existed. */
  viaStayMinutes: number | null;
  /** What to wear, in the person's words ("Smart casual"), at most `ATTIRE_MAX_LENGTH` characters; Food & drink and Activity only, `null` otherwise. Absent on events saved before it existed. */
  attire: string | null;
  /** Marks a write that is part of a batch (a shift, a selection, an undo) so History shows it as one row. `null` on a single change; absent on items saved before History. */
  historyBatchId: string | null;
  historyBatchKind: HistoryBatchKind | null;
  /** The entry or batch an undo or redo acts on. */
  historyRelatedId: string | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

export interface PlaceholderArea {
  label: string;
  latitude: number | null;
  longitude: number | null;
}

export interface EventJoin {
  uid: string;
  at: number;
}

/** @deprecated Superseded by Other options: nothing new is written here, and a pending one is shown
 * and handled as an Other option. */
export interface EventSuggestion {
  id: string;
  tripId: string;
  eventId: string;
  suggestedTitle: string;
  /** @deprecated `ABSOLUTE` trips only (`null` on `RELATIVE` ones) — superseded by `suggestedDayIndex` + `suggestedStartTime`. */
  suggestedStartAt: number | null;
  /** @deprecated `ABSOLUTE` trips only — superseded by `suggestedEndTime`. */
  suggestedEndAt: number | null;
  /** `RELATIVE` trips: the suggested day and "HH:mm" times (the end is on the same day). */
  suggestedDayIndex: number | null;
  suggestedStartTime: string | null;
  suggestedEndTime: string | null;
  suggestedLocationName: string | null;
  suggestedAddress: string | null;
  suggestedLatitude: number | null;
  suggestedLongitude: number | null;
  suggestedPlace: PlaceRef | null;
  note: string | null;
  upvotedBy: string[];
  createdBy: string;
  createdAt: number;
}

/** Another choice for an event (Other options), which the group votes on and an Admin can swap in.
 * Time fields are `null` when it keeps the event's time; `dayIndex` is `null` when it keeps the day. */
export interface EventOption {
  id: string;
  tripId: string;
  eventId: string;
  title: string;
  locationName: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  place: PlaceRef | null;
  /** `RELATIVE` trips: a different day and "HH:mm" times. */
  dayIndex: number | null;
  startTime: string | null;
  endTime: string | null;
  /** `ABSOLUTE` trips: a different start and end. */
  startAt: number | null;
  endAt: number | null;
  note: string | null;
  /** uid → when they voted. One vote per person across an event's options and its `keepVotes`. */
  votes: Record<string, number>;
  /** The idea this option came from, whose `convertedToEntityId` is this option's id. */
  ideaId: string | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

export type AnnouncementSeverity = 'INFO' | 'HEADS_UP' | 'URGENT';

export interface Announcement {
  id: string;
  tripId: string;
  severity: AnnouncementSeverity;
  title: string;
  body: string;
  expiresAt: number | null;
  /** Whether posting it pushed the trip. `null` on announcements from before the choice existed, which all pushed. */
  sendPush: boolean | null;
  /** uid -> ms timestamp of when that member dismissed this announcement for themselves —
   * it stays live for everyone else until it expires or an admin deletes it. */
  dismissedBy: Record<string, number>;
  createdBy: string;
  createdAt: number;
}

/** Shared by ideas that happen once, on one day, at roughly one time of day. */
export interface SingleOccasionIdeaDetails {
  /** `dayIndex` values; empty means no day preference. */
  suggestedDays: number[];
  suggestedTimeBlocks: TimeBlock[];
}

export interface RestaurantIdeaDetails extends SingleOccasionIdeaDetails {
  cuisines: string[];
}

export interface ActivityIdeaDetails extends SingleOccasionIdeaDetails {
  settings: ActivitySetting[];
}

export type IdeaDetails = RestaurantIdeaDetails | ActivityIdeaDetails;

/** A place or thing a member suggests for the trip — anyone on the trip can post one and
 * vote on it at any time. */
export interface StayIdeaDetails {
  candidate: CompareCandidate;
  /** Nights are counted from 0; both `null` means every night of the trip. */
  firstNightIndex: number | null;
  lastNightIndex: number | null;
}

export interface TripIdea {
  id: string;
  tripId: string;
  ideaType: IdeaType;
  title: string;
  notes: string | null;
  linkUrl: string | null;
  ideaDetails: IdeaDetails | null;
  /** A stay idea's price, facts and the nights it is for. `null` on other ideas and on older documents. */
  stay: StayIdeaDetails | null;
  addedByUid: string;
  voterUids: string[];
  /** The timeline event this idea became, once converted. */
  convertedToEntityId: string | null;
  createdAt: number;
  lastEditedAt: number;
}

/** What a to-do's `completeByDayIndex` follows: its own day, or the day of the event it is linked to. */
export type ChecklistDueRule = 'DAY' | 'BEFORE_EVENT';

export interface ChecklistItem {
  id: string;
  tripId: string;
  title: string;
  category: ChecklistCategory;
  customCategoryLabel: string | null;
  note: string | null;
  completeByDayIndex: number | null;
  assignedToUids: string[];
  isCompleted: boolean;
  markedCompletedByUid: string | null;
  markedCompletedAt: number | null;
  /** The event, stay or rental this item is a to-do for ("book tickets"). Older documents lack it. */
  linkedTo: ExpenseLink | null;
  /** `BEFORE_EVENT`: due at the linked event's arrive-by or start, with `completeByDayIndex` kept on the event's day by the server.
   * `null` reads as `DAY` when there is a due day. Absent on older documents. */
  dueRule: ChecklistDueRule | null;
  /** When the event a `BEFORE_EVENT` to-do was due before was archived or deleted; the last day stays in `completeByDayIndex`. Absent on older documents. */
  eventRemovedAt: number | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

/** A member's own settings for one trip, private to them. */
export interface TripMemberPrefs {
  tripId: string;
  /** When they finished or put away the welcome card; null while it is open. */
  welcomeClosedAt: number | null;
  /** When this Admin tapped "Not yet" on "Time to plan?", and the signs showing then. */
  timeToPlanDismissedAt: number | null;
  timeToPlanDismissedSigns: TimeToPlanSign[] | null;
  /** When they tapped Not now on the Wallet offer; null while it is open. */
  walletOfferClosedAt: number | null;
  /** When their Wallet card was last downloaded; null until the first time. */
  walletCardAddedAt: number | null;
  updatedAt: number;
}

/** One person's own settings across every trip, private to them. */
export interface WaypointPersonPrefs {
  /** Where Navigate opens; null until they pick. */
  mapsApp: MapsApp | null;
  updatedAt: number;
}

export type TimeToPlanSign = 'soon' | 'votes';

/** Why several writes belong to one History row. */
export type HistoryBatchKind =
  | 'SHIFT'
  | 'SELECTION'
  | 'IDEAS_TO_PLAN'
  | 'START_PLANNING'
  | 'RESTORE'
  | 'SHIFT_DATES'
  | 'UNDO'
  | 'REDO';

/** A traveller's journey to the trip (`THERE`), from it (`HOME`), or a booked flight or boat between two stops (`BETWEEN`). */
export type TravelDirection = 'THERE' | 'HOME' | 'BETWEEN';
export type TravelWay = 'FLYING' | 'DRIVING' | 'TRAIN_OR_BUS' | 'BOAT' | 'LIVES_THERE' | 'NOT_SURE';
export type TravelLegKind = 'FLIGHT' | 'DRIVE' | 'TRAIN' | 'BUS' | 'BOAT';

export interface TravelEnd {
  label: string;
  code: string | null;
  placeId: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface TravelFlight {
  airlineIata: string;
  flightNumber: string;
  flightKey: string;
}

/** Times are trip-relative: a day index and a floating `HH:mm`, zone `null` meaning the trip's. */
export interface TravelLeg {
  id: string;
  kind: TravelLegKind;
  from: TravelEnd | null;
  to: TravelEnd | null;
  departDayIndex: number | null;
  departTime: string | null;
  departZone: string | null;
  arriveDayIndex: number | null;
  arriveTime: string | null;
  arriveZone: string | null;
  flight: TravelFlight | null;
  operator: string | null;
  confirmationCode: string | null;
}

/** One journey; a car or a flight can hold several people. */
export interface TravelInfo {
  id: string;
  tripId: string;
  direction: TravelDirection;
  way: TravelWay;
  travellerIds: string[];
  legs: TravelLeg[];
  betweenStops: { fromEventId: string; toEventId: string } | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

export type FlightStatusWord = 'SCHEDULED' | 'DELAYED' | 'DEPARTED' | 'LANDED' | 'CANCELLED' | 'DIVERTED';

/** A flight's latest status for one day, kept by the server at `apps/waypoint/trips/{tripId}/flights/{flightKey}_{date}`; instants are epoch ms. */
export interface TripFlightStatus {
  id: string;
  tripId: string;
  flightKey: string;
  airlineIata: string;
  flightNumber: string;
  date: string;
  legDepartAt: number | null;
  legArriveAt: number | null;
  status: FlightStatusWord | null;
  departAt: number | null;
  arriveAt: number | null;
  departDelayMinutes: number | null;
  arriveDelayMinutes: number | null;
  checks: number;
  failures: number;
  lastFailure: FlightStatusFailure | null;
  checkedAt: number | null;
  nextRefreshAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface FlightStatusFailure {
  kind: string;
  status: number | null;
  at: number;
}

export interface FlightAirport {
  iata: string | null;
  name: string | null;
  city: string | null;
  zone: string | null;
}

/** One flight the lookup found; instants are epoch ms. */
export interface FoundFlight {
  airlineIata: string;
  flightNumber: string;
  operatingIdent: string | null;
  origin: FlightAirport | null;
  destination: FlightAirport | null;
  scheduledDepartAt: number | null;
  estimatedDepartAt: number | null;
  actualDepartAt: number | null;
  scheduledArriveAt: number | null;
  estimatedArriveAt: number | null;
  actualArriveAt: number | null;
  status: FlightStatusWord | null;
  departDelayMinutes: number | null;
  arriveDelayMinutes: number | null;
}

export type FlightLookupSkip = 'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'TOO_FAR' | 'FAILED';

export interface FlightLookupResult {
  flights: FoundFlight[];
  skipped: FlightLookupSkip | null;
}

export type HistoryItemKind = 'EVENT' | 'STAY' | 'RENTAL' | 'TRAVEL';

export type HistoryChangeKind = 'ADDED' | 'CHANGED' | 'ARCHIVED' | 'UNARCHIVED' | 'DELETED';

/** A tracked field's value as History stores it: what the plan needs to be drawn again. */
export type TrackedValue = string | number | boolean | string[] | null;

/** One write to an event, stay or rental, kept by the history trigger at `apps/waypoint/trips/{tripId}/history/{cloudEventId}`. */
export interface TripHistoryEntry {
  id: string;
  tripId: string;
  itemKind: HistoryItemKind;
  itemId: string;
  /** The item's name when it was written (the name before, for a delete). */
  itemTitle: string;
  change: HistoryChangeKind;
  /** The tracked fields this write changed; every tracked field for an add or a delete. */
  changedFields: string[];
  /** Tracked fields before the write; `null` for an add. */
  before: Record<string, TrackedValue> | null;
  /** Tracked fields after the write; `null` for a delete. */
  after: Record<string, TrackedValue> | null;
  by: string;
  at: number;
  batchId: string | null;
  batchKind: HistoryBatchKind | null;
  relatedId: string | null;
}

export type TripVersionKind = 'NAMED' | 'BEFORE_RESTORE';

/** A moment in History someone named, at `apps/waypoint/trips/{tripId}/versions/{id}`; the plan at `at` is worked out from the entries. */
export interface TripVersion {
  id: string;
  tripId: string;
  kind: TripVersionKind;
  name: string;
  at: number;
  createdBy: string;
  createdAt: number;
}
