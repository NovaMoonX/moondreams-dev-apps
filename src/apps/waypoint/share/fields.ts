import type { ShareDecision } from '@/lib/connections/fieldDecisions';
import type {
  TripMember,
  TripCity,
  TripSpace,
  TripJoinRequest,
  TripEmailInvite,
  TripUidInvite,
  StayFieldChange,
  StayChangeSnapshot,
  Stay,
  Rental,
  EarlyPayment,
  ExpenseLink,
  RepaidLogEntry,
  RepaidStatus,
  TripExpense,
  PersonalExpense,
  TransitDetailsBase,
  PointToPointTransitDetails,
  FlightTransitDetails,
  DriveTransitDetails,
  FerryTransitDetails,
  TrainTransitDetails,
  BikeTransitDetails,
  ScooterTransitDetails,
  OtherTransitDetails,
  TravelEventDetails,
  DiningEventDetails,
  ActivityEventDetails,
  EventFieldChange,
  EventJoin,
  PlaceholderArea,
  EventChangeSnapshot,
  EventLink,
  TimelineEvent,
  EventSuggestion,
  EventOption,
  Announcement,
  SingleOccasionIdeaDetails,
  RestaurantIdeaDetails,
  ActivityIdeaDetails,
  StayIdeaDetails,
  TripIdea,
  ChecklistItem,
  TripMemberPrefs,
  WaypointPersonPrefs,
  TripHistoryEntry,
  TripVersion,
  TravelEnd,
  TravelFlight,
  RouteSettings,
  StoredLeg,
  TravelLeg,
  TravelInfo,
  TripFlightStatus,
  FlightStatusFailure,
} from '@apps/waypoint/types';

const TRIP_MEMBER_FIELDS = {
  uid: 'notUseful',
  role: 'notUseful',
  joinedAt: 'notUseful',
} satisfies Record<keyof TripMember, ShareDecision>;

const TRIP_CITY_FIELDS = {
  name: 'shared',
  region: 'notUseful',
  country: 'notUseful',
  latitude: 'notUseful',
  longitude: 'notUseful',
} satisfies Record<keyof TripCity, ShareDecision>;

const TRIP_SPACE_FIELDS = {
  id: 'notUseful',
  title: 'shared',
  coverImageUrl: 'notUseful',
  startDate: 'shared',
  endDate: 'shared',
  defaultCurrency: 'shared',
  isArchived: 'filter',
  members: 'filter',
  inviteCode: 'never',
  sharedAlbumUrl: 'never',
  sharedAlbumSetByUid: 'never',
  sharedAlbumSetAt: 'never',
  photosAddedBy: 'never',
  timeModel: 'shared',
  timezone: 'shared',
  city: 'shared',
  noExpenseKeys: 'notUseful',
  watchedMeals: 'notUseful',
  checklistLabels: 'notUseful',
  stayCriteria: 'never',
  areDatesTentative: 'notUseful',
  tags: 'shared',
  routeSettings: 'notUseful',
  planningStartedAt: 'notUseful',
  planningStartedBy: 'notUseful',
  dateShiftStatus: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'shared',
} satisfies Record<keyof TripSpace, ShareDecision>;

const ROUTE_SETTINGS_FIELDS = {
  usualMode: 'notUseful',
  avoidTolls: 'notUseful',
  avoidHighways: 'notUseful',
} satisfies Record<keyof RouteSettings, ShareDecision>;

const STORED_LEG_FIELDS = {
  mode: 'notUseful',
  fromEventId: 'notUseful',
  typedMinutes: 'notUseful',
  travelInfoId: 'notUseful',
} satisfies Record<keyof StoredLeg, ShareDecision>;

const TRIP_JOIN_REQUEST_FIELDS = {
  uid: 'notUseful',
  tripId: 'notUseful',
  requestedAt: 'notUseful',
} satisfies Record<keyof TripJoinRequest, ShareDecision>;

