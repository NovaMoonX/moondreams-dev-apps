# Waypoint — Technical Design Document

> Redesign in progress: a planned redesign is drafted in [redesign/README.md](redesign/README.md). This doc describes the app as built today.

Regenerated against the current `plan-mini-app` skill and everything settled in `waypoint-UX.md` — this replaces the version that carried a pending-reconciliation list instead of applying it.

## Data Schema

Namespace root: `apps/waypoint/`

**Every field is nullable, never optional** (`field: Type | null`, never `field?: Type`), per the skill's Firestore-null rule — Firestore can't store `undefined`. Arrays default to `[]`, not `null`.

**Enums / client constants** (not Firestore collections — fixed, non-admin-curated lists):

```typescript
export type UserRole = 'ADMIN' | 'EDITOR' | 'COMMENTER' | 'VIEWER';
export type EventType = 'TRAVEL' | 'DINING' | 'ACTIVITY' | 'FREE_TIME' | 'ERRAND' | 'OTHER';
export type TransitType = 'FLIGHT' | 'DRIVE' | 'FERRY' | 'TRAIN' | 'WALK' | 'BIKE' | 'SCOOTER' | 'OTHER';
export type MealType = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';
export type ActivitySetting = 'INDOOR' | 'OUTDOOR';
export type EventStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED';
export type ExpenseTargetType = 'EVERYONE_CURRENT' | 'EVERYONE_INCLUDING_FUTURE' | 'JUST_ME' | 'SPECIFIC_MEMBERS';
export type ExpenseStatus = 'PAID' | 'EXPECTED';
export type ProposalStatus = 'PENDING' | 'APPROVED' | 'DECLINED';
export type ChecklistCategory = 'DOCUMENTS' | 'PACKING' | 'BOOKINGS' | 'LOGISTICS' | 'OTHER';
export type CommentTargetType = 'TRIP' | 'EVENT' | 'STAY' | 'EXPENSE';
export type IdeaType = 'RESTAURANT' | 'ACTIVITY' | 'STAY';
export type TimeBlock = 'MORNING' | 'AFTERNOON' | 'EVENING';
```

Currency codes stay a plain client-side list — not seeded or admin-curated.

#### 1. Trip Space Document (shared container)

Path: `apps/waypoint/trips/{tripId}`

Creating a trip is also guarded by the `create-trips` feature switch: the `create` rule calls `isGateOpen('waypoint', 'create-trips', 'everyone')`, which reads `featureGates/waypoint` (see `docs/conventions/firestore-rules.md`).

```typescript
interface TripSpace {
  id: string;
  title: string;
  destinationLabels: string[]; // freeform, multi-value — [] until set; supports filtering My Trips by destination
  tags: string[]; // freeform, separate from destinationLabels — "Guys Trip", "Couples Vacation"; [] until set
  coverImageUrl: string | null;
  startDate: number; // required at creation, alongside title — see note below on why, and on handling later changes
  endDate: number;
  defaultCurrency: string | null;
  members: Record<string, TripMember>;
  inviteCode: string | null;
  sharedAlbumUrl: string | null; // e.g. a Google Photos/Drive folder link — Waypoint never stores photos itself
  sharedAlbumSetByUid: string | null;
  sharedAlbumSetAt: number | null;
  timeModel: 'RELATIVE' | 'ABSOLUTE'; // absent on trips created before relative times — read as 'ABSOLUTE'. See "Relative vs. absolute times" below
  timezone: string | null; // IANA default zone for the trip's wall-clock times; null on ABSOLUTE trips
  city: { name: string; region: string | null; country: string | null; latitude: number; longitude: number } | null; // where the trip is based, for the weather; chosen from a city search (Open-Meteo's geocoder, `src/lib/cities/`); absent on older trips (read as null)
  areDatesTentative: boolean | null; // the dates are a guess for now: "Dec 12 - Dec 15 · dates not final" on the card and the header. null (and documents without it) read as false. Set in the start flow inside `easier-planning`; an Admin clears it with "These are the dates" in the trip menu
  tags: string[]; // what kind of trip it is ("For the guys", "Birthday"): at most 3, each 1 to 24 characters, trimmed and unique ignoring case. Admins only (`setTripTags`, the start flow). Older documents lack it and read as []. Shown on My Trips inside `easier-planning`; shared with Helm (below)
  checklistLabels: string[]; // labels typed on shared to-dos (category OTHER), offered as pills to everyone; at most 30, each up to 40 characters; added in the add's batch or by `saveChecklistLabel`, renamed or removed only through `changeWaypointChecklistLabel`; older documents lack it (read as [])
  dateShiftStatus: 'IDLE' | 'PENDING' | null; // @deprecated — the date-shift lock no longer exists; kept so older trips keep the field. New trips write null
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

interface TripMember {
  uid: string;
  role: UserRole;
  joinedAt: number;
  // no displayName/photoURL — resolved live via useUserInfo(uid) against the global users/{uid} profile
}
```

**Dates are required at creation, alongside title, but explicitly framed as estimates.** Trip dates are rarely locked in when planning starts, but every day-based feature (`dayIndex` grouping, Timeline, Stay segmentation) needs *some* `startDate` to build on — deferring them to "later" like destination/currency would leave those features with nothing to work from until a second visit to the app. So the create form asks for both, with UI copy making clear they're a starting estimate, not a commitment. That only works if changing them later is genuinely safe — see "Changing Trip Dates" in State Machines & Logic for what that requires.

The trip creator is automatically an `ADMIN` from creation.

#### 1a. Join Request Document — flat, app-scoped, never nested

Per the skill's pending-requests pattern: **multi-request scheme**, since a user can plausibly request to join more than one trip at once (no hard membership cap like a two-person space).

Path: `apps/waypoint/pendingRequests/{requestId}` — doc ID is `{uid}_{tripId}`, a composite key, not a random one, so a duplicate request to the same trip is rejected by the ID itself rather than a query-then-write race.

```typescript
interface TripJoinRequest {
  uid: string;
  tripId: string;
  requestedAt: number;
}
```

