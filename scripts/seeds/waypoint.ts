import type { DocumentReference } from 'firebase-admin/firestore';

import {
  EMPTY_SEED_RESULT,
  FIXTURE_USERS,
  type SeedContext,
  type SeedResult,
} from './types.ts';
import { zonedDateTimeToEpoch } from '../../src/utils/timezoneUtils.ts';
import { buildHistoryEntries, type HistoryStep } from './waypointHistory.ts';
import { seedWaypointScaleTrip } from './waypointScale.ts';

const TRIP_ID = 'seed-waypoint-trip';
const ARCHIVED_TRIP_ID = 'seed-waypoint-trip-archived';
const ACTIVE_TRIP_ID = 'seed-waypoint-trip-active';
const INVITE_CODE = 'PNW2026';
const ARCHIVED_INVITE_CODE = 'PNW2025';
const ACTIVE_INVITE_CODE = 'ONTHEGO';
const EVENING_TRIP_ID = 'seed-waypoint-trip-evening';
const EVENING_INVITE_CODE = 'WINDDOWN';
const EMPTY_TRIP_ID = 'seed-waypoint-trip-empty';
const EMPTY_INVITE_CODE = 'FRESHSTART';
const IDEAS_TRIP_ID = 'seed-waypoint-trip-ideas';

const DOWNTOWN_PHOENIX = { label: 'Downtown Phoenix', placeId: null, latitude: 33.4484, longitude: -112.074 };

const stayCriterion = (
  id: string,
  text: string,
  tier: 'MUST' | 'NICE',
  kind: 'YES_NO' | 'AT_MOST' | 'AT_LEAST' | 'TIME_TO',
  factKey: string | null,
  limit: number | null,
  place: typeof DOWNTOWN_PHOENIX | null,
  order: number,
  createdBy: string,
  at: number,
) => ({ id, text, tier, kind, factKey, limit, place, order, createdBy, createdAt: at, lastEditedAt: at });
const IDEAS_INVITE_CODE = 'DESERTIDEAS';
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const TRIP_TIMEZONE = 'America/Los_Angeles';

const pad = (value: number) => String(value).padStart(2, '0');
const toClock = (totalMinutes: number) =>
  `${pad(Math.floor(totalMinutes / 60) % 24)}:${pad(totalMinutes % 60)}`;

/** An instant's calendar date (as UTC midnight) and minutes since midnight, read on a wall clock in `timeZone`. */
function getWallClock(epoch: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(epoch));
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    dateUtc: Date.UTC(read('year'), read('month') - 1, read('day')),
    minutes: read('hour') * 60 + read('minute'),
  };
}

/** A journey's leg with every field present; times are trip-relative. */
function travelLeg(
  id: string,
  kind: 'FLIGHT' | 'DRIVE',
  from: { label: string; code: string | null },
  to: { label: string; code: string | null },
  when: { departDay?: number; depart?: string; arriveDay?: number; arrive?: string },
  flight: { airlineIata: string; flightNumber: string; flightKey: string } | null = null,
) {
  const end = (place: { label: string; code: string | null }) => ({ ...place, placeId: null, latitude: null, longitude: null });
  return {
    id,
    kind,
    from: end(from),
    to: end(to),
    departDayIndex: when.departDay ?? null,
    departTime: when.depart ?? null,
    departZone: null,
    arriveDayIndex: when.arriveDay ?? null,
    arriveTime: when.arrive ?? null,
    arriveZone: null,
    flight,
    operator: null,
    confirmationCode: null,
  };
}

/** A relative event's time fields; `null` zone follows the trip's. */
function relativeEventTime({
  day,
  endDay = day,
  start,
  partOfDay = null,
  end = null,
  timezone = null,
  endTimezone = null,
}: {
  day: number;
  endDay?: number;
  /** `null` is a day with no clock time. */
  start: string | null;
  /** Only with a `null` start. */
  partOfDay?: 'MORNING' | 'AFTERNOON' | 'EVENING' | null;
  end?: string | null;
  timezone?: string | null;
  /** The end's zone when it differs from the start's. */
  endTimezone?: string | null;
}) {
  return {
    dayIndex: day,
    endDayIndex: end === null ? day : endDay,
    startAt: null,
    endAt: null,
    startTime: start,
    partOfDay,
    endTime: end,
    timezone,
    endTimezone,
  };
}

/** An absolute-time trip's event fields from start/end instants. */
function absoluteEventTime(startAt: number, endAt: number, tripStart: number) {
  return {
    dayIndex: Math.floor((startAt - tripStart) / DAY_MS),
    endDayIndex: Math.floor((endAt - tripStart) / DAY_MS),
    startAt,
    endAt,
    startTime: null,
    partOfDay: null,
    endTime: null,
    timezone: null,
    endTimezone: null,
  };
}

/** A relative stay's day + time fields; the planned arrival/departure start out equal to the booking. */
function relativeStayTime(checkIn: [number, string], checkOut: [number, string]) {
  return {
    checkInAt: null,
    checkOutAt: null,
    plannedArrivalAt: null,
    plannedDepartureAt: null,
    checkInDayIndex: checkIn[0],
    checkInTime: checkIn[1],
    checkOutDayIndex: checkOut[0],
    checkOutTime: checkOut[1],
    plannedArrivalDayIndex: checkIn[0],
    plannedArrivalTime: checkIn[1],
    plannedDepartureDayIndex: checkOut[0],
    plannedDepartureTime: checkOut[1],
  };
}