const TRIP_EMAIL_INVITE_FIELDS = {
  tripId: 'never',
  email: 'never',
  role: 'never',
  invitedBy: 'never',
  invitedAt: 'never',
  declinedAt: 'never',
} satisfies Record<keyof TripEmailInvite, ShareDecision>;

const TRIP_UID_INVITE_FIELDS = {
  tripId: 'never',
  uid: 'never',
  role: 'never',
  invitedBy: 'never',
  invitedAt: 'never',
  declinedAt: 'never',
} satisfies Record<keyof TripUidInvite, ShareDecision>;

const STAY_FIELD_CHANGE_FIELDS = {
  field: 'notUseful',
  previousValue: 'notUseful',
  changedBy: 'notUseful',
  changedAt: 'notUseful',
} satisfies Record<keyof StayFieldChange, ShareDecision>;

const STAY_CHANGE_SNAPSHOT_FIELDS = {
  changes: 'notUseful',
  latestChangedBy: 'notUseful',
  latestChangedAt: 'notUseful',
} satisfies Record<keyof StayChangeSnapshot, ShareDecision>;

const STAY_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  name: 'shared',
  stayType: 'notUseful',
  address: 'shared',
  latitude: 'notUseful',
  longitude: 'notUseful',
  checkInAt: 'shared',
  checkOutAt: 'shared',
  checkInTimezone: 'shared',
  plannedArrivalAt: 'notUseful',
  plannedDepartureAt: 'notUseful',
  checkInDayIndex: 'shared',
  checkInTime: 'shared',
  checkOutDayIndex: 'shared',
  checkOutTime: 'shared',
  plannedArrivalDayIndex: 'notUseful',
  plannedArrivalTime: 'notUseful',
  plannedDepartureDayIndex: 'notUseful',
  plannedDepartureTime: 'notUseful',
  confirmationCode: 'never',
  notes: 'never',
  place: 'notUseful',
  linkUrl: 'notUseful',
  linkPreview: 'notUseful',
  changeHistory: 'notUseful',
  historyBatchId: 'notUseful',
  historyBatchKind: 'notUseful',
  historyRelatedId: 'notUseful',
  seenBy: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'shared',
} satisfies Record<keyof Stay, ShareDecision>;

const RENTAL_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  rentalType: 'notUseful',
  name: 'shared',
  vehicle: 'shared',
  carSize: 'notUseful',
  mileageAllowance: 'notUseful',
  mileageLimit: 'notUseful',
  mileageUnit: 'notUseful',
  fuelPolicy: 'notUseful',
  pickupAddress: 'shared',
  pickupLatitude: 'notUseful',
  pickupLongitude: 'notUseful',
  pickupPlace: 'notUseful',
  returnAddress: 'shared',
  returnLatitude: 'notUseful',
  returnLongitude: 'notUseful',
  returnPlace: 'notUseful',
  pickupDayIndex: 'shared',
  pickupTime: 'shared',
  returnDayIndex: 'shared',
  returnTime: 'shared',
  timezone: 'shared',
  confirmationCode: 'never',
  notes: 'never',
  linkUrl: 'notUseful',
  historyBatchId: 'notUseful',
  historyBatchKind: 'notUseful',
  historyRelatedId: 'notUseful',
  linkPreview: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'shared',
} satisfies Record<keyof Rental, ShareDecision>;

const EARLY_PAYMENT_FIELDS = {
  toUid: 'notUseful',
  amount: 'notUseful',
  paidAt: 'notUseful',
  isReturned: 'notUseful',
  returnedAt: 'notUseful',
} satisfies Record<keyof EarlyPayment, ShareDecision>;

const EXPENSE_LINK_FIELDS = {
  kind: 'notUseful',
  id: 'notUseful',
} satisfies Record<keyof ExpenseLink, ShareDecision>;

const REPAID_LOG_ENTRY_FIELDS = {
  isPaid: 'notUseful',
  byUid: 'notUseful',
  at: 'notUseful',
  isReset: 'notUseful',
} satisfies Record<keyof RepaidLogEntry, ShareDecision>;