**Rules** (adapting the skill's template directly — `resourceCollection` is `trips`, `resourceId` is `tripId`, `isMemberOf` is `isMemberOfTrip`):

```
match /apps/waypoint/pendingRequests/{requestId} {
  function requestUid() { return requestId.split('_')[0]; }
  function tripIdFromRequest() { return requestId.split('_')[1]; }
  function isMemberOfTrip(tripId) {
    return request.auth.uid in get(/databases/$(database)/documents/apps/waypoint/trips/$(tripId)).data.members;
  }

  allow read: if request.auth != null && (
    request.auth.uid == requestUid() ||
    (resource != null && resource.data.uid == request.auth.uid) ||
    (resource != null && isMemberOfTrip(resource.data.tripId))
  );
  allow create: if request.auth.uid == request.resource.data.uid
    && exists(/databases/$(database)/documents/apps/waypoint/trips/$(request.resource.data.tripId))
    && !isMemberOfTrip(request.resource.data.tripId);
  allow delete: if request.auth.uid == requestUid() || (resource != null && isMemberOfTrip(resource.data.tripId));
  allow update: if false;
}
```

**Both directions are plain, single-collection queries** — no `collectionGroup`, no manual index: "my pending trips" via `where('uid', '==', myUid)` against `apps/waypoint/pendingRequests`; an Admin's incoming requests for their own trip via `where('tripId', '==', tripId)` against the same collection. If `firestore.indexes.json` ever needs a manual entry for this collection, that's a signal a `collectionGroup` scope crept back in.

**Approving is one atomic `writeBatch`**: add the uid to `trips/{tripId}.members` with the chosen role, and delete the request doc, in the same `batch.commit()`. Declining just deletes the request doc. Neither step happens as two separate writes.

**Both sides need real, reachable UI** — `MyPendingTrips.tsx` (requester side, with a way to cancel) and `PendingMembersPanel.tsx` (Admin side, approve/decline, role chosen at approval) are two distinct surfaces, not one; see Flow Completeness in Phase 4. The request doc only has `uid`/`tripId`/`requestedAt` — no trip name — so rendering "Pending: join *Tokyo Summer 2026*" needs a follow-up fetch per result to resolve `tripId` to a title (see Client State Management).

**Security Rules Design Criteria #8 is already satisfied by construction**: `trips/{tripId}`'s own read rule (below) is members-only with no pending-related exception, so a requester's access is exactly their own request document — nothing on the trip itself.

#### 2. Timeline Event Document

Path: `apps/waypoint/trips/{tripId}/events/{eventId}`

```typescript
interface TimelineEvent {
  id: string;
  tripId: string;
  eventType: EventType;
  dayIndex: number | null; // null = "no specific day" (RELATIVE trips only)
  endDayIndex: number | null; // equal to dayIndex for the common single-day case; higher for events spanning multiple days
  customTypeLabel: string | null; // the person's own name for an OTHER event ("Spa day"; OTHER is no longer offered in the kind picker and stays only on older events), shown wherever the type label shows, falling back to "Other"; null for every other type. Absent on older events — read it with `?? null`
  title: string; // always stored non-empty, but the form never requires one — a blank title is derived on save ("Flight DL 482", the location name, or the event type)
  startTime: string | null; // "HH:mm" wall-clock time on dayIndex, floating — shown the same to every viewer (RELATIVE trips)
  partOfDay: 'MORNING' | 'AFTERNOON' | 'EVENING' | null; // a part of day kept as a word, never a clock time; set only while startTime is null. Absent on older events — read it with `?? null` (`getEventTime` does)
  endTime: string | null;
  arriveByTime: string | null; // "HH:mm" when the group wants to be there: same day and zone as the start, strictly before startTime; dining and activities on RELATIVE trips only. Absent on older events
  arriveByNote: string | null; // why they want to be early; only set alongside arriveByTime
  timezone: string | null; // zone override for this event's start (and end, unless endTimezone says otherwise); null follows the trip's timezone
  endTimezone: string | null; // zone the end is in when it differs from the start's (a flight landing elsewhere); null = same zone. Absent on older events — read it with `?? null`
  startAt: number | null; // @deprecated — ABSOLUTE trips only (null on RELATIVE ones); superseded by dayIndex + startTime
  endAt: number | null; // @deprecated — ABSOLUTE trips only; superseded by endDayIndex + endTime
  locationName: string | null; // not every event type has one — e.g. FREE_TIME
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  eventDetails: EventDetails | null;
  notes: string | null;
  assignedMemberIds: string[]; // []
  changeHistory: EventChangeSnapshot[]; // [] — every post-trip-start edit, appended, never overwritten
  place: PlaceRef | null; // set by a Google Places pick — see "Enrichment: place search and link previews" below
  links: EventLink[]; // [] — up to 10 links, in the order the person set (any type but FREE_TIME); absent on events saved before it existed, read with `readEventLinks`
  linkUrl: string | null; // @deprecated — the one link before `links`; written null, read as the first link by `readEventLinks`
  linkKind: 'WEBSITE' | 'RESERVATION' | 'MENU' | 'BOOKING' | null; // @deprecated with linkUrl
  groupLabel: string | null; // @deprecated for non-travel events (read as an outing until its first edit); travel legs still group by it until the travel redesign
  stackLabel: string | null; // @deprecated — no new stacks; an old one opens read-only inside easier-planning
  outingId: string | null; // the OUTING event this is a stop of; null for everything else. A stop whose parent is missing or archived reads as a loose event everywhere (`getLiveOutingId`). Absent on older events — read it with `?? null`
  outingOrder: number | null; // the stop's place in its outing (0, 1, 2…); null outside an outing
  linkPreview: LinkPreview | null; // @deprecated with linkUrl; each link now carries its own preview
  markEmoji: string | null; // one emoji from EVENT_MARK_EMOJI, chosen in "Choose a mark"; null uses the default mark; absent on events saved before it existed
  showPhotoOnRoute: boolean | null; // null reads as true; false shows the emoji or default mark on the route instead of the photo
  hoursSource: 'GOOGLE_MAPS' | 'TYPED' | null; // where venueOpenTime and venueCloseTime came from; null with no hours or on events saved before it existed
  hoursWeekday: number | null; // the weekday (0 Sunday to 6) Google's hours were filled for; null for typed hours
  attire: string | null; // what to wear, typed ("Smart casual"), at most ATTIRE_MAX_LENGTH (60) characters; Food & drink and Activity only, null otherwise; absent on events saved before it existed
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}
```

**Untimed events.** On a `RELATIVE` trip an event may have a `dayIndex` and no `startTime`: "Not timed yet" when it also has no `partOfDay`, otherwise a part of day. `validateEventTime` accepts a null start only with a day and no end time (and refuses a `partOfDay` beside a start); the event form opens such an event with its time blank, keeps its `partOfDay` while the time stays blank and writes `partOfDay: null` once a time is set, so saving another edit never invents a time. `getEventTime` returns `partOfDay` (null once there is a start) and no instants for either kind, so neither is ever live, up next, reminded, pushed in the morning summary or given hourly weather; `dueBeforeEventPushes` treats them as starting with their day. Every day sort uses `getEventSortTime` (`startTime`, else `PART_OF_DAY_SORT_TIME`: 09:00, 13:00, 18:00; null for untimed, which sorts first), and the words come from `formatEventStartTime`/`formatEventTimeRange` (`TIME_BLOCK_LABELS`), so a part of day never prints a time. The shared plan carries the word in its subtitle ("Errand · Evening"). `isEventUntimed` picks the Timeline's "Not timed yet" group.

**Quick add.** `readQuickAdd` (`utils/quickAddReader.ts`, pure, covered by `check:waypoint-quickadd`) turns each typed line into a title, kind, meal, day, start and end time or part of day, a place query, a link and who's coming, with its own weekday and date reader over the trip's days (not `parseNaturalDate`, which reads dates against today rather than the trip's own days); a part of day stays a word, a bare 8 to 11 is the evening beside an evening word, and a Google Maps link gives its place name from the URL where it carries one. `QuickAdd` shows the rows behind `easier-planning` on relative trips for anyone who can add their own events. A flight line is never added here: its row opens the travel form through `useTravelAsk`. A line's place query is looked up through `findTopPlace` once the text has settled for 600 ms (skipped where Places search is unavailable; a failed search keeps the words and is reported with `reportFallback`), biased to the trip's first located event or its city. Saving writes each ticked row at once through `createEvent` (everyone for an Editor or Admin by default, only the person for a Commenter) or `createIdea`, and the toast's Undo deletes what was written; nothing waits on the Undo window, since a quick add is the person's own new plan rather than a change to someone else's. The box is the shared `DictationField` over `useDictation` with the device's own recognition only (`cloudListening: null`, so no voice token and nothing for the server to allow), told to expect the trip's event titles and place names through `buildNameHints` where the browser takes such hints, never members; closing the drawer cancels a listen, so the microphone never runs behind it; spoken words land after what is typed and are never sent by themselves. Below `sm` the Timeline shows a field-shaped row and a mic that open the same box and rows in a `Drawer`, which closes after a save. No rule changes: the rules check who may create, not an event's time fields.

**Arrive by.** An optional second time on dining and activity events: when to be there, as opposed to when it starts. It is a floating "HH:mm" on the event's own day (never a timestamp, so moving the trip's dates needs no rewrite) and must be strictly before `startTime`; arriving at the start says nothing. The form (an "Arrival time" chip under "When"), `validateEventTime` and `isArriveByValid` in `firestore.rules` all enforce it, the last also capping the note at 500 characters and requiring a time for a note. Older events lack both fields, so rules read them with `get(..., null)` and `getMissingEventFields` backfills `null`. Swapping an option in keeps the arrival only if it is still before the new start (`getKeptArriveBy`). `arriveByTime` is tracked in `changeHistory` like the start time. Reminders still count back from the start.

**Event details — predefined per `eventType`:**

```typescript
interface TravelEventDetails {
  transitType: TransitType;
  transitDetails: TransitDetails | null;
  isAutoGenerated: boolean; // true until the user customizes or explicitly confirms an auto-proposed commute leg (Next Steps — see State Machines)
}

interface DiningEventDetails {
  mealType: MealType;
  cuisines: string[]; // [] — the menu is just one of the event's `links` with `kind: 'MENU'`
}

interface ActivityEventDetails {
  settings: ActivitySetting[]; // [] — multi-select; a zoo or festival can genuinely be both indoor and outdoor
}

interface FreeTimeEventDetails {
  // intentionally empty — "nothing planned for this block"
}

type EventDetails = TravelEventDetails | DiningEventDetails | ActivityEventDetails | FreeTimeEventDetails;
// Which variant applies is read off the sibling `eventType` field — no duplicate discriminant.
```

**Transit details — predefined per `transitType`, plus custom fields for `OTHER`:**

```typescript
interface TransitDetailsBase {
  notes: string | null;
  estimatedTravelTimeMs: number | null; // duration, not a point in time — milliseconds for consistency with every other time field; only asked when the leg has no end time (an end time implies the duration)
}

interface PointToPointTransitDetails extends TransitDetailsBase {
  startLocation: string | null; // free text — null means "from the previous event"
  endLocation: string | null; // null means "to the next event"
}

interface FlightTransitDetails extends TransitDetailsBase {
  airline: string | null;
  airlineIataCode: string | null; // set when the airline is picked from the list; null for a custom one
  airlineIcaoCode: string | null; // FlightAware links use this 3-letter code, not the IATA one
  flightNumber: string | null;
  confirmationCode: string | null;
  departureAirportCode: string | null;
  arrivalAirportCode: string | null;
}

interface DriveTransitDetails extends PointToPointTransitDetails {
  // no confirmationCode — a rental's code belongs to the planned Rentals section, not a leg
  vehicleInfo: string | null;
}

interface FerryTransitDetails extends TransitDetailsBase {
  operator: string | null;
  confirmationCode: string | null;
  departurePort: string | null;
  arrivalPort: string | null;
}

interface TrainTransitDetails extends TransitDetailsBase {
  operator: string | null;
  trainNumber: string | null;
  confirmationCode: string | null;
  departureStation: string | null;
  arrivalStation: string | null;
}

interface WalkTransitDetails extends PointToPointTransitDetails {}

interface BikeTransitDetails extends PointToPointTransitDetails {
  operator: string | null;
}

interface ScooterTransitDetails extends PointToPointTransitDetails {
  operator: string | null;
}

interface OtherTransitDetails extends TransitDetailsBase {
  customFields: Record<string, string> | null;
}

type TransitDetails =
  | FlightTransitDetails | DriveTransitDetails | FerryTransitDetails | TrainTransitDetails
  | WalkTransitDetails | BikeTransitDetails | ScooterTransitDetails | OtherTransitDetails;
// The event's own location is entered once and mirrored into the route on save: `endLocation` for
// Drive/Walk/Bike/Scooter ("going to"), `departureStation`/`departurePort` for Train/Ferry; a Flight's
// location comes from its departing airport.
// startLocation/endLocation only apply to Drive/Walk/Bike/Scooter — Flight/Ferry/Train already
// have their own departure/arrival pair, so a generic start/end there would be a second way to
// say the same thing. Which variant applies is read off the sibling `transitType` field.
```

**Change tracking:**

```typescript
interface EventFieldChange {
  field: 'startAt' | 'endAt' | 'startTime' | 'endTime' | 'locationName' | 'dayIndex' | 'endDayIndex';
  previousValue: number | string | null;
  changedBy: string;
  changedAt: number;
}

interface EventChangeSnapshot {
  changes: EventFieldChange[]; // every field changed in one edit, together — each carrying its own attribution
  latestChangedBy: string; // denormalized — same as the last entry in `changes`, kept for quick access without scanning
  latestChangedAt: number;
}
```

#### 3. Stay Document

Path: `apps/waypoint/trips/{tripId}/stays/{stayId}`

```typescript
interface Stay {
  id: string;
  tripId: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  checkInDayIndex: number | null; // RELATIVE trips: a trip day + "HH:mm" for each of the four points below
  checkInTime: string | null; // official booking check-in — informational
  checkOutDayIndex: number | null;
  checkOutTime: string | null; // official booking check-out — informational
  plannedArrivalDayIndex: number | null; // drives Stay/Leg Segmentation — defaults to the check-in at creation
  plannedArrivalTime: string | null;
  plannedDepartureDayIndex: number | null; // defaults to the check-out at creation
  plannedDepartureTime: string | null;
  checkInTimezone: string | null; // IANA name (e.g. "Asia/Tokyo") — zone override for the stay's times; null follows the trip's timezone
  checkInAt: number | null; // @deprecated — ABSOLUTE trips only; superseded by checkInDayIndex + checkInTime
  checkOutAt: number | null; // @deprecated — ABSOLUTE trips only
  plannedArrivalAt: number | null; // @deprecated — ABSOLUTE trips only
  plannedDepartureAt: number | null; // @deprecated — ABSOLUTE trips only
  confirmationCode: string | null;
  notes: string | null;
  place: PlaceRef | null;
  linkUrl: string | null; // e.g. an Airbnb/Booking.com listing link
  linkPreview: LinkPreview | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}
```

#### Rental Document

Path: `apps/waypoint/trips/{tripId}/rentals/{rentalId}` — surfaced like Stays: a Rentals tab on desktop, a Rentals entry under Stays on a phone's Overview. Cars only for now (`rentalType: 'CAR'`).

```typescript
interface Rental {
  id: string;
  tripId: string;
  rentalType: 'CAR';
  name: string; // the rental company
  vehicle: string | null; // free text, e.g. "Toyota RAV4 or similar"
  carSize: CarSize | null; // 'COMPACT' | 'MIDSIZE' | 'MINIVAN' | 'SUV' | 'PICKUP' | 'VAN'; picks the photo
  mileageAllowance: MileageAllowance | null; // 'UNLIMITED' | 'PER_DAY' | 'TOTAL'
  mileageLimit: number | null; // whole miles or km, only for PER_DAY and TOTAL
  mileageUnit: DistanceUnit | null; // 'MI' | 'KM', null when no allowance is set
  fuelPolicy: FuelPolicy | null; // 'FULL_TO_FULL' | 'SAME_LEVEL' | 'PREPAID'
  pickupAddress: string;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
  pickupPlace: PlaceRef | null;
  returnAddress: string | null; // null = returned where it was picked up
  returnLatitude: number | null;
  returnLongitude: number | null;
  returnPlace: PlaceRef | null;
  pickupDayIndex: number; // trip day + "HH:mm", on every trip — absolute-model trips never move their dates
  pickupTime: string;
  returnDayIndex: number;
  returnTime: string;
  timezone: string | null; // zone override; null follows the trip's timezone
  confirmationCode: string | null;
  notes: string | null;
  linkUrl: string | null;
  linkPreview: LinkPreview | null;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}
```

Rentals saved before the car fields have none of them; `readRentalCar` in the listener reads each as `null`, and the rules check each field's shape only when it is present. The mileage allowance is three flat fields rather than one object so History can track and show each change (`toValue` keeps only scalars). `normalizeRental` keeps a limit only for `PER_DAY` or `TOTAL`, as a positive whole number up to 100,000, the most the rules accept.

**The car photo** is one of six photos vendored in `public/by-app/waypoint/cars/` (480×360 WebP, all CC0 1.0 from Wikimedia Commons, each source and author in that folder's `NOTICE.md`), chosen by `carSize` through `CAR_PHOTOS` in `utils/rentalCar.ts` and drawn by `CarPhoto` (a `FallbackImage` with a car icon if it fails). Typing the car guesses its size with `guessCarSize` (model and generic words such as "Sienna" or "minivan", matched on `toComparable` text) until the person picks a size themselves. The gas estimate the size is for waits for the drive times between stops.

Write permissions match Stays (`canCreateItem` / `canEditExistingItem`, mirrored in `firestore.rules`), and `shiftTripDates` rebases `pickupDayIndex`/`returnDayIndex` like every other dated item. On a live trip Overview shows a card for each pickup and return that falls on today, right after the check-in cards, labelled "Picking up today" / "Returning today" and flipping to "Picked up" / "Returned" once the time passes. Rentals aren't part of the "What's new" notifications yet.

#### Travel info (a journey)

**A booking between stops (Easier planning).** A `BETWEEN` journey (`way` `FLYING` or `BOAT`, one leg, `betweenStops: { fromEventId, toEventId }`) is attached by the later stop's `travelFromPrevious.travelInfoId` (a `StoredLeg` key, `null` when none). It holds only while that id names a `BETWEEN` journey whose `betweenStops` equals the pair the leg is computed for (`utils/bookedLegs.ts`, `findLegBooking`); otherwise it is derived as orphaned, with no clean-up write, and `TimelineSection` shows it as its own row (a departure outside the trip's days clamps to the first or last day) with Fix (`findBookingStops`: the leg pairs from `getDayLegs` on the departure and arrival days whose times fit, the first over by departure and the second starting at or after arrival; `reattachBetweenBooking`, undone by `undoReattachBetweenBooking`, which restores the booking's stops and the stop's earlier leg). `getDayLegs` treats a stored FLIGHT or BOAT leg whose `travelInfoId` names no live booking, with no typed minutes, as not chosen, so a deleted booking leaves the leg on its usual way. `getLegMinutes` reads typed minutes first, then the booking (`source: 'BOOKING'`), then Routes or the walk estimate; `checkTimeFit` adds two warnings first in its list (`booking` or `bookings`; `BOOKED_LEG_LEAD_MINUTES`, `BOOKED_LEG_AFTER_MINUTES`), worded by `readBookingFit` in `utils/timeFit.ts` (noun, times and margin; a negative margin says the stop runs past departure or starts before landing). `readBookedLegFit` (`utils/bookedLegs.ts`) gives the first problem of one booked leg as `{ end, text, short }` for the leg row; `getEventFitBookings` gives the bookings to or from a stop, used by Change time, and Where it fits reads the legs into and out of the stop (`useEventLeg`'s `leg` and `outLeg`). `readDuringBooking` backs Quick add's "This is during your boat" line. A stop's delete carries its bookings in `DeleteLinked`; they are removed in the same deferred commit as its to-dos (`deferTripRemoval` with the `travelDeleteKey` of the bookings, which `useShownTravelInfos` hides while the Undo is offered). History: booking writes carry no `historyBatchId`, so the History row of a booking undoes the booking alone; the leg pointer is not a tracked field and falls back through the `getDayLegs` rule above. BETWEEN flights are read by the server flight refresh (`getFlightLegs` does not check direction), so they count toward the 20-flight cap and the lookup budget like a way-there flight. Saving and deleting are one `writeBatch` each (`saveBetweenBooking`, `deleteBetweenBooking`). Arrival and departure markers, "Going home" and missing-travel counts skip `BETWEEN` (`toMarker` returns null, `getJourneyFor` matches a direction). Rules: `travelInfo` documents are shape-checked on write (`direction`, `way`, `betweenStops` only on `BETWEEN` with two ids, at most 6 legs, 1 to 200 travellers) and anyone who can edit the plan may create, update or delete a `BETWEEN` journey; the other branches are unchanged. The itinerary share adds a booking the person is on as a travel item (carrier and ends, no confirmation code; `transformVersion` 6).

Path: `apps/waypoint/trips/{tripId}/travelInfo/{travelInfoId}`: one document per journey, so a shared car or flight is one document with several `travellerIds`. Times are trip-relative (a day index and a floating `"HH:mm"`, zone `null` meaning the trip's), like events and stays.

```typescript
export type TravelDirection = 'THERE' | 'HOME' | 'BETWEEN'; // BETWEEN: a flight or boat between two stops (`betweenStops`)
export type TravelWay = 'FLYING' | 'DRIVING' | 'TRAIN_OR_BUS' | 'BOAT' | 'LIVES_THERE' | 'NOT_SURE'; // BOAT: a ferry or boat between two stops
export type TravelLegKind = 'FLIGHT' | 'DRIVE' | 'TRAIN' | 'BUS' | 'BOAT';
export interface TravelEnd { label: string; code: string | null; placeId: string | null; latitude: number | null; longitude: number | null; }
export interface TravelFlight { airlineIata: string; flightNumber: string; flightKey: string; }
export interface TravelLeg {
  id: string; kind: TravelLegKind; from: TravelEnd | null; to: TravelEnd | null;
  departDayIndex: number | null; departTime: string | null; departZone: string | null;
  arriveDayIndex: number | null; arriveTime: string | null; arriveZone: string | null;
  flight: TravelFlight | null; operator: string | null; confirmationCode: string | null;
}
export interface TravelInfo {
  id: string; tripId: string; direction: TravelDirection; way: TravelWay;
  travellerIds: string[]; // 1 to 200
  legs: TravelLeg[]; // at most 6; empty for LIVES_THERE and NOT_SURE
  betweenStops: { fromEventId: string; toEventId: string } | null; // null until flights between stops
  createdBy: string; createdAt: number; lastEditedAt: number;
}
```

`fields.ts` marks every travel field not useful to an outside reader, and `confirmationCode` never shared.

#### Weather

Forecasts come from Open-Meteo (`src/lib/weather/`, keyless, CC BY 4.0 — `WeatherAttribution` credits it wherever weather shows). Nothing is stored in Firestore: `useTripWeather` plans what to fetch from data the trip already has and reads it through TanStack Query (`weatherForecastQueryOptions`, 30 minute `staleTime`, persisted offline).

- **When:** `getWeatherDayIndexes` shows every trip day inside the provider's window: the next 14 days and the last 90, whatever the trip's state (a finished or archived trip within that window still shows how it went), plus any buffer day that has an event.
- **Where:** a day's places come from its non-archived, non-travel events with coordinates, in time order (each person's travel legs start from somewhere different, so they say nothing about where the day is): plans within `CLUSTER_KM` (35 km) of a place's first plan belong to it, the place with the most plans is the main one (the latest wins a tie: where the day ends) and the rest are `also`, in the order their first plan happens. A place within `CLUSTER_KM` of `trip.city` is labelled with the city's name; otherwise the town from a US-style address, else the venue's name. A day with no located plan uses the trip city; with neither it shows no day weather, never a guess from a stay or a neighbouring day. Each distinct place is one forecast request (`getLocationKey`), so a mixed day costs one extra request. An event outside its day's main place also names its place on the chip (`plan.events[id].placeName`). An event gets its own hourly chip only on a `RELATIVE` trip with coordinates and a start time; its floating `"HH:mm"` matches the provider's zone-local hours directly.
- **Requests:** places are keyed by coordinates rounded to ~10 km and zone, and each key is one request spanning the dates that need it. A loading or failed request reads as "no weather" and never blocks the Timeline.
- **Timeline view (Easier planning):** `TimelineDateStrip` replaces the day `AppSelect`, the tab list and `TimelineViewOptions` (which the closed gate keeps): "All" pinned, the days in a scroll, and the options button opening "Show on the Timeline" with three session-only switches (only what I'm in, hide travel/stays/rentals, show archived). `TimelineSection` derives the five hidden view preferences to their defaults inside the gate and shows `SearchInput` from 25 unarchived events (`SEARCH_FROM_EVENTS`). `EventCard` opens `PlaceDetailsDrawer` on a tap at every width inside the gate (`opensDetails`), so the desktop card draws no action buttons, inline `NotesField`, to-do block or Other options; `DragTimeHandle` stays from `md`, with its pointer events kept from the card's tap.
- **UI:** `WeatherDayStrip` heads the Timeline with every day that has a forecast (past days dimmed, today highlighted and centred); tapping a day jumps the Timeline to it. `DayWeather` tops each Timeline day (its header fades in a sky photo from `public/by-app/waypoint/weather/`, picked per condition by `WEATHER_BANNER_IMAGES`) (compact in the day header on the full timeline by default and full-size on a single day, each switchable in the Timeline's View options as "Compact weather on the full timeline" and "Compact weather on a single day", remembered in `localStorage`; inside `easier-planning` those switches are gone and the Timeline reads the defaults without touching the saved choices); the hour-by-hour `HourlyWeatherStrip` for today appears only in Overview's "Today's weather".
- **Packing suggestions:** `getPackingSuggestions` (`utils/packingSuggestions.ts`, pure) turns the forecast days from today to the trip's last day into reasons (rain: a wet condition or at least 50% chance; snow; cold: low at or under 40°F; chilly: 41–50°F; hot: high at or over 85°F; a possible shower: 30–49% chance without a wet condition; thunderstorms; sunny: clear or partly sunny with a high of 75°F or more, for sunglasses, a sun hat and sunscreen; a swing of 25° or more), each with its items, skipping an item an earlier reason already names. `PackingSuggestionsEntry` reads them through `useTripWeather` (no new request), compares item titles with the trip's shared and the member's private checklist items to show "On your list", and writes with `createChecklistItem` (`category: 'PACKING'`, `isPrivate: true`, `note` "Suggested for <kind>"; an in-flight set stops a double tap, and Add all skips what is already listed). It needs no new field or rule: private checklist items already allow any member to create their own. A title check is the only duplicate guard, so two devices adding at once can create the same item twice. Choices live in `localStorage` per person and trip (`waypoint:<uid>:packing:<tripId>`: `isDismissed`, `skipped`, `added` titles), so a skip or "Not for me" is not shared with the person's other devices; titles added and later removed from the checklist read as skipped once the shared and private checklist slices have both loaded for the trip (the offer draws nothing before). The keys are not cleared on sign-out and are not pruned when a trip is deleted. Titles are stored as shown, so renaming a suggestion in `packingSuggestions.ts` makes old choices stop matching.

#### Enrichment: place search and link previews

Both `TimelineEvent` and `Stay` carry the same three enrichment fields:

```typescript
interface PlaceRef {
  placeId: string; // the only field Google's terms allow storing indefinitely
  mapsUrl: string;
  primaryType: string | null;
  photoUrl: string | null; // reserved for a future Places Photo lookup; currently always null
  photoRefreshedAt: number | null;
}

interface LinkPreview {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
  fetchedAt: number;
}
```

**Cost discipline — fetch once, store.** A Places pick costs one Details (Essentials-tier)
call; typing itself is free because a session token ties the keystrokes to that call.
Picked places carry no photo: the Places Photo SKU is billed separately, and Google Maps
pages only expose a place photo to allowlisted crawlers, so covers come from attached links'
previews. Once stored, rendering never calls Google or the function again; a broken image
just hides itself. These are app-agnostic, so other apps can reuse them: the
Places client lives at `src/lib/places/placesApi.ts`, the link-metadata client and the
image component at `src/lib/linkMetadata/fetchLinkMetadata.ts` and
`src/components/FallbackImage.tsx`, and the Cloud Function at
`functions/src/linkMetadata/fetchLinkMetadata.ts`.

**On keeping these as timestamps, not strings:** the skill's Data Schema rule is explicit and repeated three times — "no excuse for a TDD to introduce a `string` date field." I kept `checkInAt`/`checkOutAt` as `number` rather than following the string suggestion, but added `checkInTimezone` to solve the actual underlying concern: a hotel's "3pm check-in" means 3pm *local to the property*, and a raw millisecond timestamp alone doesn't carry that — the timezone field is what lets it render correctly as local time without abandoning the convention. This is the "date + timezone" option floated as an alternative, applied without the string-typing part. Flagging this as a real judgment call rather than silently picking a side — happy to revisit if the intent was specifically to break from the timestamp convention here.

No `linkedEventIds` — the relationship to events and days is derived, not stored (see State Machines).

**Private checklist items (per member).** Path: `apps/waypoint/personalChecklist/{uid}/items/{itemId}`, the same shape as a shared item with `assignedToUids: []` and `createdBy == uid`, under a one-line `request.auth.uid == uid` rule (create also requires trip membership, so a Commenter can keep them). They load through their own slice and listener (`useWaypointSync`), appear only in the owner's "Before the Road" list with a "Just me" mark, and are read by Overview only to count in the owner's own category rows, never by the Markdown copy or anyone else. "Just me" only assigns a shared task to its author (`assignedToUids: [uid]`); a separate "Keep it private" switch, shown when adding, is what stores it under `personalChecklist`. Privacy is chosen when adding and can't be changed afterwards. Deleting a trip removes them for its members (`deleteTrip`).

**Deleting an event with linked items.** The form's delete confirm (`DeleteEventChoices`, read from the store at the tap) lists the shared to-dos linked to the event, if the person may delete them (`canEditExistingItem`), and the expenses linked to it, if they are an Admin or Editor and no early payment is recorded against them (the expense rule's own condition); each is an unchecked "Also delete…" box. `TimelineSection.handleDelete` deletes the event first, then the ticked items with `deleteChecklistItem` and `deleteExpense` (independent writes, so one failure doesn't block the rest; failures are counted in the toast). Unticked items stay. A to-do or expense linked to an event that no longer exists reads as unlinked and can be linked to something else (`getLiveLink` for to-dos; the link sheet and `linkExpenseToPlan` treat a link to a missing event as free).

**Items that need no expense.** `TripSpace.noExpenseKeys` holds the link keys (`getExpenseLinkKey`) of events, stays and rentals someone marked "No expense needed" from the link sheet; Admins and Editors write it with `arrayUnion`/`arrayRemove` (rule `isTripNoExpenseUpdate`, which allows only `noExpenseKeys` and `lastEditedAt`); the item's details drawer offers "No expense needed · Undo" to reverse it, and the store is updated only by the trip listener. It hides "No expense yet" and takes the plan out of "Only activities and dining with no expense yet"; attaching an expense later still works. Older trips lack the field and read it as `[]`.

#### 4. Checklist Item Document

Path: `apps/waypoint/trips/{tripId}/checklist/{checklistId}`

```typescript
interface ChecklistItem {
  id: string;
  tripId: string;
  title: string;
  category: ChecklistCategory;
  customCategoryLabel: string | null; // populated only when category is 'OTHER' — used as that Disclosure group's label
  assignedToUids: string[]; // [] — can be assigned to more than one member
  isCompleted: boolean;
  markedCompletedByUid: string | null; // who checked it off — not necessarily who did the underlying task
  markedCompletedAt: number | null;
  linkedTo: { kind: 'EVENT' | 'STAY' | 'RENTAL'; id: string } | null; // the plan this is a to-do for; older documents lack it and read as null
  dueRule: 'DAY' | 'BEFORE_EVENT' | null; // BEFORE_EVENT: due at the linked event's arrive-by or start; null reads as DAY when completeByDayIndex is set; older documents lack it
  eventRemovedAt: number | null; // when the event a BEFORE_EVENT item was due before was archived or deleted; completeByDayIndex keeps its last day; older documents lack it
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}
```

**Due before an event (Easier planning).** A shared to-do picked "Before an event" in `ChecklistItemFormModal` (its `events` prop, passed only by `ChecklistScreen`, is the non-archived events in trip order; the closed-gate sheet never offers it) is written with `linkedTo: { kind: 'EVENT', id }`, `dueRule: 'BEFORE_EVENT'` and `completeByDayIndex` set to the event's day; a private to-do is always `DAY` (turning private clears the pick). Every write path writes `dueRule` (`'DAY'` when there is a day, else `null`) and `eventRemovedAt: null`; the listeners default both to `null` on older documents. The meaning lives in one pure module, `utils/checklistDue.ts`: `describeEventDue` (the event's day, its due instant `getEventArriveByMs ?? startMs ?? the start of its day`, in the event's zone override else the trip's through `toTripMoment`, and "Sat 7:45 AM", a date instead of the weekday on a trip of a week or more; an event with no time reads as its day alone, since events have no part of day yet), `getEventDue` (null for a day to-do, an archived or missing event, or once `eventRemovedAt` is set), `getEventDueLine` ("Before ATV tour · Sat 7:45 AM", or "Event removed · Due Sat" with the kept day, `isUrgent` within 24 hours of the due instant) and `createDueComparator` (overdue, due today, due before an event by due instant, later days, undated; a removed event's to-do sorts as its day). `ChecklistScreen`, `ChecklistSection` and `NeedsYou` all read the line from it, so no screen words it alone. An edit made in the closed-gate sheet keeps `BEFORE_EVENT` and the link while the day is unchanged, and writes `DAY` once the person picks another day; an edit clears `eventRemovedAt` only when it sets a new link. A to-do whose event is gone opens on Before an event with no event picked and a line offering another event or A day to keep its date, and Save waits on that choice ("Pick an event to save"). `firestore.rules` is unchanged: the shared checklist block has no shape clause, and an Editor's live-trip link-only update is the same rule.

**The mirror trigger.** `syncWaypointEventLinks` (`functions/src/apps/waypoint/`, `onDocumentWritten` on `apps/waypoint/trips/{tripId}/events/{eventId}`, `us-central1`) keeps the day in step. `planEventLinkSync(before, after)` (pure) decides: a delete, or `isArchived` false to true, sets `eventRemovedAt: now` and keeps `completeByDayIndex`; an unarchive sets `eventRemovedAt: null` and `completeByDayIndex: after.dayIndex`; a `dayIndex` change on an unarchived event sets `completeByDayIndex: after.dayIndex`; any other edit (a title, a time, a note) returns `null` and the trigger returns before reading or writing. It then queries the trip's `checklist` on `linkedTo.kind == 'EVENT'`, `linkedTo.id` and `dueRule == 'BEFORE_EVENT'` (equality filters only, no composite index), skips items already in the target state (`isItemInSync`, so a repeated delivery writes nothing), and writes the rest with `lastEditedAt` in batches of at most 450. Before querying it re-reads the event and drops a patch the event no longer matches (`isPatchCurrent`: an archive delivered after its unarchive, an older move), so a late delivery never undoes a newer one; a batch that meets a to-do already deleted (a trip being deleted) is let go. An event edited to no day keeps its to-dos on the last day, read as plain day to-dos until it has one again. The pure planner lives in `eventLinkSync.ts`, covered by `check:waypoint-event-links`. A time change needs no write: the due instant is read from the event. The morning and evening pushes read the event for its day and time (13c), and the Connections adapter keeps reading `completeByDayIndex`; both new fields are `notUseful` in `share/fields.ts` for now: the shared task already carries the day the server keeps in step, and telling connected apps the event's time is a follow-up.

**The checklist screen (Easier planning).** `components/ChecklistScreen.tsx` replaces `ChecklistSection` inside the gate (`TripDetailPage` picks one; the page holds the pick as `ChecklistPick`, `'MINE'` by default, which the closed-gate section reads as All). Order is `createDueComparator` (see "Due before an event") and "Mine" is `isMineItem` (`utils/checklistDue.ts`), the same tests Needs you and `getChecklistSummary` use. The add sheet is `ChecklistItemFormModal` with `addSeveral`: each Add (one title, or every new line of a paste) goes through `createChecklistItems`, one `writeBatch` of the same shape `createChecklistItem` writes, so a pasted list lands whole or not at all; Undo is `deleteChecklistItems` (one batch) and is offered only when the rules allow it (a private add, or `canEditExistingItem`). `utils/pasteList.ts` (pure) splits pasted text into lines, drops bullets, numbers and boxes, and marks a duplicate with `createOptionMatcher` (plurals folded) against the list and earlier lines, keeping at most `PASTE_LINE_LIMIT` (100) so one batch never nears its 500-write cap. A ticked row's hold timer is kept per item in a ref, cleared on a re-tick and on unmount.

**Saved checklist labels (Easier planning).** A shared to-do in Other with a label that isn't saved yet adds it to `TripSpace.checklistLabels` (`getLabelToSave`, `utils/checklistLabels.ts`): inside `createChecklistItems`' batch with `arrayUnion`, or after an edit with `saveChecklistLabel`. A private to-do's label is never saved, so nothing private reaches the trip document. A typed label matches a saved one with `createOptionMatcher` (plurals folded, "gift" is "Gifts") and takes its spelling. The list's pills are the present presets, then every saved label with its open count (`LABEL:<label>` in `ChecklistPick`), then Other for to-dos whose label isn't saved; the add sheet shows the same labels and "New label" in place of Other. A label pick shows "Rename or remove {label}" to Admins (and Editors before the trip) under the pills, opening `ChecklistLabelSheet`. The callable `changeWaypointChecklistLabel({ tripId, from, to })` (`to: null` removes) runs one transaction: it reads the trip, the shared items with `category == 'OTHER'` and each member's private items on the trip in Other, and keeps those whose label matches `from` through the same matcher the screen uses (the vendored `createOptionMatcher`, plurals folded), so a to-do typed "gift" that shows under Gifts is renamed with it and a new name that matches another saved label is refused; it refuses a non-member or a Commenter, an Editor during the trip, a name that is taken or empty, a removal while shared to-dos carry the label, and a rename of more than 450 writes, each in words. At 30 labels a new one stays on its to-do and the label field says so; when someone else fills the last slot first, `createChecklistItems` retries its batch without the label so the to-dos still land. `firestore.rules` adds `checklistLabels` to `isContentUpdate` with `isChecklistLabelsValid` (a list of at most 30; a missing field reads as []). `share/fields.ts` marks it `notUseful`: labels are filter names, and the to-dos they group already carry their own text.

**To-dos linked to an event.** `linkedTo` points from the item to the plan (the shape of `TripExpense.linkedTo`), so an event can have many to-dos and the event document is untouched. Only shared items link: a private one lives under its owner's uid, `createChecklistItem` writes `linkedTo: null` for it, and the personal rule accepts the key only as `null`. `selectBookingStatusByKey` is one pass over the shared items into a `Map` of `{ total, open }` per link key, which `useBookingStatus` reads per card. `LinkedTodosBadge` (activities and dining, `TODO_TRACKED_EVENT_TYPES`; stays and rentals are booked when added) shows what is left first ("📝 N to do · X of Y done", short on a phone) and "✅ All done" once every linked item is; a card with nothing linked shows no tab. The post-save question's three chips (`BOOKING_VERBS`) each create a Bookings to-do on the spot and offer Undo (a delete). Its tap opens `LinkChecklistSheet` ("To-dos") through `RelatedFlowProvider.startLinkChecklist`: only the event's linked items (tick done, Unlink) with "Add a new to-do" and "Link an existing to-do", which swaps in the unlinked items to pick, open first and done ones too (staged checkboxes, search from 8). `linkChecklistItems` is one transaction that re-reads every picked item and aborts if one was linked elsewhere meanwhile (a link whose event was deleted counts as free); unlinking is a transaction that clears only items still linked to that event. The event form's To-dos chip (`MultiPillGroup` over unlinked items, open first, plus the ones already linked) hands `{ picked, initial }` through `SubmitOptions.bookings` to `useSyncBookings` (used by `TimelineSection` and `IdeaToEventModal`), which links the new picks and unlinks only the ones that were linked when the form opened (`syncEventBookings`; link and unlink fail separately, a failure toasts and leaves the saved event alone). The tab, the drawer action and the post-save question go away once the event has started (`getEventSubject` sets `tracksTodos` and `tracksBooking` false), because a booking reminder expires with the event; a done to-do can still be linked, which is how "already booked" is said. Retyping an activity or dining event to another type (travel, free time) unlinks its to-dos on save; between activity and dining the links stay. A link to a deleted event reads as none (`getLiveLink`); deleting an event does not rewrite its to-dos. Rules: `isChecklistShapeValid` accepts `linkedTo` through `get('linkedTo', null)`, and `isChecklistLinkUpdateValid` lets Editors change only `linkedTo` and `lastEditedAt` on a live trip, when every other item edit is Admin-only. Nothing limits how many to-dos one event has beyond the checklist's own size.

**To-dos on the route (Easier planning).** `selectOpenDueBeforeEvent` (`store/dueBeforeEventSelectors.ts`) is the one list of the viewer's open to-dos due before an event they are in, starting within a week, and counts only what the viewer may tick (an Anyone to-do only for a planner, `canEditExistingItem`, since the rules let anyone else tick only what is picked for them); it keeps one memoized result (`lruMemoize`), since `now` moves each minute. The stop's pill (`StopTodosSheet`), the day's notice (`DayTodoNotice`), the date dot (`getDayMarkTone`) and the Overview tab's overdue count (`countOverdue`) all read it. An event's details (`components/EventDetails.tsx`, which holds `EventDetailLines` and `EventToDoBlock`) take every to-do linked to the event from `getEventTodoBlock` (`utils/eventTodoBlock.ts`): the block leads only when the viewer is in the event, it isn't archived or started (its start, else its due time), and one of the viewer's tickable to-dos is open and due before it. Ticks go through `useTickTodo` (the existing `toggleChecklistItem`, with Undo, and the success toast taken back if the write fails). `check:waypoint-todos` covers the pure helpers. Closed gate: the card keeps `LinkedTodosBadge`.

**An event's mark (Easier planning).** `getEventMarkView` (`utils/eventMark.ts`, pure, covered by `check:waypoint-marks`) decides what a stop shows: a placeholder's dashed tile, else the photo (`getEventPhoto`, today's `getDisplayImage`: the link preview's image, else the place's photo; it reads the event's links once several links arrive) unless `showPhotoOnRoute` is `false`, else `markEmoji` when it is in `EVENT_MARK_EMOJI`, else `getDefaultEventMark` (whole words of the title and the place's type, then the kind and meal). `EventMark` draws it at 40 or 28; `ChooseMarkSheet` wraps the shared `@/components/EmojiPicker` (categories, a suggested row from `getMarkSuggestions`, opening on `getMarkCategory`: the chosen emoji's category, else the kind's) and writes one field at a time through `setEventMark` (`canChangeEvent`, refusing an emoji outside the set unless it is the one already stored), with Undo putting back only the mark it changed, so a photo switch flipped since is kept. Both fields are tracked by History (aspect "mark"), so Undo and Restore cover them. Rules: `markEmoji` is null or a string of at most 16 characters and `showPhotoOnRoute` null or a bool, on create and every update path that can write them; the client keeps it to the curated set. `check:waypoint-no-own-emoji` also fails on an emoji listed twice in the set (the set may share an emoji with Waypoint's own closed-gate marks: a person's choice, not the app's chrome). Both fields are `notUseful` to connected apps. Closed gate: no mark is drawn and the card keeps its cover.

#### 5. Expense Document

Path: `apps/waypoint/trips/{tripId}/expenses/{expenseId}`

```typescript
interface TripExpense {
  id: string;
  tripId: string;
  dayIndex: number | null; // null = the "Other" bucket — not tied to any specific day (e.g. paying for the whole stay upfront)
  title: string;
  amount: number | null; // exactly one of `amount` or the amountMin/amountMax pair is populated
  amountMin: number | null; // for an estimate/range instead of a known figure (e.g. "$10-$30")
  amountMax: number | null;
  currency: string;
  isPerPerson: boolean; // amount fields are per person; totals, dues, and the split multiply by the split's headcount
  payerUid: string;
  status: ExpenseStatus; // PAID or EXPECTED/upcoming
  targetType: ExpenseTargetType; // defaults to EVERYONE_CURRENT on Add; changeable via the separate Split action
  targetMemberIds: string[]; // snapshot for EVERYONE_CURRENT (informational only; "Everyone" resolves against current members) and SPECIFIC_MEMBERS; [] for EVERYONE_INCLUDING_FUTURE (computed live from trip.members) and JUST_ME (implied as [payerUid]; older expenses only, the split editor no longer offers it and shows it as Pick people with the payer)
  splitAmounts: Record<string, number> | null; // per-member override once adjusted away from the auto-suggested even split; null = still even
  /** `markedByUid` and `log` (the last 10 flips: { isPaid, byUid, at, isReset }) are missing on older documents; read through `getRepaidStatus`. */
  paidMemberStatus: Record<
    string,
    {
      isPaid: boolean;
      paidAt: number | null;
      markedByUid: string | null;
      log: RepaidLogEntry[];
    }
  >;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}
```

**Add and Split are genuinely separate actions, not one form.** Add only needs `title`/`amount-or-range`/`dayIndex` (it starts `EXPECTED`, or `PAID` when "Paid yet?" says so) — it's saved immediately with `targetType: 'EVERYONE_CURRENT'` and `targetMemberIds` snapshotted from the trip's current members, so the fast path costs one step. Split is an explicit follow-up with two answers, Everyone or Pick people (`EVERYONE_INCLUDING_FUTURE` and `JUST_ME` are older values the editor reads as Everyone and as the payer picked, and saves as `EVERYONE_CURRENT` and `SPECIFIC_MEMBERS`), and lets the auto-suggested even split be adjusted per person via `splitAmounts`, or reset back to even by nulling it out. `updateExpenseSplit` is a transaction that writes only the split fields and refuses custom amounts if the price (`amount`, `paidAmount`, `isPerPerson`) changed since the editor opened; `updateExpense` sets `splitAmounts` to `null` when the amount or `isPerPerson` changes, since custom shares add up to the old price, and the edit form says so before saving.

`isCoveredByOther`/`coveredByUid` from the original draft are dropped for now — they're Stretch Goal fields (per the README's Covered-By Toggle) and don't need to exist on the MVP schema until that feature is actually being built.

**Confirming this covers the "who actually consumed this" case** (e.g., 4 adults at a zoo, one of whom is also paying for a child): the simplest path — one `TripExpense` per ticket, each split with the one person who uses it (`SPECIFIC_MEMBERS`) — already works with zero schema changes. A child who isn't a trip member is simply covered under the adult's own ticket, and everyone sees the same list and dues. Visually clustering related expenses under one heading ("Zoo tickets") so they don't read as unrelated line items is a real but separate improvement — worth a `groupLabel: string | null` field if it's ever prioritized, not designed further here.

#### 6. Comment / Proposal Document

Path: `apps/waypoint/trips/{tripId}/comments/{commentId}`

```typescript
interface TripComment {
  id: string;
  tripId: string;
  targetType: CommentTargetType;
  targetEntityId: string; // an eventId, stayId, or expenseId — or the tripId itself when targetType is 'TRIP'
  authorUid: string;
  authorName: string; // denormalized fallback only — UI prefers a live useUserInfo(authorUid) lookup
  authorPhotoURL: string | null;
  text: string;
  isProposal: boolean;
  proposalData: {
    field: string;
    suggestedValue: any;
    status: ProposalStatus;
    reviewedByUid: string | null;
    reviewedAt: number | null;
  } | null;
  createdAt: number;
  lastEditedAt: number;
}
```

#### 7. Trip Idea Document (restaurant, activity & stay idea board)

Path: `apps/waypoint/trips/{tripId}/ideas/{ideaId}`

```typescript
interface TripIdea {
  id: string;
  tripId: string;
  ideaType: IdeaType;
  title: string;
  notes: string | null;
  linkUrl: string | null;
  ideaDetails: IdeaDetails | null;
  stay: StayIdeaDetails | null; // a stay idea's candidate and nights; null on food and activity ideas and on documents written before it (the listener reads a missing key as null)
  addedByUid: string;
  voterUids: string[]; // []
  convertedToEntityId: string | null; // the resulting TimelineEvent or Stay id, once converted
  createdAt: number;
  lastEditedAt: number;
}

interface IdeaDetailsBase {} // shared base, mirroring TransitDetailsBase — no common fields yet

interface SingleOccasionIdeaDetails extends IdeaDetailsBase {
  // shared by ideas that happen on one day at roughly one time — Restaurant and Activity, not Stay
  suggestedDays: number[]; // [] — dayIndex values; empty means no day preference (e.g. "lunch works any day")
  suggestedTimeBlocks: TimeBlock[]; // [] — multi-select; brunch is Morning *and* Afternoon
}

interface RestaurantIdeaDetails extends SingleOccasionIdeaDetails {
  cuisines: string[]; // []
}

interface ActivityIdeaDetails extends SingleOccasionIdeaDetails {
  settings: ActivitySetting[]; // [] — multi-select, matches ActivityEventDetails.settings
}

interface StayIdeaDetails {
  candidate: CompareCandidate; // `src/lib/compare/types.ts`: link, price with its period, currency, facts (sleeps, bedrooms, beds, bathrooms), marks, shortlist; nothing here names a trip or a stay
  firstNightIndex: number | null; // nights count from 0; both null means every night of the trip
  lastNightIndex: number | null;
}

type IdeaDetails = RestaurantIdeaDetails | ActivityIdeaDetails;
```

Converting carries every known `ideaDetails` field straight across (see State Machines): Restaurant/Activity → a `TimelineEvent` with `eventDetails.cuisines`/`settings` copied directly, and `suggestedDays`/`suggestedTimeBlocks` used to pre-fill (not auto-commit) the day/time the conversion form opens to; Stay → a `Stay`, with `matchedCriteriaIds`/`perks` intentionally *not* carried over — they did their job during the decision and aren't needed once a place is booked.

`IdeaToPlan` picks the way in: behind `easier-planning` it opens `QuickAdd` with a `preset` (the idea, an optional day, `onClose`), which swaps the typed lines for one line `buildIdeaLine` reads from the idea (its title as both title and place search, link, kind, the meal's `MEAL_DEFAULT_TIMES` for food, the first suggested day or `isDaySaid: false`), renders it in a `FormSheet`, and saves through `convertIdeaToEvent` (the idea's notes and cuisines or settings added by `withIdeaDetails`) or, pencilled, through `pencilIdeaIn`: one held transaction that re-reads the idea, refuses one already on the plan, and writes the placeholder (no place, link, notes or reminder: what the spot holds lives on its options), an `eventOptions` document with `ideaId`, the idea's author, its voters' votes and its notes as the option's `note`, and the idea's `convertedToEntityId` pointing at the option, which the existing option-from-idea and idea-marking rules accept (the shape `startPlanning` writes). Undo is `deleteEvent`, which removes the options with it, so the idea reads as off the plan again. Outside the gate, before the conversion form opens, `IdeaToEventModal` looks the idea's title up with `findTopPlace` (`queries/ideaPlaceQueries.ts`, a TanStack Query; a failed or empty search reads as no place): a hit prefills the event's location, address and coordinates and leaves the title blank so the place's name becomes the title, and only a miss prefills the idea's title as a custom one.

`convertIdeaToEvent` (Editor/Admin, same gate as creating an event) is one `runTransaction`: it re-reads the idea, aborts if it was removed or already converted, then creates the event and sets `convertedToEntityId` together; the reminder is scheduled first and cancelled if the transaction fails. `firestore.rules` allow that single-field idea update only when the event is created in the same commit by the same user.

**Ideas in groups and into the plan (Easier planning).** `isTripIdeating` (`utils/tripPhase.ts`, pure) is true before the trip starts while fewer than 3 non-archived, non-travel events (pencilled-in spots included) exist and no Admin has started planning ("Start planning (Issue 118)"); `TripDetailPage` shows `IdeasWaitingBlock` in `TripSoFar`'s place while it holds. `selectIdeasForMe(state, tripId, uid)` (memoized over the ideas listener, no new read) returns per group (`RESTAURANT`, `ACTIVITY`) the ideas waiting on the viewer (not in `voterUids`, not theirs, not on the itinerary; most votes, then newest) and the group's `total` of every idea; the Ideas door's count and the Overview block both read it. The block keeps a just-voted idea in its row in a `held` map (set only from the click and timeout callbacks) so it stays a second and folds over 240ms. `IdeasSection` renders `IdeasByGroup` under the gate; the last-open group is `useLocalStorageState` under `waypoint:ideas-tab:{tripId}`, and the door's group arrives as `initialIdeaType` from `TripDetailPage`. `addIdeasToPlan` (`ideaActions.ts`) is one `writeBatch`: for each pick still undecided in the store at tap time it creates an untimed `DINING` or `ACTIVITY` event (the shape `convertIdeaToEvent` builds, `partOfDay` from the idea's first suggested block, checked by `validateEventTime`) stamped `historyBatchId` and `historyBatchKind: 'IDEAS_TO_PLAN'` (the history trigger keeps both on the event's first write, and History reads them as "added 3 ideas to the plan") and sets the idea's `convertedToEntityId`; picks already on the plan or deleted are skipped and returned by title. The toast's Undo deletes the created events (`deleteEvent`); an idea whose event is gone reads as undecided again, so its link needs no clearing. `notifyTripIdea` takes the adder's hour in a transaction on `apps/waypoint/pushState/{tripId}` (`ideaPushes.{uid}`, a timestamp) and sends nothing while the last is under an hour old.

**Stay ideas (Easier planning).** A stay idea is a `TripIdea` with `ideaType: 'STAY'`, `ideaDetails: null` and a `stay` (above). The general part is `src/lib/compare/` (`types.ts`, and `price.ts` with `pricePerUnit`: integer minor units, rounded half up, `null` without a price or units, fewer than one sharer read as one), guarded by `npm run check:compare-words`, which fails on any of `stay|trip|night|member|waypoint|airbnb` in that folder. `utils/stayCandidate.ts` is Waypoint's side of it: the empty candidate, the nights an idea covers (`null` is all `dayCount - 1`, clamped to the trip's current nights), the worked price rows (`getStayPriceRows`: a night, the total for its nights, and a night each when more than one member shares it), the row line, "Fri to Sun" or "All 4 nights", and the typed facts (`source.kind: 'TYPED'`, kept as typed while a value is unchanged). Stay ideas ride the ideas collection, listener and thunks: `createIdea` and `updateIdea` carry `stay`, and a food or activity idea always writes `stay: null`. `IDEA_TYPES` holds all three kinds (the gated Ideas screen's tabs and Overview's groups follow it); the closed-gate screens read `PLACE_IDEA_TYPES`, so a stay idea shows there only as a plain card under All. `selectIdeasForMe` leaves out a picked stay (`stay.candidate.pickedAt`) and, once the trip's stays are loaded, one a booking already covers (below), and `offerIdeasForDay` never offers one for a time slot. The share category marks `stay` `never`.

**Stay idea rules.** `ideas/{ideaId}` creates and poster updates run `hasValidIdeaKind`: `ideaType` is one of the three, and `stay` is `null` or (on a `STAY` idea) a map with only `candidate`, `firstNightIndex` and `lastNightIndex`; a night index is `null` or a whole number from 0 below the trip's nights (at least one, from `endDate - startDate` in days) with the first at or before the last, and an index left as it was keeps passing after the trip's dates move; the candidate holds only the candidate keys, a `null` or web-address link, a `null` or non-negative whole `priceMinor`, a `null` or `TOTAL`/`PER_UNIT` period, a `null` or three-capital-letter currency code, `facts` and `marks` maps, a boolean `isShortlisted` and a `null` or whole-number `pickedAt`. The poster's allowed keys gain `stay`; a new idea starts unshortlisted and unbooked, and the poster's edit keeps both as they were. Who may create, edit, vote and delete is unchanged.

#### 8. What matters to us (stay criteria, a list on the trip)

Field: `stayCriteria: StayCriterion[]` on `apps/waypoint/trips/{tripId}` (`StayCriterion` is `CompareCriterion` from `src/lib/compare/types.ts`; the listener reads a missing key as `[]`, `createTrip` writes `[]`, and the share category marks it `never`).

```typescript
interface CompareCriterion {
  id: string;
  text: string; // "Pool", "Up to $110 a night each", "At most 20 min to Downtown"
  tier: 'MUST' | 'NICE';
  kind: 'YES_NO' | 'AT_MOST' | 'AT_LEAST' | 'TIME_TO';
  factKey: string | null; // Waypoint's: 'priceEach' | 'sleeps' | 'bedrooms' | 'beds' | 'bathrooms', on AT_MOST and AT_LEAST
  limit: number | null; // minor units for priceEach, a count for the others, minutes for TIME_TO
  place: ComparePlace | null; // { label, placeId, latitude, longitude } on TIME_TO
  order: number;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}
```

At most 12 (`MAX_STAY_CRITERIA`). `store/actions/stayCriteriaActions.ts` adds, changes, removes and puts back a criterion in a `runHeldTransaction` that rewrites the list sorted by `order` with `lastEditedAt`; Author, Editor and Admin change or remove one in the client (`canChangeStayCriterion`), anyone but a viewer adds. A words-only (`YES_NO`) criterion is answered per stay by `stay.candidate.marks[criterionId]` (`CompareMark`: `MET` or `NOT_MET` with its `TYPED` source; no mark is Not known; the reader keeps only `MET` and `NOT_MET` and reads any other value as Not known), written by `setStayMark` from any member, viewers included. `setStayMark` sets or clears only the one mark: marks for a removed criterion stay on the idea so Undo restores them, and a stay's save (`updateIdea`, a transaction) re-reads the idea and keeps its latest marks rather than writing the form's copy, and only when the map would pass 12 are the oldest marks for criteria no longer on the list dropped. A restore that finds its `order` taken takes the next free one, and the trip listener keeps the first criterion for any repeated id. A limit is read from the stay (`readStayFact`: the price a night each from `pricePerUnit`, the typed facts), and a time is the drive time below.

**Ranking.** `src/lib/compare/rank.ts` (`markCandidate`, `describeStanding`, `rankCandidates`; no trip words, under `check:compare-words`, and checked by `npm run check:compare-rank`) gives each candidate a standing (musts met, not known and missed; nices met) and a group: `MEETS` (every must met), `UNKNOWN` (none missed, one not known) and `MISSES`. Candidates sort by group, then musts met, nices met, votes and the price a unit (none last); a full tie keeps the input order, and `IdeasByGroup` passes `sortStayIdeas` (votes, price, newest) as that order, so with no criteria the Issue 75 order holds. `IdeasByGroup` ranks the Stays tab with it and draws the "Misses a must · n" divider; with no criteria the Issue 75 order (votes, price, newest) stands. `utils/stayCriteria.ts` holds Waypoint's words: the card's standing and facts lines, the row's summary, the suggestions and the criterion's text.

**Drive times.** `getWaypointRouteMatrix` (callable, `functions/src/apps/waypoint/getWaypointRouteMatrix.ts`) takes a trip, up to 25 stay ideas and up to 12 criteria; it checks sign-in, the `easier-planning` switch and membership, then reads the stays' `stay.candidate.location` and the trip's `TIME_TO` criteria and asks Google's Routes API `computeRouteMatrix` (`functions/src/googleMaps/routeMatrix.ts`, driving without traffic) for the minutes, returning `{ minutes: { [ideaId]: { [criterionId]: number | null } }, skipped }`. Nothing is stored: `queries/stayTimeQueries.ts` keeps the answer in the query cache for the session, keyed by every stay's and criterion's coordinates, so a moved place asks again. It sends its chunks one after another so they don't contend on the usage counter. A clean answer is kept for the session; one with a `skipped` reason is asked again after 5 minutes, and a chunk that fails is asked once more, then the lookup is kept as a `FAILED` result with its raw message (`failure`, also set when the server itself answers `FAILED`), so the 5-minute window applies, the times read Not known and debug viewers see it through `reportFallback` and `DebugDetails`. Before Google it counts the elements in `serverUsage/googleMaps` (`functions/src/usage/reserveUsage.ts`, one transaction over the month and the person's Pacific day) (the units are given back only when Google refused the request outright, with an error status or before any answer, never after a timeout or an unusable answer) and stops at 9,500 a month and 300 a person a day (`WAYPOINT_ROUTE_MATRIX_MONTHLY_CAP`, `WAYPOINT_ROUTE_MATRIX_DAILY_PERSON_CAP`). The key is the optional `GOOGLE_MAPS_SERVER_KEY` secret, read at run time (`npm run maps:google-secret` sets it); without it, past a cap or on a failure, `skipped` says why (`NO_KEY`, `MONTH_CAP`, `PERSON_CAP`, `FAILED`), the times read Not known and the row names a cap. The emulator answers from straight-line distance instead.

**Travel times between stops.** `getWaypointRoutes` (callable, `functions/src/apps/waypoint/getWaypointRoutes.ts`) takes a trip and up to 12 legs, each `{ key, mode: DRIVE | WALK | BICYCLE | TRANSIT, from, to, departAt }` with points `{ placeId, latitude, longitude }`; it checks sign-in, the `easier-planning` switch, membership, unique keys of at most 120 characters, finite in-range coordinates and a numeric or null `departAt`, and answers `invalid-argument` otherwise. The points come from the client (trip members only, capped at 12 legs), never from the trip's documents. It asks Google's Routes API `computeRoutes` (`functions/src/googleMaps/routes.ts`) and returns `{ legs: { [key]: { minutes: number | null, meters: number | null } }, skipped }`; a leg Google has no route for is null in both. Consecutive drives where one ends at the next one's start (same coordinates) share one call as a chain of up to 11 legs; every other leg is its own call, run together. Google answers a chain with no route at all when any one of its legs has none, so such a chain is asked again one leg at a time (a unit per leg; legs the caps refuse are left out). A call that fails leaves its legs out of the answer (`FAILED` only when every call failed), so the client asks for them again after 5 minutes rather than keeping them as no route. Drives are traffic-unaware and follow the trip's `routeSettings` for tolls and highways, which the client's cache key carries, so changing them asks again; a transit leg sends `departureTime` only when `departAt` is within 7 days back and 100 days ahead. Before Google it counts one unit per call in `serverUsage/googleMaps` (`routesEssentials`, given back for every call that fails) and stops at 9,500 a month and 400 a person a day (`WAYPOINT_ROUTES_MONTHLY_CAP`, `WAYPOINT_ROUTES_DAILY_PERSON_CAP`). The key is the same optional `GOOGLE_MAPS_SERVER_KEY`; without it, past a cap or on a failure, `skipped` says why (`NO_KEY`, `MONTH_CAP`, `PERSON_CAP`, `FAILED`). The emulator answers from straight-line distance times 1.3 at 40, 4.8, 15 and 22 km/h. Nothing is stored. The same callable also answers from where the person is, live: `fromHere` with an empty `legs`, one traffic-aware call counted as `routesPro` (`WAYPOINT_ROUTES_PRO_MONTHLY_CAP`, `WAYPOINT_ROUTES_PRO_DAILY_PERSON_CAP`), the position never stored or logged. Every Navigate and directions link goes through `hooks/useOpenInMaps.ts`: the person's `apps/waypoint/tripPrefs/{uid}` `mapsApp` (`GOOGLE`, `APPLE`, `WAZE`) decides the app, asked once in `MapsAppSheet` when unset.

**An event's links.** `links` holds up to `EVENT_LINK_LIMIT` (10) `EventLink`s: `{ id, url, label, kind, preview, isFromGoogleMaps }`, `kind` one of `WEBSITE`, `RESERVATION`, `MENU`, `BOOKING`, `TICKETS` or `OTHER`, `label` at most 40 characters. `utils/linkLabels.ts` names a link from its address (OpenTable, Resy or Tock is a Reservation, a ticket seller Tickets, Airbnb, Vrbo or Booking.com a Booking, an address with "menu" in it a Menu, otherwise the first is the Website and later ones are `OTHER`, named by their site), and `utils/eventLinks.ts` holds `readEventLinks` (the stored list, or the old `linkUrl` with its kind and preview as one link, so an event saved before the list reads the same everywhere), `createEventLink`, `setFirstEventLink` and `getPrimaryEventLink` (the one a footer or card opens: a reservation, tickets or booking first, then a Website; outside Easier planning, where no Links row shows the rest, then the first, so a lone Menu link still opens as it did). Every writer saves `links` and writes `linkUrl`, `linkKind` and `linkPreview` as null, so an event moves to the list on its first save; outside Easier planning the form edits only the first link and keeps the rest. `updateEventLinks` saves a details "Add a link" straight onto the event, its Undo writing the earlier list back. A Google Maps link is refused (the place field holds it), and a Google website fill joins the list unless the person already has a website there. `firestore.rules` checks the list on every event write (`hasSafeLinks`: a list of at most 10, each with an http(s) `url`), and leaves an event with no `links` alone. History tracks `links` as one field written as JSON text (a missing list and an empty one read as no change, so the first save of an older event adds no history row, whether it writes `links: []` or moves its old single link into the list unchanged), which Undo (`undoActions`) and restore (`restoreWaypointTripVersion`) read back into a list. Connected apps read only each link's label and site (`share/manifest.ts`, transform 5).

**Place details (Easier planning).** `getWaypointPlaceDetails` (callable, `functions/src/apps/waypoint/getWaypointPlaceDetails.ts`) takes a trip and a Google place id; it checks sign-in, the `easier-planning` switch and membership, then asks Places API (New) Place Details (`functions/src/googleMaps/placeDetails.ts`, field mask `websiteUri,regularOpeningHours`, a 256 KB and 10-second cap) and returns `{ website, periods, skipped }`: the website when it is https, and the week's opening periods (a close at 24:00 read as the next day's 00:00, at most 28). Before Google it counts one unit in `serverUsage/googleMaps` (`reserveUsage`, the same counter as drive times) and stops at 950 a month and 60 a person a day (`WAYPOINT_PLACE_DETAILS_MONTHLY_CAP`, `WAYPOINT_PLACE_DETAILS_DAILY_PERSON_CAP`), giving the unit back when Google refuses outright. The key is the same optional `GOOGLE_MAPS_SERVER_KEY`, which needs Places API (New) enabled; without it, past a cap or on a failure `skipped` says why (`NO_KEY`, `MONTH_CAP`, `PERSON_CAP`, `FAILED`) and the form simply fills nothing. The emulator answers with a fixed website and week. Nothing from Google is stored: `queries/placeDetailsQueries.ts` (`askPlaceDetails`) hands the answer to the event form, which keeps the week in its draft (`placeWeek`), and only what the person saves lands on the event (`venueOpenTime`, `venueCloseTime` with `hoursSource: 'GOOGLE_MAPS'`, a Website link in `links` with `isFromGoogleMaps: true`) beside the place id. `getPlaceFill` fills hours only for dining, activities, errands and other, and only over hours that are empty or Google's own; the link only over an empty link or the website it filled before, so a re-pick never overwrites what the person typed. The hours shown are the event's own day's (`getTripWeekday`, `getHoursOn` in `utils/timeFit.ts`, which also reads when the night before's opening ends past midnight), saved with that weekday (`hoursWeekday`), and a day with nothing open saves no hours. A pick or a typed name first clears what Google filled, so a failed lookup never leaves the last place's hours. A stop later moved to another weekday (moved, re-dated, or the trip shifted) reads "Fri’s hours from Google Maps" with no closed line until it is edited, when the form asks again for that day (`placeDetailsQueryOptions`); answers are kept for the session by place id, so a re-pick costs nothing. `checkVenueHours` gives the amber line ("Closed by 9:00 PM on Thu", "Opens at 11:00 AM on Fri", "Closed all day on Fri"; an event with no end counts as an hour, an errand as 30 minutes, overnight venues read past midnight): the form shows it first in `WhereItFits` through `extraLines` (three lines at most), and an event's details under its hours, behind the switch. A failed ask is `reportFallback('waypoint-place-details')`.

**Rules.** The trip update gains `isStayCriteriaUpdate()`, first in its chain: only `stayCriteria` and `lastEditedAt` change, the writer is not a viewer, the list holds at most 12, and each item either was already on the trip or passes `isStayCriterion` (only the criterion keys, all present; text 1 to 80 characters; the four kinds and two tiers; a known `factKey` or `null`; a whole `limit` from 0 or `null`; a `place` that passes `isComparePlace` or `null`), which keeps a write under the 1,000-expression limit. On `ideas/{ideaId}`, any member may change `stay.candidate.marks` alone, a map of at most 12; and `isValidStayCandidate` checks `location` with `isComparePlace`.

**Compare, shortlist and booking (Easier planning).** `src/lib/compare/compare.ts` (no trip words, under `check:compare-words`, cases in `check:compare-rank`) turns the picked candidates and the criteria into rows: `buildComparison` gives one row per criterion, musts then nices by their order, each cell `MET`, `NOT_MET` or `UNKNOWN` from `markCandidate` with its figure (the fact's value or the minutes a limit tested, `null` for a yes/no), and `differs` when any two cells' states or figures differ (`valuesDiffer`, where not known counts as a value). `StayCompareScreen` adds the facts rows and the votes row from Waypoint's words. The shortlist is `stay.candidate.isShortlisted`, flipped in place by `setStayShortlist` (an Editor or Admin, as `canEditExistingItem`; no toast, since the flag shows where it was tapped). Booking is `bookStayIdea` (`stayActions.ts`), one `runHeldTransaction`: it reads the idea (and its earlier stay when a pick exists, refusing "Someone already booked this one." while that stay is there), creates the `Stay` from the form (`buildStayDocument`, the shape `createStay` writes), sets the idea's `convertedToEntityId` and `stay.candidate.pickedAt`, and, when the person leaves "Add the price to Expenses" on, adds one expected `LODGING` expense linked to the stay, split among everyone (`buildExpenseDocument`, the shape `createExpense` writes, with no payer while expected). It writes at once with no Undo toast: the stay it creates is the confirmation, and the way back is removing the stay. `deleteStay` is now one `writeBatch` that removes the stay and clears `convertedToEntityId` and `pickedAt` on any idea pointing at it, so the idea and the ones it covered are open again. `utils/stayPick.ts` (`getStayPicks`, `isStayIdeaPicked`, checked by `check:waypoint-stay-pick`) reads the picks: an idea is picked while `pickedAt` is set and its stay still exists, and an unpicked idea whose nights overlap a booked stay's is not chosen (the stay's own check-in and check-out days, so booking for different nights or changing the stay later moves the line; the idea's nights only when the stay has no days), derived at read time so nothing is written to the other ideas. The booking refuses "The price just changed." when the idea's price moved since the form opened, so the expense never records an old price. `updateIdea` keeps the latest marks, shortlist and pick when the poster saves, and refuses to turn a shortlisted or booked stay into another kind of idea with a plain sentence, since the rules keep both flags fixed in the poster's edit.

**Compare and booking rules.** On `ideas/{ideaId}`: an Editor or Admin (as `canEditTripPlan`) may change `stay.candidate.isShortlisted` alone; booking changes only `convertedToEntityId` and `stay.candidate.pickedAt`, by someone who can add to the trip, when the idea has no live stay, and only with a new stay created in the same commit by the same person (`existsAfter`, `getAfter(...).createdBy`); clearing both is open to any member only in a commit where that stay no longer exists. Creates need `isShortlisted` false and `pickedAt` null, and the poster's edit leaves both as they were.

#### Shared Album — a link, not stored photos

No `AlbumPhoto` collection, no Storage usage — just the `sharedAlbumUrl`/`sharedAlbumSetByUid`/`sharedAlbumSetAt` fields on `TripSpace` above.

#### Live Travel Status (Realtime Database, not Firestore)

Path: `/waypointStatus/{tripId}/{uid}`

```typescript
{
  status: string; // capped at 50 characters, enforced client-side and by an RTDB validation rule
  note: string | null;
  updatedAt: number;
}
```

Ephemeral by design, mirroring the existing `/presence/{userId}` pattern: no history, latest write wins.

---

## State Machines & Logic

**1. Event Active Status Machine**

```
[UPCOMING] ---> now >= start ---> [ACTIVE] ---> now >= impliedEnd ---> [COMPLETED]
```

`start`/`impliedEnd` are real instants, computed by `getEventTime` in `utils/tripTime.ts`: on a relative trip, the event's trip day + `startTime` read in its effective zone (`event.timezone ?? trip.timezone`); on an absolute trip, `startAt`. `impliedEnd` is the explicit end when set, otherwise the end of the event's own day — an event with no end time doesn't stay "Active Now" forever. An event with no day, or on a day outside the trip's dates, has no instant and is never live. A trip's Active/Past badge and progress are judged by the viewer's local calendar day, so its last day still counts as active; who may write (admin-only once underway) uses the UTC boundaries `firestore.rules` can see (`startDate` to `endDate` + one day). Among several simultaneously `ACTIVE` events, the Now pill shows whichever started most recently.

**2. Proposal Approval State Machine**

```
[PENDING] ---> Editor/Admin clicks "Approve" ---> Batch apply change to Event/Stay/Expense doc + set ProposalStatus to APPROVED
           ---> Editor/Admin clicks "Decline" ---> Set ProposalStatus to DECLINED
```

Once the trip has started, approving a proposal against an **event** specifically is Admin-only, not Editor — approving is itself a way of changing the event, so it follows the same rule as a direct edit (see #4). Proposals against Stays/Expenses are unaffected.

**3. Stay / Leg Segmentation (derived, not stored)**

No separate "Leg" entity. The timeline groups by `dayIndex`/`endDayIndex`; which `Stay` is "active" for a day is derived by checking whether the day falls between each Stay's planned arrival and departure days — the group's actual intent, not the official check-in/check-out. A transition day can have more than one Stay active (checking out of one place, into another the same day) — the derivation returns every matching Stay, not just one, and the UI stacks their banners.

**4. Event Change Visibility — append-only history, Admin-only after start**

Two conditions, both required:
- **Gated to an already-started trip**: `changeHistory` only accumulates once `now >= trip.startDate`.
- **Every edit is appended, not overwritten**: on a write touching `startTime`/`endTime` (`startAt`/`endAt` on absolute trips)/`locationName`/`dayIndex`/`endDayIndex`, the client diffs against the previous state, collects every changed field into one `EventChangeSnapshot`, and appends it. If Admin A moves the start time and Admin B later moves the location, both snapshots survive in order.

Combined with the write rule below, every entry in `changeHistory` was necessarily made by an Admin, which is what makes the log trustworthy. Updating or deleting an *existing* event once the trip has started is Admin-only; creating a brand-new event or stay follows the same narrowing — open to Editors before the trip starts, Admin-only once it has (`canCreateItem`) — since an already-underway plan needs one steward either way.

**Worth flagging in the UI**: the *live* value of a field is always whoever wrote last, even though both edits remain visible in `changeHistory`. If Admin A moves an event to 2pm and Admin B independently moves the same event to 3pm moments later, A's edit doesn't disappear from the record, but it's no longer what's shown by default — someone would need to expand the history to see it happened at all. That's expected last-write-wins behavior, not a bug, but the UI shouldn't make it look like B's edit is the *only* one that occurred.

**Relative vs. absolute times**

Trips carry a `timeModel`. A **relative** trip stores every dated item as a trip day number plus a floating `"HH:mm"` — "Day 2, 09:00" is 9:00 AM wherever you are, shown identically to every viewer, which is what makes moving the trip's dates a single trip-document write. An **absolute** trip (anything created before relative times; a document with no `timeModel`) keeps events and stays as real timestamps and its dates are fixed: the date editor is hidden and `firestore.rules` rejects a change to `startDate`/`endDate`/`timezone`. `utils/tripTime.ts` is the one place that knows about both: `getEventTime`/`getStayTime` normalise either shape for the UI and selectors, and `buildEventTimeFields`/`buildStayTimeFields` build the right write for each. Superseded fields (`startAt`, `checkInAt`, …) stay in the types, marked `@deprecated`, because existing trips still carry them.

A zone is only needed to turn a relative time into a real instant — for reminders and the Now / Up next pill. `trip.timezone` is the default (the creator's zone at creation, editable from the trip header); an event or stay can override it, and an event's end can be in yet another zone (`endTimezone`, e.g. a flight that lands elsewhere: its clock times then read in their own zones, and ordering is checked on the real instants, since the end can read earlier on the clock than the start). Zones come from the runtime's IANA database, so daylight saving is automatic and a zone that doesn't observe it (Phoenix) stays put; the picker (`@/utils/timezoneSearch`) searches by city, nearby well-known cities and zone name ("Eastern Time Zone"), and an airport's own zone fills a flight's departure and arrival zones. Day-of views, grouping and display never use it.

**Days around the trip.** An event, stay, rental or expense may be dated up to `MAX_DAYS_OUTSIDE_TRIP` (3) days before the first day or after the last, for travel days; those days get their own timeline tab ("1 day before · Oct 14") once something is planned on them. Anything further out is still stored but shows under "Outside trip dates". A **checklist item's** due day is unbounded (book the car two months ahead) and is a distance from the trip's start, so it always moves with the trip.

**4a. Changing Trip Dates**

On a relative trip the default is one write to the trip document: every item keeps its day number, so everything moves with the trip. Items whose day is now more than 3 days past the last day (or before the first) are kept, not nulled — they render under an "Outside trip dates" group and come back if the trip is extended again; the edit form warns about how many will land there. Every date input that is part of a range (trip, event, stay) carries the end along when the start moves, keeping the range's length.

When the start date moves, the edit form also asks **"What happens to your plans?"** as two pills, "They move with the trip" (the default, with a line saying how many days everything slides) and "They stay on their dates". Choosing the second, the client calls the `shiftTripDates` callable, which rebases every event, stay, rental and expense's day number, and each idea's suggested days (checklist due days are never rebased: they stay relative to the trip's start), by the start-date delta inside one Admin SDK transaction — Admin because `firestore.rules` limit who can write events and stays on a live trip, and a transaction so a concurrent edit can't be half-applied. A trip with more than ~450 items is refused rather than half-rebased.

Reminders are absolute instants (the delivery function only reads `scheduledFor`), so they have to follow the trip: the `rescheduleTripReminders` Firestore trigger runs when a relative trip's `startDate`, `endDate` or `timezone` changes and re-derives every reminder from the stored events — moved when the event is still on the calendar, cancelled when it falls outside the trip or has no day, and re-created (with `reminderId` written back) when it returns to range after its reminder was cancelled or sent. Clients can only cancel a reminder, so this is the one place a reminder is rescheduled.

**4b. Deleting a Trip**

An Admin deletes a trip through the `deleteTrip` callable, not a client `deleteDoc` — deleting a Firestore parent document leaves its subcollections behind, and the invite-code rule denies client deletes. The function removes the trip document and its invite code in one batch (so a trip is never left with a live invite), then recursively deletes the trip's subcollections, its `pendingRequests`, each member's personal expenses for the trip (`where('tripId', '==', tripId)` under every current member's uid; a removed member's are left, since the rules let only the owner delete them), its events' scheduled reminders, its `remindLog` entries, and its Storage files.

**5. Dues / Settle-Up Calculation**

Client-side (`splitCalculators.ts`) over the already-loaded expenses, with two qualifications the earlier draft didn't have:
- **Only `status: 'PAID'` expenses with a resolved `amount` feed the per-expense dues** (early payments, below, are the exception: they net in from an `EXPECTED` expense). An `EXPECTED`/range expense contributes to the Expected and Total figures on the Expenses screen, but not to "who owes whom" yet — it doesn't have a final, splittable number until it's actually paid.
- **Paid early (`earlyPayments`).** On an `EXPECTED` expense a member in its split can record money they already sent someone: `earlyPayments[fromUid] = { toUid, amount, paidAt, isReturned, returnedAt }`, one per member per expense, written with dotted-path `updateDoc` (`setEarlyPayment`, `removeEarlyPayment`, `setEarlyPaymentReturned`) so it never overwrites anyone's concurrent write or an editor's save. The amount can't exceed the sender's share (for an estimated range, the share of the maximum; the default is the share of the minimum). Money sent early is money the recipient holds for the sender, so `computePairSettlements` lowers what the sender owes the recipient by it until it is returned, and a pair with only early payments still appears. Once the recipient pays the expense, their share of it cancels against the early payment (anything extra stays owed back); if someone else pays, or the plan falls through, the recipient still owes it, and the sender taps "Got it back". Netting is per expense (`groupOwedByDirection`): an applied early payment covers that sender's share, only the excess is owed back, and marking a share repaid cannot double-count it. The Dues summary opens with a notice for the signed-in person's pending or held early payments, and the pair sheet lists how the net adds up. Rules: a member writes only their own key; amount, recipient and shape are validated; once the expense is paid only `isReturned`/`returnedAt` can change (or the entry be removed); editors can't add or change one but can remove one (a wrong claim, or its author left); an expense that has any early payment can't be deleted until each is removed; an amount can't exceed the whole expense, and an everyone-expense counts whoever is on the trip now. Documents without the key read as `{}` (`getEarlyPayments`).
- **A paid expense is its payer's (`canChangeExpense`).** When `status == 'PAID'` and `payerUid` is set, the general update and the delete are allowed only to the payer (any role) or, once the payer is no longer in `members`, an Admin; otherwise Admins and Editors as before. The client mirrors it in `utils/roleGuards.ts` `canChangeExpense` (Expenses actions, the event delete's linked-expense choices). Still open to others: a member's own `paidMemberStatus` key, their own early payment, an editor removing an early payment, and an editor's link write (it must set `linkedTo` to a link, and may also touch only `lastEditedAt` and a `dayIndex` that was null; unlinking is the payer's). A write refused because the expense was paid meanwhile reads "Once someone has paid it, only they can change it" (`explainDenied`), and Mark paid says so before an Editor names someone else as the payer.
- **The Expenses totals have three views**: per person, group, and mine (`computeMemberTotals`: what I paid, what is still expected for me, my total share; ranges stay ranges).
- **"Everyone" expenses (`EVERYONE_CURRENT`, and the legacy `EVERYONE_INCLUDING_FUTURE`) compute their share against the trip's *current* `members` at calculation time**, not the stored `targetMemberIds` snapshot, so someone who joins later is included even in already-paid dues. The Split modal offers a single "Everyone on the trip" option. `SPECIFIC_MEMBERS` uses the stored `targetMemberIds`. `splitAmounts`, when set, overrides the even split per member, but only while it covers everyone in the split; once a new member is missing from it, the split falls back to an even division across whichever member set applies.

**The expense form (`ExpenseFlow`).** Adding is a `QuestionFlow` in a `FormSheet`; editing is the same answers as one form (the link summary, title and category, `PriceQuestion`, then the chips), with no payment and no audience in it. One `FlowData` value holds every answer, so a draft is one `useFormDraft` / `useKeepFormDraft` pair (`waypoint:new-expense:{tripId}:{link or audience}`, `DraftRestoredNotice`, `useDiscardGuard` on every way out). Steps, in order: `for` (the plan question, asked when the trip has plans and no prefill; a pick runs `pickLink`, whose `autoFill` refs remember what it filled so the next pick replaces only that), `what` (title and category, folded when a plan filled them), `who` (Everyone, Some of us, Just me; hidden for `canShare={false}` and a private start), `priced` (only when two or more share it: `BasisCards`, nothing chosen unless a stay or rental is linked), `know` (exact or roughly; a dining pick starts on roughly), `amount` (`MoneyInput`s and `WorkedNumbers`) and `paid`. Everything after them is the review ("Anything else?"): the rows (`QuestionFlow`'s `renderAnswered` draws them, the 2px progress line and the plan's "Linked to" row), the chips (trip day, group, note) and the footer's Add or Add as paid. Back is `useQuestionFlow().back` (it asks the previous question again by un-passing it, so moving on walks the later ones once more; from the review it clears the reviewed state and asks the last question again in place, so the footer Back and the gesture walk the whole way to step 1), wired to the footer and to `useBackStep` so the phone's back gesture takes one question before `useDiscardGuard` sees a close. On a phone the form body has a minimum height so the 92dvh drawer keeps its top on every step. Every step has a `blocker` the footer's `note` shows while its Next is off. A failed save keeps the plain line, logs the error and shows `DebugDetails` with the browser's message. `utils/expensePrice.ts` holds the draft shape, the worked sum (`getWorkedLines`) and the one-line "$116 each · $232 total" (`getPriceSummary`, from the same figures), and the amount is `AmountHero`; a basis of `null` means not asked yet, saved as `isPerPerson` only when the expense is shared. "Just me" saves through `onSubmitPersonal` with the typed amount or range kept. A personal expense is never a second form: a start from "Just for me" or a Commenter (`isStartingPrivate`) skips `who`, `initialPersonal` edits one (the same edit body without the audience row, saved through `onSubmitPersonal` into `updatePersonalExpense` with its status kept, and a `waypoint:personal-expense:{id}` draft), and every private step, the review and the edit form carry `privateLine`. Step `for` always shows for a private start (the whole itinerary, filled from but never linked, since `link` there only drives the "Filled in from" row and `onSubmitPersonal` never writes it; the record has no field for it, so an edit starts with none), and `FillFromReceipt` is its third row: `extractReceiptFromFile` (any member, no gate) fills the title from the merchant, the amount from the total, the category from its kind when none is picked and the day through `getReceiptDay` (`utils/receiptReading.ts`, which the receipt splitter shares); a failed reading shows `getAiReadFailureMessage` and `DebugDetails`, and nothing saves until Add. The personal row opens `ExpenseDetails` (a `DetailSheet`: the figure through `formatPersonalRange`, expected or paid with its day, the note; the footer's Mark paid, which for an estimate or a closed one asks "What did it come to?" in the sheet before `markPersonalExpensePaid`, Mark as unpaid, and the close-out's "Enter what it really cost" and "Put it back"; an action-rows card with Change it and Delete, whose delete confirms, keyed by id and status so a status change redraws it), so the editor carries no paid bar. `ExpensesSection` holds `editingPersonalId` and `personalDetailsId` and reads the live record from `personalExpenses`, so an edit sends the live status and day; Modify remembers the details it came from and Cancel or Save reopens them. Mark as unpaid confirms before `markPersonalExpenseUnpaid`. `fillFromReceipt` leaves the amount alone for a non-USD currency and notes a date outside the trip; a read that finishes after the person moved on is ignored. "Paid yet?" writes `status` and `payerUid` with the create (`null` for each paid their own), and a range with a paid answer first asks what it came to and is saved as that one amount in the same basis. `AddRelatedFlow` passes no `onSubmitPersonal`, so its form offers no Just me.

**Personal expenses (private, per member).** Path: `apps/waypoint/personalExpenses/{uid}/items/{expenseId}`, following the per-member private pattern (a one-line `request.auth.uid == uid` rule, no `where` on the owner, no composite index; the client lists with `where('tripId', '==', tripId)`).

```ts
interface PersonalExpense {
  id: string;
  tripId: string;
  dayIndex: number | null;
  title: string;
  amount: number | null; // known amount; null while it is an estimate (no split or payer)
  amountMin: number | null; // an estimate's range: amount null, min < max; older documents lack the pair
  amountMax: number | null;
  currency: string;
  status: ExpenseStatus; // PAID or EXPECTED
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
  createdAt: number;
  lastEditedAt: number;
}
```

Amounts are dollars rounded to cents on write (like `TripExpense.amount`), and there is no cap on how many one member keeps. They are a separate collection, not a flag on `TripExpense`, because a flag cannot be hidden by `firestore.rules` from a trip-wide list query (and older expenses would lack it). Rules: only the owner reads, creates, updates or deletes, and every write must keep a strict shape (`isPersonalExpenseKeys`, `isPersonalExpenseValues`). Dues, early payments and every other member's totals never read this collection. `useWaypointSync` runs one listener for the signed-in user and the open trip (`startPersonalExpensesListener`) into `personalExpenses`, and `computePersonalTotals` sums them by status into a `MoneyRange` each; `ExpensesSection` adds that to each totals card (`+ $40–$60 personal`, then the combined range, all through one `formatPersonalRange`). Every reader goes through `readPersonalAmount` (`utils/personalAmount.ts`: a missing pair reads as `amount`) and every write writes all three keys (`getPersonalExpenseFields`; equal ends save as exact). `markPersonalExpensePaid({ amount })` takes what an estimate really cost and nulls the pair; an exact one stays one tap; `markPersonalExpenseUnpaid` writes `getReopenedAtForUnpaid`. Mark paid is a plain write, so it shows at once offline: if another device turned the expense into an estimate since, the rules refuse a paid expense without a number `amount` and the editor says to open it again. The rules allow `amount` null and `amountMin`/`amountMax` null or ≥ 0, read with `.get(…, null)` so legacy documents still update. The editor saves the expense's stored status, never one kept in a draft. The per-status amount is the same in all three views because a personal expense is wholly the owner's.

**6. Total Expenses Rollup (derived, not stored)**

Three figures on the Expenses screen — Paid so far, Expected/upcoming, and their combined Total — are each a sum over the day-grouped (or "Other") expense list, filtered by `status`. When any contributing `EXPECTED` expense is a range, the Expected and Total figures are themselves ranges (sum of mins, sum of maxes).

**7. Live Travel Status**

Writes go straight to Realtime Database at `/waypointStatus/{tripId}/{uid}` — ephemeral and high-frequency, outside Firestore/Redux's optimistic-write machinery, the same way presence does.

**8. Shared Album Reminder — visibility, not notification**

A plain selector: *(current time is near the end of `dayIndex`, or near the trip's `endDate`)*. If `sharedAlbumUrl` is set, nudge everyone to add today's photos there; if not, nudge an Editor/Admin to add one. No device tokens, no scheduled Cloud Function.

**9. Realtime Presence Integration**

Unchanged: consumed from the global `/presence/{userId}` RTDB path, matched against trip members.

**10. Idea Board Prominence (derived, not stored)**

Whether the idea board renders prominent (pre-trip) or quiet (post-start) is derived purely from `now < trip.startDate` — the viewer's clock (`hasTripStarted`); it only changes how loud the card is, not who may add. Pre-trip, Overview shows one prominent card (an Activities / Restaurants toggle, defaulting to Activities, over that type's top three undecided ideas with inline voting; tapping one opens its details (drawer on phones, popover on wider screens); plus an "Add an idea" button and "See all"); once the trip starts it becomes a quiet chevron row on phones, the Ideas tab stays on desktop, and any member can still add an idea there (only the itinerary narrows to Admins once the trip starts), while voting and reading never close. An idea with `convertedToEntityId` set shows an "On the itinerary" badge and drops out of the Overview preview.

**11. Idea → Itinerary Conversion**

One atomic write either way: create the target entity (a `TimelineEvent` for Restaurant/Activity, a `Stay` for a Stay idea) and set `convertedToEntityId` on the source `TripIdea` in the same batch. Follows the same permission as creating that target type directly (`EDITOR`/`ADMIN`), even though posting/voting on the idea itself is open to everyone.

**12. Stay Idea Grouping (derived, not stored)**

A client-side `groupBy` on `ideaDetails.location` over the already-loaded ideas list — a plain string tag, not a query.

**13. Member Approval, Removal, and Role Changes (Admin-only)**

```
[REQUESTED] (apps/waypoint/pendingRequests/{uid}_{tripId} created on following the invite link)
   ---> Admin approves, choosing a role ---> atomic batch: add uid to trips/{tripId}.members with that role + delete the request doc
   ---> Admin declines ---> delete the request doc, no membership granted
[MEMBER] ---> a different Admin changes their role (promotion to Admin included) ---> role updated
         ---> a different Admin removes ("kicks") them ---> uid removed from `members`; historical
              assignments (past checklist/expense/comment records) are left as-is — only future access is revoked
```

**13a. Event Archive, Activity Tracking, and Suggested Replacements**

`TimelineEvent` additionally carries `isArchived: boolean` and `seenBy: Record<uid, number>`. Archiving mirrors the trip-level pattern (`isArchived`/`setTripArchived`) — an Admin-only toggle (enforced in the action, the UI, and `firestore.rules` alike — whatever the trip's phase, since approving a suggestion archives its source event even pre-trip), offered in the Timeline once the trip has started, that excludes the event from the default Timeline view without deleting it. `seenBy` tracks, per member, when they last viewed an event; a member writes only their own key, through a Firestore transaction (not a plain `updateDoc`) since it's a genuinely multi-writer map — the same reasoning `runTransaction`-based writes elsewhere in this doc apply to `members`.

**Own things and "I'm in" (Issue 54).** An event is someone's *own thing* when its author made it for named people (`SPECIFIC_MEMBERS`) in one of the everyday kinds (`ACTIVITY`, `DINING`, `FREE_TIME`, `ERRAND`, and `OTHER` on older events; `ERRAND` is in none of the expense, to-do or booking tracked-type lists and its weather chip is skipped in `buildWeatherPlan`); there is no marker field. `canAddOwnEvent`, `isOwnEvent`, `canChangeEvent` and `canJoinEvent` in `utils/roleGuards.ts` say who may add, change and join one, and `createEvent`, `updateEvent`, `updateEventNotes` and `deleteEvent` check them. A non-steward's edit can never change the event's kind, its attendee type or its people. `setEventAttendance` is "I'm in" / "I'm out": a held transaction that adds or removes only the caller from `assignedMemberIds`, refuses to leave the list empty, and stamps `lastJoin: { uid, at } | null` (the latest join; cleared on leaving only when it was the leaver's own). `lastJoin` is in `CONCURRENTLY_WRITTEN_EVENT_FIELDS`, so a form save never overwrites it, and it is the one signal behind the author's "… is in for …" row in What's new (`getJoinNewsFor`): only the author is told, and a join writes no `changeHistory`, so nobody else gets an update for it.

**Pencilled in (Issue 58).** A pencilled-in spot is an ordinary event with `isPlaceholder: true` (`null` or absent reads as false) and an optional `placeholderArea: { label, latitude, longitude } | null` saying where to look ("downtown"; the label only for now, never geocoded). It keeps a day and a start time, a part of day or, for a meal, neither (`getPlaceholderMealTime` sorts it at the meal's usual time and it stays untimed otherwise), and no place. `buildPlaceholderEvent` (`utils/placeholders.ts`) shapes one for `PencilInFlow`, the meal notice's "Pencil in dinner" chip and quick add's "Pencil it in instead" (and its own placeholder reading: "dinner fri", "something sat afternoon", "dinner somewhere downtown fri 7"); all write through `createEvent`, so who may add one is who may add any event. Every save goes through `settlePlaceholder` in `eventActions.ts`: a save that sets a place, a location name, an address or coordinates decides the spot (`isPlaceholder: false`, area cleared) on the same id, so today's event form decides one too, outside the gate; its reminder stays off while it is pencilled in, and the form hides the Reminder field until then. `FindPlaceSheet` decides in place from a search (`PlaceAutocompleteInput` biased to the stop before, else the trip's city) or from an idea (`offerIdeasForDay` in `utils/ideaOffers.ts`: ideas of the matching kind not on the plan whose suggested days and times fit, by votes then newest, at most three), keeping a timeless meal on its part of day; `updateEvent` takes `ideaToMark` and `ideasToClear`, writing the idea's `convertedToEntityId` in the same batch, and the toast's Undo restores the spot and clears the mark. `formatEventTitle` (`utils/eventTitle.ts`) reads "Dinner (to decide)" in the agenda, Now pill, day rows, cards and the itinerary copy; `selectActiveEvent` skips placeholders and `selectUpNextEvent` falls back to one only when nothing decided is next. `selectTripSoFar` and `selectPlanningSoFar` count them in `toDecide` and `selectWaitingOn` lists the upcoming ones as "2 still to decide". On the server, reminders and due-before timing skip placeholders, the planner's morning push adds a "Still to decide today" line, and the share adapter (transform version 2) reads them as "Dinner (to decide)" with no place or detail. `isPlaceholder` is shared through the connections manifest; `placeholderArea` is not.

**Reminders follow who is on the event.** A member who isn't an Admin or Editor schedules a reminder for themselves only (`getReminderTargetUids`). At delivery, `waypointReminderSendHook` (`functions/src/apps/waypoint/reminders/sendHook.ts`, registered in `sendScheduledReminders`' `REMINDER_SEND_HOOKS`) re-reads the event and sends to its named people still on the trip, or every member for an everyone event, so someone who tapped "I'm in" after the reminder was made gets it and someone who left doesn't; a reminder whose event is gone, archived, has its reminder off or has nobody left on it is cancelled (`check:waypoint-pushes`). A steward's save leaves `assignedMemberIds` alone unless the form changed who's on it, so it never undoes a join made while the form was open. "I'm in" never applies to travel, which stays with the plan's stewards.

An event is "unseen activity" for a member when its `createdAt` (if `>= trip.startDate`, i.e. created post-start) or its latest `changeHistory` entry's `latestChangedAt` is newer than that member's `seenBy` entry. Overview surfaces these under a "Recent updates" list; opening an event's details marks it seen.

`apps/waypoint/trips/{tripId}/eventSuggestions/{id}` is the older "Suggest a change" record, deprecated by Other options (below): nothing new is written there, and a pending one is read as an option (`suggestionToOption`) and edited, voted on (its `upvotedBy` is the votes) and swapped in like one. Rules still let any member upvote and its author edit, and its author or whoever may change the plan delete it. Approving and declining (`approveEventSuggestion`, `declineEventSuggestion`) are superseded by swapping in and removing an option.

**13b. Admin Announcements**

`apps/waypoint/trips/{tripId}/announcements/{id}`: `severity` (`INFO`/`HEADS_UP`/`URGENT`), `title`, `body` (may be empty), an optional `expiresAt`, `sendPush` (`false` keeps the push from going out; `null` on older announcements, which all pushed), and `dismissedBy: Record<uid, number>` (own-key-only, transactional, same shape/reasoning as `seenBy` above). Create/delete is Admin-only, and the author can't dismiss their own announcement (the rule rejects it, not just the UI) — the one subcollection in this schema where `EDITOR` doesn't suffice for create. "Live" for a given member is `!expired && uid not in dismissedBy`; Overview stacks every live announcement at the top, each opening a detail modal with a Dismiss action.

**13c. Server pushes.** Five Cloud Functions push to the devices in `userDevices/{uid}.fcmTokens` (see `functions/README.md`, "Waypoint: trip pushes"): `notifyTripAnnouncement` (a created announcement, to every member but its author, skipped once expired or when `sendPush` is `false`), `notifyTripIdea` (a created idea, to every member but who added it; the author's profile name reads "Someone" when it is an email) and `sendExpenseWrapUp` (every 30 minutes; in the 9 PM hour of the trip's own zone on a day inside its dates, the Admins get one note naming up to two of that day's `EXPECTED` expenses, only when there are some) and `sendMorningPush` (every 30 minutes; in the 8 AM hour of the trip's own zone each member gets one note: the open checklist items due that day that are theirs or for anyone, `completeByDayIndex` being the day's distance from `startDate`, negative before the trip; two days before the trip starts every member gets the getting-ready note in the same push, with their open to-do count, the first day's Open-Meteo forecast for the trip's `city` ("check the forecast" when there is none) and the first timed plan on day one; a trip with no `timezone` gets none, since 8 AM can't be placed; expected expenses that closed since yesterday's 8 AM (`getExpenseState` from the vendored `expenseCloseOut.ts`, read from `expenses where status == 'EXPECTED'` with no writes) add one line, "Closed 2 expected expenses from yesterday: enter what they cost" to every Admin and "2 you added closed yesterday: what did they cost?" to a non-Admin member for their own `createdBy`, and that line alone is enough to send the note, still through `sendBudgetedPush`; open to-dos due before an event (`dueRule == 'BEFORE_EVENT'`, no `eventRemovedAt`, the event read by id and neither archived nor missing) whose event falls on today to today+3 and hasn't started add one line to that event's people (the assignees, else the event's attendees, members only): "Before ATV tour on Sat: Sign the ATV waiver", or "2 things to do before Sat's events: …", and such a to-do is never also listed as due today, so one whose event starts before 8 AM is left out that morning; on a trip day with events each member's note also carries their first weather line (`getMorningWeatherLines` in `morningHeadsUp.ts`: today's events by `dayIndex` with `select`, at most 60, and one Open-Meteo hourly call for the trip's `city`, read through the vendored `headsUp.ts`; nothing when there is no city or the call fails); the `tripBalances` share reading is unchanged by closing, since an expected expense never enters what is owed and its early payments stay held). `sendEveningDuePush` (every 30 minutes; in the 18:00 hour of the trip's zone, each person with open to-dos due before an event on tomorrow's trip day gets one push, "Sign the ATV waiver before ATV tour tomorrow, 7:45 AM" (the arrive-by time, else the start) or "2 things to do before tomorrow's events: …", opening the one to-do (`tab=checklist&todo=<id>`, which `TripDetailPage` reads into the sheet once and drops from the address) or the checklist; it reads `checklist where dueRule == 'BEFORE_EVENT' and isCompleted == false` and the linked events by id, equality filters only; a person capped that day is dropped and the next morning's line covers the to-do unless its event starts before 8 AM, the one accepted gap; the evening is claimed once per trip day by the first run that finds lines, so a to-do added after 18:00 waits for the next morning's line). The pure parts live in `dueBeforeEventPushes.ts`, covered by `check:waypoint-pushes`. Every one goes through `sendBudgetedPush`: nothing from 22:00 to 08:00 in the trip's zone, at most 3 a day per person for Waypoint (counted in `apps/waypoint/pushBudget/{uid}`), the rest dropped. The wrap-up claims its day in `apps/waypoint/pushState/{tripId}` (`lastWrapUpDay`, `lastMorningDay` for the morning note and `lastEveningDueDay` for the evening push) inside a transaction before sending; no rule matches that path, so only the Admin SDK touches it, and `deleteTrip` removes it. Triggers are at-least-once, so a retry can repeat an announcement or idea push. A pushed name is a first name and last initial ("Alex R."). There is no per-kind switch: all five follow the browser's notification permission, and a member with no registered device gets nothing.

No member — Admin included — can change their own role; it always has to be a different Admin, which also means the trip creator can never self-demote.

**14. Auto-Generated Transit Leg (Next Steps tier, not MVP)**

```
Add an event --> is there a prior event that day?
  --> yes: propose a DRIVE TimelineEvent (isAutoGenerated: true) between the prior event and this one
  --> no, it's the day's first: propose one beforehand
--> user's call:
  --> keep as transit: customize transitType/transitDetails, set isAutoGenerated: false
  --> it's actually downtime: convert straight to a FREE_TIME event, discarding the transit-specific fields
  --> not needed: delete it
```

Defaults to driving as the common case, but genuine downtime between events (no real travel) is just as common, so converting straight to Free Time needs to be exactly as easy as accepting the default — never just accept-or-delete. `isAutoGenerated` distinguishes a still-default leg from one the user has actually looked at.

---

## Security Rules Design Criteria

> **Beta-tier rules.** Every app here is a beta app, so `firestore.rules` enforces access (sign-in, ownership, membership, roles, phases, invite flows, immutable ownership fields) and no longer validates field types, lengths, enums, key lists, list caps or timestamp bounds. Where this document says a rule checks one of those, the client's types and caps are what hold it now; the strict rules are in git history at `c784e89` and come back when the app graduates (`GRADUATING.md`).

- **`trips/{tripId}`**: read allowed if `request.auth.uid` is a key in `members` — nothing else, no pending-related exception (see Criterion #8). Changing a role and removing a member are security-critical transitions restricted to `ADMIN`.
- **`pendingRequests/{requestId}`**: see the full rules block in the Data Schema section above — three-branch read (path-based self-check, "my requests" query safety, "requests for my trip" query safety), create requires the caller's own uid plus a real, not-yet-joined trip, delete restricted to the requester or a trip Admin, update always denied.
- **`history/` and `versions/`**: members read both; only the recorder writes `history`, and only an Admin creates a named version, and only the restore callable saves a "Before restoring" one (see "Trip History").
- **`events/`, `checklist/`, `expenses/`, `stays/` subcollections**: membership-based against the parent trip's `members` map, role-checked for write (`ADMIN`/`EDITOR` full write; `COMMENTER` write on their own assigned items/proposals; `VIEWER` limited to their own expense-paid toggle and their own `earlyPayments` entry — the paid toggle may insert the member's own missing `paidMemberStatus` key on an `EVERYONE_INCLUDING_FUTURE` expense, since people who join later aren't backfilled). `createdBy` can't be spoofed post-creation; everything else — `notes`, `transitDetails`, `changeHistory`, `splitAmounts`, `dayIndex` — is a type/shape check only, so a new nullable field never touches `firestore.rules`. **`events/` and `stays/` specifically**: updating/deleting an *existing* item once `now >= trip.startDate` is `ADMIN`-only, and creating a brand-new one narrows the same way (`isTripCreateAllowed`) — `EDITOR`s can add new events/stays before the trip starts, `ADMIN`-only once it has. Event and stay shapes branch on the parent trip's `timeModel` in the client (`validateEventTime`), not in the rules: a relative trip's event has null `startAt`/`endAt`, a `"HH:mm"` `startTime` or none (a day with no time, or a `partOfDay`), `dayIndex`/`endDayIndex` null together or an int pair, and stays need all four day + time points in order; an absolute trip keeps the timestamp shape. New trips must be created `RELATIVE` with a `timezone`, `timeModel` can't change afterwards, and an absolute trip's dates and timezone can't be edited. A trip counts as active through its whole last day (`endDate` + one day).
- **`events/` own things and "I'm in"** (two widened branches): any member but a Viewer may create an event that is their own thing (themselves as `createdBy` and as the only `assignedMemberIds`, an everyday kind, the right `tripId`, not archived, no `lastJoin`, a safe link) in any phase, and its author may update it (kind, people, `lastJoin`, `tripId`, `createdBy` and the archive fields kept) or delete it while it isn't archived. Any member, a Viewer included, may change an unarchived, non-travel `SPECIFIC_MEMBERS` event's `assignedMemberIds` by their own uid alone (no duplicates, never empty), touching only that list, `lastEditedAt` and `lastJoin`, which on a join must name them with a time within a few minutes of now (`lastEditedAt` no later than that), and on a leave stays as it was or is cleared when it was theirs. Non-members and signed-out callers are refused as before.
- **`ideas/` marked from a pencilled-in spot** (two narrow branches): a member who may change an event and either made it or may edit the plan may, in the same commit, set an idea's `convertedToEntityId` to that event when the commit turns the event from pencilled in to decided and the idea is not already on the plan (its mark empty or naming an event that no longer exists), and may clear the mark when the same commit turns that event back into a pencilled-in spot. Each touches only `convertedToEntityId`, and the event write in the same commit is checked by the event rules as before; every other idea write is unchanged. Proven against the base rules as Admin, Editor, Commenter, Viewer, another user and signed out.
- **`comments/{commentId}`**: posting is covered by the general membership rule; approving/declining a proposal is a dedicated narrow rule restricted to `ADMIN`/`EDITOR` (or `ADMIN`-only post-trip-start for event-targeted proposals, per State Machine #2).
- **`ideas/{ideaId}`**: reading open to any trip member, and creating open to any member (every role) **in any trip phase**, as themselves (`addedByUid`) with no votes but their own and no `convertedToEntityId`. Voting is narrow and never closes: a member can only add/remove *their own* uid from `voterUids`. `linkUrl` must be `null` or an `http(s)://` URL (it is rendered as an href), validated client-side by the shared `isValidHttpUrl` in `src/utils/urlUtils.ts`. Editing and deleting are open in any trip phase, but editing is the idea's poster only (an Admin can additionally delete anyone's idea): an edit may change only `ideaType`, `title`, `notes`, `linkUrl`, `ideaDetails`, `stay` and `lastEditedAt` (never votes, `addedByUid` or `convertedToEntityId`), and a delete of an already-converted idea leaves its event untouched. Setting `convertedToEntityId` is denied until the issue that adds it. Idea `suggestedDays` follow the "keep plans on their original dates" shift like other items, except that suggested days landing outside the new range are cleared — the idea itself is always kept, and with none left it just has no day preference. Without that option the days stay put, and the card hides any beyond the trip's length.
- **`stayCriteria`** (a list on the trip): read with the trip; any member but a viewer writes it, and only it (section 8).
- **Criterion #7 (visibility field as query filter)**: not applicable — Waypoint has no private/public-style field anywhere in this schema.
- **Criterion #8**: confirmed satisfied by construction — see the Data Schema section's pending-requests writeup.

---

## Client State Management (Redux Toolkit)

- **Central vs. app-scoped**: if no earlier app has introduced `src/store/` yet, Waypoint's Phase 4 roadmap includes the one-time central store foundation issue. Otherwise, Waypoint builds directly on it.
- **Typed per-app state**: `WaypointState` composes `trip`, `expenses`, `personalExpenses`, `events`, `eventSuggestions`, `eventOptions`, `announcements`, `ideas`, `checklist`, `stays`, and `pendingRequests` sub-slices (no `album` slice — the shared album is just fields on the trip doc), exposed via a base `selectWaypoint(state)`.
- **Member display info is never in Waypoint's own state.** `TripMember` only carries `uid`/`role`/`joinedAt`; any component rendering a member's name or avatar resolves it via the existing central `useUserInfo(uid)` hook.
- **`resetAllState`**: dispatched on UID change, including via `DevAccountSwitcher`.
- **Multi-doc atomic mutations get their own actions**: `proposalActions.ts` (approve/decline), `membershipActions.ts` (approve/decline pending request, change role, remove member — all Admin-only, atomic per State Machine #13), `ideaActions.ts` (post an idea, toggle a vote, edit (poster only) and delete (poster or Admin); conversion to an event or stay joins it later).
- **Snapshot listener tiering**: all Firestore listeners are started from `useWaypointSync.ts`, called once at the app root (`Waypoint.tsx`), mirroring Nine Lives' `useNineLivesSync.ts` — never from inside a leaf/tab component, so switching tabs or reopening the same trip never tears down and resubscribes a listener.
  - *User-level* (while signed in, not tied to any open trip): every trip the user belongs to, and "my pending trips" — `where('uid', '==', myUid)` against `apps/waypoint/pendingRequests`, rendered via `MyPendingTrips.tsx` with a follow-up fetch per result to resolve `tripId` to a trip title, and a Withdraw action that deletes the requester's own doc (`cancelJoinRequest` — see Client hooks pattern: the requester-facing cancel action is mandatory, not a later follow-up).
  - *Eager* (on opening a trip): the trip doc (its stay criteria included), events, stays, checklist, ideas, a lightweight expenses listener (dues/totals are whole-trip visibility, not a per-item drill-down), the signed-in member's own personal expenses for the trip (`startPersonalExpensesListener`), a pending-proposal *count* for `ADMIN`/`EDITOR`, and — for an `ADMIN` — a `where('tripId', '==', tripId)` query against `apps/waypoint/pendingRequests`, gated the same way the Members tab UI is (Admin only).
  - *Loading gate*: the trip page doesn't render until every trip-scoped slice (events, stays, rentals, ideas, checklist, expenses, suggestions, options, announcements) has delivered its first snapshot for that trip (`selectIsTripDataLoaded`) — otherwise each section flashes its empty state, and Overview briefly reads "done for today" and shows the album banner, before its data pops in.
  - *Lazy* (only while open): full comment/proposal threads per event.
  - This hook has more than one item to key off, so it's worth explicitly following the skill's Known Footguns: key an effect on a stable derived string (not the array reference itself), and resolve `loading` to `false` immediately when there are zero pending requests rather than waiting on a listener that will never fire.
- **No Context/Provider.** `waypointContext.ts`/`WaypointProvider.tsx` from the very first draft don't exist in this design — components read via `useAppSelector`/`useAppDispatch` directly.

---

## Component Encapsulation

`Waypoint.tsx` is the sole top-level orchestrator — there is no separate `WaypointLayout.tsx` wrapper duplicating its job, which the original draft had and the skill's Component Encapsulation rule rules out directly. `Waypoint.tsx` owns exactly:
- The auth/loading gate.
- Which trip is currently selected — rendering the My-Trips-style picker (plus `MyPendingTrips`) when none is, or the tab-shell layout when one is.
- The modal state for switching trips or creating a new one.
- The layout/composition of the seven section components below — their order, nothing about how any one works internally.

Everything else — a section's own data selectors, its own "is the create form open" state, its own dispatches — lives inside that section's component, not the orchestrator.

---

## UI Component Conventions Applied

Every `*Section.tsx` below owns its create/edit forms via DreamerUI's `Form`/`FormFactories`, rendered in a `Modal`, per the skill's standing default — noted per-component in the file tree rather than repeated here. Two named exceptions:
- **Live Travel Status** — a lightweight popover/inline quick-entry rather than a full modal, given how frequent and small this action is (flagged as a genuine exception in the UX doc's Design Principles, not a silent deviation).
- **`EventFormModal`** uses **Steps** (local step-index state, no DreamerUI stepper exists) rather than `Disclosure` — the type-branching gives a natural sequence (pick category, then answer that category's one question) that Disclosure's independent-groups model doesn't fit as well.
- **`ChecklistSection`** groups its categories with stacked `Disclosure` (via the shared central `FormSection.tsx`), the default per the skill.

---

## Security & Privacy Requirements

- **Read Access**: full trip content (events, stays, checklist, expenses, comments) readable only by `members`. A join request is readable only by the person who sent it or an `ADMIN` of that trip.
- **Admin Write Boundaries**: everything an `EDITOR` can do, plus updating/deleting an existing event once the trip has started, approving/declining pending requests (assigning the role at approval), changing an existing member's role, and removing a member.
- **Editor Write Boundaries**: mark events, stays and rentals "no expense needed" (`noExpenseKeys` on the trip), and link or unlink shared checklist items to a plan (`linkedTo`, even on a live trip); create, update, and delete stays, checklist items, and expenses (stay criteria are open to any member but a viewer, section 8); create new events and stays before the trip starts (Admin-only once it has — `canCreateItem`). Once the trip has started, updating/deleting an *existing* event is Admin-only.
- **Commenter Write Boundaries**: view all trip data, toggle checklist items assigned to them, create/edit/delete/toggle their own private checklist items (`personalChecklist/{uid}`), update their own expense-paid status and early payment, post comments, submit edit proposals.
- **Viewer Write Boundaries**: read trip data and toggle their own expense-paid status only.
- **Social vs. planning actions**: live travel-status updates, and adding a Trip Idea and voting on one (any time), are open to every trip member regardless of role.
- **Shared Album Link**: any member can set it if unset; changing an existing link requires `EDITOR`/`ADMIN`.
- **Role Mutability Guard**: an `ADMIN` can change any *other* member's role, including promoting to `ADMIN` — never their own.
- **Member Removal**: revokes access immediately; historical assignments, expense shares, and authored comments stay intact.
- **Live Status Privacy**: visible only to trip members, writable only by the UID it belongs to; `status` capped at 50 characters.
- **Pending Request Privacy**: a requester's access is exactly their own request document — never any part of the trip they've requested to join (Security Rules Design Criteria #8).

---

## Component & File Architecture

```
src/apps/waypoint/
├── components/
│   ├── OverviewSection.tsx        (live only: today's check-ins, pickups, weather and agenda. Returns null pre-trip)
│   ├── NowPill.tsx                (live only: the floating Now / Up next pill over every main screen)
│   ├── IdeasOverview.tsx          (Overview: prominent pre-trip Ideas card, quiet row once the trip starts; adding stays open)
│   ├── TimelineSection.tsx        (day tabs incl. "All", stay banner(s), auto-transit legs)
│   │   ├── EventCard.tsx
│   │   ├── EventFormModal.tsx     (DreamerUI Form, Steps-grouped — see UI Component Conventions)
│   │   ├── TransitDetailsFields.tsx (dynamic sub-form keyed by transitType, incl. custom fields for OTHER)
│   │   ├── ChangeBadge.tsx        (shows the latest changeHistory entry, expandable to the full list)
│   │   └── MapNavigationButton.tsx
│   ├── ChecklistSection.tsx       (DreamerUI Form for items; Disclosure-grouped by category via FormSection)
│   ├── ExpensesSection.tsx        (day tabs incl. "All"/"Other"; Totals block)
│   │   ├── ExpenseFlow.tsx        (the add and edit form: a QuestionFlow when adding, one form when editing; PriceQuestion, WorkedNumbers and utils/expensePrice.ts are its price; MarkPaidSheet is one payer)
│   │   └── ExpenseSplitModal.tsx  (DreamerUI Form — the distinct Split action: target type + members + splitAmounts)
│   ├── IdeasSection.tsx           (type filter: All/Restaurants/Activities; nested screen on phones)
│   │   ├── IdeaCard.tsx           (tap opens IdeaDetailsOverlay; timing line, tags, vote; converted ideas sit under an "Already on the itinerary" divider)
│   │   ├── IdeaDetailsOverlay.tsx (full idea, with Modify for the poster opening IdeaFormModal in edit mode and its guarded delete, and a guarded Delete for an Admin viewing someone else's idea: a drawer with a big centered vote on phones, a hover popover beside the idea's text, one at a time, with the compact vote on wider screens)
│   │   ├── IdeaVoteButton.tsx
│   │   ├── IdeaFormModal.tsx      (the one "Add an idea" sheet, create or edit: kind pills, name and link shared across kinds with `useLinkPreview`; a place idea's optional fields from add-chips, `AddFieldChips`; a stay's questions from `StayIdeaFields` over `hooks/useStayIdeaDraft`)
│   │   ├── StayCriteriaRow.tsx    (Stays tab: "What matters · 6", opens StayCriteriaSheet)
│   │   ├── StayCriteriaSheet.tsx  (the list, adding in words or as a limit, changing and removing with Undo)
│   │   └── StayStandingSection.tsx (a stay's sheet: each criterion with Yes, No or Not known; marks a words-only one)
│   ├── StaysSection.tsx
│   │   ├── StayCard.tsx
│   │   └── StayFormModal.tsx      (DreamerUI Form)
│   ├── MembersSection.tsx
│   │   ├── MemberRoleBadge.tsx
│   │   └── PendingMembersPanel.tsx (Admin-only — approve/decline, assign role at approval)
│   ├── MyPendingTrips.tsx          (a user's own pending requests, rendered by Waypoint.tsx when no trip is selected)
│   ├── SharedAlbumLinkCard.tsx     (DreamerUI Form, single field)
│   ├── TravelStatusPicker.tsx      (popover/inline, not a modal — see UI Component Conventions)
│   └── ProposalReviewModal.tsx
├── store/                          (app-scoped: slices, actions, listeners, selectors)
│   ├── slices/
│   │   ├── tripSlice.ts
│   │   ├── eventsSlice.ts
│   │   ├── staysSlice.ts
│   │   ├── checklistSlice.ts
│   │   ├── expensesSlice.ts
│   │   ├── commentsSlice.ts
│   │   ├── ideasSlice.ts
│   │   └── pendingRequestsSlice.ts
│   ├── actions/
│   │   ├── proposalActions.ts      (approve/decline — atomic multi-doc write)
│   │   ├── membershipActions.ts    (approve/decline pending, change role, remove member — Admin-only, atomic)
│   │   └── ideaActions.ts          (createIdea, updateIdea, deleteIdea, toggleIdeaVote; conversion → event/stay joins later)
│   ├── listeners/
│   │   ├── tripListeners.ts        (eager tier — trip (with its stayCriteria), events, stays, checklist,
│   │   │                             expenses, proposal counts)
│   │   └── pendingRequestsListeners.ts (startMyPendingRequestsListener + startTripPendingRequestsListener —
│   │                                     plain functions, called only from useWaypointSync.ts)
│   ├── selectors.ts                (selectWaypoint + derived selectors, incl. dues/totals/stay-segmentation)
│   └── index.ts                    (exports WaypointState, reducer, selectWaypoint)
├── hooks/                          (thin — mostly listener-wiring, not data hooks)
│   ├── useWaypointSync.ts          (app-scoped Firestore sync, mirrors Nine Lives' useNineLivesSync.ts —
│   │                                 every listener starts here, called once from Waypoint.tsx, never from
│   │                                 a leaf/tab component; see Known Footguns note above)
│   ├── useTripTimeline.ts
│   └── useTravelStatus.ts          (thin RTDB read/write wrapper, outside Redux)
├── utils/
│   ├── tripTime.ts                 (relative/absolute time adapter — see "Relative vs. absolute times")
│   ├── mapUrlHelpers.ts
│   ├── roleGuards.ts               (incl. canApproveMembers/canChangeRole/canRemoveMembers — Admin-only, blocks self-role-changes)
│   └── splitCalculators.ts         (dues/settle-up netting, status- and range-aware per State Machine 5)
├── index.ts
├── README.md
├── security.ts
├── TECHNICAL.md
├── types.ts
├── UX.md
└── Waypoint.tsx                    (sole orchestrator — see Component Encapsulation)
```

## Email invitations

**Starting a trip** (`components/StartTripFlow.tsx`, inside `easier-planning`; outside it `CreateTripModal` is unchanged and writes `areDatesTentative: false`): a `QuestionFlow` in a `FormSheet` (drawer on phones) of six questions: city (`CitySelect`, which also gives the zone; the device's zone without one), dates (`Calendar mode='range'` drawing the range from the flow's own state, plus the "These dates might change" switch), name (a field defaulting to "{city} trip" or "My trip", derived while untouched), people (`PeoplePicker`'s "From your trips" rows above typed addresses as removable rows, lower-cased and de-duplicated, own address and invalid ones refused) album link (`toWebLink`) and "What kind of trip?" (`TripTagsField`: up to three tags, the creator's tags from other trips as chips, skippable). It writes in two commits: `createTrip` (today's create rule, with `areDatesTentative`, `sharedAlbumUrl` and `tags`), then one `addMemberByEmail` per typed or picked-by-address entry and one `addMemberByUid` per picked person, all role `EDITOR` (`Promise.allSettled`; an address both typed and picked is one invitation); a failed invitation toasts "Couldn't send N invitations" with Try again and the trip stays. The page then opens the trip on Overview. `firestore.rules` adds `areDatesTentative` to `isContentUpdate` (so Editors and Admins may write it) and requires it to be a bool or null on create and on content updates (`isTentativeFlagValid`); the trip menu's "These are the dates" (`setDatesTentative`, a plain update the listener shows at once) is shown to Admins inside the gate while it is on. `share/fields.ts` marks it `notUseful`.

**Members screen** (`components/MembersScreen.tsx`, inside `easier-planning`; outside it `MembersSection` stays, listing email invitations with a declined one shown as "Said not for me" and removable, and refusing to re-add an address that said not for me until it is removed): rendered by `TripDetailPage` in the Members `Subview` and the desktop tab, and opened from the doors row and a trip-menu item. It reads the trip's members, `pendingRequests.tripRequests` (Admins only), `emailInvites.forTrip` and `uidInvites.forTrip` (their listeners start only for Admins, so "Invited, not joined yet" shows to Admins) and the other trips in `trip.items` (the "was on {trip} with you" line in the request sheet and the role "Let in" gives, Editor with a shared earlier trip, Viewer without, read from the store at the tap and ignoring this trip). It writes: `approveJoinRequest` / `declineJoinRequest` (`JoinRequestSheet`), `changeRole` / `removeMember` (`MemberSheet`; a removed member's own content stays), `addMemberByEmail` and `addMemberByUid` as EDITOR, and `removeEmailInvite` / `removeUidInvite` (`AddPeopleSheet`, invitations list; a declined invitation of either kind stays listed for Admins as "Said not for me" and isn't counted in "N invited"; open sheets hold the record's identity, uid or email plus requestedAt / joinedAt / invitedAt, so a recreated record never reopens one). The email list is `InviteEmailsField` with `hooks/useInviteEmails`, shared with `StartTripFlow`. "On this trip" mounts in chunks of 20 through `LazyMount`. The picker is `PeoplePicker` with `hooks/usePeoplePicks`, used by `StartTripFlow` and `AddPeopleSheet`.

`apps/waypoint/emailInvites/{tripId}_{email}` (flat, a sibling of `pendingRequests`) is an Admin's standing yes for an email address (nothing is emailed; the UI calls it "adding" someone): `{ tripId, email (lower-cased), role (EDITOR | COMMENTER | VIEWER), invitedBy, invitedAt }`. The invited person never requests access. Opening the trip's invite link or code (or the invitation modal and icon button on My Trips) shows `EmailInviteJoinModal`, and joining is one `writeBatch`: the member is written by field path (`members.{uid}`; they can't read the trip yet, so there is no read-modify-write) and the invitation is deleted in the same commit. `firestore.rules` allow that update only for a signed-in user with a **verified** email matching the invitation, as themselves, with exactly the invited role, changing only `members`/`lastEditedAt`, and only if the invitation is consumed (`!existsAfter`). Admins create, re-role and withdraw invitations; the invitee reads their own and marks it declined; every trip member can read the trip's invitations under the rules, though the listeners start only for Admins. `deleteTrip` removes a trip's invitations. "Not for me" (`declineEmailInvite`) sets `declinedAt: number | null` on the invitation instead of deleting it (legacy invitations lack the field; the listeners read missing as `null`, and My Trips drops declined ones on the client); the invitee's update branch allows only `declinedAt`, as an int, and the inviter may read every invitation they sent (`where('invitedBy', '==', uid)`), which feeds "From your trips".

`apps/waypoint/uidInvites/{tripId}_{uid}` is the same yes for someone from an earlier trip, by uid so their email is never read or shown: `{ tripId, uid, role: 'EDITOR', invitedBy, invitedAt, declinedAt }` (`TripUidInvite`). `PeoplePicker` derives its list on the device: uids in `members` of every trip in My Trips (archived included), the uids of invitations the caller sent (`startSentUidInvitesListener`) and the addresses of email invitations the caller sent (`startSentEmailInvitesListener`), subscribed by `hooks/usePickerEntries` only while Add people or the start flow is open (nothing is listened to while closed). The list draws nothing until both of those answer, and if either fails it shows one line with `DebugDetails` instead (typed addresses still work); ticks whose row has left the list stop counting (`usePeoplePicks(entries)`). Order: most shared trips, then the latest shared trip's start, then the latest invitation; the first 8 show with "Show all N" (picked rows stay in view), and rows mount in chunks of 20. It never lists the caller, the target trip's members, anyone with an invitation to the target trip already (from any Admin: the sheet passes the trip's `uidInvites.forTrip` and `emailInvites.forTrip`), or anyone who declined an invitation of the caller's (by uid or by address). A name that is missing or contains `@` shows as "Someone from {trip}"; `UserProfile.email` is never read. The trip's invite link or code (`JoinTripModal`) checks both kinds for the trip, so a name invitee gets Join rather than a request. Members leaves out a name invitation whose person is already on the trip. My Trips listens to `uidInvites where uid == me and declinedAt == null` (index `uid`, `declinedAt`); `MyEmailInvites` draws one card per trip whichever kinds exist, Join runs `acceptUidInvite` or `acceptEmailInvite` (each also deletes the other kind's invitation for the trip when it is in hand, so a person both picked and typed joins once), and "Not for me" marks every invitation for the trip declined. `firestore.rules`: create by an Admin with the id `{tripId}_{uid}`, `role == 'EDITOR'`, `declinedAt == null` and the invitee not yet a member; read by the invitee, the inviter and trip members; the invitee updates `declinedAt` only and deletes (the join commit); any current Admin of the trip deletes, and deleting a document that does not exist is allowed (a no-op). `approveJoinRequest` and `removeMember` delete `uidInvites/{tripId}_{uid}` inside their transaction, so a person let in or removed another way cannot return through a leftover invitation; email invitations are left alone there because the member's address is not known in those paths. Listener errors on both uid invitation lists keep the last value and log, rather than reading as empty. `isTripUidInviteJoinValid` is a second trip-update branch beside the email one, keyed by `request.auth.uid` with no email check and requiring `declinedAt == null`. The trip's `inviteCodes` list also opens for a person holding an undeclined `uidInvites` document, so the invitation shows the trip's title. `deleteTrip` removes a trip's uid invitations; `share/fields.ts` marks them and `declinedAt` `never`.

## Filling a form from a confirmation

**After a save, the rest of the item.** `RelatedFlowProvider` (mounted once in `TripDetailPage`) hosts `AddRelatedFlow`, and `useRelatedFlow().startFollowUp(subject)` opens it from the event, stay and rental forms (create only; free time, walk/bike/scooter legs and "Add another flight" skip it, `isWorthFollowUp`) and after an idea becomes an event. The subject (`utils/relatedSubjects.ts`) carries the saved item's title, trip day and a matching expense and checklist category; the sheet offers an expense (`ExpenseFlow` with `prefill`) and a checklist item (`ChecklistItemFormModal` with `prefill`, due that day, linked to the item), one overlay at a time, back to the sheet after each save. It lives above the trip's screens because an idea leaves the Overview list the moment it is converted, which would unmount anything owned by the idea's card. An expense records what it is linked to in `linkedTo: { kind: 'EVENT' | 'STAY' | 'RENTAL', id } | null` (required key on new documents; older ones lack it and read as `null`, the listener defaults it and the edit actions write it back). A new expense's "What's this expense for?" question (and, when editing, a collapsed "Choose from your itinerary" row) sets it, and the follow-up sheet links the expense to the item it just saved. `linkExpenseToPlan` links an existing expense in one transaction (re-reads it, refuses if it was linked meanwhile, and sets `dayIndex` only when the expense has none), reached from the badge's `LinkExpenseSheet`. `selectExpenseLinkKeys` is the set of linked items; `NoExpenseBadge` (via `useHasExpense`) shows "No expense yet" on an activity, dining event, stay or rental that is not in it, and the Timeline's "Only activities and dining with no expense yet" filter uses the same set. A new expense can start split between specific people (`targetType: 'SPECIFIC_MEMBERS'` with the picked uids, which must all be trip members; the follow-up and the plan picker pre-select it from the event's attendees), so `firestore.rules` allow a create with `EVERYONE_CURRENT` or `SPECIFIC_MEMBERS` only (only older documents carry `JUST_ME` and `EVERYONE_INCLUDING_FUTURE`; Edit split no longer produces either), and a later split change is unchanged. `firestore.rules` validate the link's shape only (`kind` in the three, a non-empty `id`), never that the target exists: a target deleted later leaves a link that reads as none and must not block editing the expense.

**Weather details and timeline logistics.** The weather plan records, per day, the plan its forecast location came from (`placeName`: the city, or the plan); `useTripWeather().getDayDetails` adds that day's hours, and `WeatherDetailSheet` shows them over the condition's full backdrop with a "Sounds good" button that just closes it. Stays and rentals reach the Timeline through `getLogisticsEntries` (`utils/timelineLogistics.ts`): planned arrival/departure, else official check-in/out, else the day alone (top of the day), merged by minute with the day's event items in `renderEventItems`. Each is a `SlimTimelineRow` whose tap opens `LogisticsDetailSheet` (read-only: a drawer on phones, a modal from `sm` up), and a travel event renders as the same slim row (its transit emoji and title, tap for the full details and actions) instead of a card.

Every leg except a flight has a location field that also shows `ItineraryPlacePicks`: stays, rental pickups and returns, and events with an address, deduped by place id or address, read from the store.

The flight (Travel + Flight), stay and rental forms show `UploadAutofill` when creating. A photo, screenshot or PDF goes to the Firebase AI (Gemini) model with a response schema (`lib/extractBookingFromFile.ts`, temperature 0, the trip's dates in the prompt so a date with no year lands on the trip; images shrunk with the shared `@/utils/imageCompression`). `utils/bookingImport.ts` maps the first entry onto the form's own shape (`flightToPrefill`, `stayToFields`, `rentalToFields`): dates become day numbers, an airport code gives the airport's coordinates and zone, a flight's airline is matched from the airlines list. It is lenient: a field it couldn't read is defaulted and named in `unread` so the form says what to check, and extra flights on the document are counted for the person to add. The form's own draft is replaced, so everything stays editable; nothing is stored from the file itself. A flight with no title is named from its route (`getDerivedTravelTitle`: "Flight DL 482 · SEA → JFK").

## Paid and unpaid

Details and payment are separate: the edit form never carries `status`, `payerUid` or `paidAmount` (no screen writes a non-null `paidAmount`: Mark paid on an estimate requires the amount and passes `knownAmount`, there is no "keep it as a range" path, and `paidAmount: null` goes with every payment), and the add form only through its "Paid yet?" question (an estimate first asks what it came to, in the same step; `createExpense` otherwise starts an expense `EXPECTED`; `updateExpense` takes none of them and only clears a stored `paidAmount` when the amount becomes exact, which the rules require). `markExpensePaid` and `markExpenseUnpaid` are the only writers, each a `runTransaction` that re-reads the document and aborts with a readable message when it is already in the target state; unpaid also resets every `paidMemberStatus` entry (so paying again starts clean), clears `payerUid` and `paidAmount`, keeps a range that became a known amount at payment as that amount, and leaves `earlyPayments` alone. Payment happens at add time through the form's "Paid yet?" (`createExpense` with `PAID` and the adder, another member or no one as `payerUid`; a personal expense with `PAID`), and later through `MarkPaidSheet`, whose "Who paid?" is `PayerPills` (one payer, avatars, "Each paid their own"; an estimate or a closed expense first asks what it came to in its own basis, saved through `knownAmount`); a personal expense's editor has Mark paid / Mark as unpaid at the top, saved on its own (an estimate first asks what it really cost).

## Splitting a receipt

The add-expense form's "Split a receipt" option (an `AddFieldChips` tile) hands what the form knew (title, day, link) to `ReceiptSplitScreen`, an overlay `Subview` that closes the form first. Step one is `ReceiptPhotoStep` (Waypoint's own screen): a photo, screenshot or PDF (checked by type, then extension, under 10 MB) goes to `@/lib/receipts/extractReceiptFromFile` (the shared reader: other apps read receipts through it and draw their own screens), a Firebase AI (Gemini) call with a response schema where every field is required and nullable, temperature 0, money as integer cents, and the caps interpolated from `receiptTypes.ts`. It reads everything an expense tool keeps: merchant, kind of purchase, address, date and time, currency, each line (name, quantity, unit price, line total), subtotal, tax, fees, discount, the tip charged, the tips the bill suggests (`suggestedTips`, never counted as a tip) and the total. `normalizeReceiptReading` settles the answer (checked by `check:receipts`): whole non-negative cents, names cut at a word, a malformed date, time or currency reads as unstated, and a line with no price is counted in `unpricedLineCount`, not guessed. Waypoint uses the merchant as the title, the kind as the category (restaurant and grocery are Food), the address as the expense's note, the date as the trip day, the bill's own suggested percents as the tip pills, and a line bought in a quantity of 2 to 24 as one item per unit (while a receipt has room for them: 100 items, then the rest stay "N× name"; a unit's ⋯ menu has "Same for all N") (`itemizeLine`: "Ramen (1 of 2)", "Ramen (2 of 2)", the price shared to the cent), so each unit goes to its own person; any other quantity stays one item that says it ("0.5× Ramen"). The reading only fills the editor; the file isn't stored and nothing is saved from it. "No photo? Add the items yourself" opens the same editor empty.

Step two is `ReceiptSplitEditor` over `useReceiptSplit`, and the math is `utils/receiptSplit.splitReceipt` (all Waypoint's: only the reading is shared), in integer cents with largest-remainder rounding (`allocateByWeight`), so the per-person totals add up to the bill to the cent: a line with several holders is split equally between them, then tax, fees and the discount follow each person's item total, and the tip splits `EVEN` (everyone on the bill, meaning everyone who had something) or `PROPORTIONAL` (by item total); the choice shows as soon as a tip is picked, as two thin pills with one line saying what the selected one does. A tip percent is taken on the items after the discount and before tax (`getTipFromPercent`); a tip printed on the receipt is offered as its own choice, and suggested tips are never read as one. When a person has no items, nothing is charged to them; lines nobody has claimed, a line with no price and a share that would come out negative (a discount bigger than what someone ordered) keep Add disabled, with the reason in the footer note; items nobody has show "Nobody yet" in amber. A printed total that disagrees with the items, tax, fees and printed tip shows a warning line under "Bill total", never blocking; a person left with nothing is named under it.

An item's name and price are edited as a draft (`LineEditFields`, mounted only while editing): Done applies it, Cancel drops it (and removes a brand-new unnamed item), and collapsing the row or opening another discards it, because the editing id is cleared whenever the open row changes (`openLine`). Each item is a two-line row: name and price, then small thin pills (first names, plus Everyone) that assign at once, so the common case needs no row to open; with more than 8 people the pills move into the opened row's searchable picker. Tapping the row opens its quiet actions (Edit, "Same for all N" on a unit of an itemized quantity, and a red ✕ Remove that raises an undo); there is no menu and no Next button. Who paid is asked, not preselected: Add stays off until a payer is picked, and the footer says so.

Saving is one `createExpense` with `status: 'PAID'`, the chosen payer, `targetType: 'SPECIFIC_MEMBERS'` (everyone with a share) and `splitAmounts` (new optional input, dollars converted from cents at the edge); the thunk refuses shares that don't cover the split or don't add up to the amount exactly, and stores only the split's own members. Add doesn't wait for the server (offline it would sit on "Adding…"): it guards a second tap with a ref, toasts and closes, and a refused write toasts its failure. The form's category (or Food) rides along in the prefill. Money is USD only, like the form: a reading whose currency is another one shows a warning above the items and keeps Add off until the person confirms the amounts are in USD (nothing is converted). Leaving asks Keep editing / Discard once a receipt was read or anything was changed. A receipt's date becomes the trip day only when it falls on or within `MAX_DAYS_OUTSIDE_TRIP` days of the trip (a date-only value, read in UTC); a day the form already had wins. `firestore.rules` already accept `splitAmounts` (a map) on create, so no rule, index or function changed; the base rules accept the same create a paid add makes. "Who paid?" starts on "I paid it"; "Each paid their own" saves `PAID` with `payerUid: null`. A custom split is edited later in Edit split like any other, and changing the amount resets it to an even one as usual. Not checked: the AI reading itself against real receipts (it needs the production AI backend).

## Copy as Markdown

`utils/itineraryMarkdown.ts` turns a trip into Markdown (`buildTimelineMarkdown`, `buildTripMarkdown`). Both are pure and run at the tap on data already in the store (the trip menu reads the slices through `useStore().getState()`, so the page doesn't subscribe to stays, rentals, checklist or ideas), through the same time helpers the cards use (`getEventTime`, `formatEventTimeRange`, `getLogisticsEntries`), so the text matches the screen, zones included. Expenses, dues and emails are left out, names are capped at ten, and the clipboard write goes through `copyToClipboard` (secure contexts only; a plain-HTTP LAN page toasts that it couldn't copy). The scale trip copies about 90 KB of text. Both take `withEmoji` (the trip page reads `useWaypointOwnEmoji()` once): true writes today's emoji, false (people inside `easier-planning`) writes "Dates:", "City:", "Time zone:", "People:" and "Rental:" with no emoji on rows, headings or ideas.

## Waypoint's own marks (Issue 102)

`marks.ts` holds one `Record<Enum, LucideIcon>` per enum (event type, transit, arrival, meal, idea, time block, checklist, expense, stay, role, severity, packing reason, and `MISC_ICONS` for the one-off marks) and `MarkRef`/`toMark` so pure helpers (`eventBadge`, `relatedSubjects`, `timelineLogistics`, `expenseCategories`, `packingSuggestions`) return a mark key, never a glyph. `WaypointMark` draws the icon, or today's emoji (kept in `constants.ts`, with `MISC_MARK_EMOJIS`, `SEVERITY_EMOJIS`, `PACKING_REASON_EMOJIS`) while `useWaypointOwnEmoji()` is true (`easier-planning` closed). A `Pill` option spreads `getPillMark(mark, hasEmoji)` (`emoji` or `icon`). Weather is `src/components/WeatherIcon` keyed on `WeatherCondition.id`, drawn by `WeatherEmoji` inside the gate. A stored value outside its enum (an older build's stay or transit type) wears its kind's `OTHER` mark, and the Markdown copy falls back from an unknown transit type to the event type's mark, as before. `check:waypoint-no-own-emoji` fails on an emoji literal in `src/apps/waypoint/**` or `functions/src/apps/waypoint/**` outside `constants.ts`, and on any mark that has an icon but no closed-gate emoji or the reverse. Nothing stored changes. When the gate graduates the emoji maps, the hook and the closed branches are deleted.

## Travel prompts and "my" Overview

`TravelPrompts` asks each member for their own arrival and departure until they have a journey that way (travel info) or a travel event (non-archived, for them or everyone) in the first two or last two days, and its buttons open `TravelInfoFlow`; it can be dismissed per person per trip (local preference) and then shrinks to one line. The Now / Up next pill and the Today/Tomorrow agenda list only events the viewer is part of (`isEventForMember`); the Timeline still shows everyone's, with its own "only events I'm attending" filter.

## Form containers

Phone first, a form's container follows its content (CLAUDE.md, "Pick the container by the content"). Short forms stay `Modal`s: create trip, trip title, dates, cover, announcement, join code, album link, mark paid, stack, group, the email-invite welcome. Any other form that can scroll on a phone goes through `@/components/FormSheet`, a tall `Drawer` below `sm` (the screen behind stays in view, `ModalFooterActions` pinned to the bottom of the sheet) and a `Modal` from `sm` up: the stay, rental, expense, split, checklist-item, idea and suggestion forms. The event form, the most involved one, stays on `@/components/FormScreen`, a full-screen overlay `Subview` (own history entry so the back gesture closes it) below `sm`. An item's details drawer closes before its editor opens. Read-only detail of unpredictable length (notes, dues) uses `@/components/DetailSheet`, a drawer on phones. The forms ask what the journey depends on as visible `Pill` questions rather than "+ Add" chips: who's coming (it decides whose Overview shows the event), "Know when you arrive?" on a travel leg, "Already booked?" on a stay or rental, "Returning it somewhere else?" on a rental.

## A transaction's changes show at once, held over the listener lists until they show them

Firestore shows a plain `setDoc`, `updateDoc` or batch at once but a `runTransaction` only after the server answers, so every trip transaction (marking an event or stay seen, dismissing an announcement, linking or unlinking an expense or to-do, splitting, marking paid or unpaid, a repaid tick, editing a suggestion or an option, swapping one in, turning an idea into an event, changing a role, approving a request, removing a member) runs through `runHeldTransaction(tripId, body)` (`store/actions/heldTransaction.ts`), built on the shared `createHeldTransaction` (`@/lib/firebase/heldTransaction`). It records the writes, works out each document before and after, opens it with the listener's own reader (`normalizeExpense`, `readTrip`; the other lists only spread `{ id, ...data }`) and holds the fields that changed over the slice of that collection (`addHeldCases` and `deliverHeld` from `@/store/heldLists`). Held: the open trip's events, stays, rentals, expenses, to-dos, suggestions, options, ideas and announcements, and the trip document itself over the trips list (`readWaypointTarget`, `utils/heldHolds.ts`). Not held: personal lists, pending requests, email invites and callables, which keep their own working state. A trip's slice resets its hold when a delivery names another trip, ignores a hold for a trip it isn't showing or while it is still loading, and `upsertEvent` and `upsertTrip` also write into the listener's copy so a relay never drops what they put on screen. A hold lets go when the list shows its fields or 15 s after it settled once the list has delivered since, a failed transaction drops its holds, and `watchWriteLanded` restarts a listener that hasn't shown a settled write. Waypoint's listeners answer an error with an empty list, so a failed list looks like an empty delivery and releases a hold's removal early (`npm run check:waypoint-held-lists`).

## Expected expenses close out (client)

`getExpenseState` (`utils/expenseCloseOut.ts`) is the one test every figure reads; `ExpensesSection` asks it with the close day from `selectExpenseCloseDays`, so the hero, the day totals and their filter, Per person, Group, Mine and Just for me leave a closed expense out. `computePairSettlements` still gets every expense: an expected expense never owes anything, and an early payment toward a closed one stays held (`DuesSummary` takes `closedExpenseIds` and words the notice for the recipient and the sender).
- **Re-render:** one `setTimeout` to `getNextCloseInstant`, set in its effect and sets `now` only in the callback.
- **Put it back:** `putExpenseBack` (a `runHeldTransaction` writing `reopenedAt`, default now) returns the value it replaced and the one it wrote; the toast's Undo writes the old value back at once (not deferred) and refuses with "Someone changed this expense since" unless `reopenedAt` still equals what the put-back wrote (`expectedReopenedAt`). A personal expense uses `putPersonalExpenseBack`, the same inside `runTransaction`.
- **Where `reopenedAt` is written:** Mark paid writes `null`; Mark as unpaid (`markExpenseUnpaid`, `markPersonalExpenseUnpaid`) writes `getReopenedAtForUnpaid(closeInstant, now)`; `updateExpense` and `updatePersonalExpense` write `null` when the day (or link) changed; `linkExpenseToPlan` writes `null` only on an EXPECTED expense, since the link rule on a paid one allows only the link fields.
- **The card** asks about closed shared expenses the viewer may change (`canChangeExpense`) and is an Admin or the creator of, plus the viewer's own closed personal expenses.
- **Folds** mount lazily (`LazyMount`) once opened. The scale seed holds 150 expected expenses, 75 of them closed (days -3 to 0), every one with no payer, and 2 closed personal expenses for the dev viewer.

### Settle what closed (Issue 105)

From 4 asked, the card's "Go through them" opens `SettleClosedSubview`, built on the shared `BatchReview` (`src/components`, no app words: sections answered in one go, progress, folding past 8 rows, a selection bar, a "leave the rest" end; it keeps none of the caller's values). Up to 3 keep the card and folds above.
- **The batches:** `sortIntoBatches` (`utils/closeOutBatches.ts`, pure) puts the asked shared ones with one known amount in "Who paid these?", the ranges in "What did these cost?" and the viewer's closed personal ones in "Just yours". A shared one with an early payment not yet returned is in none (`ownSheet`): it stays in the Closed fold and opens its own Mark paid sheet. No batch reads `payerUid`, since an expected expense has none.
- **One draft, in the screen:** per section a `batchPayer` (`null` to start), `rowPayers` for rows set on their own (a member's uid or `EACH_OWN`) and the ticked ids; a row's payer is `rowPayers[id] ?? batchPayer`. `describeBatchSave` gives both the button's count and the line above it ("8 by Sam, 1 by Alex") from that draft, counting only ticked rows with a payer (and, for estimates, an amount).
- **Progress and the end:** the screen counts rows marked paid, saved (Just yours), put back and deleted separately (deleted is read from the Undo-held ids and the rows gone from the lists); the line over the bar counts only paid and saved (then put back and deleted after a ·), the bar fills with all handled, and `BatchReview` takes the line over it as `progress.text` and the end state as `done`, so it keeps no outcome words. A section's `meta` is dropped once it folds, since its verdict says the same.
- **Who paid:** `PayerPills` takes members already ordered (`usePayerMembers`, used by every payer picker: viewer first, then by PAID expenses with that `payerUid`, then name); past 6 it shows the viewer, "Each paid their own", 3 others, a picked one beyond them, and "More people" opening a `MemberPicker` drawer (search, one row per member). The estimate section's line over its button is `describeBatchSave`'s split plus the rows held back, and a typed row with no payer shows its chip as "Who paid?" in a warning tone.
- **The basis:** every amount, shown or typed, reads "each" (`isPerPerson`) or "total" (`getBasisLabel`), and is written in that basis with `isPerPerson` untouched.
- **Writes:** `settleClosedExpenses` writes `getSettleChanges` per row (`status: 'PAID'`, the amount with `amountMin` and `amountMax` cleared as Mark paid does, `payerUid` or `null` for each their own, `paidAmount: null`, a custom split cleared when the amount changed, `reopenedAt: null`), so an estimate's amount and payer land in one write. Every write here (settle, put back, delete, and the same for "Just yours" under the owner's path) runs in chunks of 100 transactions, each re-reading its rows and touching only those still `EXPECTED` and `CLOSED`; settling also needs the price the screen showed and no early payment recorded since. The rest are skipped and named in the toast, and a chunk that fails stops there with its rows named while earlier chunks stay. `putBackClosedExpenses` writes `reopenedAt: now`. `deleteClosedExpenses` and `deleteClosedPersonalExpenses` are the commit of one `deferAction` for the selection, so nothing leaves anyone's list until its Undo has passed; a row with early payments, or one paid or put back during the Undo, is kept and counted in the failure line, while one already gone is not.

## Needs you (client)

`store/needsYouSelectors.ts` is the one read behind Overview's Needs you: `selectNeedsYou(state, uid, tripId, now)` folds the announcements, the viewer's open to-dos (`dueBeforeEvent` comes from `selectOpenDueBeforeEvent` in `store/dueBeforeEventSelectors.ts`: the viewer's open shared to-dos, assigned to them or to Anyone, due before an event they are in (`isEventForMember`) that starts within 7 days and has not started, soonest event first, each with `getEventDue` and `isUrgent` within 24 hours; `selectNeedsYou` drops them from the ordinary to-do and packing rows so nothing shows twice, and the rows sit right after the announcements, before travel), packing to-dos, the dues rows (`computePairSettlements`, the Dues summary's own arithmetic, memoised on the expenses and members) and the closed expected expenses the viewer may answer, all over listeners already open (no new listener, field or rule). `selectPackingRow` folds the open Packing to-dos with the undecided forecast ideas (`hooks/usePackingSuggestions`, shared with the old packing card) into one row; the way-there ask is `hooks/useTravelAsk`, shared with `TravelPrompts`. The row's device-local parts (left-closed ids, the travel ask's "Not sure yet") are applied in `NeedsYou.tsx`. Gated by `easier-planning` in `TripDetailPage`.
`store/waitingOnSelectors.ts` (`selectWaitingOn`, Admins only, `null` otherwise) reads the same open listeners: the trip's join requests, the days no non-archived event spans (before the trip only) and, for every other member, the missing way there or home (the same rule as `useTravelAsk`: relative trips only, people who may add travel, not after the trip) and their open shared to-dos picked for them that are overdue or due within `WAITING_WINDOW_DAYS` (7); Anyone to-dos and private ones are never counted. `components/WaitingOnSheet.tsx` swaps list and person views through `DetailSheet`'s `viewKey`. `hooks/useRemind.ts` listens to `apps/waypoint/remindLog` (`tripId`, `senderUid`, `day` equalities, so no index) only while a Remind button is on screen, merges this session's sends, and calls `store/actions/remindActions.ts`, which wraps `remindWaypointMember` and maps `already-exists` to an outcome and every unplanned error to one sentence; `RemindButton` is its one button.

**`remindWaypointMember` and `remindLog`.** The callable (`functions/src/apps/waypoint/remindWaypointMember.ts`, `us-central1`) takes `{ tripId, targetUid, from: 'PEOPLE' | 'DUES' | 'TODO', itemId: string | null }` (`itemId` only with `TODO`). The caller and target must be different members. An Admin may send from anywhere; from `DUES` the person the target owes (`computeOwedCents` in `share/balances.ts`, the Dues pair's net, over the expenses' money fields) may too; from `TODO` the item's creator may. Anything else is `permission-denied`. What is waiting is read on the server (`remindPush.ts`: `getMissingLegs`, `getWaitingTodos`, the amount owed); nothing is trusted from the app, and nothing waiting is `failed-precondition`. It then creates `apps/waypoint/remindLog/{tripId}_{senderUid}_{targetUid}_{day}` with `create()` (`day` is the trip-zone date from `getLocalClock`; a repeat is `already-exists`) as `{ tripId, senderUid, targetUid, day, from, sentAt }`, and pushes through `sendBudgetedPush` (copy in `getRemindPush`, opens Overview). A push that reached no device deletes the log, so the sender can try again, and says why: quiet hours on the trip (22:00 to 08:00 trip time), the person's daily cap already reached, or no Waypoint notifications on their devices yet. `sendBudgetedPush` drops rather than queues, so nothing is ever reported as held. `firestore.rules`: `remindLog` is readable by `senderUid == request.auth.uid`, never written by a client (the `personalChecklist` wildcard grants nothing on it), and `deleteTrip` removes a trip's logs.
- **Rules:** unchanged; every write takes the existing expense update branch, so a Viewer's is refused and the screen offers them none.

**The trip so far and the album rows (client).** `store/tripSoFarSelectors.ts` (`selectTripSoFar`, memoized) reads the open events listener: non-archived, non-travel events, each on its first day (`getEventTime`), into one entry per trip day (names by start time, `toDecide` counting pencilled-in spots); `null` with no counted event, so the block draws nothing; `selectPlanningSoFar` is the same but draws every day as "Nothing yet" once planning was started on an empty plan, and `TripSoFar` reads it. `utils/albumAsk.ts` (`getAlbumAsk`) picks For you's album row from the trip's own day and clock (`toTripDayTime`): `SET_UP` for Admins and Editors from 14 days before while `sharedAlbumUrl` is null, `TODAY` from 18:00 trip time on a trip day and `AFTER` for 14 days after, with a link. `AlbumSheet` writes through the existing `setSharedAlbumLink` (rules unchanged: any member sets the first link, Admins and Editors change or clear it). No new fields.

**A member's first landing (client).** The card is `components/WelcomeBlock.tsx`, drawn first inside `NeedsYou`; `hooks/useWelcome.ts` derives its steps (nothing about them is stored): travel from `useTravelAsk` (`isVisible`, `missing`, dismissed and never-ask count as answered), and before the trip, an idea step done once the person added or voted on any idea. It is null unless the viewer is a member who is not `createdBy`, `members[uid].joinedAt` is within 14 days, the prefs have loaded for this trip with `welcomeClosedAt == null` (or closed since the hook mounted, so the "all set" thanks stays for the visit), and it has a step; when every step is done it dispatches `closeWelcome` once and returns `isAllDone`. The only stored state is `apps/waypoint/tripPrefs/{uid}/trips/{tripId}` (`TripMemberPrefs`: `tripId`, `welcomeClosedAt`, `updatedAt`), loaded by `startTripPrefsListener` into `tripPrefsSlice` (kept with its `tripId`, so another trip's prefs are never read) from `useWaypointSync`, written by `closeWelcome` (`setDoc` merge). The private rules (`personalChecklist/{uid}/**`, `tripPrefs/{uid}/trips/{tripId}`) allow `isUser(uid)` only, and `tripPrefs/{uid}` takes only the maps app choice's two keys; `deleteTrip` removes each current member's prefs document for the trip; `share/fields.ts` marks every key `never`. The first "Not now" is a per-device `localStorage` flag (`waypoint:welcomeFolded:{tripId}:{uid}`) that folds the card for the visit.

## The live Overview and "Before you head out" (client)

- **Pure reader.** `utils/headsUp.ts`: `getHeadsUpWindow` (today from now to the last end, a plan with no end counting an hour; tomorrow from 20:00 once nothing is left, to tomorrow's noon, since the 6 PM push and the evening Overview already name afternoon to-dos; from 18:00 the evening before Day 1), `buildHeadsUp` (to-dos due before an event first, then storm, rain, cold and heat by hour over the viewer's events in the window, indoor events skipped for weather; thresholds from `utils/weatherThresholds.ts`, which packing suggestions share) then what to wear (`attire`, trimmed, for each of the viewer's events still to start in the window, never "Casual" in any case, an ordinary line that opens the event, shown from 3 hours before when the viewer will be back at the stay first, always for tomorrow) and the urgent "You won't be back before {event}" line (`NOT_BACK_AT_STAY`, after the to-dos and before storms) and `getHeadsUpWeight` (`LEAD` until the viewer's first event today starts, else `BELOW`; `WARNING` with any urgent line, `SECONDARY`, or `MUTED` once below). `functions/src/apps/waypoint/headsUp.ts` is its vendored copy; `check:waypoint-live` runs the cases and `check:server-copies` fails when the copies drift. In the 8 AM push a to-do line takes the weather line's place, since the push carries one line per member; the server passes no attire and `route: null`, so what to wear and "won't be back" never take that line. **Won't be back (Issue 87).** `buildHeadsUp` takes `route: HeadsUpRoute | null` (the stay's check-in instant and the viewer's stops that day with arrive-by instant, trip minutes, "starts at the stay" and "passes the stay"), built on the device by `utils/headsUpRoute.ts` from `getDayLegs` and the minutes `useLegRoutes` already holds (no new lookup; `null` without a stay that night, `getNightStay` of the next night, which needs a place). `wontBeBackAtStay` is true for an event that is not the day's first when none of these holds between now and it: a stop with `viaStayMinutes` or at the stay's place (same place id or within 100 m), a check-in, or a gap between consecutive stops of at least twice the stay-to-first-stop minutes plus 30 (only for the gap after the first stop, when that leg's minutes are known) or 120 minutes otherwise (a gap already under way counts from now). The line leads with the event, since a clamp cuts a long stay name and the event with it; the line is made for the soonest such event that needs something (non-casual attire, its cold, heat or rain line, an open Packing to-do from `HeadsUpToDo.isPacking`), gathers them into "Bring … for it, {time}" (a dress code such as "Smart casual" reads "smart casual clothes", the person's own words as typed) and drops those lines, and goes at `getFirstLeaveByAt` (the first stop with known minutes, `(arriveBy ?? start) − minutes`, never later than the first start). With `route` set and the viewer back at the stay, attire shows only from 3 hours before (never for tomorrow). `useHeadsUp` builds the route; `NeedsYou` passes `route: null`.
- **Hook.** `hooks/useHeadsUp.ts`: `useHeadsUpBase` (window, the viewer's events today and tomorrow, `selectOpenDueBeforeEvent` rows) and `useHeadsUp`, which adds hours from `useTripWeather`: each event's own forecast place (`getEventHours`) over its span, the day's place for the rest, so a day of only travel still has hours. Nothing is stored; the forecast is the same cached Open-Meteo query.
- **Screens.** `LiveOverview` (the block, Now, Next up, "Nothing else today"), `BeforeYouHeadOut` (ticks through `toggleChecklistItem`, the line held struck for a moment, Undo in the toast), `EveHeadsUp` (the evening before Day 1), `LiveDayMeta` (the title's day and weather). `NeedsYou` leaves out any to-do the block shows. On a phone under the gate, today's check-in, check-out, pick-up and return cards become rows in Rest of today (`getLogisticsEntries`), opening the stay or rental. All behind `easier-planning`.
- **What to wear (Issue 86).** `TimelineEvent.attire` is set in the event form's "What to wear" field (an `AddFieldChips` extra for Food & drink and Activity, a box of up to 60 characters with `SuggestionChips` for Casual, Smart casual, Dressy, Formal and Active) and shown in the event's details. The save trims it, writes `null` when empty or when the kind can't carry it, and keeps the stored value untouched while the switch is off (the field is hidden then). The event rules check it is null or a string of at most 60 characters on every create and update (`isAttireValid`); `share/fields.ts` marks it `shared`, and the connections adapter sends it in a plan's detail as "Wear: Smart casual" for those two kinds (the plans read "What to wear to a dinner or an activity", `scopeVersion` 6). History doesn't track it.
- **The trip strip.** `utils/scrubber.ts` is pure: `buildScrubberNotches(trip, events, uid, width)` returns the viewer's unarchived events per day (`isEventForMember`, in the timeline's order), one notch each with its place in its day's stretch, a day with none keeping a day notch, and only day notches once there are more than `floor(width / 12)`; `getNowOffset` places now between the notches whose times bracket it, and `getTrackX`, `getNearestNotchIndex`, `getDayStepIndex` and the preview's lines (`getScrubberStayLine`, `getNotchValueText`) follow. `TripScrubber` measures its track with a `ResizeObserver`, and `OverviewSection` portals it into a slot `TripDetailPage` docks on the nav (or the desktop bottom bar) only while the live Overview shows under the gate, so it reads the events, stays and forecast Overview already holds: nothing is fetched while dragging. It is `data-no-swipe`, `touch-action: none`, and buzzes through `navigator.vibrate` where the device has it. `check:waypoint-scrubber` runs the cases (a 50-day trip goes days only). No fields, rules or seeds changed: the live seed's Day 3 and the 14-day scale trip already show both kinds of notch.

## Trip History (Issue 59)

- **Entries.** `trips/{tripId}/history/{cloudEventId}` holds one `TripHistoryEntry` per person's write to an event, stay, rental or journey: `itemKind`, `itemId`, `itemTitle`, `change` (`ADDED`, `CHANGED`, `ARCHIVED`, `UNARCHIVED`, `DELETED`), `changedFields`, `before` and `after` (only the tracked fields, or `null` for an add or a delete), `by`, `at`, and `batchId`, `batchKind`, `relatedId`. Nothing in the app writes them.
- **The recorder.** `recordWaypointEventChange`, `recordWaypointStayChange`, `recordWaypointRentalChange` and `recordWaypointTravelChange` (`functions/src/apps/waypoint/history/`) are `onDocumentWrittenWithAuthContext` triggers. They record only a write whose author (`authId`) is a member of the trip, and never one the event marks as a server's (`service_account`, `system`, `admin`), so seeds, scheduled jobs and other functions leave no entry; membership is the gate because the SDK's Firestore auth types do not name a signed-in user. They skip a write that changes no tracked field (notes, stacks, groups, `seenBy`, the cached `changeHistory`). Each writes inside a transaction that checks the trip still exists and the entry does not, keyed by the CloudEvent id, so a retried delivery writes once. `shiftTripDates` ("keep original dates") is a server write the recorder skips, so it writes its own entries in its transaction: one `CHANGED` entry per moved event, stay or rental, all sharing one `batchId` with `batchKind` `SHIFT_DATES`, and it counts them against the transaction's write limit. The Firestore emulator reports every write as `unknown` with a stand-in author who is no member, so locally the recorder writes nothing; the seed fills History instead.
- **Tracked fields** are `TRACKED_FIELDS` in `utils/planAt.ts` (vendored to the server; `check:server-copies`): the title or name, kind, days, times, part of day, zones, place and coordinates, `isPlaceholder`, who it is for, the link, the mark (`markEmoji`, `showPhotoOnRoute`) and `isArchived` for an event; the name, address, coordinates, check-in, check-out, planned arrival and departure for a stay; the name, vehicle, addresses, pick-up and return for a rental. A field inside a nested object (an event's meal type) is not tracked.
- **Batches.** An event, stay or rental carries `historyBatchId`, `historyBatchKind` and `historyRelatedId`, which the recorder copies into the entry so History can fold one act that moved several items into one row. The recorder copies a stamp only when the write brought a new `historyBatchId`, so a stamp left on an item never folds a later edit into the old batch, and the app's own writers clear the three anyway (`createEvent`, `updateEvent`, `setEventArchived`, `createStay`, `updateStay`, `normalizeRental`; `setEventAttendance` only when the item still carries a stamp). A delete carries no `after`, so a batch of deletes is not folded and shows one row per item. Undo and put back stamp `UNDO` and `REDO` (below); the moves and restores that will stamp theirs are later issues. The fields are `notUseful` to sharing and never leave the app.
- **Versions.** `trips/{tripId}/versions/{id}` is a `TripVersion`: `kind` (`NAMED`, or `BEFORE_RESTORE`, saved by a restore just before it writes), `name`, `at`, `createdBy`, `createdAt`. An Admin saves a `NAMED` one from History (`createTripVersion`); there is no update or delete.
- **How the plan looked.** `planAt(current, entries, at)` walks the entries newer than `at` back from the live plan, newest first (ties broken by id, so the answer never depends on read order): an add removes the item, a delete puts back its `before`, anything else restores its `before`. When the walk crosses a `SHIFT_DATES` batch (the trip's dates moved with items kept on their calendar days), every day number in the result is moved by that batch's shift, so a past plan lands on the dates it had then. `PlanAtSheet` reads the entries since the marker once (`getTripHistorySince`) and draws the result; `check:waypoint-planat` holds the cases.
- **Reading.** `HistoryScreen` keeps the latest week live (`startTripHistoryListener`, `at` descending) and reads each older week once as the list scrolls to it (`getTripHistoryBetween`), while it is still after the trip's creation, so scrolling back never re-reads a week; a failed read or listener shows Try again, which subscribes afresh; `buildHistoryDays` (`utils/historyRows.ts`) groups rows by day, folds a batch into one row and places the markers (saved versions, before the trip, each trip morning from Day 2). A day with more than 10 rows mounts under `LazyMount`.
- **Rules.** Members read `history` and `versions`; nobody writes `history` from a client; an Admin creates a `NAMED` version with exactly its seven keys, its own id, trip and uid, a trimmed name of 1 to 80 characters and `at == createdAt` within five minutes of now. Joining an event may clear a batch stamp, never set one. Deleting a trip removes both collections with it (`recursiveDelete`).
- **Undo and put back (Issue 60).** `canUndo(row, entries, current)` (`utils/undo.ts`, pure, `check:waypoint-undo`) compares each item's tracked fields now (`pickTracked` over the store's lists) with the row's newest `after`: all unchanged undoes the row alone; some unchanged in a batch offers the rest (`partial`); none unchanged takes back every later change to the row's items and the whole of any batch that pulls in (`stacked`, with `otherItemCount`), blocked if any of it is a delete or an item is gone. A delete and a `SHIFT_DATES` row are never undone here; a `RESTORE` row is undone by restoring its version (below). The plan replays newest to oldest and writes only fields that differ; an add becomes `REMOVE`. `canPutBack` allows an `UNDO` row's put-back while every item still reads as the undo left it. `applyUndo` (`store/actions/undoActions.ts`) writes the plan in one `runHeldTransaction` under the normal rules: it reads each item, stops when it is gone, the person may not change it (`canChangeEvent`, `canEditExistingItem`) or its fields differ from what the sheet showed, then updates the fields with `historyBatchId` (new), `historyBatchKind` `UNDO` or `REDO` and `historyRelatedId` (the row's id, or the undo's batch for a put-back), backfills missing fields, appends `changeHistory` on a live trip and re-schedules the reminder of an event whose start, archive or placeholder changed (the lists it collects are cleared at the start of each transaction attempt). `REMOVE` deletes an event, stay or rental before the trip (`getRemovalWay`) and archives an event once the trip started or while a to-do or expense links to it; a delete carries no stamp, so it shows as its own "deleted" row with no put-back. A plan with a delete goes through `deferTripRemoval`: the removed items and the changed ones (as they will read) are held at once, and the whole write runs after the Undo, working out the removal way again at that point so an item linked or a trip started meanwhile is archived instead. `toRows` folds a `REDO` whose related row is an `UNDO` into that row's `putBack`, and sets an `UNDO` row's `undone` to the row it undid.
- **Deferred removals.** `deferTripRemoval` hides the items at once with held removals (`waypointHeldActions.hold`, one token) and writes through `deferAction` only once its Undo has passed; Undo drops the hold, a commit settles it or drops it on failure. The event, stay and rental forms delete this way, the event's ticked to-dos and expenses with it, and so does an undo that deletes; `deleteEvent` takes the event itself for a delete written while it is hidden. `deferAction` gained an `onUndo` for this.
- **Restore a version (Issue 61).** `restoreWaypointTripVersion` (`functions/src/apps/waypoint/history/`, `us-central1`) takes `{ tripId, at, dryRun, name, latestAt }`, Admins only (the trip id must be a plain document id), and runs one transaction: it reads the trip, its events, stays, rentals, expenses, checklist and the History entries after `at`, works out the plan at `at` with the vendored `planAt`, and per item now: one in that plan gets the tracked fields that differ (an event archived then or not is archived or brought back with `archivedBy`/`archivedAt`); an event added since is archived, never deleted; a stay or rental added since is left as it is (they have no archive); an item deleted since is not recreated. It returns the counts (`moveBack`, `comeBack`, `archive`, `archiveLinked`, `keptAdded`, `deletedSince`) and the writes it would make, refusing above 450 in words (dry run included). With `latestAt` set (an undo), it refuses in words when any History entry is newer than that moment, inside the same transaction, so an undo never reverts someone's later edit. A real run saves a `BEFORE_RESTORE` version at one millisecond before, named `Before restoring “<name>”` when the restored version's name is passed (History reads it back with `readRestoredName` to title the restore row "restored “<name>”") and "Before restoring" otherwise, bumps the trip's `lastEditedAt`, writes the updates with `lastEditedAt` and, on a live trip, an event's `changeHistory` snapshot for its moved fields (as a client edit would, so other members see the change badge), and one entry per changed item with `batchKind` `RESTORE` and `relatedId` set to that version, since the recorder skips server writes; it never touches the trip's travel info, the checklist or money. After the commit it re-syncs the reminders of events whose day, time, zone, archive or placeholder changed through `syncEventReminders` (`functions/src/apps/waypoint/reminders/`, shared with `rescheduleTripReminders`); a reminder failure is logged, does not fail the restore and comes back as `remindersSynced: false`, which the toast says. An edit committed a second or two before a restore may not have its History entry yet, since the recorder is a trigger: the restore then leaves that edit as it is, and its entry lands just before the restore's own; this is accepted rather than guarded. `PlanAtSheet` offers it to Admins from any marker (`restoreTripVersion`, `store/actions/restoreActions.ts`: the dry run, then the restore); a restore's own row undoes it by restoring its "Before restoring" version with `latestAt` set to the row's moment, and the toast's Undo does the same with the restore's `batchAt`.
- **Seeds.** The main trip carries 26 entries (adds, changes, an archive and its undo, a rename undone and put back, an add and delete, a three-event move as one batch) and one saved version, built backwards from the stored documents by `scripts/seeds/waypointHistory.ts`; the scale trip carries 2,000.

## The printed plan (Issue 72)

`buildPrintPlan` (`utils/printPlan.ts`, pure) turns the open trip's store slices into the pages: the glance (stays with their nights and address, one arrival and one departure per person, the rental), the days and the bookings. Scope `MINE` keeps the events the current user is in and their own travel legs; stays and rentals have no per-person data, so both scopes print them. Arrivals and departures read `TRAVEL` events until person travel exists: per person, from the legs that aren't the whole group's (or the group's when they have none of their own), the last leg of their first travel day and the first leg of their last, when that is a later day; arrivals sort by landing time. Only the open trip's events are read, and stays and rentals come through the sorted selectors. A pencilled-in spot prints its part of day, or its meal's placeholder time folded to Morning, Afternoon or Evening. Names past six fold to "and N more". Confirmation codes are added only with the switch on (without it a booking link prints as its host and path, since a query can carry a code), and money, to-dos, emails, ideas, votes, marks and History are never read. `npm run check:waypoint-print` pins these cases.

`PrintPlanScreen` opens as overlay state from the trip menu, like History, with no route of its own; `PrintPlanPages` draws the sheets, and `window.print()` prints them. The `@media print` block in `waypoint.css` hides everything but the plan (`body:has(.print-plan)`), the subview's header and footer and anything marked `print-hide`, sets a letter page with half-inch margins, starts each day and Bookings on a new page and keeps a day whole when it fits on one. Drive times and weather are not printed yet: neither is stored per stop.

## Change time (Issue 62)

- **One batch.** `shiftEvents` (`eventActions.ts`) writes the event and its ticked followers in one `writeBatch`, each with the same `historyBatchId` (`generateUuid`) and `historyBatchKind: 'SHIFT'`, `lastEditedAt`, and on a live trip one `changeHistory` snapshot (`buildChangeSnapshot`). A single event is a batch of one, so its toast Undo has a batch id to relate to. It checks `canChangeEvent` and `canShiftWithinDay` for every event first and rejects the whole shift otherwise. Each event keeps or reschedules its reminder through `resolveEventReminderId`, as `updateEvent` does; the to-do mirror follows the event trigger. No rule or field changed.
- **Pure helpers** (`utils/shift.ts`, `check:waypoint-shift`): `selectShiftFollowers(events, eventId, uidsOf)` takes the later non-archived, non-`TRAVEL` events that day with a clock start sharing a person (`getEventAttendeeIds`, so an "everyone" event shares with all current members); `canShiftWithinDay` refuses a shift that takes the start, end or arrive-by outside 00:00 to 23:59; `shiftEventFields` moves `startTime`, `endTime` and `arriveByTime` on a relative trip and `startAt` and `endAt` by the same milliseconds on an absolute one; `startingNow` offers only today's current event (started, not over) or the next one (nothing else starts between now and it), whose `getEventTime(...).startMs` is within 2 hours of now, and rounds now to 5 minutes in the event's zone (the trip's unless overridden).
- **Undo.** The toast's Undo is `applyUndo` with a plan of the old values (`expected` is what was just written), so History shows it as an ordinary undo of the SHIFT row.
- **Entry.** `EventCard` takes `onChangeTime`, which `TimelineSection` passes under the `easier-planning` gate for an unarchived event with a clock start the person can change; `useEventEditor` hosts `ChangeTimeSheet` beside the event form.

## When a time doesn't fit (Issue 63)

- **One pure module** (`utils/timeFit.ts`, cases in `check:waypoint-live`): `checkTimeFit({ stop, others, now })` takes `FitStop`s (instants, the people from `getEventAttendeeIds`, and clock labels with another zone's abbreviation) and returns at most three lines, overlap first. An event with no end counts as `COUNTED_LENGTH_MINUTES` (60, an `ERRAND` 30) through `getCountedEndMs`; nothing is stored. Overlap: another stop sharing a person that starts at or before this one and whose counted end is after this start, or that starts before this one's own end. Too little time: this stop has no end and the next sharing stop starts before its counted end. Past: `getPastCheckNow` passes `now` only on a live trip when the stop is on today in its zone, and callers pass it only for a new or changed time. `getDayFitStops` gathers the day's other timed, unarchived, non-free-time events by calendar day in the stop's zone; `toFitStop` reads a saved or draft event through `getEventTime`. The travel check (Issue 87) is `checkTimeFit`'s optional `travel` (`fromId`, `minutes`, a `formatLegPhrase` phrase): when the stop right before the checked one (sharing a person) is the leg's start and the gap since its counted end is under the minutes, the first line is "Only 10 min after Heard Museum for a 25 min drive". `WhereItFits` gets it from `hooks/useEventLeg.ts` (the saved event's leg on the chosen day and its minutes, through `useLegRoutes`), so it shows only for a saved event whose day has not changed. Leave by is `formatEventLeaveBy` (`utils/tripTime.ts`, clock arithmetic on the arrive-by time else the start, zone suffix like arrive-by) in `EventDetailLines` behind the switch, from the same hook ("the night before" when it wraps past midnight). `useEventLeg` asks for the whole day's legs, so every row of one day shares one lookup with the heads-up block rather than one call per card.
- **Where it shows.** `WhereItFits` (the form's slice and `FitWarnings`) replaces the form's Before and After lines under `easier-planning`, comparing against the draft's first state for the ghost; `ChangeTimeSheet` checks the shifted event against the day with the ticked followers shifted too; `QuickAdd` checks each previewed line (not ideas or flights) against the saved day. No rule, field or seed changed.

## Moving and selecting (Issue 64)

- `moveEventsToDay`, `setEventsArchived` and `deleteEvents` (`store/actions/eventActions.ts`) write a selection in one `writeBatch`. Moves and shifts share `commitRescheduledEvents`: new reminders are scheduled first and the old ones cancelled once the batch lands, and a live trip gets a `changeHistory` snapshot. More than one event carries `historyBatchKind: 'SELECTION'` (`'SHIFT'` for Earlier and Later, through `shiftEvents`); one event carries no stamp. Events already on the chosen day stay out of the batch.
- `moveEventFieldsToDay` (`utils/shift.ts`) keeps the clock: a relative trip moves `dayIndex` and `endDayIndex` by the same number of days, an absolute trip moves `startAt` and `endAt` by local calendar days so a daylight-saving change keeps the clock.
- Undo: `toEventsUndoPlan` (`utils/undo.ts`) builds the plan from `previous` and `next` for any of these writes, and `useShiftWithUndo` is the shift-and-toast both Change time and the desktop drag use. Deletes go through `deferTripRemoval` with one key for the batch.
- History: `describeBatch` names a SELECTION batch ("Moved Lunch and 2 more to Wed, Dec 9", "Archived …"). A deleted document can't carry a stamp, so `historyRows` folds one person's event deletes that each come within 5 seconds of the last into one row; nothing changes on the server.
- `getRemainingToday` (`utils/remainingToday.ts`) is today's events not archived or free time whose counted end is after now; it decides whether the Replan door shows. `FindPlaceSheet`'s `nearby` mode (no event) lists today's offered ideas, then a search biased to the current or next stop's place, else the stay, and creates an event at the next free half hour (`convertIdeaToEvent` for an idea).

## Outings (Issue 69)

An outing is an `OUTING` event (a name, a day and a span) whose stops are ordinary events carrying `outingId` and `outingOrder`. `selectOutings` gathers each parent with its stops in order; `buildTimelineItems` places one outing row where its span starts, and the stops never show on their own route. Outings exist only on trips planned by day (`canUseOutings`): on a trip by clock Group and Stack write labels as before and `makeOuting` refuses. Every write is one transaction or batch through the thunks in `eventActions.ts`: `makeOuting` and adding events to an existing outing (from the add menu, quick add with a span and no place, or the selection bar) re-read every stop in a held transaction, refuse with "Something changed in those events" when one moved, and write the parent and stamp the stops. Stops keep their own people and the parent is everyone on any stop (`getOutingAttendees`), recomputed in the same write whenever a stop is made, added, edited, moved to another day (which also takes it out of the outing: `updateEvent` and `moveEventsToDay` both clear `outingId` and `outingOrder` there, and the form never writes them back from its opening snapshot), archived or deleted; moving an outing to another day moves its live stops by the same number of days in the same batch (`moveEventsToDay` and `setOutingSpan`), and Replan (`getRemainingToday`) lists the outing as one row and not its stops; archiving or deleting an outing takes its stops in the same write, and restoring one brings back only the stops archived with it (the same `archivedAt`), not stops archived on their own earlier; `addOutingStop`, `reorderOutingStops` (one held transaction over the stops that moved), `renameOuting`, `setOutingSpan`, `splitOuting` (deletes the parent and returns the stops to plain events, each with its own people; `restoreLabels` gives back the labels a selection had) and `deleteOuting` (the parent and its stops). A reorder must list exactly the outing's live stops.

**Old groups.** Non-travel events sharing a `groupLabel` on one day read as an outing through `selectLegacyOutings`, with no parent: one outing per group and day (key `legacy::<groupKey>::<dayIndex>`), so converting never stamps a stop onto another day. Old non-travel stacks are not read as outings: inside the gate they show as separate events; the first edit of one runs `convertLegacyOuting`, which writes the parent and the stops' keys and clears their labels in one transaction; `splitLegacyOuting` clears the labels only and `deleteLegacyOuting` deletes the stops. Off a trip planned by day, `buildTimelineItems` and `selectOutings` take `readsLegacyOutings: false` and keep groups as groups. Today's Group and Stack outside the gate route non-travel events into the same writer (one outing per day among the chosen events), so neither writes a new label. Every writer that makes a parent also needs `canCreateItem`: once the trip has started only an Admin can add to the plan. Travel groups and stacks are untouched until the travel redesign.

**Reminders** follow the outing: a stop sends none of its own (the thunks hand `scheduleEventReminder` the stop's `getLiveOutingId`, and `syncEventReminders` skips a stop of a live outing, reading parents outside the events it was given; a stop of a missing or archived outing is loose and keeps its own), and keeps its reminder setting so splitting the outing schedules each stop's reminder again. An outing with no time of its own reminds at its earliest stop's start, on the client (`withStopTime`) and in `syncEventReminders`; the shared plan shows the same span.

**Undo and restore.** `applyUndo` and `restoreWaypointTripVersion` recompute the people of the parent of any stop they touch (the union of its live stops) in the same transaction, so a parent never keeps someone a restored stop no longer has. The itinerary copy folds each live outing's stops under it in `outingOrder`.

**Rules.** Outings and stops are changed by whoever may change the plan (Admins, and Editors before the trip); the own-thing branch takes no `outingId`, and "I'm in" is not offered on an outing or a stop (the parent's people are the union of its stops' people). The shared plan carries one item per outing with "Stops: A, B, C" in its detail (a stop pencilled in reads "(to decide)"), and skips the stops of a live outing, so a stop of a missing one shows as a loose plan (`transformVersion` 3). `check:waypoint-outings` covers the selectors (legacy groups per day), the spans, the reorder, the fit and Replan skips and `isOwnEvent`.

## Other options (Issue 70)

An event's other choices are `apps/waypoint/trips/{tripId}/eventOptions/{id}` (`EventOption`): a title, a place (`locationName`, `address`, coordinates, `place`), an optional different time (`dayIndex`, `startTime`, `endTime` on trips planned by day; `startAt`, `endAt` on the older ones), a note, `votes` (uid to when they voted), `ideaId` and the author. Every time field is `null` while the option keeps the event's own time; a day alone moves the event's times to that day. The event carries `keepVotes` the same way (read `?? {}`, new events write `{}`), and each person has one vote across the event's `keepVotes`, its options' `votes` and its pending suggestions' `upvotedBy`. A placeholder has no keep vote (`getKeepVoterUids` reads `[]`). Every `EventOption` field is `never` to connected apps.

**Suggestions read as options.** `getOptionViews(eventId, options, suggestions)` (`utils/suggestionToOption.ts`) returns stored options and pending suggestions as one list of `OptionView`s (an option plus the `suggestionId` it came from, `null` for a stored one), most votes first, then oldest. `selectEventOptionViews(eventId)` memoizes it per event, and `selectOptionCountByEvent` counts options and suggestions per event; both read a slice only while its `tripId` is the open trip's. `useWaypointSync` runs `startEventOptionsListener` beside the suggestions' one, and the slice is held like the others (`'eventOptions'` in `WAYPOINT_HELD_KINDS`).

**Writes** are in `store/actions/eventOptionActions.ts`.
- **Add** (`createEventOption`): any member; a title is required, an end time needs a start and must follow it, `votes: {}`, `ideaId: null`. Outside `easier-planning`, "Suggest a change" opens the same `OptionFormSheet` and writes the same record: a day and time equal to the event's own are stored as `null`.
- **Edit** (`updateEventOption`): the author only. A stored option is edited in a held transaction that re-reads it; a pending suggestion is edited through `updateEventSuggestion`.
- **Vote** (`voteOnOption`): one batch that sets the person's key on the target (`votes.<uid>`, `keepVotes.<uid>` or `arrayUnion` on a suggestion) and removes it from whichever other holder had it, or removes it from the target when it was already there. Dotted paths with `deleteField()` touch only the person's own key, so someone else's concurrent vote is never overwritten, and only a holder that has the vote is written.
- **Swap in** (`swapInOption`, `canSwapOption`: whoever may change the event): one held transaction that re-reads the event and the option or suggestion, refuses an event removed or archived, an option gone, or one whose title or time changed since the screen drew it, then writes through the pure `planOptionSwap` (`utils/optionSwap.ts`, covered by `check:waypoint-options`). The event keeps its id, people, to-dos, expenses and reminder settings and takes the option's words, place and time; `settlePlaceholder` decides a placeholder that now has a place. The votes trade places: the option's votes become `keepVotes` and the old `keepVotes` become the swapped-out option's votes. A real event becomes an option (in the option's own document for a stored one, in a new document for a suggestion, which is deleted), authored by the event's author, so swapping that option in again undoes the swap; a placeholder leaves nothing behind. An option with an `ideaId` marks the idea with the event's id. When the time changes and the event has a reminder, the new one is scheduled before the transaction and the old one cancelled after it. History is recorded by the server's recorder like any event change.
- **Undo a swap** (`useSwapInWithUndo`, in the toast inside and outside the gate): swaps the swapped-out option back in with `restored`, so it returns with its author, note and idea rather than as the swapper's; the steward update branch allows any member as `createdBy` for that. Its idea stays marked converted, and Trip History's undo of the swap restores the event but not the option.
- **Remove** (`deleteEventOption`, `canDeleteOption`): the author or whoever may change the event; a stored option's idea goes back to undecided in the same batch (`convertedToEntityId: null`). Deleting an event (`deleteEvent`, `deleteEvents`, and an undo of an add, which calls `deleteEvent`) removes its options and pending suggestions that the person may remove in the same batch and sets their ideas back to undecided. Archiving leaves them. A member who deletes their own event can remove only their own options with it, so another member's option on it is left unattached and is no longer shown (no event to hang from).

**Rules.** `eventOptions`: members read; a member creates their own with no votes and no idea on an event that exists, and whoever may change the plan creates one with any votes (a swapped-out suggestion); a member changes only their own key of `votes`, the author changes only the text, place, time and `lastEditedAt`, and whoever may change the plan changes anything but the trip and event; the author or whoever may change the plan deletes. `events` gains an update branch for a member changing only their own key of `keepVotes` on an event that is not archived, and the own-thing author branch keeps `keepVotes` as it was. Older events store `keepVotes: null`; the vote and swap branches read it as an empty map. `eventSuggestions` can be deleted by the author as well as whoever may change the plan. `ideas` gains two narrow branches: whoever may change the plan marks an idea with the event of an option that named it, and any member clears an idea in the commit that removes the option naming it. A trip's deletion removes the options with the rest of its subcollections.

## Start planning (Issue 118)
**Phase.** `utils/tripPhase.ts` (pure, checked by `check:waypoint-phase`) gives `getTripPhase(trip, countPlanned(events), now)`: `live` from Day 1's start in the trip's zone, `after` once the last day ends, `planning` once `trip.planningStartedAt` is set or while the plan holds three things (`countPlanned`: non-archived, non-travel events and pencilled-in spots, an outing once), `ideating` otherwise. `getTimeToPlanSigns` reads the two signs (`SOON`: three weeks out; `VOTES`: as many ideas as days with `getStrongVoteCount` votes, half the joined voting members capped at five) and is `null` while the dates are flexible. `shouldShowTimeToPlan` compares the showing signs with the Admin's `timeToPlanDismissedSigns` in `apps/waypoint/tripPrefs/{uid}/trips/{tripId}` (written by `dismissTimeToPlan`; the existing own-uid rule covers it).
**Offers.** `planIdeaOffers` (`utils/ideaOffers.ts`) lays the ranked food and activity ideas on the days, two a day: a named day first, food as the soonest open meal (after arrivals, before departures), activities on non-travel days; the rest is "Still in Ideas". `getPencilPartner` pairs a food idea with the next one by votes. `StartPlanningSubview` computes the offers once on open and keeps the picks in its own state.
**Writes.** `startPlanning` (`tripActions.ts`, Admin only) drops an idea staged twice, then commits in `runHeldTransaction`s of at most 10 writes each (`START_COMMIT_WRITES`; an add is 2 writes and a pencil 5, never split): every idea update and option create runs a long rule chain, and one request evaluates at most 1,000 rule expressions, which a 14-idea start with 6 pencils passed in one commit. Each commit re-reads its staged ideas and skips one deleted or already on the plan (returned by title), creates an `ADD` as the event `buildIdeaEvent` shapes (with the chosen meal or time) and a `PENCIL` as a placeholder event plus one `eventOptions` document per idea (`ideaId`, `createdBy` the idea's adder, `votes` from the idea's voters), sets each idea's `convertedToEntityId`, and the last commit stamps `planningStartedAt`/`planningStartedBy` on the trip, so the push trigger sees every idea. A commit that fails stops the rest: those ideas stay in Ideas and come back as `unsent` (a warning toast names them), and planning still starts in a commit of its own; only when that fails too is the start reported as failed, with how many ideas made it. Every event carries `historyBatchKind: 'START_PLANNING'`, `createdBy` the starter and `createdAt` equal to `planningStartedAt`, which is how History reads "started planning and added 3 ideas" and how the push finds them. `stopPlanning` sets both trip fields to `null`. Both are deferred through `deferAction`; `TripDetailPage` overrides the trip's fields while one waits and keeps the override until the trip listener shows the change (`useWaitUntilShown`), so the phase, "The trip so far" and Waiting on change at once and never flash back.
**Rules.** The trip update gains one Admin branch (`isAdminTripUpdate`) for `tags`, `planningStartedAt`, `planningStartedBy` and `lastEditedAt`: when either planning field changes, `planningStartedAt` is an int with `planningStartedBy` the writer's uid, or both are cleared; a tags-only edit leaves the stored starter alone. `eventOptions` gains a create branch for whoever may change the plan when the option comes from an idea in the same commit: the event is a placeholder created in that commit, the idea is marked with this option after it, `createdBy` is the idea's adder and `votes` holds only the idea's voters. `ideas` gains the matching branch that marks an idea with a new option naming it. Nothing else widens.
**Push.** `notifyTripPlanningStarted` (`onDocumentUpdated` on the trip) runs when `planningStartedAt` goes from `null` to a value, reads that batch's events and their options, skips when nothing was placed, and claims `pushState/{tripId}.planningStartPushedAt` in a transaction so a retry never sends twice (going back to `null` clears it); a send that fails after the claim is not retried, as the idea push's isn't. `getPlanningStartedPush` (`tripPushes.ts`, cases in `check:waypoint-pushes`) writes "Alex started planning Phoenix weekend: Pizzeria Bianco is on Thu", a pencil as "Dinner on Thu: A or B", and three or more as a count. Members with Easier planning get the trip link; the rest get its Overview.
**Seed.** "Phoenix weekend" (`seed-waypoint-trip-ideas`) starts on the Thursday at least 40 days out with ten ideas and both planning fields `null`, so an Admin sees the card from the votes sign.

## Travel info (Issue 79)

- **Reading.** `travelInfoListeners` keeps `waypoint.travelInfo` (`{ tripId, items, loaded }`) for the open trip, and `selectTravelInfos` returns its items only while `tripId` matches; a failed read leaves `loaded` false, so nobody is asked for travel they may already have added. Screens read `useShownTravelInfos`, which also hides a journey whose removal is still waiting out its Undo (and the person stepping off one), and `TravelInfoFlow` draws only once the trip's journeys have loaded. `getJourneyFor(infos, uid, direction)` (`utils/travelInfo.ts`) is a person's journey one way.
- **Writing.** `saveTravelInfo` sets the whole document (create or replace, `createdBy`/`createdAt` kept) and `deleteTravelInfo` removes it, run through `deferAction` (key `travel-delete:{id}`) so nothing is written until the Undo passes; `leaveTravelInfo` takes the caller off a shared journey in one batch, with their own new journey when they keep travelling alone (key `travel-leave:{id}:{uid}` while its Undo waits, during which `useShownTravelInfos` shows the journey without them); `canWriteTravel(trip, uid, travellerIds)` is the client mirror of the rule: a member writes a journey they are on, an Admin any. `TravelInfoFlow` asks the way for each direction (a `PillGroup`), then for a flight, drive or train or bus the day (pills over the trip's days), an optional time, a flight number and a place; it saves the way there, then the way home. A journey the person shares asks "Who are you travelling there with?" first ("Me and Alex R." or "Just me"); "Just me" saves through `leaveTravelInfo` with the answers as their own journey, and Remove on a shared journey takes only them off. It opens folded for an existing journey, and on its way question when opened for a direction whose answer is "Not sure yet". An edit changes only the trip leg it asks about (`patchLegs`): the leg keeps its id, the journey's other legs stay, and a place, flight or day the person didn't change keeps what was stored (a picked place's id and coordinates, a day outside the trip's range); a changed way starts a fresh leg. Opened from Needs you it offers "Don't ask me again", which sets the per-device `waypoint:travelPromptNever:{tripId}:{uid}` flag through a small in-tab store, so every screen showing the ask hides at once.
- **Doors.** "Your travel" in the trip menu and the timeline markers and arrivals sheet show with the `easier-planning` switch off too; the Needs you row and the member welcome are behind it, and the older `TravelPrompts` card (switch off) now opens the flow. `useTravelAsk` asks any member (`canWriteTravel` for their own journey), not only those who may add events.
- **Markers.** `getTravelMarkers` turns timed journeys into one marker per traveller group and day (arrive for `THERE`, leave for `HOME`); `groupDayMarkers` folds three or more on a day into one "N arriving" row with the time span (`formatFoldLine`). `TravelMarkerRow` draws them in the day's list by `getMarkerMinutes`; a fold unfolds in place, and a single row opens the journey when the viewer may change it, or `ArrivalsSheet` (a `DetailSheet`) otherwise, which lists the day's journeys and counts people with the same `countTravellers` as the fold ("9 arriving · 1 already there"). `TodayAgenda` adds today's markers to a live trip's agenda ("Taylor B. leaves", the time at the end); one journey the viewer may change opens directly.
- **Rules.** Members read. A create needs the caller in `travellerIds` (or Admin) and `createdBy` the caller; an update needs the caller in both the old and new `travellerIds`, or only the caller taken off a journey that keeps someone with nothing but `travellerIds` and `lastEditedAt` changed, or Admin, and keeps `tripId`, `createdBy` and `createdAt`; a delete needs the journey's only traveller or Admin. Every write keeps `id` and `tripId` matching the path; the rest of the shape (the kinds of travel offered, the leg and traveller limits) is the client's `checkDraft`, as the beta rules convention keeps it.
- **History.** `recordWaypointTravelChange` records journeys like events (`itemKind` `TRAVEL`, titled "Way there" or "Way home"); `TRACKED_FIELDS.TRAVEL` is `direction`, `way`, `travellerIds` and `legs`, the legs kept as JSON text with their keys sorted, so a write read back in another key order is not a change, and parsed back by an undo. History's row reads "changed the way there" and its sheet says what changed in words ("From Not sure yet to Flying", "Arrives Sat, Dec 19 at 3:40 PM"); an empty leg list is tracked as a list, any other as JSON text, read back with a guarded parse; a version's plan view shows no travel lines, and a restore never touches travel info, nor counts a journey's change as one made since.
- **Not yet.** Moving the trip's dates (`shiftTripDates`) leaves journeys' day indexes as they are, and History's moved-day wording has no day field for a journey. Older `TRAVEL` events still show until converted; nothing is rewritten.

## Flight lookup and status (Issue 80)

- **Lookup.** `lookupWaypointFlight` (callable, for a signed-in trip member with `easier-planning` open) takes `{ tripId, airlineIata, flightNumber, date }`, the date being the flight's local departure day, and answers `{ flights, skipped }`: `FoundFlight`s (airline, number, operating flight, each airport's code, name, city and zone, scheduled, estimated and actual times in epoch ms, a status word and delays in minutes) and `skipped` one of `NO_KEY`, `MONTH_CAP`, `PERSON_CAP`, `TOO_FAR` or `FAILED`. It reads the window from 14 hours before the day to 12 hours after it, through one `FlightProvider` (`functions/src/flights/flightProvider.ts`, AeroAPI in `aeroApi.ts`, fixtures in the emulator): AeroAPI's `/flights/{ident}` for 10 days back to 2 days ahead ($0.005 a call) and `/schedules` from there to a year out ($0.02, no zones). Nothing is stored. The client (`queries/flightLookup.ts`) fills a timetable answer's missing zones and cities from the bundled airport list and picks the flight that leaves on the asked day (`pickFoundFlight`), then `toFoundLeg` turns it into trip-relative legs: each end's day and `HH:mm` in its airport's zone, the zone `null` where it is the trip's own.
- **In the flow.** With `easier-planning` open, a flight asks "What's your flight there?" (the number and "Flying on", which offers the day before the trip on the way there) before the details; Next looks it up and fills the place, day and time, keeping the found legs for Save (both airports and both times) while the number and day stay the same; a real answer is kept per number and day, a skip or a failure is asked again on the next Next, and a number and day unchanged from the saved journey are never looked up, so saved times stay. A found day outside the trip is saved as found unless the person moves it, and on the way there a miss still saves the "Flying on" day as the departure day, so the status can be tracked. A lookup that throws reads as `FAILED` and is reported with `reportFallback`, as is an airport list that fails to load. The details show the found flight's card with "Not this flight", or one line when it found nothing, was skipped or failed, and the typed fields always stay. With the switch off the flow is Issue 79's.
- **Status.** `trackWaypointFlights` (on a `travelInfo` write) and `trackWaypointFlightsOnTrip` (when a trip's `startDate` or `timezone` changes) keep one document per flight leg the trip holds at `trips/{tripId}/flights/{flightKey}_{date}` (`TripFlightStatus`; the date is the leg's departure day, else its arrival day, from `getTripFlightLegs`, which the refresh shares: legs with a day index from -1 to 400 and an airline and number the lookup would accept, at most 20 a trip, earliest first), and delete one once no journey names it, checking and deleting in one transaction. A leg whose planned departure or arrival moves by more than an hour starts its document over (status, checks and failures cleared). `refreshWaypointFlights` runs every 10 minutes, takes up to 8 documents with `nextRefreshAt` due (a field override indexes it), re-checks the trip's legs for any no leg maps to, and asks the live endpoint for the rest: a day before, every 30 minutes from 3 hours before departure, hourly once it is in the air, until 3 hours after landing (18 hours after departure when there is no landing time), at most 40 checks, and never again once landed, cancelled or diverted (`getNextFlightCheckAt`). It writes the status word, the latest times and delays, `checks` and `checkedAt`. A failed call uses no check: it adds to `failures`, writes `lastFailure` (`{ kind, status, at }`, `status` null when no answer came back), tries again no sooner than 10 minutes later and stops after 6 in a row; a success clears both, and a document that throws is put off an hour on the same count. Without a key, on a refused key (401 or 403, which also drops the cached key), a rate limit (429) or past the month's cap the sweep stops and leaves every document waiting, never counting it as a failure. Screens read them through `flightStatusListeners` and `selectFlightStatuses`, and `findLegFlightStatus` finds a leg's by the same id; with `easier-planning` open the arrivals sheet, the route row and Today's agenda add "On time", "35 min late, now 6:45 PM" (from 15 minutes, warning ink, the new time from the latest estimate), "Departed" (at the leaving end; "In the air" at the landing end), "Landed 3:38 PM", "Cancelled" or "Diverted", and the sheet adds "checked 6 min ago"; a status that can still change is hidden once its check is over 90 minutes old (`useFlightStatusLine`), and a listener error empties the list. No delay push.
- **Budget.** Every call reserves its cost in `serverUsage/aeroApi` (`spendMills`) before it is made: 4,500 mills ($4.50) a month for everyone and 200 ($0.20) a day per person, Pacific time; lookups stop at 3,500 so the last 1,000 are kept for the refresh, which counts as one caller (`_refresh`) past the per-person cap, and a refused or unsent call gives its cost back. At the stop the lookup answers `MONTH_CAP` and the flow says lookups are paused until next month and the times can be typed. `check:waypoint-flight-budget` proves the stop against the emulator with a fake counter.
- **Key.** `AEROAPI_KEY` is an optional Functions secret read at run time (`npm run waypoint:aeroapi-secret` checks it against AeroAPI's free account usage call before saving it); without it the lookup answers `NO_KEY` without a call and the refresh writes nothing. The emulator always answers from fixtures (AS 612, AS 1294, WN 1477 running 35 minutes late, `0` or a number starting `99` finds nothing).
- **Rules.** `flights` is read for members and written by the server only.
- **Not yet.** A codeshare number may find no live status.

## Wallet card (Issues 90 to 92, server)

- **Card.** `functions/src/apps/waypoint/wallet/buildTripCard.ts` turns one person's side of a trip into a wallet-neutral `WalletCard` (`functions/src/wallet/types.ts`, copied from `src/lib/wallet/walletCard.ts`): pure, no Routes call, and fed only by `readTripCardInput.ts`, whose readers take titles, times, places, first names and addresses and never money, confirmation or door codes, notes, emails, to-dos, ideas, votes, history, marks or the join code. `check:waypoint-wallet-card` runs product's table as cases and scans every output for the seed's codes and emails.
- **Apple.** `functions/src/wallet/applePass.ts` writes the `generic` pass, its manifest and a detached PKCS #7 signature (`node-forge`), zipped with `yazl`. `getWaypointWalletCard` (callable) returns the card and, for `ADD`, a one-use `passDownload` link; `walletCards/{tripId}_{uid}` is server-only (`firestore.rules` refuses every client). The signing secret `WAYPOINT_APPLE_PASS_SIGNING` is read at run time through `createOptionalSecretReader` (`maxLength` raised for it), so it is optional until the owner runs `npm run waypoint:wallet-setup`.
- **Private flag.** `passDownload` writes `walletCardAddedAt` (merge, with `tripId` and `updatedAt`) on `apps/waypoint/tripPrefs/{uid}/trips/{tripId}` with the Admin SDK once the signed pass is ready, just before it is sent (an instance may be stopped after its response); a Google `ADD` writes it before responding with the save link. The Needs you offer and the sheet's "Already in your Wallet" line read it: it is when the pass was last downloaded or the Google link was last made. A failed write is logged (`waypoint.wallet.addedMarkFailed`) and never changes the response; the `ADD` call itself leaves trip prefs alone.
- **Keeping it current (Issue 91).** The pass carries `webServiceURL` (the `applePassService` function) and an `authenticationToken` that is derived, not stored: `passAuthToken(signing, serial)` is an HMAC-SHA256 of the serial keyed by the signing key (`functions/src/wallet/passAuth.ts`), so a rebuilt pass carries the same token and calls compare with `timingSafeEqual`. `applePassService` answers Apple's register, list, fetch, unregister and log calls on exact paths (a wrong pass type, unknown serial or bad token is an empty 401 logged as `waypoint.wallet.serviceRefused` with only which check; 503 without the signing secret); fetch rebuilds the card from the trip for the card's person, or a "No longer on this trip" card once the record is voided or the person has left, with `Last-Modified` from `apple.updatedAt` and 304 on `If-Modified-Since`. A device is `walletCards/{cardId}/appleDevices/{deviceLibraryIdentifier}` = `{ deviceLibraryIdentifier, pushToken, createdAt, updatedAt }`, mirrored in `apple.deviceIds` so the list call is one `array-contains` query; a card takes at most 20 devices (a 21st register is a 400 logged with `check: 'devices'`), a push token must be hex, and a register for a card with no record is a 401.
- **What marks a card, what refreshes it.** `markWalletCardsDirty` (document triggers on the trip and its events, stays, rentals and travel info) records `lastEditAt` on the trip's cards, sets `dirtySince` on those not already dirty, and does nothing when the trip has none; each card is its own transaction, so a refresh saving at the same moment never drops the mark. A trip write also sets `voidedAt` for a card whose person is no longer a member, and a deleted trip voids them all. `refreshWaypointWalletCards` runs every 5 minutes (skipped when signing is not set up): cards with `dirtySince` two minutes old or `nextChangeAt` passed (two single-field queries, at most 200, none more than a day past `expiresAt`) are rebuilt; if `cardHash` (the card, the person's watched events, voided and the latest message, without the "Updated" row) is unchanged only the mark is cleared, otherwise the record is saved with `apple.updatedAt` (either save is a transaction that keeps the card dirty from the newer `lastEditAt` when an edit landed during the rebuild, so no edit waits for the card's next moment) and every device gets an empty APNs push. A save that finds the stored `cardHash` changed by an overlapping run writes nothing and sends nothing. A card past its end, or one with no Apple pass, has its marks cleared so it never fills the capped queries again; a card whose rebuild throws is parked for an hour (`dirtySince` cleared, `nextChangeAt` an hour on) and logged with its error code (`functions/src/wallet/apns.ts`: one HTTP/2 session, the pass certificate as client certificate, `apns-topic` the pass type; a 410 or `BadDeviceToken` forgets the device; emulators log `waypoint.wallet.pushSkipped` and never connect).
- **Messages.** `watched` holds the person's events today and tomorrow (trip-local) with their day, time and place. `describeCardChange` words a changed day, time or place ("Dinner moved to 7:30 PM", "Dinner moved to tomorrow at 6:00 PM", "... at Pike Place Market", plus "and N more changes"); a new title, an added or a removed event, or a move to a later day is nothing to say. `decideCardMessage` allows at most three a trip-local day (`messageDay`, `messagesSent`, never `sendBudgetedPush`) and none from 10 PM to 8 AM trip time: a change in those hours still updates the card quietly, and its message is not sent later. A message is the pass's first back field "Latest change" with `changeMessage: '%@'`; a new value shows on the lock screen, an unchanged one never does, and no other field has one, so rolling forward is silent. The pass ends a week after the trip (`expirationDate`); a voided card carries `voided: true`.
- **Google (Issue 92).** The same `WalletCard` as a Generic object (`functions/src/wallet/googleWallet.ts`, wallet-neutral): `cardTitle` is the header (title · subtitle), `header` the main line with its label as `subheader`, `hexBackgroundColor` #3E5F86, `validTimeInterval` from `startsAt` to `expiresAt`, `state` `ACTIVE` or `INACTIVE` when voided, no barcode or image. `textModulesData` holds `line2`, `line3` (left out when null) then the details as `d0…`, at most 10; `linksModuleData.uris` holds each detail with a link, an address with none as a Maps search, and "Open in Waypoint" last. One class per issuer (`<issuerId>.waypoint_trip`, made on first use) puts line 2 and line 3 in two `oneItem` card rows and lists the rest in `detailsTemplateOverride` so nothing shows twice. The save link is `https://pay.google.com/gp/v/save/<jwt>` with only the object's id and class in the claims (the object is made through the API first, keeping the link short); the JWT is signed by the functions' own account through IAM `signJwt`, with no key file. Config is the optional secret `WAYPOINT_GOOGLE_WALLET`, `{ issuerId, serviceAccountEmail }`, read at run time and never bound (`googleWalletConfig.ts`), saved by `npm run waypoint:google-wallet-setup`; missing or malformed behaves as not set up. `ADD` for Google writes the record's `google.objectId` (random, never the uid or trip id, since the JWT is readable) beside any Apple pass, makes the class and object, signs, writes `walletCardAddedAt` before responding (Google reports nothing about a save, so the tap is the closest moment) and returns the save link as `downloadUrl`; a Google failure is `unavailable` and logs `waypoint.wallet.googleFailed` with its status. The refresh job runs when either wallet is set up: after saving a changed card it `PATCH`es the object and, only for a new lock-screen message, calls `addMessage` (`TEXT_AND_NOTIFY`); a Google failure is logged and never fails the refresh. `lastMessage` now lives at the top of the record (readers fall back to `apple.lastMessage`). In the emulator no call is made (`waypoint.wallet.googleSkipped`) and the signed link ends in `.emulator`.
- **Why it is built this way.** Signing, the library choice, the download link and the update token: `docs/decisions/2026-12-10-wallet-pass.md`.

## Travelling together and adding for someone (Issue 81)

- **Join.** `getJoinableJourneys(infos, uid, direction, way)` lists the journeys one way and direction the person isn't on (timed ways only); `TravelInfoFlow` asks them as a `joinStep` after the way and, when one is picked, skips the flight and details steps. `joinTravelInfo` writes one batch: the traveller appended to the picked journey's `travellerIds`, and their own journey that direction deleted when they were alone on it, else them taken off it. It is allowed for the person themselves or an Admin, does nothing when they are already on it, and refuses past `TRAVEL_TRAVELLER_LIMIT`.
- **Change just mine.** The shared-journey question from Issue 79 is reworded as the change ("Change it for X too?", "Change for everyone on it" / "Change just mine") and still saves through `leaveTravelInfo`.
- **For someone.** `TravelInfoFlow` takes `forUid`; `TripDetailPage` holds it in `travelFlow` and opens it through `openTravelFor(uid, direction)`, handed to the member sheet (`MembersScreen` → `MemberSheet` `onAddTravel`, shown only to an Admin viewing someone else with a direction missing) and to `ArrivalsSheet` (`onAddTravelFor`: its "Add travel for someone" row and "Who is it for?" picker). `getMissingTravellers(infos, memberIds, direction)` is the members with no journey that way, leaving out people who live there for the way home.
- **Going home.** `GoingHomeRow` shows on a live trip's Overview with `easier-planning` open when tomorrow has a `HOME` marker; it opens `ArrivalsSheet` on that day's departures.
- **Rules.** An update may also be a member adding only themselves to the end of a journey's `travellerIds`, with nothing but `travellerIds` and `lastEditedAt` changed and the list kept to 200, so the join and the removal from their own journey commit together for any member. The append is `arrayUnion`, so two people joining at once both land. Once on it, the person changes it like anyone else on it.
- **History.** A join records two entries, the joined journey's travellers changed and the person's own journey removed (or them taken off it), not linked as one batch.
- **Question flow.** `useQuestionFlow`'s `moveOnFrom` no longer decides that every question is answered from the steps it was given: a pick that adds questions (a way that asks for a day) reaches the steps on the next render, and the review is derived from there, so a pick on the last question asks its new questions instead of folding them with their defaults. This reaches every app's question flows.

## Stays and rentals as question flows (Issue 82)

- **Flows.** `StayFlow` and `RentalFlow` are `QuestionFlow`s in a `FormSheet` that save the same `StayValues` / rental values as `StayFormModal` and `RentalFormModal`, through the same `useStayEditor` / `useRentalEditor` submit, so nothing about the stored stay or rental changes. Nights are a `TripRangeCalendar` range turned into day indexes; times are floating `"HH:mm"` strings written through `buildStayTimeFields` like the old form.
- **Gate.** The editors render the flow when `useIsGateOpen('waypoint', 'easier-planning')` and `isRelativeTrip(trip)`; otherwise the old form. A gate changes screens only.
- **Extras.** Time zone, planned arrival and departure, link and note (Mileage, Gas, Time zone and Link on a rental) are `AddFieldChips` / `OptionalDetailRows` shown once the last question is answered. A value is saved only while its extra is on: planned times default to check-in and check-out, the link and time zone to empty. The time zone chip is offered only when a stay's check-in zone or an event's zone already differs from the trip's (`hasOtherZones`).
- **Edit.** An existing stay or rental opens with `startFolded`, every answer a row; a tapped row reopens its question in its own sheet.
- **From an idea.** `BookStayIdeaForm` passes `StayPrefill` with `hasNights` (kind, place and nights pre-answered) and `isBooked` (the last question becomes "Confirmation code?", optional), and the "Add the price to Expenses" row as the flow's `review`; the booking still goes through `bookStayIdea`.
- **Defaults and checks.** A new stay's check-in and a new rental's pick-up start on today (`toTripDayTime`) once the trip has begun, clamped to the trip. A stay may be one night or a same-day room (check-out on the check-in day); nights must sit within `MAX_DAYS_OUTSIDE_TRIP` of the trip, except a stay's own stored nights, which an edit keeps as they were. An idea's address counts as answered only when it has a digit or a comma.
- **Failures.** A failed save shows its message above the footer with `DebugDetails` for the raw error and keeps the flow open.
- **Shared.** `TripRangeCalendar` takes an optional `getLine` for the line under the calendar.

## A rental's car, mileage and gas (Issue 89)

- **Data.** `Rental` gains `carSize`, `mileageAllowance`, `mileageLimit`, `mileageUnit` and `fuelPolicy`, all `T | null` and absent on older rentals (see "Rental Document"). The old `RentalFormModal` carries them through unchanged; the confirmation reader (`rentalToFields`) leaves them `null`.
- **What car?** `RentalFlow`'s third question, between When? and Already booked?: the vehicle text, then the matched `CarPhoto` with its size and "Looks like this · Change", or the size pills (Compact, Mid-size, Minivan, SUV, and Other… for Pickup and Van) under "Size · for the gas estimate". The size follows `guessCarSize` while the person types, until they pick one. "Not sure yet" clears both and moves on. The old Car extra is gone. `check:waypoint-rental-car` covers `guessCarSize` (a size word such as "compact" or "economy" wins over a body style such as "sedan") and `formatMileage`.
- **Extras.** Mileage (Unlimited, A limit each day, A limit for the rental; a limit adds a number and a mi/km `SegmentedControl`) and Gas (Return it full, Return it as you got it, Gas is prepaid). A value is saved only while its extra is on.
- **Shown.** Every door to a rental's details draws the same car anatomy: the photo top right with "Looks like this", and labelled Car (`formatCarLine`: the model with its size after it unless the words already say it, "Toyota Sienna or similar · Minivan"), Mileage (`formatMileage`: "Unlimited miles", "250 miles a day", "1,000 km in all") and Gas. That is `LogisticsDetailSheet` from the timeline and `RentalDetailLines` with `showExtras` in the Rentals drawer, Overview and the printed plan. The Rentals card keeps the small photo beside the car. These are outside the gate, like the rest of a rental's details.
- **History and sharing.** The five fields are in both copies of `TRACKED_FIELDS` (they show as "details" changes). `share/fields.ts` marks them `notUseful`, so nothing new reaches a connected app.
- **Rules.** The rentals match checks each field's shape when present (a known size, allowance, unit and gas policy; a limit that is a whole number from 1 to 100,000), on create and update. Who may write is unchanged.
- **Seed.** The Seattle trip's RAV4 is an SUV with 200 miles a day; the live trip's Outback is an SUV with unlimited miles and "Return it full". The scale seed's rentals keep the older shape.

## Travel between stops (Issue 85)

- **Data.** `TimelineEvent` gains `travelFromPrevious: StoredLeg | null` (`{ mode, fromEventId, typedMinutes }`, `mode` one of `WALK`, `DRIVE`, `BIKE`, `SCOOTER`, `TRANSIT`, `BOAT`, `FLIGHT`; `fromEventId` the stop before, or `stay:<id>` for the night's stay; `typedMinutes` null or 1 to 1,440) and `viaStayMinutes: number | null` (set while "Stop at the stay first" is on: the minutes spent there, 0 to 600). A stored leg counts only while `fromEventId` still names the stop before, so moving an event drops its choice without a write. `TripSpace` gains `routeSettings: RouteSettings | null` (`{ usualMode: DRIVE | TRANSIT, avoidTolls, avoidHighways }`); null reads as drive with nothing avoided. Older documents lack all three and read as null.
- **Legs.** `utils/legs.ts` `getDayLegs` lists a day's located, timed stops (not archived, pencilled-in, inside an outing, free time, outing or travel), and gives a leg between each pair in a row that shares an attendee, plus one from `getNightStay` (the stay slept at the night before) to the first; a leg is left out when a travel event of that day starts at or after the stop before starts (any time, for the stay's leg) and before this stop. The mode is the stored one, else a walk up to 1.2 km straight-line and the trip's usual mode beyond. `getLegMinutes` reads the typed time first, then a walk under 15 minutes from the distance (×1.3 at 4.8 km/h), then the route answers; a drive via the stay adds both halves and `viaStayMinutes`. `isTightLeg` compares it with the gap from the stop before's counted end to this stop's arrive-by.
- **Lookups.** `queries/legRouteQueries.ts` `useLegRoutes` sends every leg of the trip that needs Google (`getLegLookups`, keyed by mode, both points to 5 decimals and the depart time) to `getWaypointRoutes` in chunks of 12, sends them in timeline order so drives that meet stay next to each other, caches each answer by key for the session, asks again every 5 minutes while an answer was skipped or a leg left out, and reports with `reportFallback` whenever a leg is left with the distance only (a failed call, a skip such as a cap or no key), clearing it once every leg is answered. The sheet's notes about Google's answer wait for it: while loading none shows, and a leg still unanswered reads "No time from Google right now". The Timeline asks only for legs whose stop shows as its own row (not one inside a stack or an outing). The sheet asks for the other modes only within reach (walk 10 km, bike and scooter 40 km). Boat and flight never ask.
- **Writes.** `setEventLeg` writes only `travelFromPrevious` and `viaStayMinutes` (no `lastEditedAt`, no History; both are in `CONCURRENTLY_WRITTEN_EVENT_FIELDS`), and `setTripRouteSettings` only `routeSettings`, merging the change into the trip as the store holds it at tap time, shown at once and rolled back when the write fails, so quick taps don't undo each other. "Use the usual way" writes both event fields as null. Every new event writes both event fields as null; the event form passes the stored values through.
- **Rules.** Event creates and updates check `travelFromPrevious` (exact keys, a known mode, `fromEventId` 1 to 200 characters, `typedMinutes` null or a whole number 1 to 1,440) and `viaStayMinutes` (null or a whole number 0 to 600) beside the mark check. `routeSettings` joins the trip's content fields with a shape check, so Admins and Editors may set it. Who may write each document is unchanged.
- **Settings.** Trip settings' "Getting around" group shows to everyone who opens Trip settings (already behind the switch and Editor access).
- **Directions.** `src/utils/mapUrlUtils.ts` gains `getMapDirectionsUrl` and `openMapDirections` (Apple Maps `saddr`/`daddr`/`dirflg`, Google Maps `/maps/dir/?api=1`); a boat or flight opens the destination with `openMapNavigation`.
- **Sharing and seed.** `share/fields.ts` marks the three fields `notUseful`. The Seattle trip gains Kerry Park and the waterfront on day 1 (a stored 25 min drive), dinner a stored walk, and `routeSettings` that avoid tolls; the live trip's dinner a stored drive from the Hoh hike. `check:waypoint-live` covers the leg helpers.

## Scale and speed
`scripts/seeds/waypointScale.ts` seeds "Big Group Reunion (scale test)" (code `BIGGROUP`: 120 members, a live 14-day timeline, 60 stays, 30 rentals, 250 checklist items, 60 ideas, 250 expenses with custom splits and early payments, 150 of them expected). Open any new list on it at phone width and switch tabs with the dev build throttled to 4× CPU (Playwright + CDP `Emulation.setCPUThrottlingRate`, `Profiler.start` to find the hot spot).

What keeps it quick:
- `useUserInfo` is a shared store: one listener per person that lingers five minutes after its last watcher leaves (tab switches remount every avatar), a per-person revision, batched notifications, cleared on sign-out.
- `zonedDateTimeToEpoch` and the `getEventTime`/`getStayTime`/`getRentalTime` resolvers are cached; `Intl` formatters are built once.
- `computePairSettlements` splits each expense once for all its debtors; the Expenses tab memoizes its totals and settlements.
- The Timeline and the Expenses list mount a day only near the viewport (`LazyMount`, the first 2 or 3 days eager) and mark each day `defer-offscreen` with a calibrated `--defer-size`; the filter sheet renders only while open.
- A tab switch renders in a transition (the nav answers at once) and `TimelineSection`/`ExpensesSection` are `memo`, so the tab that is leaving does not re-render for the nav's urgent update.

Dev build at 4× CPU on the scale trip, tab switch to first paint / main-thread blocking: Timeline ~200 ms / ~400 ms (was ~2.4 s), Expenses ~100–160 ms / ~500 ms (was ~1.0 s), Overview ~90 ms / ~130 ms. Still to try if a screen must show everything at once: real windowing of the day groups.

Background: [content-visibility](https://web.dev/articles/content-visibility) (skips offscreen rendering work; pair it with `contain-intrinsic-size`), and React's [`useTransition`](https://react.dev/reference/react/useTransition) and [`memo`](https://react.dev/reference/react/memo) for keeping a tap responsive while a heavy screen renders.

## Trip tags

**What they are.** `TripSpace.tags`: up to three short words an Admin gives a trip to say what kind of trip it is. `utils/tripTags.ts` holds the limits (`TRIP_TAG_LIMIT` 3, `TRIP_TAG_MAX_LENGTH` 24), `addTripTag` (trims, clips, refuses an empty tag or a full list, takes a known spelling from the trip's tags and the person's other trips through `createOptionMatcher` with plurals folded and no typos, so "family" becomes "Family", writes a new one in sentence case, and stays unique ignoring case; the field and a tag still typed at Save use the same other-trip spellings), `getOtherTripTags` (the tags on the person's other trips, most used first) and `formatTripTags` ("For the guys · Birthday", or null).

**Where.** Inside `easier-planning`: the start flow's last step, Trip settings' Tags row (Admins only; `TripTagsSheet`, a `FormSheet` over `TripTagsField` that saves through `setTripTags`, Admin-checked and cleaned again before the write) and a line under the dates and city on the My Trips card. The gate changes screens only: tags written inside it are data everyone's Helm reads.

**Rules.** Create and the Admin trip branch both run `isTripTagsValid()`: `tags` absent or a list of at most 3 strings of 1 to 24 characters. Editors, Commenters and Viewers can't change them; an Editor's content update can't carry them.

**Shared with Helm.** `fields.ts` marks `tags` `shared`. The manifest's `trips` category reads "Name, dates, where and its tags", gains the read "Its tags" (`sinceVersion` 2, `addedOn` 2026-12-09) with `scopeVersion` 2, and `transformVersion` goes to 4. The adapter puts the tags in the trip record's `subtitle` ("For the guys · Birthday"), clipped to 24 characters each and at most 3, so the record contract doesn't change. A grant whose `trips` category hasn't seen scope 2 (`seenScopeVersion` below 2, null read as 1) gets `subtitle: null` until the person opens the connection, turns the category on or taps Got it. `check:adapters` covers both.