export async function seedWaypoint(context: SeedContext): Promise<SeedResult> {
  const alex = FIXTURE_USERS.partnerOne;
  const jamie = FIXTURE_USERS.partnerTwo;
  const nova = FIXTURE_USERS.admin;
  const taylor = FIXTURE_USERS.nineLivesCaretaker;
  const joinedAt = context.now - 86_400_000;
  const tripTitle = 'Pacific Northwest Weekend';
  // Kept relative to `context.now` (unlike the archived trip, which is meant to stay in
  // the past) so this trip is always upcoming, regardless of when the seed runs. Ten days
  // out keeps it inside the 14-day weather window.
  const upcomingAnchor = new Date(context.now + 10 * DAY_MS);
  const upcomingTripStart = Date.UTC(
    upcomingAnchor.getUTCFullYear(),
    upcomingAnchor.getUTCMonth(),
    upcomingAnchor.getUTCDate(),
  );
  const upcomingTripEnd = upcomingTripStart + 3 * DAY_MS;
  const archivedTripTitle = 'Last Year’s Coast Trip';
  const tripRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('trips')
    .doc(TRIP_ID);
  const archivedTripRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('trips')
    .doc(ARCHIVED_TRIP_ID);
  const activeTripRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('trips')
    .doc(ACTIVE_TRIP_ID);
  const inviteCodeRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('inviteCodes')
    .doc(INVITE_CODE);
  const archivedInviteCodeRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('inviteCodes')
    .doc(ARCHIVED_INVITE_CODE);
  const activeInviteCodeRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('inviteCodes')
    .doc(ACTIVE_INVITE_CODE);
  const pendingRequestRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('pendingRequests')
    .doc(`${nova.uid}_${TRIP_ID}`);
  const expensesCollection = tripRef.collection('expenses');
  const eventsCollection = tripRef.collection('events');
  const staysCollection = tripRef.collection('stays');
  const checklistCollection = tripRef.collection('checklist');

  await tripRef.set({
    id: TRIP_ID,
    title: tripTitle,
    coverImageUrl:
      'https://images.rawpixel.com/image_800/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvZmwyNzkwOTU5NzA1Ni1pbWFnZS1rdXFtcjRxNi5qcGc.jpg',
    startDate: upcomingTripStart,
    endDate: upcomingTripEnd,
    timeModel: 'RELATIVE',
    timezone: TRIP_TIMEZONE,
    defaultCurrency: null,
    isArchived: false,
    members: {
      [alex.uid]: {
        uid: alex.uid,
        role: 'ADMIN',
        joinedAt,
      },
      [taylor.uid]: {
        uid: taylor.uid,
        role: 'EDITOR',
        joinedAt,
      },
      [jamie.uid]: {
        uid: jamie.uid,
        role: 'COMMENTER',
        joinedAt,
      },
    },
    inviteCode: INVITE_CODE,
    sharedAlbumUrl: null,
    sharedAlbumSetByUid: null,
    sharedAlbumSetAt: null,
    photosAddedBy: {},
    city: { name: 'Seattle', region: 'Washington', country: 'United States', latitude: 47.60621, longitude: -122.33207 },
    noExpenseKeys: [],
    checklistLabels: ['Gifts'],
    stayCriteria: [],
    watchedMeals: null,
    areDatesTentative: true,
    tags: ['For the guys', 'Birthday'],
    routeSettings: { usualMode: 'DRIVE', avoidTolls: true, avoidHighways: false },
    planningStartedAt: null,
    planningStartedBy: null,
    dateShiftStatus: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await archivedTripRef.set({
    id: ARCHIVED_TRIP_ID,
    title: archivedTripTitle,
    coverImageUrl: null,
    startDate: Date.UTC(2025, 8, 25),
    endDate: Date.UTC(2025, 8, 28),
    timeModel: 'RELATIVE',
    timezone: TRIP_TIMEZONE,
    defaultCurrency: null,
    isArchived: true,
    members: {
      [alex.uid]: {
        uid: alex.uid,
        role: 'ADMIN',
        joinedAt,
      },
    },
    inviteCode: ARCHIVED_INVITE_CODE,
    sharedAlbumUrl: null,
    sharedAlbumSetByUid: null,
    sharedAlbumSetAt: null,
    photosAddedBy: {},
    city: null,
    noExpenseKeys: [],
    checklistLabels: [],
    tags: ['Family'],
    routeSettings: null,
    stayCriteria: [],
    watchedMeals: null,
    areDatesTentative: false,
    planningStartedAt: null,
    planningStartedBy: null,
    dateShiftStatus: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  const activeTripTitle = 'Olympic Peninsula Loop';
  // Day 2 of 4 in the trip's own time zone, so "today" is always inside the trip wherever the seed runs.
  const nowOnTripClock = getWallClock(context.now, TRIP_TIMEZONE);
  const activeTripStart = nowOnTripClock.dateUtc - DAY_MS;
  const activeTripEnd = activeTripStart + 3 * DAY_MS;
  // Anchored to local calendar days, not trip-start offsets, so the two stays always check in
  // on different days and the later one lands on today whatever time the seed runs.
  const startOfToday = new Date(context.now).setHours(0, 0, 0, 0);
  // Where seed time falls on the trip's clock, so one event genuinely spans "now" and one stay checks in later today.
  const lunchStartMinutes = Math.max(0, nowOnTripClock.minutes - 30);
  const lunchEndMinutes = Math.min(1439, nowOnTripClock.minutes + 30);
  const kalalochCheckInMinutes = Math.min(nowOnTripClock.minutes + 180, 1410);
  const sunsetStartMinutes = Math.min(nowOnTripClock.minutes + 120, 1380);
  const sunsetArriveMinutes = Math.max(0, sunsetStartMinutes - 45);

  await activeTripRef.set({
    id: ACTIVE_TRIP_ID,
    title: activeTripTitle,
    coverImageUrl: null,
    startDate: activeTripStart,
    endDate: activeTripEnd,
    timeModel: 'RELATIVE',
    timezone: TRIP_TIMEZONE,
    defaultCurrency: null,
    isArchived: false,
    members: {
      [alex.uid]: {
        uid: alex.uid,
        role: 'ADMIN',
        joinedAt,
      },
      [taylor.uid]: {
        uid: taylor.uid,
        role: 'EDITOR',
        joinedAt,
      },
      [jamie.uid]: {
        uid: jamie.uid,
        role: 'COMMENTER',
        joinedAt,
      },
    },
    inviteCode: ACTIVE_INVITE_CODE,
    sharedAlbumUrl: 'https://photos.app.goo.gl/waypointSeedAlbum',
    sharedAlbumSetByUid: alex.uid,
    sharedAlbumSetAt: joinedAt,
    photosAddedBy: { [taylor.uid]: context.now - 3_600_000 },
    city: null,
    noExpenseKeys: [],
    checklistLabels: [],
    tags: ['Road trip', 'Friends'],
    stayCriteria: [],
    watchedMeals: null,
    areDatesTentative: false,
    routeSettings: null,
    planningStartedAt: null,
    planningStartedBy: null,
    dateShiftStatus: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await inviteCodeRef.set({
    tripId: TRIP_ID,
    title: tripTitle,
  });

  await archivedInviteCodeRef.set({
    tripId: ARCHIVED_TRIP_ID,
    title: archivedTripTitle,
  });

  await activeInviteCodeRef.set({
    tripId: ACTIVE_TRIP_ID,
    title: activeTripTitle,
  });

  await pendingRequestRef.set({
    uid: nova.uid,
    tripId: TRIP_ID,
    requestedAt: context.now - 3_600_000,
  });

  const expenseMemberIds = [alex.uid, taylor.uid, jamie.uid];
  const unpaidMemberStatus = Object.fromEntries(
    expenseMemberIds.map((uid) => [uid, { isPaid: false, paidAt: null, markedByUid: null, log: [] }]),
  );
  const seedExpenses: Array<{
    id: string;
    dayIndex: number | null;
    title: string;
    amount: number | null;
    amountMin: number | null;
    amountMax: number | null;
    paidAmount: number | null;
    payerUid: string | null;
    status: 'PAID' | 'EXPECTED';
    category: 'FOOD' | 'TRANSPORT' | 'LODGING' | 'ACTIVITIES' | 'SHOPPING' | 'OTHER';
    note?: string | null;
    groupLabel?: string | null;
    isPerPerson?: boolean;
    linkedTo?: { kind: 'EVENT' | 'STAY' | 'RENTAL'; id: string } | null;
    targetType?: 'EVERYONE_CURRENT' | 'EVERYONE_INCLUDING_FUTURE' | 'JUST_ME' | 'SPECIFIC_MEMBERS';
    targetMemberIds?: string[];
    splitAmounts?: Record<string, number> | null;
    repaidBy?: string[];
    earlyPayments?: Record<string, { toUid: string; amount: number; paidAt: number; isReturned: boolean; returnedAt: number | null }>;
  }> = [
    {
      id: 'seed-expense-breakfast',
      dayIndex: 2,
      title: 'Breakfast pastries',
      amount: 9,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: null,
      status: 'EXPECTED',
      category: 'FOOD',
      isPerPerson: true,
    },
    {
      id: 'seed-expense-dinner',
      dayIndex: 1,
      title: 'Dinner reservation',
      amount: null,
      amountMin: 80,
      amountMax: 120,
      paidAmount: null,
      payerUid: null,
      status: 'EXPECTED',
      category: 'FOOD',
      // Taylor already sent Alex their part, ahead of the reservation being paid.
      earlyPayments: {
        [taylor.uid]: { toUid: alex.uid, amount: 25, paidAt: context.now - 7_200_000, isReturned: false, returnedAt: null },
      },
      linkedTo: { kind: 'EVENT', id: 'seed-waypoint-dinner' },
    },
    {
      id: 'seed-expense-parking',
      dayIndex: 0,
      title: 'Airport parking',
      amount: 18,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      // Paid by each person separately — showcases the "no single payer" case.
      payerUid: null,
      status: 'PAID',
      category: 'TRANSPORT',
    },
    {
      id: 'seed-expense-hike-permits',
      dayIndex: 1,
      title: 'Discovery Park parking permit',
      amount: 12,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: alex.uid,
      status: 'PAID',
      category: 'ACTIVITIES',
      repaidBy: [jamie.uid],
      linkedTo: { kind: 'EVENT', id: 'seed-waypoint-hike' },
    },
    {
      id: 'seed-expense-ferry',
      dayIndex: 2,
      title: 'Bainbridge ferry tickets',
      amount: null,
      amountMin: 30,
      amountMax: 45,
      paidAmount: null,
      payerUid: null,
      status: 'EXPECTED',
      category: 'TRANSPORT',
    },
    {
      id: 'seed-expense-souvenirs',
      dayIndex: null,
      title: 'Souvenirs',
      amount: 25,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: alex.uid,
      status: 'PAID',
      category: 'SHOPPING',
    },
    {
      // Taylor pays here while Alex pays most other expenses in this trip — the two directions
      // are intentionally circular (each owes the other), exercising the Dues summary's
      // full-breakdown-with-net-highlighted rendering for that case.
      id: 'seed-expense-rental-car',
      dayIndex: 0,
      title: 'Rental car',
      amount: null,
      amountMin: 150,
      amountMax: 200,
      paidAmount: 175,
      payerUid: taylor.uid,
      status: 'PAID',
      category: 'TRANSPORT',
      linkedTo: { kind: 'RENTAL', id: 'seed-waypoint-rental-sea' },
    },
    {
      id: 'seed-expense-museum-tickets',
      dayIndex: 1,
      title: 'Museum tickets',
      amount: 40,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: alex.uid,
      status: 'PAID',
      category: 'ACTIVITIES',
      note: 'Tickets are non-refundable.',
      groupLabel: 'Pike Place museum visit',
      targetType: 'SPECIFIC_MEMBERS',
      targetMemberIds: expenseMemberIds,
      splitAmounts: { [alex.uid]: 10, [taylor.uid]: 20, [jamie.uid]: 10 },
    },
    {
      id: 'seed-expense-museum-giftshop',
      dayIndex: 1,
      title: 'Museum gift shop',
      amount: 10,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: alex.uid,
      status: 'PAID',
      category: 'SHOPPING',
      groupLabel: 'Pike Place museum visit',
    },
    {
      id: 'seed-expense-groceries',
      dayIndex: 0,
      title: 'Groceries for the cabin',
      amount: 54,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: jamie.uid,
      status: 'PAID',
      category: 'FOOD',
    },
    {
      id: 'seed-expense-trailhead-lunch',
      dayIndex: 1,
      title: 'Trailhead lunch',
      amount: 36,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: taylor.uid,
      status: 'PAID',
      category: 'FOOD',
      repaidBy: [alex.uid],
    },
    {
      id: 'seed-expense-coffee',
      dayIndex: 2,
      title: 'Coffee run',
      amount: 15,
      amountMin: null,
      amountMax: null,
      paidAmount: null,
      payerUid: jamie.uid,
      status: 'PAID',
      category: 'FOOD',
      targetType: 'SPECIFIC_MEMBERS',
      targetMemberIds: [alex.uid, jamie.uid],
    },
  ];

  for (const seedExpense of seedExpenses) {
    await expensesCollection.doc(seedExpense.id).set({
      id: seedExpense.id,
      tripId: TRIP_ID,
      dayIndex: seedExpense.dayIndex,
      title: seedExpense.title,
      amount: seedExpense.amount,
      amountMin: seedExpense.amountMin,
      amountMax: seedExpense.amountMax,
      paidAmount: seedExpense.paidAmount,
      currency: 'USD',
      payerUid: seedExpense.payerUid,
      status: seedExpense.status,
      category: seedExpense.category,
      customCategoryLabel: null,
      targetType: seedExpense.targetType ?? 'EVERYONE_CURRENT',
      targetMemberIds: seedExpense.targetMemberIds ?? expenseMemberIds,
      splitAmounts: seedExpense.splitAmounts ?? null,
      paidMemberStatus: {
        ...unpaidMemberStatus,
        ...Object.fromEntries(
          (seedExpense.repaidBy ?? []).map((uid) => [
            uid,
            {
              isPaid: true,
              paidAt: context.now - 3_600_000,
              markedByUid: uid,
              log: [{ isPaid: true, byUid: uid, at: context.now - 3_600_000, isReset: false }],
            },
          ]),
        ),
      },
      earlyPayments: seedExpense.earlyPayments ?? {},
      note: seedExpense.note ?? null,
      groupLabel: seedExpense.groupLabel ?? null,
      isPerPerson: seedExpense.isPerPerson ?? false,
      linkedTo: seedExpense.linkedTo ?? null,
      reopenedAt: null,
      createdBy: alex.uid,
      createdAt: context.now,
      lastEditedAt: context.now,
    });
  }

  await eventsCollection.doc('seed-waypoint-flight').set({
    id: 'seed-waypoint-flight',
    tripId: TRIP_ID,
    eventType: 'TRAVEL',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({
      day: 0,
      start: '09:00',
      end: '11:05',
      timezone: 'America/New_York',
      endTimezone: 'America/Chicago',
    }),
    title: 'Flight DL 482',
    locationName: 'John F. Kennedy International Airport',
    address: null,
    latitude: 40.6413,
    longitude: -73.7781,
    eventDetails: {
      transitType: 'FLIGHT',
      transitDetails: {
        airline: 'Delta Air Lines',
        airlineIataCode: 'DL',
        airlineIcaoCode: 'DAL',
        flightNumber: 'DL 482',
        confirmationCode: 'XK7P2Q',
        departureAirportCode: 'JFK',
        arrivalAirportCode: 'ORD',
        notes: null,
        estimatedTravelTimeMs: 7_500_000,
      },
    },
    notes: 'Check in online the night before — carry-ons only.',
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    links: [],
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: 'Flights to Seattle',
    stackLabel: 'Everyone arriving',
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await eventsCollection.doc('seed-waypoint-flight-2').set({
    id: 'seed-waypoint-flight-2',
    tripId: TRIP_ID,
    eventType: 'TRAVEL',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({
      day: 0,
      start: '12:30',
      end: '14:30',
      timezone: 'America/Chicago',
      endTimezone: 'America/Los_Angeles',
    }),
    title: 'Flight DL 1190',
    locationName: 'Seattle-Tacoma International Airport',
    address: null,
    latitude: 47.4502,
    longitude: -122.3088,
    eventDetails: {
      transitType: 'FLIGHT',
      transitDetails: {
        airline: 'Delta Air Lines',
        airlineIataCode: 'DL',
        airlineIcaoCode: 'DAL',
        flightNumber: 'DL 1190',
        confirmationCode: 'XK7P2Q',
        departureAirportCode: 'ORD',
        arrivalAirportCode: 'SEA',
        notes: null,
        estimatedTravelTimeMs: 15_600_000,
      },
    },
    notes: 'Check in online the night before — carry-ons only.',
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    links: [],
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: 'Flights to Seattle',
    stackLabel: 'Everyone arriving',
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await eventsCollection.doc('seed-waypoint-dinner').set({
    id: 'seed-waypoint-dinner',
    tripId: TRIP_ID,
    eventType: 'DINING',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 0, start: '19:00', end: null }),
    title: 'Dinner at Pike Place',
    locationName: 'Pike Place Market',
    address: 'Seattle, WA',
    latitude: 47.6097,
    longitude: -122.3425,
    eventDetails: { mealType: 'DINNER', cuisines: ['Seafood', 'Market fare'] },
    notes: 'Reservation is under Alex. Ask for a window table if one opens up.',
    travelFromPrevious: { mode: 'WALK', fromEventId: 'seed-waypoint-waterfront', typedMinutes: null, travelInfoId: null },
    viaStayMinutes: null,
    attire: 'Smart casual',
    attendeeTargetType: 'EVERYONE_CURRENT',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: '18:30',
    arriveByNote: null,
    changeHistory: [],
    place: null,
    links: [
      {
        id: 'link-pike-website',
        url: 'https://www.pikeplacemarket.org/',
        label: 'Website',
        kind: 'WEBSITE',
        preview: {
          title: 'Pike Place Market',
          description: 'The heart and soul of Seattle since 1907.',
          imageUrl: 'https://picsum.photos/seed/waypoint-dinner/800/450',
          siteName: 'pikeplacemarket.org',
          fetchedAt: context.now,
        },
        isFromGoogleMaps: false,
      },
      {
        id: 'link-pike-reservation',
        url: 'https://www.opentable.com/r/pike-place-chowder-seattle',
        label: 'Reservation',
        kind: 'RESERVATION',
        preview: null,
        isFromGoogleMaps: false,
      },
      {
        id: 'link-pike-menu',
        url: 'https://www.pikeplacemarket.org/menu',
        label: 'Menu',
        kind: 'MENU',
        preview: null,
        isFromGoogleMaps: false,
      },
    ],
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: { [jamie.uid]: joinedAt + 150_000 },
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await eventsCollection.doc('seed-waypoint-dinner-placeholder').set({
    id: 'seed-waypoint-dinner-placeholder',
    tripId: TRIP_ID,
    eventType: 'DINING',
    outingId: null,
    outingOrder: null,
    customTypeLabel: null,
    ...relativeEventTime({ day: 1, start: null, end: null }),
    title: 'Dinner',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: { mealType: 'DINNER', cuisines: [] },
    notes: null,
    attendeeTargetType: 'EVERYONE_CURRENT',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    links: [],
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: null,
    stackLabel: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    lastJoin: null,
    isPlaceholder: true,
    placeholderArea: { label: 'downtown', latitude: null, longitude: null },
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  const eventOptionsCollection = tripRef.collection('eventOptions');
  const dinnerOptionBase = {
    tripId: TRIP_ID,
    eventId: 'seed-waypoint-dinner',
    address: null,
    latitude: null,
    longitude: null,
    place: null,
    startAt: null,
    endAt: null,
    note: null,
    ideaId: null,
    createdBy: taylor.uid,
    createdAt: joinedAt + 60_000,
    lastEditedAt: joinedAt + 60_000,
  };
  // One option is another place at the same time, the other is the same market at another time; one member votes to keep.
  await eventOptionsCollection.doc('seed-waypoint-dinner-option-place').set({
    ...dinnerOptionBase,
    id: 'seed-waypoint-dinner-option-place',
    title: 'Dinner at Matt\'s in the Market',
    locationName: 'Matt\'s in the Market',
    dayIndex: null,
    startTime: null,
    endTime: null,
    votes: { [alex.uid]: joinedAt + 120_000, [taylor.uid]: joinedAt + 120_000 },
  });
  await eventOptionsCollection.doc('seed-waypoint-dinner-option-time').set({
    ...dinnerOptionBase,
    id: 'seed-waypoint-dinner-option-time',
    title: 'Dinner at Pike Place',
    locationName: 'Pike Place Market',
    createdAt: joinedAt + 90_000,
    dayIndex: 0,
    startTime: '17:30',
    endTime: null,
    votes: {},
  });

  // Stops before dinner, after the drive in from the airport (a typed drive between them and a short walk after), and a ferry morning on day 3.
  const seattleLegEvents = [
    { id: 'seed-waypoint-kerry-park', start: '16:30', end: '17:15', title: 'Views from Kerry Park', locationName: 'Kerry Park', latitude: 47.6295, longitude: -122.3599, leg: null },
    {
      id: 'seed-waypoint-waterfront',
      start: '17:40',
      end: '18:10',
      title: 'Seattle Waterfront stroll',
      locationName: 'Seattle Waterfront',
      latitude: 47.6062,
      longitude: -122.3407,
      leg: { mode: 'DRIVE', fromEventId: 'seed-waypoint-kerry-park', typedMinutes: 25, travelInfoId: null },
    },
    // The morning of day 3 crosses to Bainbridge Island on a booked ferry, which is the leg between these two.
    { id: 'seed-waypoint-colman-dock', day: 2, start: '08:30', end: '09:20', title: 'Coffee by Colman Dock', locationName: 'Colman Dock', latitude: 47.6026, longitude: -122.3393, leg: null },
    {
      id: 'seed-waypoint-bainbridge',
      day: 2,
      start: '11:15',
      end: '13:15',
      title: 'Bainbridge waterfront trail',
      locationName: 'Bainbridge Island waterfront',
      latitude: 47.6229,
      longitude: -122.5126,
      leg: { mode: 'BOAT', fromEventId: 'seed-waypoint-colman-dock', typedMinutes: null, travelInfoId: 'seed-waypoint-travel-ferry' },
    },
  ];
  for (const stop of seattleLegEvents) {
    await eventsCollection.doc(stop.id).set({
      id: stop.id,
      tripId: TRIP_ID,
      eventType: 'ACTIVITY',
      outingId: null,
      outingOrder: null,
      ...relativeEventTime({ day: ('day' in stop ? stop.day : undefined) ?? 0, start: stop.start, end: stop.end }),
      title: stop.title,
      locationName: stop.locationName,
      address: 'Seattle, WA',
      latitude: stop.latitude,
      longitude: stop.longitude,
      eventDetails: { settings: ['OUTDOOR'] },
      notes: null,
      attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
      assignedMemberIds: [],
      venueOpenTime: null,
      venueCloseTime: null,
      arriveByTime: null,
      arriveByNote: null,
      changeHistory: [],
      place: null,
      links: [],
      linkUrl: null,
      linkPreview: null,
      linkKind: null,
      groupLabel: null,
      stackLabel: null,
      travelFromPrevious: stop.leg,
      viaStayMinutes: null,
      attire: null,
      reminderMinutesBefore: 20,
      reminderEnabled: true,
      reminderId: null,
      isArchived: false,
      archivedBy: null,
      archivedAt: null,
      seenBy: {},
      keepVotes: {},
      createdBy: alex.uid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  }

  // A day split between two places, and a day entirely somewhere else, to show the weather following the plans.
  const portlandEvents = [
    { id: 'seed-waypoint-powells', day: 1, start: '15:00', title: "Powell's Books", locationName: "Powell's City of Books", address: 'Portland, OR', latitude: 45.5230, longitude: -122.6814 },
    { id: 'seed-waypoint-rose-garden', day: 3, start: '10:00', title: 'International Rose Test Garden', locationName: 'International Rose Test Garden', address: 'Portland, OR', latitude: 45.5188, longitude: -122.7094 },
  ];
  for (const portland of portlandEvents) {
    await eventsCollection.doc(portland.id).set({
      id: portland.id,
      tripId: TRIP_ID,
      eventType: 'ACTIVITY',
      outingId: null,
      outingOrder: null,
      ...relativeEventTime({ day: portland.day, start: portland.start, end: null }),
      title: portland.title,
      locationName: portland.locationName,
      address: portland.address,
      latitude: portland.latitude,
      longitude: portland.longitude,
      eventDetails: { settings: ['OUTDOOR'] },
      notes: null,
      attendeeTargetType: 'EVERYONE_CURRENT',
      assignedMemberIds: [alex.uid, taylor.uid],
      venueOpenTime: null,
      venueCloseTime: null,
      arriveByTime: null,
      arriveByNote: null,
      changeHistory: [],
      place: null,
      links: [],
      linkUrl: null,
      linkPreview: null,
      linkKind: null,
      groupLabel: null,
      stackLabel: null,
      reminderMinutesBefore: 20,
      reminderEnabled: true,
      reminderId: null,
      isArchived: false,
      archivedBy: null,
      archivedAt: null,
      seenBy: {},
      keepVotes: {},
      createdBy: alex.uid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  }

  await eventsCollection.doc('seed-waypoint-hike').set({
    id: 'seed-waypoint-hike',
    tripId: TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: '10:00', end: '13:00' }),
    title: 'Discovery Park hike',
    locationName: 'Discovery Park',
    address: '3801 Discovery Park Blvd, Seattle, WA',
    latitude: 47.6613,
    longitude: -122.4183,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: 'Bring layers and the trail map; the lot fills up by 9am.',
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid],
    // Showcases venue hours filled from Google Maps when the place was picked.
    venueOpenTime: '06:00',
    venueCloseTime: '22:00',
    hoursSource: 'GOOGLE_MAPS',
    hoursWeekday: null,
    arriveByTime: '09:00',
    arriveByNote: 'The lot fills up by 9, so we want a spot before the crowd.',
    changeHistory: [],
    place: {
      placeId: 'ChIJVVVVVVVVVVVVVVVVVVVVVVU',
      mapsUrl: 'https://www.google.com/maps/place/?q=place_id:ChIJVVVVVVVVVVVVVVVVVVVVVVU',
      primaryType: 'park',
      photoUrl: 'https://picsum.photos/seed/waypoint-hike/800/450',
      photoRefreshedAt: context.now,
    },
    // Saved before links became a list, so the single-link fallback stays seeded.
    linkUrl: 'https://www.seattle.gov/parks/allparks/discovery-park',
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await eventsCollection.doc('seed-waypoint-free-time').set({
    id: 'seed-waypoint-free-time',
    tripId: TRIP_ID,
    eventType: 'FREE_TIME',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '14:00', end: null }),
    title: 'Free time downtown',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: {},
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await tripRef.collection('rentals').doc('seed-waypoint-rental-sea').set({
    id: 'seed-waypoint-rental-sea',
    tripId: TRIP_ID,
    rentalType: 'CAR',
    name: 'Hertz',
    vehicle: 'Toyota RAV4 or similar',
    carSize: 'SUV',
    mileageAllowance: 'PER_DAY',
    mileageLimit: 200,
    mileageUnit: 'MI',
    fuelPolicy: null,
    pickupAddress: 'Seattle-Tacoma International Airport Rental Car Facility, SeaTac, WA',
    pickupLatitude: 47.4436,
    pickupLongitude: -122.3009,
    pickupPlace: null,
    returnAddress: 'Portland International Airport Rental Car Center, Portland, OR',
    returnLatitude: 45.5887,
    returnLongitude: -122.5975,
    returnPlace: null,
    pickupDayIndex: 0,
    pickupTime: '10:30',
    returnDayIndex: 3,
    returnTime: '16:00',
    timezone: null,
    confirmationCode: 'H-7731942',
    notes: 'One-way rental, so the drop-off fee is already included. Fuel tank full on return.',
    linkUrl: null,
    linkPreview: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  const seattle = { label: 'Seattle', code: null };
  const travelJourney = (
    ref: DocumentReference,
    id: string,
    tripId: string,
    direction: 'THERE' | 'HOME',
    way: string,
    travellerIds: string[],
    legs: ReturnType<typeof travelLeg>[],
    createdBy: string,
  ) =>
    ref.collection('travelInfo').doc(id).set({
      id,
      tripId,
      direction,
      way,
      travellerIds,
      legs,
      betweenStops: null,
      createdBy,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  const portland = { label: 'Portland', code: null };
  await travelJourney(tripRef, 'seed-waypoint-travel-there-car', TRIP_ID, 'THERE', 'DRIVING', [alex.uid, taylor.uid], [
    travelLeg('seed-waypoint-leg-there-car', 'DRIVE', portland, seattle, { arriveDay: 0, arrive: '14:30' }),
  ], alex.uid);
  await travelJourney(tripRef, 'seed-waypoint-travel-there-jamie', TRIP_ID, 'THERE', 'FLYING', [jamie.uid], [
    travelLeg('seed-waypoint-leg-there-jamie', 'FLIGHT', { label: 'Denver', code: 'DEN' }, { label: 'Seattle-Tacoma', code: 'SEA' }, { arriveDay: 0, arrive: '15:40' }, {
      airlineIata: 'AS',
      flightNumber: '612',
      flightKey: 'AS612',
    }),
  ], jamie.uid);
  await travelJourney(tripRef, 'seed-waypoint-travel-home-car', TRIP_ID, 'HOME', 'DRIVING', [alex.uid, taylor.uid], [
    travelLeg('seed-waypoint-leg-home-car', 'DRIVE', seattle, portland, { departDay: 3, depart: '11:00' }),
  ], alex.uid);
  await tripRef.collection('travelInfo').doc('seed-waypoint-travel-ferry').set({
    id: 'seed-waypoint-travel-ferry',
    tripId: TRIP_ID,
    direction: 'BETWEEN',
    way: 'BOAT',
    travellerIds: [alex.uid, taylor.uid, jamie.uid],
    legs: [
      {
        ...travelLeg('seed-waypoint-leg-ferry', 'DRIVE', { label: 'Colman Dock', code: null }, { label: 'Bainbridge Island', code: null }, {
          departDay: 2,
          depart: '10:05',
          arriveDay: 2,
          arrive: '10:40',
        }),
        kind: 'BOAT',
        operator: 'Washington State Ferries',
      },
    ],
    betweenStops: { fromEventId: 'seed-waypoint-colman-dock', toEventId: 'seed-waypoint-bainbridge' },
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });
  await travelJourney(tripRef, 'seed-waypoint-travel-home-jamie', TRIP_ID, 'HOME', 'NOT_SURE', [jamie.uid], [], jamie.uid);

  await staysCollection.doc('seed-waypoint-seattle').set({
    id: 'seed-waypoint-seattle',
    tripId: TRIP_ID,
    name: 'Pike Place Suites',
    stayType: 'RENTAL',
    address: 'Seattle, WA',
    latitude: 47.6097,
    longitude: -122.3425,
    ...relativeStayTime([0, '15:00'], [2, '11:00']),
    checkInTimezone: null,
    confirmationCode: null,
    notes: 'Door code is 4821. Parking is in the garage off Western Ave.',
    place: null,
    linkUrl: 'https://www.airbnb.com/rooms/00000000',
    linkPreview: {
      title: 'Pike Place Suites',
      description: 'Stylish suites steps from Pike Place Market.',
      imageUrl: 'https://picsum.photos/seed/waypoint-seattle-stay/800/450',
      siteName: 'airbnb.com',
      fetchedAt: context.now,
    },
    changeHistory: [],
    seenBy: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await staysCollection.doc('seed-waypoint-portland').set({
    id: 'seed-waypoint-portland',
    tripId: TRIP_ID,
    name: 'Pearl District Hotel',
    stayType: 'HOTEL',
    address: 'Portland, OR',
    latitude: 45.5231,
    longitude: -122.6765,
    ...relativeStayTime([2, '15:00'], [3, '11:00']),
    checkInTimezone: null,
    confirmationCode: null,
    notes: null,
    place: null,
    linkUrl: null,
    linkPreview: null,
    changeHistory: [],
    seenBy: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await eventsCollection.doc('seed-waypoint-family-call').set({
    id: 'seed-waypoint-family-call',
    tripId: TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: '18:00', end: '18:30', timezone: 'America/Chicago' }),
    title: 'Catch-up call with the family',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: { settings: ['INDOOR'] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await staysCollection.doc('seed-waypoint-denver').set({
    id: 'seed-waypoint-denver',
    tripId: TRIP_ID,
    name: 'Denver Airport Hotel',
    stayType: 'HOTEL',
    address: 'Denver, CO',
    latitude: 39.8561,
    longitude: -104.6737,
    ...relativeStayTime([3, '19:30'], [3, '23:00']),
    checkInTimezone: 'America/Denver',
    confirmationCode: null,
    notes: 'Short overnight on the way home — shuttle runs every 20 minutes.',
    place: null,
    linkUrl: null,
    linkPreview: null,
    changeHistory: [],
    seenBy: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // History as the trigger would have written it, worked back from each item's current fields so the newest entry's "after" matches the document.
  const historyAt = (daysAgo: number) => context.now - Math.round(daysAgo * DAY_MS);
  const shiftBack = (value: unknown) => {
    const [hours, minutes] = String(value).split(':').map(Number);
    return toClock(hours * 60 + minutes - 30);
  };
  const shiftBatch = { id: 'seed-waypoint-shift-1', kind: 'SHIFT' as const };
  const historyStory: ['EVENT' | 'STAY' | 'RENTAL' | 'TRAVEL', string, typeof eventsCollection, HistoryStep[]][] = [
      ['EVENT', 'seed-waypoint-flight', eventsCollection, [{ change: 'ADDED', at: historyAt(3.5), by: alex.uid }]],
      [
        'EVENT',
        'seed-waypoint-flight-2',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(3.4), by: alex.uid },
          { change: 'CHANGED', at: historyAt(2), by: taylor.uid, back: { startTime: '12:00', endTime: '14:00' } },
        ],
      ],
      [
        'EVENT',
        'seed-waypoint-dinner',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(3.3), by: alex.uid },
          {
            change: 'CHANGED',
            at: historyAt(1.2),
            by: alex.uid,
            back: { title: 'Dinner', locationName: null },
            entryId: 'seed-waypoint-history-dinner-named',
          },
          {
            change: 'CHANGED',
            at: historyAt(1.15),
            by: taylor.uid,
            back: { title: 'Dinner at Pike Place', locationName: 'Pike Place Market' },
            batch: { id: 'seed-waypoint-undo-dinner', kind: 'UNDO' },
            relatedId: 'seed-waypoint-history-dinner-named',
          },
          {
            change: 'CHANGED',
            at: historyAt(1.1),
            by: alex.uid,
            back: { title: 'Dinner', locationName: null },
            batch: { id: 'seed-waypoint-redo-dinner', kind: 'REDO' },
            relatedId: 'seed-waypoint-undo-dinner',
          },
        ],
      ],
      ['EVENT', 'seed-waypoint-dinner-placeholder', eventsCollection, [{ change: 'ADDED', at: historyAt(3), by: taylor.uid }]],
      [
        'EVENT',
        'seed-waypoint-hike',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(3.2), by: alex.uid },
          {
            change: 'CHANGED',
            at: historyAt(0.6),
            by: alex.uid,
            back: (after) => ({ startTime: shiftBack(after.startTime), endTime: shiftBack(after.endTime) }),
            batch: shiftBatch,
          },
        ],
      ],
      [
        'EVENT',
        'seed-waypoint-powells',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(2.9), by: taylor.uid },
          { change: 'CHANGED', at: historyAt(0.6), by: alex.uid, back: (after) => ({ startTime: shiftBack(after.startTime) }), batch: shiftBatch },
        ],
      ],
      [
        'EVENT',
        'seed-waypoint-family-call',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(2.5), by: taylor.uid },
          {
            change: 'CHANGED',
            at: historyAt(0.6),
            by: alex.uid,
            back: (after) => ({ startTime: shiftBack(after.startTime), endTime: shiftBack(after.endTime) }),
            batch: shiftBatch,
          },
        ],
      ],
      [
        'EVENT',
        'seed-waypoint-free-time',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(2.2), by: alex.uid },
          {
            change: 'ARCHIVED',
            at: historyAt(1),
            by: alex.uid,
            back: { isArchived: false },
            entryId: 'seed-waypoint-history-free-time-archived',
          },
          {
            change: 'UNARCHIVED',
            at: historyAt(0.9),
            by: taylor.uid,
            back: { isArchived: true },
            batch: { id: 'seed-waypoint-undo-free-time', kind: 'UNDO' },
            relatedId: 'seed-waypoint-history-free-time-archived',
          },
        ],
      ],
      [
        'EVENT',
        'seed-waypoint-rose-garden',
        eventsCollection,
        [
          { change: 'ADDED', at: historyAt(2.7), by: taylor.uid },
          { change: 'CHANGED', at: historyAt(0.3), by: taylor.uid, back: { dayIndex: 2, endDayIndex: 2 } },
        ],
      ],
      [
        'STAY',
        'seed-waypoint-seattle',
        staysCollection,
        [
          { change: 'ADDED', at: historyAt(3.4), by: alex.uid },
          { change: 'CHANGED', at: historyAt(1.5), by: taylor.uid, back: { checkInTime: '16:00' } },
        ],
      ],
      ['STAY', 'seed-waypoint-portland', staysCollection, [{ change: 'ADDED', at: historyAt(2.8), by: alex.uid }]],
      [
        'RENTAL',
        'seed-waypoint-rental-sea',
        tripRef.collection('rentals'),
        [
          { change: 'ADDED', at: historyAt(2.6), by: alex.uid },
          { change: 'CHANGED', at: historyAt(1.8), by: alex.uid, back: { vehicle: 'Compact car' } },
        ],
      ],
      [
        'TRAVEL',
        'seed-waypoint-travel-there-jamie',
        tripRef.collection('travelInfo'),
        [
          { change: 'ADDED', at: historyAt(2.2), by: jamie.uid },
          { change: 'CHANGED', at: historyAt(1.1), by: jamie.uid, back: { way: 'NOT_SURE', legs: [] } },
        ],
      ],
  ];
  const historyItems = await Promise.all(
    historyStory.map(async ([itemKind, itemId, collection, steps]) => ({
      itemKind,
      itemId,
      current: (await collection.doc(itemId).get()).data() ?? null,
      steps,
    })),
  );
  const deletedMuseum = {
    title: 'Museum of Pop Culture',
    eventType: 'ACTIVITY',
    dayIndex: 2,
    endDayIndex: 2,
    startTime: '11:00',
    locationName: 'Museum of Pop Culture',
    address: 'Seattle, WA',
    isPlaceholder: false,
    attendeeTargetType: 'EVERYONE_CURRENT',
    assignedMemberIds: [alex.uid, taylor.uid],
    isArchived: false,
  };
  const historyEntries = buildHistoryEntries(
    TRIP_ID,
    [
      ...historyItems,
      {
        itemKind: 'EVENT',
        itemId: 'seed-waypoint-museum',
        current: null,
        steps: [
          { change: 'ADDED', at: historyAt(3), by: taylor.uid },
          { change: 'DELETED', at: historyAt(1.4), by: taylor.uid, gone: deletedMuseum },
        ],
      },
    ],
    (index) => `seed-waypoint-history-${index + 1}`,
  );
  await Promise.all(historyEntries.map((entry) => tripRef.collection('history').doc(entry.id).set(entry)));
  await tripRef.collection('versions').doc('seed-waypoint-version-1').set({
    id: 'seed-waypoint-version-1',
    tripId: TRIP_ID,
    kind: 'NAMED',
    name: 'Before moving Day 2',
    at: historyAt(0.7),
    createdBy: alex.uid,
    createdAt: historyAt(0.7),
  });
  const historyDocuments = historyEntries.length + 1;

  await checklistCollection.doc('confirm-passports').set({
    id: 'confirm-passports',
    tripId: TRIP_ID,
    title: 'Confirm passport expiration dates',
    category: 'DOCUMENTS',
    customCategoryLabel: null,
    note: 'Needs at least 6 months of validity left.',
    completeByDayIndex: 0,
    dueRule: 'DAY',
    eventRemovedAt: null,
    assignedToUids: [alex.uid],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await checklistCollection.doc('thank-you-gift').set({
    id: 'thank-you-gift',
    tripId: TRIP_ID,
    title: 'Pick up a thank-you gift for the host',
    category: 'OTHER',
    customCategoryLabel: 'Gifts',
    note: null,
    completeByDayIndex: 0,
    dueRule: 'DAY',
    eventRemovedAt: null,
    assignedToUids: [taylor.uid],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await checklistCollection.doc('book-dinner').set({
    id: 'book-dinner',
    tripId: TRIP_ID,
    title: 'Book the first-night dinner',
    category: 'BOOKINGS',
    customCategoryLabel: null,
    note: null,
    completeByDayIndex: 0,
    dueRule: 'DAY',
    eventRemovedAt: null,
    assignedToUids: [alex.uid, taylor.uid],
    isCompleted: true,
    markedCompletedByUid: alex.uid,
    markedCompletedAt: context.now - 1_800_000,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now - 1_800_000,
  });

  await checklistCollection.doc('book-rental-early').set({
    id: 'book-rental-early',
    tripId: TRIP_ID,
    title: 'Book the rental car before prices climb',
    category: 'BOOKINGS',
    customCategoryLabel: null,
    note: 'Due two months ahead; it stays two months before the trip if the dates move.',
    completeByDayIndex: -60,
    dueRule: 'DAY',
    eventRemovedAt: null,
    assignedToUids: [alex.uid],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // Two to-dos for Taylor, who has no travel on the timeline, due within a week of today (the trip is ten days out): alex's Waiting on shows "Taylor has things left".
  await Promise.all(
    [
      { id: 'seed-waypoint-taylor-license', title: 'Send me a photo of your ID for the rental', dueDay: -7 },
      { id: 'seed-waypoint-taylor-playlist', title: 'Add songs to the road trip playlist', dueDay: -5 },
    ].map(({ id, title, dueDay }) =>
      checklistCollection.doc(id).set({
        id,
        tripId: TRIP_ID,
        title,
        category: 'BOOKINGS',
        customCategoryLabel: null,
        note: null,
        completeByDayIndex: dueDay,
        dueRule: 'DAY',
        eventRemovedAt: null,
        assignedToUids: [taylor.uid],
        isCompleted: false,
        markedCompletedByUid: null,
        markedCompletedAt: null,
        createdBy: alex.uid,
        createdAt: joinedAt,
        lastEditedAt: context.now,
      }),
    ),
  );

  // A to-do linked to an activity, so the hike's card shows "1 to do"; the other items above stay legacy-shaped (no `linkedTo`).
  await checklistCollection.doc('book-hike-parking').set({
    id: 'book-hike-parking',
    tripId: TRIP_ID,
    title: 'Reserve the trailhead parking pass',
    category: 'BOOKINGS',
    customCategoryLabel: null,
    note: null,
    completeByDayIndex: 0,
    dueRule: 'DAY',
    eventRemovedAt: null,
    assignedToUids: [alex.uid],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    linkedTo: { kind: 'EVENT', id: 'seed-waypoint-hike' },
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // Due before an activity: it reads "Before Discovery Park hike" with the hike's arrive-by, and follows the hike if it moves.
  await checklistCollection.doc('sign-hike-waiver').set({
    id: 'sign-hike-waiver',
    tripId: TRIP_ID,
    title: 'Sign the hike waiver',
    category: 'DOCUMENTS',
    customCategoryLabel: null,
    note: null,
    completeByDayIndex: 1,
    dueRule: 'BEFORE_EVENT',
    eventRemovedAt: null,
    assignedToUids: [],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    linkedTo: { kind: 'EVENT', id: 'seed-waypoint-hike' },
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // A pre-approved invitation: Jamie joins the empty trip as an Editor without asking.
  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('emailInvites')
    .doc(`${EMPTY_TRIP_ID}_${jamie.email}`)
    .set({
      tripId: EMPTY_TRIP_ID,
      email: jamie.email,
      role: 'EDITOR',
      invitedBy: alex.uid,
      invitedAt: context.now,
      declinedAt: null,
    });

  // Taylor is on two other trips with Alex: a picked-from-earlier-trips invitation, pending on My Trips.
  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('uidInvites')
    .doc(`${EMPTY_TRIP_ID}_${taylor.uid}`)
    .set({
      tripId: EMPTY_TRIP_ID,
      uid: taylor.uid,
      role: 'EDITOR',
      invitedBy: alex.uid,
      invitedAt: context.now,
      declinedAt: null,
    });

  // Accepting that invitation is the seeded first landing: everyone already on the main trip has put the welcome away.
  await Promise.all(
    [taylor.uid, jamie.uid].map((uid) =>
      context.firestore.doc(`apps/waypoint/tripPrefs/${uid}/trips/${TRIP_ID}`).set({
        tripId: TRIP_ID,
        welcomeClosedAt: context.now,
        updatedAt: context.now,
      }),
    ),
  );

  // An address Alex typed that said "Not for me", so it stays off Alex's "From your trips".
  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('emailInvites')
    .doc(`${EVENING_TRIP_ID}_sam.rivera@example.com`)
    .set({
      tripId: EVENING_TRIP_ID,
      email: 'sam.rivera@example.com',
      role: 'EDITOR',
      invitedBy: alex.uid,
      invitedAt: context.now - 2 * DAY_MS,
      declinedAt: context.now - DAY_MS,
    });

  const activeEventsCollection = activeTripRef.collection('events');
  const activeStaysCollection = activeTripRef.collection('stays');
  const activeChecklistCollection = activeTripRef.collection('checklist');

  await activeEventsCollection.doc('active-trip-ferry').set({
    id: 'active-trip-ferry',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'TRAVEL',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 0, start: '09:00', end: '11:00' }),
    title: 'Ferry to Bainbridge Island',
    locationName: 'Bainbridge Island Ferry Terminal',
    address: null,
    latitude: 47.6238,
    longitude: -122.5108,
    eventDetails: {
      transitType: 'FERRY',
      transitDetails: {
        operator: 'Washington State Ferries',
        confirmationCode: 'WSF-48820',
        departurePort: 'Bainbridge Island Ferry Terminal',
        arrivalPort: 'Seattle',
        notes: null,
        estimatedTravelTimeMs: null,
      },
    },
    notes: null,
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // A Commenter's own plan that Alex joined: Jamie sees "Alex is in for…" in What's new.
  await activeEventsCollection.doc('active-trip-jamie-kayak').set({
    id: 'active-trip-jamie-kayak',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '08:00', end: '10:00' }),
    title: 'Sunrise kayak on Lake Crescent',
    locationName: 'Lake Crescent Lodge',
    address: null,
    latitude: 48.0597,
    longitude: -123.8018,
    eventDetails: null,
    notes: null,
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [jamie.uid, alex.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    markEmoji: '🛶',
    showPhotoOnRoute: null,
    reminderMinutesBefore: null,
    reminderEnabled: false,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    lastJoin: { uid: alex.uid, at: context.now - 20 * 60_000 },
    createdBy: jamie.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now - 20 * 60_000,
  });

  await activeEventsCollection.doc('active-trip-jamie-groceries').set({
    id: 'active-trip-jamie-groceries',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ERRAND',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: '17:30' }),
    title: 'Pick up groceries in Port Angeles',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: null,
    notes: null,
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [jamie.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: null,
    reminderEnabled: false,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    lastJoin: null,
    createdBy: jamie.uid,
    createdAt: joinedAt,
    lastEditedAt: joinedAt,
  });

  // Straddles seed time (not activeTripStart-relative like its siblings) so a
  // fresh seed always has one event genuinely ACTIVE right now, matching what
  // the Overview HUD's Active Now card needs to demonstrate.
  await activeEventsCollection.doc('active-trip-lunch').set({
    id: 'active-trip-lunch',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'DINING',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({
      day: 1,
      start: toClock(lunchStartMinutes),
      end: toClock(lunchEndMinutes),
    }),
    title: 'Lunch at Salt Creek',
    locationName: 'Salt Creek Recreation Area',
    address: null,
    latitude: 48.1585,
    longitude: -123.6928,
    eventDetails: { mealType: 'LUNCH' },
    notes: 'Cash only at the snack shack — grab some at the ferry terminal.',
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: {
      placeId: 'ChIJWWWWWWWWWWWWWWWWWWWWWWW',
      mapsUrl: 'https://www.google.com/maps/place/?q=place_id:ChIJWWWWWWWWWWWWWWWWWWWWWWW',
      primaryType: 'park',
      photoUrl: 'https://picsum.photos/seed/waypoint-salt-creek/800/450',
      photoRefreshedAt: context.now,
    },
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: 'seed-waypoint-reminder-alex',
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeEventsCollection.doc('active-trip-tidepools').set({
    id: 'active-trip-tidepools',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: '10:00', end: '13:00' }),
    title: 'Tidepooling at Salt Creek',
    locationName: 'Salt Creek Recreation Area',
    address: null,
    latitude: 48.1585,
    longitude: -123.6928,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: 'Low tide is around 2pm. Wear shoes that can get wet.',
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: '09:30',
    arriveByNote: 'Low tide is brief, so we want to be on the rocks early.',
    changeHistory: [
      {
        changes: [
          {
            field: 'startTime',
            previousValue: '09:00',
            changedBy: alex.uid,
            changedAt: context.now - 3_600_000,
          },
        ],
        latestChangedBy: alex.uid,
        latestChangedAt: context.now - 3_600_000,
      },
    ],
    place: null,
    linkUrl: 'https://www.nps.gov/olym/planyourvisit/salt-creek.htm',
    linkPreview: {
      title: 'Salt Creek Recreation Area',
      description: 'Tidepools and sea stacks on the Strait of Juan de Fuca.',
      imageUrl: 'https://picsum.photos/seed/waypoint-tidepools/800/450',
      siteName: 'nps.gov',
      fetchedAt: context.now,
    },
    markEmoji: null,
    showPhotoOnRoute: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now - 3_600_000,
  });

  // Starts two hours from "now" with an arrival 45 minutes earlier, so the Now pill's "Up next" and Overview always show one.
  await activeEventsCollection.doc('active-trip-sunset').set({
    id: 'active-trip-sunset',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: toClock(sunsetStartMinutes), end: toClock(Math.min(sunsetStartMinutes + 60, 1439)) }),
    title: 'Sunset at Rialto Beach',
    attire: 'Warm layers',
    locationName: 'Rialto Beach',
    address: null,
    latitude: 47.9214,
    longitude: -124.6386,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: toClock(sunsetArriveMinutes),
    arriveByNote: 'The beach lot fills up before sunset.',
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeEventsCollection.doc('active-trip-dinner').set({
    id: 'active-trip-dinner',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'DINING',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '18:00' }),
    title: 'Dinner in Port Angeles',
    locationName: 'Port Angeles',
    address: null,
    latitude: 48.1181,
    longitude: -123.4307,
    eventDetails: { mealType: 'DINNER' },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: '17:30',
    arriveByNote: 'The walk-in list opens at 5:30.',
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    travelFromPrevious: { mode: 'DRIVE', fromEventId: 'active-trip-hoh-hike', typedMinutes: null, travelInfoId: null },
    viaStayMinutes: null,
    attire: 'Warm layers for the patio',
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeEventsCollection.doc('active-trip-home-call').set({
    id: 'active-trip-home-call',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '12:00', end: '12:30', timezone: 'America/New_York' }),
    title: 'Check in with the family back home',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: { settings: ['INDOOR', 'OUTDOOR'] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // Demonstrates the archived state — superseded plans stay available under "Show archived"
  // instead of being deleted outright.
  await activeEventsCollection.doc('active-trip-old-museum').set({
    id: 'active-trip-old-museum',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '14:00', end: '16:00' }),
    title: 'Feiro Marine Life Center',
    locationName: 'Feiro Marine Life Center',
    address: 'Port Angeles, WA',
    latitude: 48.1226,
    longitude: -123.4307,
    eventDetails: { settings: ['INDOOR'] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: true,
    archivedBy: alex.uid,
    archivedAt: context.now - 1_800_000,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // Picks up later today, so Overview shows the pickup card whenever the seed runs.
  await activeTripRef.collection('rentals').doc('active-trip-rental').set({
    id: 'active-trip-rental',
    tripId: ACTIVE_TRIP_ID,
    rentalType: 'CAR',
    name: 'Enterprise',
    vehicle: 'Subaru Outback or similar',
    carSize: 'SUV',
    mileageAllowance: 'UNLIMITED',
    mileageLimit: null,
    mileageUnit: 'MI',
    fuelPolicy: 'FULL_TO_FULL',
    pickupAddress: '1100 E Front St, Port Angeles, WA',
    pickupLatitude: 48.1175,
    pickupLongitude: -123.4217,
    pickupPlace: null,
    returnAddress: null,
    returnLatitude: null,
    returnLongitude: null,
    returnPlace: null,
    pickupDayIndex: 1,
    pickupTime: toClock(Math.min(nowOnTripClock.minutes + 90, 1410)),
    returnDayIndex: 3,
    returnTime: '10:00',
    timezone: null,
    confirmationCode: 'ENT-20458',
    notes: null,
    linkUrl: null,
    linkPreview: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await travelJourney(activeTripRef, 'active-trip-travel-home-flight', ACTIVE_TRIP_ID, 'HOME', 'FLYING', [taylor.uid], [
    travelLeg('active-trip-leg-home-flight', 'FLIGHT', { label: 'Seattle-Tacoma', code: 'SEA' }, { label: 'Denver', code: 'DEN' }, { departDay: 1, depart: '18:10' }, {
      airlineIata: 'AS',
      flightNumber: '1294',
      flightKey: 'AS1294',
    }),
  ], alex.uid);
  await travelJourney(activeTripRef, 'active-trip-travel-there-local', ACTIVE_TRIP_ID, 'THERE', 'LIVES_THERE', [alex.uid], [], alex.uid);
  // Written as the refresh would after a check, so a running late line shows without a flight data key; the date and leg time match what the server derives.
  const homeFlightDate = new Date(activeTripStart + DAY_MS).toISOString().slice(0, 10);
  const homeFlightDepartAt = zonedDateTimeToEpoch(homeFlightDate, '18:10', TRIP_TIMEZONE);
  await activeTripRef.collection('flights').doc(`AS1294_${homeFlightDate}`).set({
    id: `AS1294_${homeFlightDate}`,
    tripId: ACTIVE_TRIP_ID,
    flightKey: 'AS1294',
    airlineIata: 'AS',
    flightNumber: '1294',
    date: homeFlightDate,
    legDepartAt: homeFlightDepartAt,
    legArriveAt: null,
    status: 'DELAYED',
    departAt: homeFlightDepartAt + 35 * 60_000,
    arriveAt: null,
    departDelayMinutes: 35,
    arriveDelayMinutes: 30,
    checks: 2,
    failures: 0,
    lastFailure: null,
    checkedAt: context.now - 6 * 60_000,
    nextRefreshAt: Math.max(context.now + 30 * 60_000, homeFlightDepartAt - 3 * 3_600_000),
    createdAt: context.now - DAY_MS,
    updatedAt: context.now - 6 * 60_000,
  });

  await activeStaysCollection.doc('active-trip-lodge').set({
    id: 'active-trip-lodge',
    tripId: ACTIVE_TRIP_ID,
    name: 'Lake Crescent Lodge',
    stayType: 'HOTEL',
    address: '416 Lake Crescent Rd, Port Angeles, WA',
    latitude: 48.0587,
    longitude: -123.7853,
    ...relativeStayTime([0, '16:00'], [1, '11:00']),
    checkInTimezone: null,
    confirmationCode: null,
    notes: 'Front desk closes at 10pm - call ahead for a late arrival.',
    place: null,
    linkUrl: null,
    linkPreview: null,
    changeHistory: [],
    seenBy: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeStaysCollection.doc('active-trip-kalaloch').set({
    id: 'active-trip-kalaloch',
    tripId: ACTIVE_TRIP_ID,
    name: 'Kalaloch Lodge Bluff Cabin',
    stayType: 'RENTAL',
    address: '157151 US-101, Forks, WA',
    latitude: 47.6124,
    longitude: -124.3743,
    ...relativeStayTime([1, toClock(kalalochCheckInMinutes)], [3, '11:00']),
    checkInTimezone: null,
    confirmationCode: 'KAL-48213',
    notes:
      'Check in at the main lodge, then drive down to the bluff cabins. No cell service past Forks, so grab the door code before you lose signal.\n\nFirewood is sold at the front desk.',
    place: null,
    linkUrl: 'https://www.thekalalochlodge.com/',
    linkPreview: null,
    changeHistory: [
      {
        changes: [
          {
            field: 'checkInTime',
            previousValue: toClock(Math.max(0, kalalochCheckInMinutes - 120)),
            changedBy: taylor.uid,
            changedAt: context.now - 2_700_000,
          },
        ],
        latestChangedBy: taylor.uid,
        latestChangedAt: context.now - 2_700_000,
      },
    ],
    seenBy: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // Tomorrow at 07:45, so the waiver below leads For you, in warning ink within 24 hours of it.
  await activeEventsCollection.doc('active-trip-atv').set({
    id: 'active-trip-atv',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '07:45', end: '10:00' }),
    title: 'ATV tour',
    locationName: 'Sol Duc Adventure Park',
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: null,
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  // Tomorrow afternoon outdoors, so a wet forecast gives "Before you head out" its rain line.
  await activeEventsCollection.doc('active-trip-hoh-hike').set({
    id: 'active-trip-hoh-hike',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: '13:00', end: '16:00' }),
    title: 'Hoh Rain Forest hike',
    locationName: 'Hall of Mosses Trail',
    address: null,
    latitude: 47.8606,
    longitude: -123.9348,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: null,
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: [alex.uid, taylor.uid],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeEventsCollection.doc('active-trip-sunset-walk').set({
    id: 'active-trip-sunset-walk',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: null, partOfDay: 'EVENING' }),
    title: 'Sunset walk on the waterfront',
    locationName: 'Port Angeles waterfront',
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    lastJoin: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeEventsCollection.doc('active-trip-game-farm').set({
    id: 'active-trip-game-farm',
    tripId: ACTIVE_TRIP_ID,
    eventType: 'ACTIVITY',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 2, start: null }),
    title: 'Olympic Game Farm',
    locationName: 'Olympic Game Farm',
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: { settings: ['OUTDOOR'] },
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    reminderMinutesBefore: 20,
    reminderEnabled: true,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    lastJoin: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  const portAngelesStops = [
    { suffix: 'stop-1', order: 0, start: '13:00', end: '14:15', title: 'Feiro Marine Life Center', place: 'Feiro Marine Life Center', latitude: 48.1204, longitude: -123.431 },
    { suffix: 'stop-2', order: 1, start: '14:30', end: '16:00', title: 'Walk out Ediz Hook', place: 'Ediz Hook', latitude: 48.1397, longitude: -123.4359 },
    { suffix: 'stop-3', order: 2, start: null, end: null, title: 'Browse the shops on Laurel Street', place: 'Downtown Port Angeles', latitude: 48.1185, longitude: -123.4308 },
  ] as const;
  const outingBase = {
    tripId: ACTIVE_TRIP_ID,
    customTypeLabel: null,
    address: null,
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    links: [],
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: null,
    stackLabel: null,
    reminderMinutesBefore: 20,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
    lastJoin: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  };
  await activeEventsCollection.doc('seed-waypoint-outing-pa').set({
    ...outingBase,
    id: 'seed-waypoint-outing-pa',
    eventType: 'OUTING',
    outingId: null,
    outingOrder: null,
    ...relativeEventTime({ day: 1, start: '13:00', end: '17:00' }),
    title: 'Exploring Port Angeles',
    locationName: null,
    latitude: null,
    longitude: null,
    eventDetails: null,
    reminderEnabled: true,
  });
  await Promise.all(
    portAngelesStops.map((stop) =>
      activeEventsCollection.doc(`seed-waypoint-outing-pa-${stop.suffix}`).set({
        ...outingBase,
        id: `seed-waypoint-outing-pa-${stop.suffix}`,
        eventType: 'ACTIVITY',
        outingId: 'seed-waypoint-outing-pa',
        outingOrder: stop.order,
        ...relativeEventTime({ day: 1, start: stop.start, end: stop.end }),
        title: stop.title,
        locationName: stop.place,
        latitude: stop.latitude,
        longitude: stop.longitude,
        eventDetails: { settings: ['OUTDOOR'] },
        reminderEnabled: false,
      }),
    ),
  );

  await activeChecklistCollection.doc('active-trip-atv-waiver').set({
    id: 'active-trip-atv-waiver',
    tripId: ACTIVE_TRIP_ID,
    title: 'Sign the ATV waiver',
    category: 'DOCUMENTS',
    customCategoryLabel: null,
    note: null,
    completeByDayIndex: 2,
    dueRule: 'BEFORE_EVENT',
    eventRemovedAt: null,
    assignedToUids: [],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    linkedTo: { kind: 'EVENT', id: 'active-trip-atv' },
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await activeChecklistCollection.doc('active-trip-tide-tables').set({
    id: 'active-trip-tide-tables',
    tripId: ACTIVE_TRIP_ID,
    title: 'Check tide tables for Salt Creek',
    category: 'LOGISTICS',
    customCategoryLabel: null,
    note: null,
    completeByDayIndex: 1,
    dueRule: 'DAY',
    eventRemovedAt: null,
    assignedToUids: [alex.uid],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  const activeAnnouncementsCollection = activeTripRef.collection('announcements');
  const activeEventSuggestionsCollection = activeTripRef.collection('eventSuggestions');

  await activeAnnouncementsCollection.doc('active-trip-road-closure').set({
    id: 'active-trip-road-closure',
    tripId: ACTIVE_TRIP_ID,
    severity: 'URGENT',
    title: 'Highway 101 closure near Forks',
    body: 'A rockslide has closed 101 north of Forks. Add ~45 minutes and take the detour through Sappho if you are heading to Kalaloch today.',
    expiresAt: activeTripEnd,
    sendPush: true,
    dismissedBy: {},
    createdBy: alex.uid,
    createdAt: context.now - 3_600_000,
  });

  await activeAnnouncementsCollection.doc('active-trip-welcome').set({
    id: 'active-trip-welcome',
    tripId: ACTIVE_TRIP_ID,
    severity: 'INFO',
    title: 'Welcome to the loop!',
    body: "Itinerary's live — check Overview each morning for the day's plan. Ping the group chat if anything needs to shift.",
    expiresAt: null,
    // Posted before the push choice existed.
    sendPush: null,
    // Shows the per-member dismiss in action — Taylor has already seen this one.
    dismissedBy: { [taylor.uid]: context.now - 7_200_000 },
    createdBy: alex.uid,
    createdAt: joinedAt,
  });

  await activeEventSuggestionsCollection.doc('active-trip-dinner-suggestion').set({
    id: 'active-trip-dinner-suggestion',
    tripId: ACTIVE_TRIP_ID,
    eventId: 'active-trip-dinner',
    suggestedTitle: 'Dinner at Downriggers',
    suggestedStartAt: null,
    suggestedEndAt: null,
    suggestedDayIndex: 2,
    suggestedStartTime: '18:00',
    suggestedEndTime: null,
    suggestedLocationName: 'Downriggers on the Waterfront',
    suggestedAddress: '115 E Railroad Ave, Port Angeles, WA',
    suggestedLatitude: 48.1215,
    suggestedLongitude: -123.4307,
    suggestedPlace: null,
    note: 'Better views and they take reservations — the original spot is walk-in only.',
    upvotedBy: [taylor.uid],
    createdBy: taylor.uid,
    createdAt: context.now - 1_800_000,
  });

  const seedIdea = (
    tripId: string,
    id: string,
    idea: {
      ideaType: 'RESTAURANT' | 'ACTIVITY' | 'STAY';
      title: string;
      linkUrl: string | null;
      notes: string | null;
      ideaDetails: Record<string, unknown> | null;
      stay?: Record<string, unknown> | null;
      addedByUid: string;
      voterUids: string[];
      convertedToEntityId: string | null;
      createdAt: number;
    },
  ) =>
    context.firestore
      .collection('apps')
      .doc('waypoint')
      .collection('trips')
      .doc(tripId)
      .collection('ideas')
      .doc(id)
      .set({ id, tripId, stay: null, ...idea, lastEditedAt: idea.createdAt });

  const seedStay = (
    linkUrl: string | null,
    priceMinor: number,
    pricePeriod: 'TOTAL' | 'PER_UNIT',
    facts: Record<string, number>,
    byUid: string,
    firstNightIndex: number | null,
    lastNightIndex: number | null,
    location: { label: string; latitude: number; longitude: number } | null = null,
    marks: Record<string, 'MET' | 'NOT_MET'> = {},
  ) => ({
    candidate: {
      linkUrl,
      priceMinor,
      pricePeriod,
      currency: 'USD',
      facts: Object.fromEntries(
        Object.entries(facts).map(([key, value]) => [
          key,
          { value, source: { kind: 'TYPED', byUid, at: context.now, isConfirmed: true } },
        ]),
      ),
      location: location === null ? null : { ...location, placeId: null },
      marks: Object.fromEntries(
        Object.entries(marks).map(([criterionId, state]) => [
          criterionId,
          { state, source: { kind: 'TYPED', byUid, at: context.now, isConfirmed: true } },
        ]),
      ),
      isShortlisted: false,
      pickedAt: null,
    },
    firstNightIndex,
    lastNightIndex,
  });

  await Promise.all([
    seedIdea(TRIP_ID, 'seed-idea-ramen', {
      ideaType: 'RESTAURANT',
      title: 'Ramen at Tsujita',
      linkUrl: 'https://www.tsujita.com',
      notes: 'Rich tonkotsu broth — go early to skip the line.',
      ideaDetails: {
        cuisines: ['Ramen', 'Japanese'],
        suggestedDays: [0],
        suggestedTimeBlocks: ['EVENING'],
      },
      addedByUid: jamie.uid,
      voterUids: [jamie.uid, alex.uid, taylor.uid],
      convertedToEntityId: null,
      createdAt: context.now - 3 * 86_400_000,
    }),
    seedIdea(TRIP_ID, 'seed-idea-brunch', {
      ideaType: 'RESTAURANT',
      title: 'Brunch at Portage Bay Cafe',
      linkUrl: null,
      notes: null,
      ideaDetails: {
        cuisines: ['Brunch'],
        suggestedDays: [],
        suggestedTimeBlocks: ['MORNING', 'AFTERNOON'],
      },
      addedByUid: taylor.uid,
      voterUids: [taylor.uid, alex.uid],
      convertedToEntityId: null,
      createdAt: context.now - 2 * 86_400_000,
    }),
    seedIdea(TRIP_ID, 'seed-idea-rattlesnake', {
      ideaType: 'ACTIVITY',
      title: 'Rattlesnake Ledge hike',
      linkUrl: 'https://www.wta.org/go-hiking/hikes/rattlesnake-ledge',
      notes: 'About 4 miles round trip with a great view of the lake.',
      ideaDetails: { settings: ['OUTDOOR'], suggestedDays: [1], suggestedTimeBlocks: ['MORNING'] },
      addedByUid: alex.uid,
      voterUids: [alex.uid, jamie.uid],
      convertedToEntityId: null,
      createdAt: context.now - 2 * 86_400_000,
    }),
    seedIdea(TRIP_ID, 'seed-idea-museum', {
      ideaType: 'ACTIVITY',
      title: 'Museum of Pop Culture',
      linkUrl: null,
      notes: null,
      ideaDetails: { settings: ['INDOOR'], suggestedDays: [], suggestedTimeBlocks: [] },
      addedByUid: jamie.uid,
      voterUids: [jamie.uid],
      convertedToEntityId: null,
      createdAt: context.now - 86_400_000,
    }),
    seedIdea(TRIP_ID, 'seed-idea-market', {
      ideaType: 'ACTIVITY',
      title: 'Pike Place Market stroll',
      linkUrl: null,
      notes: null,
      ideaDetails: null,
      addedByUid: alex.uid,
      voterUids: [alex.uid, taylor.uid],
      createdAt: context.now - 12 * 3_600_000,
      convertedToEntityId: null,
    }),
    seedIdea(TRIP_ID, 'seed-idea-dinner', {
      ideaType: 'RESTAURANT',
      title: 'Dinner at Canlis',
      linkUrl: null,
      notes: 'Already on the schedule.',
      ideaDetails: { cuisines: ['Pacific Northwest'], suggestedDays: [0], suggestedTimeBlocks: ['EVENING'] },
      addedByUid: alex.uid,
      voterUids: [alex.uid, taylor.uid, jamie.uid],
      convertedToEntityId: 'seed-waypoint-dinner',
      createdAt: context.now - 4 * 86_400_000,
    }),
    seedIdea(ACTIVE_TRIP_ID, 'active-idea-lunch', {
      ideaType: 'RESTAURANT',
      title: 'Seafood lunch in Port Angeles',
      linkUrl: null,
      notes: null,
      ideaDetails: { cuisines: ['Seafood'], suggestedDays: [], suggestedTimeBlocks: ['AFTERNOON'] },
      addedByUid: taylor.uid,
      voterUids: [taylor.uid, alex.uid],
      convertedToEntityId: 'active-trip-lunch',
      createdAt: joinedAt,
    }),
    seedIdea(ACTIVE_TRIP_ID, 'active-idea-tidepools', {
      ideaType: 'ACTIVITY',
      title: 'Ruby Beach tide pools',
      linkUrl: null,
      notes: 'Check the tide chart first.',
      ideaDetails: { settings: ['OUTDOOR'], suggestedDays: [], suggestedTimeBlocks: [] },
      addedByUid: alex.uid,
      voterUids: [alex.uid],
      convertedToEntityId: null,
      createdAt: joinedAt,
    }),
  ]);

  await context.firestore.collection('reminders').doc('seed-waypoint-reminder-alex').set({
    id: 'seed-waypoint-reminder-alex',
    appId: 'waypoint',
    targetUids: [alex.uid],
    title: 'Lunch at Salt Creek',
    body: 'Starting in 20 minutes.',
    scheduledFor: context.now + 15_000,
    status: 'pending',
    channels: ['push'],
    relatedEntityPath: `apps/waypoint/trips/${ACTIVE_TRIP_ID}/events/active-trip-lunch`,
    link: `/waypoint?trip=${ACTIVE_TRIP_ID}`,
    recurrence: 'none',
    createdBy: alex.uid,
    createdAt: context.now,
  });

  const eveningTripTitle = 'Skagit Valley Day Trip';
  const eveningTripStart = startOfToday - DAY_MS;
  const eveningTripRef = context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('trips')
    .doc(EVENING_TRIP_ID);

  await eveningTripRef.set({
    id: EVENING_TRIP_ID,
    title: eveningTripTitle,
    coverImageUrl: null,
    startDate: eveningTripStart,
    endDate: startOfToday + 3 * DAY_MS,
    defaultCurrency: null,
    isArchived: false,
    members: {
      [alex.uid]: { uid: alex.uid, role: 'ADMIN', joinedAt },
      [taylor.uid]: { uid: taylor.uid, role: 'EDITOR', joinedAt },
    },
    inviteCode: EVENING_INVITE_CODE,
    sharedAlbumUrl: null,
    sharedAlbumSetByUid: null,
    sharedAlbumSetAt: null,
    photosAddedBy: {},
    city: null,
    noExpenseKeys: [],
    checklistLabels: [],
    stayCriteria: [],
    watchedMeals: null,
    areDatesTentative: false,
    routeSettings: null,
    planningStartedAt: null,
    planningStartedBy: null,
    dateShiftStatus: 'IDLE',
    createdBy: alex.uid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });

  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('inviteCodes')
    .doc(EVENING_INVITE_CODE)
    .set({ tripId: EVENING_TRIP_ID, title: eveningTripTitle });

  // A trip with nothing planned yet, so every section's empty state is always reachable.
  const emptyTripTitle = 'Oregon Coast Getaway';
  const emptyAnchor = new Date(context.now + 30 * DAY_MS);
  const emptyTripStart = Date.UTC(
    emptyAnchor.getUTCFullYear(),
    emptyAnchor.getUTCMonth(),
    emptyAnchor.getUTCDate(),
  );

  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('trips')
    .doc(EMPTY_TRIP_ID)
    .set({
      id: EMPTY_TRIP_ID,
      title: emptyTripTitle,
      coverImageUrl: null,
      startDate: emptyTripStart,
      endDate: emptyTripStart + 2 * DAY_MS,
      timeModel: 'RELATIVE',
      timezone: TRIP_TIMEZONE,
      defaultCurrency: null,
      isArchived: false,
      members: { [alex.uid]: { uid: alex.uid, role: 'ADMIN', joinedAt } },
      inviteCode: EMPTY_INVITE_CODE,
      sharedAlbumUrl: null,
      sharedAlbumSetByUid: null,
      sharedAlbumSetAt: null,
      photosAddedBy: {},
      city: null,
      noExpenseKeys: [],
      checklistLabels: [],
      stayCriteria: [],
      watchedMeals: null,
      areDatesTentative: false,
      routeSettings: null,
      planningStartedAt: null,
      planningStartedBy: null,
      dateShiftStatus: null,
      createdBy: alex.uid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });

  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('inviteCodes')
    .doc(EMPTY_INVITE_CODE)
    .set({ tripId: EMPTY_TRIP_ID, title: emptyTripTitle });

  // A trip still in its ideas phase: no events, and ideas from the group that Alex has mostly not voted on yet. It starts on a Thursday.
  const ideasTripTitle = 'Phoenix weekend';
  const ideasAnchor = new Date(context.now + 40 * DAY_MS);
  const ideasTripStart =
    Date.UTC(ideasAnchor.getUTCFullYear(), ideasAnchor.getUTCMonth(), ideasAnchor.getUTCDate()) +
    ((4 - ideasAnchor.getUTCDay() + 7) % 7) * DAY_MS;

  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('trips')
    .doc(IDEAS_TRIP_ID)
    .set({
      id: IDEAS_TRIP_ID,
      title: ideasTripTitle,
      coverImageUrl: null,
      startDate: ideasTripStart,
      endDate: ideasTripStart + 2 * DAY_MS,
      timeModel: 'RELATIVE',
      timezone: 'America/Phoenix',
      defaultCurrency: null,
      isArchived: false,
      members: {
        [alex.uid]: { uid: alex.uid, role: 'ADMIN', joinedAt },
        [jamie.uid]: { uid: jamie.uid, role: 'EDITOR', joinedAt },
        [taylor.uid]: { uid: taylor.uid, role: 'VIEWER', joinedAt },
      },
      inviteCode: IDEAS_INVITE_CODE,
      sharedAlbumUrl: null,
      sharedAlbumSetByUid: null,
      sharedAlbumSetAt: null,
      photosAddedBy: {},
      city: { name: 'Phoenix', region: 'Arizona', country: 'United States', latitude: 33.4484, longitude: -112.074 },
      noExpenseKeys: [],
      checklistLabels: [],
      stayCriteria: [
        stayCriterion('seed-criterion-bed', 'A bed each', 'MUST', 'YES_NO', null, null, null, 0, alex.uid, context.now),
        stayCriterion('seed-criterion-price', 'Up to $110 a night each', 'MUST', 'AT_MOST', 'priceEach', 11000, null, 1, jamie.uid, context.now),
        stayCriterion('seed-criterion-pool', 'Pool', 'MUST', 'YES_NO', null, null, null, 2, alex.uid, context.now),
        stayCriterion('seed-criterion-kitchen', 'Kitchen', 'NICE', 'YES_NO', null, null, null, 3, jamie.uid, context.now),
        stayCriterion('seed-criterion-bedrooms', 'At least 3 bedrooms', 'NICE', 'AT_LEAST', 'bedrooms', 3, null, 4, jamie.uid, context.now),
        stayCriterion('seed-criterion-downtown', 'At most 20 min to downtown', 'NICE', 'TIME_TO', null, 20, DOWNTOWN_PHOENIX, 5, alex.uid, context.now),
      ],
      watchedMeals: null,
      areDatesTentative: false,
      routeSettings: null,
      planningStartedAt: null,
      planningStartedBy: null,
      dateShiftStatus: null,
      createdBy: alex.uid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });

  await context.firestore
    .collection('apps')
    .doc('waypoint')
    .collection('inviteCodes')
    .doc(IDEAS_INVITE_CODE)
    .set({ tripId: IDEAS_TRIP_ID, title: ideasTripTitle });

  await Promise.all([
    seedIdea(IDEAS_TRIP_ID, 'ideas-tacos', {
      ideaType: 'RESTAURANT',
      title: 'Tacos Chiwas',
      linkUrl: null,
      notes: null,
      ideaDetails: { cuisines: ['Mexican'], suggestedDays: [], suggestedTimeBlocks: ['EVENING'] },
      addedByUid: jamie.uid,
      voterUids: [jamie.uid, taylor.uid],
      convertedToEntityId: null,
      createdAt: context.now - 3 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-pizzeria', {
      ideaType: 'RESTAURANT',
      title: 'Pizzeria Bianco',
      linkUrl: null,
      notes: null,
      ideaDetails: { cuisines: ['Pizza'], suggestedDays: [], suggestedTimeBlocks: [] },
      addedByUid: taylor.uid,
      voterUids: [taylor.uid, alex.uid],
      convertedToEntityId: null,
      createdAt: context.now - 2 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-barrio', {
      ideaType: 'RESTAURANT',
      title: 'Barrio Café',
      linkUrl: null,
      notes: null,
      ideaDetails: { cuisines: ['Mexican'], suggestedDays: [], suggestedTimeBlocks: ['AFTERNOON'] },
      addedByUid: alex.uid,
      voterUids: [alex.uid],
      convertedToEntityId: null,
      createdAt: context.now - DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-cubs', {
      ideaType: 'ACTIVITY',
      title: 'Cubs spring training',
      linkUrl: null,
      notes: null,
      ideaDetails: { settings: ['OUTDOOR'], suggestedDays: [1], suggestedTimeBlocks: ['AFTERNOON'] },
      addedByUid: jamie.uid,
      voterUids: [jamie.uid],
      convertedToEntityId: null,
      createdAt: context.now - 6 * HOUR_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-hole-in-the-rock', {
      ideaType: 'ACTIVITY',
      title: 'Hole in the Rock',
      linkUrl: null,
      notes: null,
      ideaDetails: { settings: ['OUTDOOR'], suggestedDays: [], suggestedTimeBlocks: [] },
      addedByUid: taylor.uid,
      voterUids: [taylor.uid],
      convertedToEntityId: null,
      createdAt: context.now - 2 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-botanical', {
      ideaType: 'ACTIVITY',
      title: 'Desert Botanical Garden',
      linkUrl: null,
      notes: null,
      ideaDetails: { settings: ['OUTDOOR'], suggestedDays: [], suggestedTimeBlocks: [] },
      addedByUid: taylor.uid,
      voterUids: [taylor.uid, alex.uid],
      convertedToEntityId: null,
      createdAt: context.now - 3 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-camelback', {
      ideaType: 'ACTIVITY',
      title: 'Camelback hike',
      linkUrl: null,
      notes: null,
      ideaDetails: { settings: ['OUTDOOR'], suggestedDays: [], suggestedTimeBlocks: ['MORNING'] },
      addedByUid: alex.uid,
      voterUids: [alex.uid],
      convertedToEntityId: null,
      createdAt: context.now - 4 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-stay-arcadia', {
      ideaType: 'STAY',
      title: 'Arcadia house',
      linkUrl: 'https://www.airbnb.com/rooms/12345678',
      notes: 'Pool and a big kitchen.',
      ideaDetails: null,
      stay: seedStay('https://www.airbnb.com/rooms/12345678', 18000, 'PER_UNIT', { sleeps: 6, bedrooms: 3, beds: 4, bathrooms: 2 }, jamie.uid, null, null, { label: 'Arcadia', latitude: 33.4926, longitude: -111.976 }, { 'seed-criterion-bed': 'MET', 'seed-criterion-pool': 'MET', 'seed-criterion-kitchen': 'MET' }),
      addedByUid: jamie.uid,
      voterUids: [jamie.uid, taylor.uid],
      convertedToEntityId: null,
      createdAt: context.now - 3 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-stay-casita', {
      ideaType: 'STAY',
      title: 'Old Town casita',
      linkUrl: null,
      notes: null,
      ideaDetails: null,
      stay: seedStay(null, 52000, 'TOTAL', {}, taylor.uid, 0, 0, { label: 'Tempe', latitude: 33.4255, longitude: -111.94 }, { 'seed-criterion-bed': 'NOT_MET', 'seed-criterion-pool': 'NOT_MET', 'seed-criterion-kitchen': 'MET' }),
      addedByUid: taylor.uid,
      voterUids: [taylor.uid],
      convertedToEntityId: null,
      createdAt: context.now - 2 * DAY_MS,
    }),
    seedIdea(IDEAS_TRIP_ID, 'ideas-stay-valley-ho', {
      ideaType: 'STAY',
      title: 'Hotel Valley Ho',
      linkUrl: 'https://www.hotelvalleyho.com',
      notes: null,
      ideaDetails: null,
      stay: seedStay('https://www.hotelvalleyho.com', 24000, 'PER_UNIT', { sleeps: 2, beds: 1 }, alex.uid, null, null, { label: 'Old Town Scottsdale', latitude: 33.4943, longitude: -111.9276 }, { 'seed-criterion-bed': 'MET' }),
      addedByUid: alex.uid,
      voterUids: [alex.uid, jamie.uid],
      convertedToEntityId: null,
      createdAt: context.now - 1 * DAY_MS,
    }),
  ]);

  // Every event today has already ended and the next one is tomorrow, so the Overview
  // shows its "done for today" state whatever time the seed runs.
  const eveningEvents = [
    { id: 'evening-breakfast', type: 'DINING', title: 'Breakfast at the Calico Cupboard', place: 'Calico Cupboard Cafe', start: context.now - 9 * HOUR_MS, end: context.now - 8 * HOUR_MS },
    { id: 'evening-tulips', type: 'ACTIVITY', title: 'Tulip fields walk', place: 'Roozengaarde', start: context.now - 7 * HOUR_MS, end: context.now - 4 * HOUR_MS },
    { id: 'evening-dinner', type: 'DINING', title: 'Dinner in La Conner', place: 'La Conner Seafood & Prime Rib House', start: context.now - 3 * HOUR_MS, end: context.now - 90 * 60_000 },
    { id: 'evening-whales', type: 'ACTIVITY', title: 'Morning whale watch', place: 'Anacortes Marina', start: startOfToday + DAY_MS + 9 * HOUR_MS, end: startOfToday + DAY_MS + 12 * HOUR_MS },
  ] as const;

  await Promise.all(
    eveningEvents.map((event) => {
      const dayIndex = Math.floor((event.start - eveningTripStart) / DAY_MS);
      return eveningTripRef.collection('events').doc(event.id).set({
        id: event.id,
        tripId: EVENING_TRIP_ID,
        eventType: event.type,
        outingId: null,
        outingOrder: null,
        dayIndex,
        endDayIndex: Math.floor((event.end - eveningTripStart) / DAY_MS),
        title: event.title,
        startAt: event.start,
        endAt: event.end,
        locationName: event.place,
        address: null,
        latitude: null,
        longitude: null,
        eventDetails: null,
        notes: null,
        attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
        assignedMemberIds: [],
        venueOpenTime: null,
        venueCloseTime: null,
        arriveByTime: null,
        arriveByNote: null,
        changeHistory: [],
        place: null,
        linkUrl: null,
        linkPreview: null,
        reminderMinutesBefore: 20,
        reminderEnabled: false,
        reminderId: null,
        isArchived: false,
        archivedBy: null,
        archivedAt: null,
        seenBy: { [alex.uid]: context.now, [taylor.uid]: context.now },
        keepVotes: {},
        createdBy: alex.uid,
        createdAt: joinedAt,
        lastEditedAt: joinedAt,
      });
    }),
  );

  // One of every transit type across the three live trips, so each badge color, card layout
  // and route line can be eyeballed. The event's own location mirrors the route's place.
  const travelEvents = [
    {
      collection: eventsCollection,
      id: 'seed-waypoint-drive',
      tripId: TRIP_ID,
      title: 'Drive to Pike Place Suites',
      time: relativeEventTime({ day: 0, start: '15:30', end: '16:15' }),
      place: { name: 'Pike Place Suites', latitude: 47.6088, longitude: -122.3402 },
      transitType: 'DRIVE',
      details: { vehicleInfo: 'Rental sedan', startLocation: 'Sea-Tac Airport', endLocation: 'Pike Place Suites' },
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-train',
      tripId: TRIP_ID,
      title: 'Link light rail to the U-District',
      time: relativeEventTime({ day: 1, start: '08:15', end: '08:45' }),
      place: { name: 'Westlake Station', latitude: 47.6113, longitude: -122.3371 },
      transitType: 'TRAIN',
      details: { operator: 'Sound Transit', trainNumber: '1 Line', confirmationCode: null, departureStation: 'Westlake Station', arrivalStation: 'U District Station' },
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-scooter',
      tripId: TRIP_ID,
      title: 'Scooter to Kerry Park',
      time: relativeEventTime({ day: 1, start: '15:30', end: '16:00' }),
      place: { name: 'Kerry Park', latitude: 47.6295, longitude: -122.3599 },
      transitType: 'SCOOTER',
      details: { operator: 'Lime', startLocation: 'Pike Place Suites', endLocation: 'Kerry Park' },
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-walk',
      tripId: TRIP_ID,
      title: 'Walk the waterfront',
      time: relativeEventTime({ day: 2, start: '15:30', end: '16:10' }),
      place: { name: 'Seattle Waterfront', latitude: 47.6062, longitude: -122.3407 },
      transitType: 'WALK',
      details: { startLocation: null, endLocation: 'Seattle Waterfront' },
      attendees: [alex.uid, jamie.uid],
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-shuttle',
      tripId: TRIP_ID,
      title: 'Hotel shuttle to the airport',
      time: relativeEventTime({ day: 3, start: '09:00', end: '09:45' }),
      place: { name: 'Seattle-Tacoma International Airport', latitude: 47.4502, longitude: -122.3088 },
      transitType: 'OTHER',
      details: { customFields: { Provider: 'Hotel shuttle', 'Pickup spot': 'Front desk' } },
      attendees: [alex.uid, jamie.uid],
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-taylor-drive',
      tripId: TRIP_ID,
      title: 'Taylor drives in from Portland',
      time: relativeEventTime({ day: 0, start: '08:00', end: '11:30' }),
      place: { name: 'Pike Place Suites', latitude: 47.6088, longitude: -122.3402 },
      transitType: 'DRIVE',
      details: { vehicleInfo: 'Green Subaru', startLocation: 'Portland, OR', endLocation: 'Pike Place Suites' },
      attendees: [taylor.uid],
      stackLabel: 'Everyone arriving',
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-jamie-flight-1',
      tripId: TRIP_ID,
      title: 'Flight UA 301',
      time: relativeEventTime({ day: 0, start: '06:30', end: '07:50', timezone: 'America/Denver' }),
      place: { name: 'Denver International Airport', latitude: 39.8561, longitude: -104.6737 },
      transitType: 'FLIGHT',
      details: { airline: 'United Airlines', airlineIataCode: 'UA', airlineIcaoCode: 'UAL', flightNumber: 'UA 301', confirmationCode: 'JM4K2P', departureAirportCode: 'DEN', arrivalAirportCode: 'SLC' },
      attendees: [jamie.uid],
      groupLabel: 'Jamie flies in',
      stackLabel: 'Everyone arriving',
    },
    {
      collection: eventsCollection,
      id: 'seed-waypoint-jamie-flight-2',
      tripId: TRIP_ID,
      title: 'Flight UA 1190',
      time: relativeEventTime({ day: 0, start: '09:30', end: '11:10', timezone: 'America/Denver' }),
      place: { name: 'Salt Lake City International Airport', latitude: 40.7899, longitude: -111.9791 },
      transitType: 'FLIGHT',
      details: { airline: 'United Airlines', airlineIataCode: 'UA', airlineIcaoCode: 'UAL', flightNumber: 'UA 1190', confirmationCode: 'JM4K2P', departureAirportCode: 'SLC', arrivalAirportCode: 'SEA' },
      attendees: [jamie.uid],
      groupLabel: 'Jamie flies in',
      stackLabel: 'Everyone arriving',
    },
    {
      collection: activeEventsCollection,
      id: 'active-trip-drive',
      tripId: ACTIVE_TRIP_ID,
      title: 'Drive to Salt Creek',
      time: relativeEventTime({ day: 1, start: '08:15', end: '09:00' }),
      place: { name: 'Salt Creek Recreation Area', latitude: 48.1585, longitude: -123.6928 },
      transitType: 'DRIVE',
      details: { vehicleInfo: 'Rental SUV', startLocation: null, endLocation: 'Salt Creek Recreation Area' },
    },
    {
      collection: activeEventsCollection,
      id: 'active-trip-walk',
      tripId: ACTIVE_TRIP_ID,
      title: 'Walk down to the tide pools',
      time: relativeEventTime({ day: 1, start: '09:15', end: '09:55' }),
      place: { name: 'Tongue Point Trail', latitude: 48.1623, longitude: -123.7165 },
      transitType: 'WALK',
      details: { startLocation: 'Salt Creek parking lot', endLocation: 'Tongue Point Trail' },
    },
    {
      collection: activeEventsCollection,
      id: 'active-trip-bike',
      tripId: ACTIVE_TRIP_ID,
      title: 'Bike the Olympic Discovery Trail',
      time: relativeEventTime({ day: 2, start: '08:30', end: '10:00' }),
      place: { name: 'Olympic Discovery Trail', latitude: 48.1181, longitude: -123.4307 },
      transitType: 'BIKE',
      details: { operator: 'Peninsula Bike Rentals', startLocation: null, endLocation: 'Olympic Discovery Trail' },
    },
    {
      collection: activeEventsCollection,
      id: 'active-trip-shuttle',
      tripId: ACTIVE_TRIP_ID,
      title: 'Shuttle to Hurricane Ridge',
      time: relativeEventTime({ day: 3, start: '09:00', end: '09:45' }),
      place: { name: 'Hurricane Ridge Visitor Center', latitude: 47.9696, longitude: -123.4983 },
      transitType: 'OTHER',
      details: { customFields: { Provider: 'Park shuttle', Fare: '$12 each' } },
    },
    {
      collection: eveningTripRef.collection('events'),
      id: 'evening-drive',
      tripId: EVENING_TRIP_ID,
      title: 'Drive to La Conner',
      time: absoluteEventTime(context.now - 10 * HOUR_MS, context.now - 9 * HOUR_MS - 15 * 60_000, eveningTripStart),
      place: { name: 'La Conner', latitude: 48.3918, longitude: -122.4954 },
      transitType: 'DRIVE',
      details: { vehicleInfo: 'Blue hatchback', startLocation: null, endLocation: 'La Conner' },
    },
    {
      collection: eveningTripRef.collection('events'),
      id: 'evening-bike',
      tripId: EVENING_TRIP_ID,
      title: 'Bike back along the dike',
      time: absoluteEventTime(context.now - 4 * HOUR_MS, context.now - 3 * HOUR_MS - 15 * 60_000, eveningTripStart),
      place: { name: 'Fir Island Farm Reserve', latitude: 48.3329, longitude: -122.3835 },
      transitType: 'BIKE',
      details: { operator: null, startLocation: 'Roozengaarde', endLocation: 'Fir Island Farm Reserve' },
    },
    {
      collection: eveningTripRef.collection('events'),
      id: 'evening-ferry',
      tripId: EVENING_TRIP_ID,
      title: 'Ferry to Orcas Island',
      time: absoluteEventTime(startOfToday + DAY_MS + 13 * HOUR_MS, startOfToday + DAY_MS + 14 * HOUR_MS + 30 * 60_000, eveningTripStart),
      place: { name: 'Anacortes Ferry Terminal', latitude: 48.5019, longitude: -122.6792 },
      transitType: 'FERRY',
      details: { operator: 'Washington State Ferries', confirmationCode: 'WSF-20931', departurePort: 'Anacortes Ferry Terminal', arrivalPort: 'Orcas Island' },
    },
  ] as const;

  await Promise.all(
    travelEvents.map((travel) =>
      travel.collection.doc(travel.id).set({
        id: travel.id,
        tripId: travel.tripId,
        eventType: 'TRAVEL',
        outingId: null,
        outingOrder: null,
        ...travel.time,
        title: travel.title,
        locationName: travel.place.name,
        address: null,
        latitude: travel.place.latitude,
        longitude: travel.place.longitude,
        eventDetails: {
          transitType: travel.transitType,
          transitDetails: { notes: null, estimatedTravelTimeMs: null, ...travel.details },
        },
        notes: null,
        attendeeTargetType: 'attendees' in travel ? 'SPECIFIC_MEMBERS' : 'EVERYONE_INCLUDING_FUTURE',
        assignedMemberIds: 'attendees' in travel ? travel.attendees : [],
        venueOpenTime: null,
        venueCloseTime: null,
        arriveByTime: null,
        arriveByNote: null,
        changeHistory: [],
        place: null,
        links: [],
        linkUrl: null,
        linkPreview: null,
        linkKind: null,
        groupLabel: 'groupLabel' in travel ? travel.groupLabel : null,
        stackLabel: 'stackLabel' in travel ? travel.stackLabel : null,
        reminderMinutesBefore: 20,
        reminderEnabled: false,
        reminderId: null,
        isArchived: false,
        archivedBy: null,
        archivedAt: null,
        seenBy: { [alex.uid]: context.now, [taylor.uid]: context.now },
        keepVotes: {},
        createdBy: alex.uid,
        createdAt: joinedAt,
        lastEditedAt: joinedAt,
      }),
    ),
  );

  // Estimates are ranges; the one on the active trip sits on its closed day 0, so a personal expense closing out shows.
  const personalExpenses = [
    { id: 'seed-personal-souvenirs', title: 'Souvenirs for the kids', amount: 64.5 as number | null, amountMin: null as number | null, amountMax: null as number | null, status: 'EXPECTED', category: 'SHOPPING', dayIndex: 2 as number | null, tripId: TRIP_ID },
    { id: 'seed-personal-coffee', title: 'Airport coffee', amount: 12, amountMin: null, amountMax: null, status: 'PAID', category: 'FOOD', dayIndex: 0, tripId: TRIP_ID },
    { id: 'seed-personal-spa', title: 'Spa treatment', amount: 140, amountMin: null, amountMax: null, status: 'EXPECTED', category: 'ACTIVITIES', dayIndex: null, tripId: TRIP_ID },
    { id: 'seed-personal-concert', title: 'Concert tickets', amount: null, amountMin: 40, amountMax: 60, status: 'EXPECTED', category: 'ACTIVITIES', dayIndex: 1, tripId: TRIP_ID },
    { id: 'seed-personal-active-gifts', title: 'Gifts from the harbor shop', amount: null, amountMin: 40, amountMax: 60, status: 'EXPECTED', category: 'SHOPPING', dayIndex: 0, tripId: ACTIVE_TRIP_ID },
  ];
  for (const personalExpense of personalExpenses) {
    await context.firestore
      .doc(`apps/waypoint/personalExpenses/${alex.uid}/items/${personalExpense.id}`)
      .set({
        ...personalExpense,
        currency: 'USD',
        reopenedAt: null,
        customCategoryLabel: null,
        note: null,
        createdAt: context.now,
        lastEditedAt: context.now,
      });
  }

  await context.firestore.doc(`apps/waypoint/personalChecklist/${alex.uid}/items/seed-personal-checklist-gift`).set({
    id: 'seed-personal-checklist-gift',
    tripId: TRIP_ID,
    title: 'Wrap the anniversary gift',
    category: 'PACKING',
    customCategoryLabel: null,
    note: null,
    completeByDayIndex: null,
    dueRule: null,
    eventRemovedAt: null,
    assignedToUids: [],
    isCompleted: false,
    markedCompletedByUid: null,
    markedCompletedAt: null,
    createdBy: alex.uid,
    createdAt: context.now,
    lastEditedAt: context.now,
  });

  // The active trip began yesterday, so day 0 closed at midnight: two expected expenses closed (one with
  // Taylor's early payment, one an estimate priced each) and one put back, which reads Expected again.
  const activeExpenseMemberIds = [alex.uid, taylor.uid];
  const activeExpenses = [
    { id: 'active-expense-atv', title: 'ATV tour', amount: 120 as number | null, amountMin: null as number | null, amountMax: null as number | null, category: 'ACTIVITIES', isPerPerson: false, reopenedAt: null as number | null, earlyPayments: { [taylor.uid]: { toUid: alex.uid, amount: 40, paidAt: context.now - 2 * DAY_MS, isReturned: false, returnedAt: null } } },
    { id: 'active-expense-ferry', title: 'Ferry to the trailhead', amount: null, amountMin: 20, amountMax: 30, category: 'TRANSPORT', isPerPerson: true, reopenedAt: null, earlyPayments: {} },
    { id: 'active-expense-picnic', title: 'Picnic supplies', amount: 45, amountMin: null, amountMax: null, category: 'FOOD', isPerPerson: false, reopenedAt: context.now - HOUR_MS, earlyPayments: {} },
  ];
  for (const activeExpense of activeExpenses) {
    await activeTripRef.collection('expenses').doc(activeExpense.id).set({
      ...activeExpense,
      tripId: ACTIVE_TRIP_ID,
      dayIndex: 0,
      paidAmount: null,
      currency: 'USD',
      payerUid: null,
      status: 'EXPECTED',
      customCategoryLabel: null,
      targetType: 'EVERYONE_CURRENT',
      targetMemberIds: activeExpenseMemberIds,
      splitAmounts: null,
      paidMemberStatus: Object.fromEntries(
        activeExpenseMemberIds.map((uid) => [uid, { isPaid: false, paidAt: null, markedByUid: null, log: [] }]),
      ),
      note: null,
      groupLabel: null,
      linkedTo: null,
      createdBy: alex.uid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  }

  const scaleDocuments = await seedWaypointScaleTrip({
    context,
    tripStart: activeTripStart,
    alexUid: alex.uid,
    taylorUid: taylor.uid,
    jamieUid: jamie.uid,
    timezone: TRIP_TIMEZONE,
  });

  return {
    ...EMPTY_SEED_RESULT,
    firestoreDocuments: 83 + historyDocuments + activeExpenses.length + personalExpenses.length + scaleDocuments,
  };
}