const REPAID_STATUS_FIELDS = {
  isPaid: 'notUseful',
  paidAt: 'notUseful',
  markedByUid: 'notUseful',
  log: 'notUseful',
} satisfies Record<keyof RepaidStatus, ShareDecision>;

const TRIP_EXPENSE_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  dayIndex: 'notUseful',
  title: 'never',
  amount: 'filter',
  amountMin: 'filter',
  amountMax: 'filter',
  paidAmount: 'filter',
  currency: 'notUseful',
  isPerPerson: 'filter',
  payerUid: 'filter',
  status: 'filter',
  category: 'notUseful',
  customCategoryLabel: 'notUseful',
  targetType: 'filter',
  targetMemberIds: 'filter',
  splitAmounts: 'filter',
  paidMemberStatus: 'filter',
  earlyPayments: 'filter',
  note: 'never',
  groupLabel: 'never',
  linkedTo: 'never',
  reopenedAt: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'notUseful',
} satisfies Record<keyof TripExpense, ShareDecision>;

const PERSONAL_EXPENSE_FIELDS = {
  id: 'never',
  tripId: 'never',
  dayIndex: 'never',
  title: 'never',
  amount: 'never',
  amountMin: 'never',
  amountMax: 'never',
  currency: 'never',
  status: 'never',
  category: 'never',
  customCategoryLabel: 'never',
  note: 'never',
  reopenedAt: 'never',
  createdAt: 'never',
  lastEditedAt: 'never',
} satisfies Record<keyof PersonalExpense, ShareDecision>;

const TRANSIT_DETAILS_BASE_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
} satisfies Record<keyof TransitDetailsBase, ShareDecision>;

const POINT_TO_POINT_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  startLocation: 'notUseful',
  endLocation: 'notUseful',
} satisfies Record<keyof PointToPointTransitDetails, ShareDecision>;

const FLIGHT_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  airline: 'shared',
  airlineIataCode: 'notUseful',
  airlineIcaoCode: 'notUseful',
  flightNumber: 'shared',
  confirmationCode: 'never',
  departureAirportCode: 'shared',
  arrivalAirportCode: 'shared',
} satisfies Record<keyof FlightTransitDetails, ShareDecision>;

const DRIVE_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  startLocation: 'notUseful',
  endLocation: 'notUseful',
  vehicleInfo: 'notUseful',
} satisfies Record<keyof DriveTransitDetails, ShareDecision>;

const FERRY_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  operator: 'shared',
  confirmationCode: 'never',
  departurePort: 'shared',
  arrivalPort: 'shared',
} satisfies Record<keyof FerryTransitDetails, ShareDecision>;

const TRAIN_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  operator: 'shared',
  trainNumber: 'shared',
  confirmationCode: 'never',
  departureStation: 'shared',
  arrivalStation: 'shared',
} satisfies Record<keyof TrainTransitDetails, ShareDecision>;

const BIKE_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  startLocation: 'notUseful',
  endLocation: 'notUseful',
  operator: 'notUseful',
} satisfies Record<keyof BikeTransitDetails, ShareDecision>;

const SCOOTER_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  startLocation: 'notUseful',
  endLocation: 'notUseful',
  operator: 'notUseful',
} satisfies Record<keyof ScooterTransitDetails, ShareDecision>;

const OTHER_TRANSIT_DETAILS_FIELDS = {
  notes: 'never',
  estimatedTravelTimeMs: 'notUseful',
  customFields: 'notUseful',
} satisfies Record<keyof OtherTransitDetails, ShareDecision>;

const TRAVEL_EVENT_DETAILS_FIELDS = {
  transitType: 'shared',
  transitDetails: 'shared',
} satisfies Record<keyof TravelEventDetails, ShareDecision>;

const DINING_EVENT_DETAILS_FIELDS = {
  mealType: 'notUseful',
  cuisines: 'notUseful',
} satisfies Record<keyof DiningEventDetails, ShareDecision>;

const ACTIVITY_EVENT_DETAILS_FIELDS = {
  settings: 'notUseful',
} satisfies Record<keyof ActivityEventDetails, ShareDecision>;

const EVENT_FIELD_CHANGE_FIELDS = {
  field: 'notUseful',
  previousValue: 'notUseful',
  changedBy: 'notUseful',
  changedAt: 'notUseful',
} satisfies Record<keyof EventFieldChange, ShareDecision>;

const EVENT_CHANGE_SNAPSHOT_FIELDS = {
  changes: 'notUseful',
  latestChangedBy: 'notUseful',
  latestChangedAt: 'notUseful',
} satisfies Record<keyof EventChangeSnapshot, ShareDecision>;

const EVENT_LINK_FIELDS = {
  id: 'notUseful',
  url: 'shared',
  label: 'shared',
  kind: 'shared',
  preview: 'notUseful',
  isFromGoogleMaps: 'notUseful',
} satisfies Record<keyof EventLink, ShareDecision>;

const TIMELINE_EVENT_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  eventType: 'shared',
  customTypeLabel: 'shared',
  dayIndex: 'shared',
  endDayIndex: 'shared',
  title: 'shared',
  startAt: 'shared',
  endAt: 'shared',
  startTime: 'shared',
  partOfDay: 'shared',
  endTime: 'shared',
  timezone: 'shared',
  endTimezone: 'shared',
  locationName: 'shared',
  address: 'shared',
  latitude: 'notUseful',
  longitude: 'notUseful',
  eventDetails: 'shared',
  notes: 'never',
  attendeeTargetType: 'filter',
  assignedMemberIds: 'filter',
  venueOpenTime: 'shared',
  venueCloseTime: 'shared',
  arriveByTime: 'shared',
  arriveByNote: 'shared',
  changeHistory: 'notUseful',
  place: 'notUseful',
  links: 'shared',
  linkUrl: 'shared',
  linkPreview: 'notUseful',
  linkKind: 'shared',
  groupLabel: 'notUseful',
  stackLabel: 'notUseful',
  outingId: 'shared',
  outingOrder: 'shared',
  reminderMinutesBefore: 'notUseful',
  reminderEnabled: 'notUseful',
  reminderId: 'notUseful',
  isArchived: 'filter',
  archivedBy: 'notUseful',
  archivedAt: 'notUseful',
  seenBy: 'notUseful',
  lastJoin: 'notUseful',
  keepVotes: 'never',
  isPlaceholder: 'shared',
  historyBatchId: 'notUseful',
  historyBatchKind: 'notUseful',
  historyRelatedId: 'notUseful',
  placeholderArea: 'notUseful',
  markEmoji: 'notUseful',
  showPhotoOnRoute: 'notUseful',
  travelFromPrevious: 'notUseful',
  viaStayMinutes: 'notUseful',
  attire: 'shared',
  hoursSource: 'notUseful',
  hoursWeekday: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'shared',
} satisfies Record<keyof TimelineEvent, ShareDecision>;

const EVENT_SUGGESTION_FIELDS = {
  id: 'never',
  tripId: 'never',
  eventId: 'never',
  suggestedTitle: 'never',
  suggestedStartAt: 'never',
  suggestedEndAt: 'never',
  suggestedDayIndex: 'never',
  suggestedStartTime: 'never',
  suggestedEndTime: 'never',
  suggestedLocationName: 'never',
  suggestedAddress: 'never',
  suggestedLatitude: 'never',
  suggestedLongitude: 'never',
  suggestedPlace: 'never',
  note: 'never',
  upvotedBy: 'never',
  createdBy: 'never',
  createdAt: 'never',
} satisfies Record<keyof EventSuggestion, ShareDecision>;

const EVENT_OPTION_FIELDS = {
  id: 'never',
  tripId: 'never',
  eventId: 'never',
  title: 'never',
  locationName: 'never',
  address: 'never',
  latitude: 'never',
  longitude: 'never',
  place: 'never',
  dayIndex: 'never',
  startTime: 'never',
  endTime: 'never',
  startAt: 'never',
  endAt: 'never',
  note: 'never',
  votes: 'never',
  ideaId: 'never',
  createdBy: 'never',
  createdAt: 'never',
  lastEditedAt: 'never',
} satisfies Record<keyof EventOption, ShareDecision>;

const ANNOUNCEMENT_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  severity: 'notUseful',
  title: 'shared',
  body: 'shared',
  expiresAt: 'notUseful',
  sendPush: 'notUseful',
  dismissedBy: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'shared',
} satisfies Record<keyof Announcement, ShareDecision>;

const SINGLE_OCCASION_IDEA_DETAILS_FIELDS = {
  suggestedDays: 'notUseful',
  suggestedTimeBlocks: 'notUseful',
} satisfies Record<keyof SingleOccasionIdeaDetails, ShareDecision>;

const RESTAURANT_IDEA_DETAILS_FIELDS = {
  suggestedDays: 'notUseful',
  suggestedTimeBlocks: 'notUseful',
  cuisines: 'notUseful',
} satisfies Record<keyof RestaurantIdeaDetails, ShareDecision>;

const ACTIVITY_IDEA_DETAILS_FIELDS = {
  suggestedDays: 'notUseful',
  suggestedTimeBlocks: 'notUseful',
  settings: 'notUseful',
} satisfies Record<keyof ActivityIdeaDetails, ShareDecision>;

const STAY_IDEA_DETAILS_FIELDS = {
  candidate: 'never',
  firstNightIndex: 'never',
  lastNightIndex: 'never',
} satisfies Record<keyof StayIdeaDetails, ShareDecision>;

const TRIP_IDEA_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  ideaType: 'notUseful',
  title: 'shared',
  notes: 'shared',
  linkUrl: 'shared',
  ideaDetails: 'notUseful',
  stay: 'never',
  addedByUid: 'notUseful',
  voterUids: 'notUseful',
  convertedToEntityId: 'notUseful',
  createdAt: 'shared',
  lastEditedAt: 'notUseful',
} satisfies Record<keyof TripIdea, ShareDecision>;

const CHECKLIST_ITEM_FIELDS = {
  id: 'notUseful',
  tripId: 'filter',
  title: 'shared',
  category: 'shared',
  customCategoryLabel: 'shared',
  note: 'never',
  completeByDayIndex: 'shared',
  assignedToUids: 'shared',
  isCompleted: 'shared',
  markedCompletedByUid: 'notUseful',
  markedCompletedAt: 'notUseful',
  linkedTo: 'notUseful',
  dueRule: 'notUseful',
  eventRemovedAt: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'shared',
} satisfies Record<keyof ChecklistItem, ShareDecision>;

const EVENT_JOIN_FIELDS = {
  uid: 'notUseful',
  at: 'notUseful',
} satisfies Record<keyof EventJoin, ShareDecision>;

const PLACEHOLDER_AREA_FIELDS = {
  label: 'notUseful',
  latitude: 'notUseful',
  longitude: 'notUseful',
} satisfies Record<keyof PlaceholderArea, ShareDecision>;

const TRIP_MEMBER_PREFS_FIELDS = {
  tripId: 'never',
  welcomeClosedAt: 'never',
  timeToPlanDismissedAt: 'never',
  timeToPlanDismissedSigns: 'never',
  walletOfferClosedAt: 'never',
  walletCardAddedAt: 'never',
  updatedAt: 'never',
} satisfies Record<keyof TripMemberPrefs, ShareDecision>;

const WAYPOINT_PERSON_PREFS_FIELDS = {
  mapsApp: 'never',
  updatedAt: 'never',
} satisfies Record<keyof WaypointPersonPrefs, ShareDecision>;

const TRIP_HISTORY_ENTRY_FIELDS = {
  id: 'never',
  tripId: 'never',
  itemKind: 'never',
  itemId: 'never',
  itemTitle: 'never',
  change: 'never',
  changedFields: 'never',
  before: 'never',
  after: 'never',
  by: 'never',
  at: 'never',
  batchId: 'never',
  batchKind: 'never',
  relatedId: 'never',
} satisfies Record<keyof TripHistoryEntry, ShareDecision>;

const TRIP_VERSION_FIELDS = {
  id: 'never',
  tripId: 'never',
  kind: 'never',
  name: 'never',
  at: 'never',
  createdBy: 'never',
  createdAt: 'never',
} satisfies Record<keyof TripVersion, ShareDecision>;

const TRAVEL_END_FIELDS = {
  label: 'shared',
  code: 'shared',
  placeId: 'notUseful',
  latitude: 'notUseful',
  longitude: 'notUseful',
} satisfies Record<keyof TravelEnd, ShareDecision>;

const TRAVEL_FLIGHT_FIELDS = {
  airlineIata: 'shared',
  flightNumber: 'shared',
  flightKey: 'notUseful',
} satisfies Record<keyof TravelFlight, ShareDecision>;

const TRAVEL_LEG_FIELDS = {
  id: 'notUseful',
  kind: 'notUseful',
  from: 'shared',
  to: 'shared',
  departDayIndex: 'shared',
  departTime: 'shared',
  departZone: 'shared',
  arriveDayIndex: 'shared',
  arriveTime: 'shared',
  arriveZone: 'shared',
  flight: 'shared',
  operator: 'shared',
  confirmationCode: 'never',
} satisfies Record<keyof TravelLeg, ShareDecision>;

const TRAVEL_INFO_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  direction: 'filter',
  way: 'shared',
  travellerIds: 'filter',
  legs: 'shared',
  betweenStops: 'notUseful',
  createdBy: 'notUseful',
  createdAt: 'notUseful',
  lastEditedAt: 'shared',
} satisfies Record<keyof TravelInfo, ShareDecision>;

const TRIP_FLIGHT_STATUS_FIELDS = {
  id: 'notUseful',
  tripId: 'notUseful',
  flightKey: 'notUseful',
  airlineIata: 'notUseful',
  flightNumber: 'notUseful',
  date: 'notUseful',
  legDepartAt: 'notUseful',
  legArriveAt: 'notUseful',
  status: 'notUseful',
  departAt: 'notUseful',
  arriveAt: 'notUseful',
  departDelayMinutes: 'notUseful',
  arriveDelayMinutes: 'notUseful',
  checks: 'notUseful',
  failures: 'notUseful',
  lastFailure: 'notUseful',
  checkedAt: 'notUseful',
  nextRefreshAt: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
} satisfies Record<keyof TripFlightStatus, ShareDecision>;

const FLIGHT_STATUS_FAILURE_FIELDS = {
  kind: 'notUseful',
  status: 'notUseful',
  at: 'notUseful',
} satisfies Record<keyof FlightStatusFailure, ShareDecision>;

/** What waypoint lets Helm read, per stored field; an added, removed or renamed field fails the typecheck until it is decided here. */
export const SHARE_FIELDS = {
  TripMember: TRIP_MEMBER_FIELDS,
  TripCity: TRIP_CITY_FIELDS,
  TripSpace: TRIP_SPACE_FIELDS,
  TripJoinRequest: TRIP_JOIN_REQUEST_FIELDS,
  TripEmailInvite: TRIP_EMAIL_INVITE_FIELDS,
  TripUidInvite: TRIP_UID_INVITE_FIELDS,
  StayFieldChange: STAY_FIELD_CHANGE_FIELDS,
  StayChangeSnapshot: STAY_CHANGE_SNAPSHOT_FIELDS,
  Stay: STAY_FIELDS,
  Rental: RENTAL_FIELDS,
  EarlyPayment: EARLY_PAYMENT_FIELDS,
  ExpenseLink: EXPENSE_LINK_FIELDS,
  RepaidLogEntry: REPAID_LOG_ENTRY_FIELDS,
  RepaidStatus: REPAID_STATUS_FIELDS,
  TripExpense: TRIP_EXPENSE_FIELDS,
  PersonalExpense: PERSONAL_EXPENSE_FIELDS,
  TransitDetailsBase: TRANSIT_DETAILS_BASE_FIELDS,
  PointToPointTransitDetails: POINT_TO_POINT_TRANSIT_DETAILS_FIELDS,
  FlightTransitDetails: FLIGHT_TRANSIT_DETAILS_FIELDS,
  DriveTransitDetails: DRIVE_TRANSIT_DETAILS_FIELDS,
  FerryTransitDetails: FERRY_TRANSIT_DETAILS_FIELDS,
  TrainTransitDetails: TRAIN_TRANSIT_DETAILS_FIELDS,
  BikeTransitDetails: BIKE_TRANSIT_DETAILS_FIELDS,
  ScooterTransitDetails: SCOOTER_TRANSIT_DETAILS_FIELDS,
  OtherTransitDetails: OTHER_TRANSIT_DETAILS_FIELDS,
  TravelEventDetails: TRAVEL_EVENT_DETAILS_FIELDS,
  DiningEventDetails: DINING_EVENT_DETAILS_FIELDS,
  ActivityEventDetails: ACTIVITY_EVENT_DETAILS_FIELDS,
  EventFieldChange: EVENT_FIELD_CHANGE_FIELDS,
  EventChangeSnapshot: EVENT_CHANGE_SNAPSHOT_FIELDS,
  EventLink: EVENT_LINK_FIELDS,
  TimelineEvent: TIMELINE_EVENT_FIELDS,
  EventJoin: EVENT_JOIN_FIELDS,
  PlaceholderArea: PLACEHOLDER_AREA_FIELDS,
  EventSuggestion: EVENT_SUGGESTION_FIELDS,
  EventOption: EVENT_OPTION_FIELDS,
  Announcement: ANNOUNCEMENT_FIELDS,
  SingleOccasionIdeaDetails: SINGLE_OCCASION_IDEA_DETAILS_FIELDS,
  RestaurantIdeaDetails: RESTAURANT_IDEA_DETAILS_FIELDS,
  ActivityIdeaDetails: ACTIVITY_IDEA_DETAILS_FIELDS,
  StayIdeaDetails: STAY_IDEA_DETAILS_FIELDS,
  TripIdea: TRIP_IDEA_FIELDS,
  ChecklistItem: CHECKLIST_ITEM_FIELDS,
  TripMemberPrefs: TRIP_MEMBER_PREFS_FIELDS,
  WaypointPersonPrefs: WAYPOINT_PERSON_PREFS_FIELDS,
  TripHistoryEntry: TRIP_HISTORY_ENTRY_FIELDS,
  TripVersion: TRIP_VERSION_FIELDS,
  TravelEnd: TRAVEL_END_FIELDS,
  TravelFlight: TRAVEL_FLIGHT_FIELDS,
  TravelLeg: TRAVEL_LEG_FIELDS,
  StoredLeg: STORED_LEG_FIELDS,
  RouteSettings: ROUTE_SETTINGS_FIELDS,
  TravelInfo: TRAVEL_INFO_FIELDS,
  TripFlightStatus: TRIP_FLIGHT_STATUS_FIELDS,
  FlightStatusFailure: FLIGHT_STATUS_FAILURE_FIELDS,
};

/** Exported types that are not stored, so have no fields to decide. */
export const NOT_STORED: Record<string, string> = {
  FlightAirport: 'flight lookup response',
  FoundFlight: 'flight lookup response',
  FlightLookupResult: 'flight lookup response',
  OpeningPeriod: 'place details response, held only while a form is open',
};
