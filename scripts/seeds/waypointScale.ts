import type { Firestore } from 'firebase-admin/firestore';

import type { SeedContext } from './types.ts';
import { buildHistoryEntries, type HistoryStep } from './waypointHistory.ts';

const DAY_MS = 86_400_000;
const TRIP_ID = 'seed-waypoint-trip-scale';
const INVITE_CODE = 'BIGGROUP';
const TRIP_DAYS = 14;
const GUEST_COUNT = 117;

const FIRST_NAMES = ['Ava', 'Ben', 'Chloe', 'Dmitri', 'Elena', 'Farid', 'Grace', 'Hiro', 'Isla', 'Jonas', 'Kira', 'Liam', 'Maya', 'Noah', 'Olivia', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tara', 'Uma', 'Victor', 'Wen', 'Xavier', 'Yara', 'Zane'];
const LAST_NAMES = ['Martinez', 'Okafor', 'Nguyen', 'Ivanov', 'Rossi', 'Haddad', 'Kim', 'Tanaka', 'Murphy', 'Weber', 'Patel', 'Oconnor', 'Singh', 'Cohen', 'Brandt', 'Raman', 'Foster', 'Alvarez', 'Whitaker', 'Lindqvist'];
const CHECKLIST_CATEGORIES = ['DOCUMENTS', 'PACKING', 'BOOKINGS', 'LOGISTICS', 'OTHER'] as const;
const CHECKLIST_LABELS = ['Gifts', 'Rain gear'];
const EXPENSE_CATEGORIES = ['FOOD', 'TRANSPORT', 'LODGING', 'ACTIVITIES', 'SHOPPING'] as const;
const CUISINES = ['Ramen', 'Tacos', 'Seafood', 'Pizza', 'Thai', 'Brunch', 'BBQ', 'Dim sum'];
const PLACES = ['Pike Place Market', 'Discovery Park', 'Gas Works Park', 'Chihuly Garden', 'Kerry Park', 'Ballard Locks', 'Green Lake', 'Alki Beach', 'Space Needle', 'Museum of Pop Culture'];
const pad = (value: number) => String(value).padStart(2, '0');

interface ScaleInput {
  context: SeedContext;
  tripStart: number;
  alexUid: string;
  taylorUid: string;
  jamieUid: string;
  timezone: string;
}

const chunk = <T,>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

async function writeAll(firestore: Firestore, writes: { path: string; data: Record<string, unknown> }[]) {
  for (const group of chunk(writes, 400)) {
    const batch = firestore.batch();
    group.forEach(({ path, data }) => batch.set(firestore.doc(path), data));
    await batch.commit();
  }
}

/** Seeds a deliberately oversized trip (120 members, a live timeline, 250 expenses of which 150 are expected and 75 of those closed) for scale checks; returns the documents written. Emulators only. */
export async function seedWaypointScaleTrip({ context, tripStart, alexUid, taylorUid, jamieUid, timezone }: ScaleInput) {
  const firestore = context.firestore;
  const joinedAt = context.now - DAY_MS;
  const tripPath = `apps/waypoint/trips/${TRIP_ID}`;
  const guests = Array.from({ length: GUEST_COUNT }, (_, index) => {
    const uid = `seed-scale-guest-${index}`;
    const first = FIRST_NAMES[index % FIRST_NAMES.length];
    const last = LAST_NAMES[(index * 7) % LAST_NAMES.length];
    return { uid, displayName: `${first} ${last}`, email: `${first}.${last}.${index}@example.test`.toLowerCase() };
  });
  const memberUids = [alexUid, taylorUid, jamieUid, ...guests.map((guest) => guest.uid)];
  const roles = ['EDITOR', 'EDITOR', 'COMMENTER', 'VIEWER'] as const;
  const members = Object.fromEntries(
    memberUids.map((uid, index) => [
      uid,
      {
        uid,
        role: uid === alexUid ? 'ADMIN' : uid === taylorUid ? 'EDITOR' : uid === jamieUid ? 'COMMENTER' : roles[index % roles.length],
        joinedAt,
      },
    ]),
  );
  const pickMember = (index: number) => memberUids[index % memberUids.length];

  const writes: { path: string; data: Record<string, unknown> }[] = [];
  const add = (path: string, data: Record<string, unknown>) => writes.push({ path, data });

  guests.forEach((guest) => {
    add(`users/${guest.uid}`, { uid: guest.uid, email: null, displayName: guest.displayName, photoURL: '', isAdmin: false });
    add(`userContacts/${guest.uid}`, { uid: guest.uid, email: guest.email, updatedAt: Date.now() });
  });

  add(tripPath, {
    id: TRIP_ID,
    title: 'Big Group Reunion (scale test)',
    coverImageUrl: null,
    startDate: tripStart,
    endDate: tripStart + (TRIP_DAYS - 1) * DAY_MS,
    timeModel: 'RELATIVE',
    timezone,
    defaultCurrency: null,
    isArchived: false,
    members,
    inviteCode: INVITE_CODE,
    sharedAlbumUrl: null,
    sharedAlbumSetByUid: null,
    sharedAlbumSetAt: null,
    city: null,
    noExpenseKeys: [],
    checklistLabels: CHECKLIST_LABELS,
    stayCriteria: [],
    watchedMeals: null,
    areDatesTentative: false,
    planningStartedAt: null,
    planningStartedBy: null,
    dateShiftStatus: null,
    createdBy: alexUid,
    createdAt: joinedAt,
    lastEditedAt: context.now,
  });
  add(`apps/waypoint/inviteCodes/${INVITE_CODE}`, { tripId: TRIP_ID, title: 'Big Group Reunion (scale test)' });

  const base = { tripId: TRIP_ID, createdBy: alexUid, createdAt: joinedAt, lastEditedAt: context.now };

  Array.from({ length: TRIP_DAYS * 12 }, (_, index) => index).forEach((index) => {
    const day = Math.floor(index / 12);
    const slot = index % 12;
    const minutes = 7 * 60 + slot * 75;
    const start = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    const end = `${pad(Math.floor((minutes + 60) / 60) % 24)}:${pad((minutes + 60) % 60)}`;
    const kind = ['DINING', 'ACTIVITY', 'TRAVEL', 'FREE_TIME'][slot % 4];
    const id = `scale-event-${index}`;
    const place = PLACES[index % PLACES.length];
    const stack = kind === 'TRAVEL' && slot < 4 ? `Arrivals day ${day + 1}` : null;
    add(`${tripPath}/events/${id}`, {
      ...base,
      id,
      eventType: kind,
      dayIndex: day,
      endDayIndex: day,
      startAt: null,
      endAt: null,
      startTime: start,
      endTime: end,
      timezone: null,
      endTimezone: null,
      title: kind === 'DINING' ? `${CUISINES[index % CUISINES.length]} near ${place}` : kind === 'TRAVEL' ? `Shuttle ${index} to ${place}` : `${place} visit`,
      locationName: place,
      address: 'Seattle, WA',
      latitude: 47.6 + (index % 10) / 100,
      longitude: -122.33 - (index % 10) / 100,
      eventDetails:
        kind === 'DINING'
          ? { mealType: 'LUNCH', cuisines: [CUISINES[index % CUISINES.length]] }
          : kind === 'TRAVEL'
            ? { transitType: 'DRIVE', transitDetails: { startLocation: null, endLocation: null, notes: null, estimatedTravelTimeMs: null } }
            : kind === 'ACTIVITY'
              ? { settings: ['OUTDOOR'] }
              : {},
      notes: index % 5 === 0 ? 'Meet at the front entrance. Bring a layer.' : null,
      attendeeTargetType: index % 3 === 0 ? 'SPECIFIC_MEMBERS' : 'EVERYONE_CURRENT',
      assignedMemberIds: index % 3 === 0 ? memberUids.filter((_, memberIndex) => memberIndex % 4 === index % 4) : memberUids,
      venueOpenTime: null,
      venueCloseTime: null,
      arriveByTime: null,
      arriveByNote: null,
      changeHistory: [],
      place: null,
      linkUrl: null,
      linkPreview: null,
      linkKind: null,
      groupLabel: stack,
      stackLabel: stack,
      outingId: null,
      outingOrder: null,
      reminderMinutesBefore: 20,
      reminderEnabled: false,
      reminderId: null,
      isArchived: false,
      archivedBy: null,
      archivedAt: null,
      seenBy: {},
      keepVotes: {},
    });
  });

  // 40 other options spread over the events, a third of them with votes from guests.
  Array.from({ length: 40 }, (_, index) => index).forEach((index) => {
    const id = `scale-option-${index}`;
    const eventIndex = index * 11;
    const place = PLACES[(eventIndex + 3) % PLACES.length];
    add(`${tripPath}/eventOptions/${id}`, {
      ...base,
      id,
      eventId: `scale-event-${eventIndex}`,
      title: `${place} instead`,
      locationName: place,
      address: null,
      latitude: null,
      longitude: null,
      place: null,
      dayIndex: null,
      startTime: index % 4 === 0 ? '18:30' : null,
      endTime: null,
      startAt: null,
      endAt: null,
      note: null,
      votes:
        index % 3 === 0
          ? Object.fromEntries(guests.slice(index, index + 3).map((guest, vote) => [guest.uid, joinedAt + vote * 60_000]))
          : {},
      ideaId: null,
      createdBy: guests[index % guests.length].uid,
    });
  });

  const outingDay = Math.floor(TRIP_DAYS / 2);
  add(`${tripPath}/events/scale-outing-1`, {
    ...base,
    id: 'scale-outing-1',
    eventType: 'OUTING',
    customTypeLabel: null,
    dayIndex: outingDay,
    endDayIndex: outingDay,
    startAt: null,
    endAt: null,
    startTime: '10:00',
    partOfDay: null,
    endTime: '16:00',
    timezone: null,
    endTimezone: null,
    title: 'Pike Place and the waterfront (scale test)',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    eventDetails: null,
    notes: null,
    attendeeTargetType: 'EVERYONE_CURRENT',
    assignedMemberIds: memberUids,
    venueOpenTime: null,
    venueCloseTime: null,
    arriveByTime: null,
    arriveByNote: null,
    changeHistory: [],
    place: null,
    linkUrl: null,
    linkPreview: null,
    linkKind: null,
    groupLabel: null,
    stackLabel: null,
    outingId: null,
    outingOrder: null,
    reminderMinutesBefore: 20,
    reminderEnabled: false,
    reminderId: null,
    isArchived: false,
    archivedBy: null,
    archivedAt: null,
    seenBy: {},
    keepVotes: {},
  });
  Array.from({ length: 10 }, (_, index) => index).forEach((index) => {
    const id = `scale-outing-1-stop-${index + 1}`;
    const minutes = 10 * 60 + index * 36;
    add(`${tripPath}/events/${id}`, {
      ...base,
      id,
      eventType: 'ACTIVITY',
      customTypeLabel: null,
      dayIndex: outingDay,
      endDayIndex: outingDay,
      startAt: null,
      endAt: null,
      startTime: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`,
      partOfDay: null,
      endTime: null,
      timezone: null,
      endTimezone: null,
      title: `Stop ${index + 1} on the waterfront`,
      locationName: PLACES[index % PLACES.length],
      address: 'Seattle, WA',
      latitude: 47.6 + index / 100,
      longitude: -122.33 - index / 100,
      eventDetails: { settings: ['OUTDOOR'] },
      notes: null,
      attendeeTargetType: 'EVERYONE_CURRENT',
      assignedMemberIds: memberUids,
      venueOpenTime: null,
      venueCloseTime: null,
      arriveByTime: null,
      arriveByNote: null,
      changeHistory: [],
      place: null,
      linkUrl: null,
      linkPreview: null,
      linkKind: null,
      groupLabel: null,
      stackLabel: null,
      outingId: 'scale-outing-1',
      outingOrder: index,
      reminderMinutesBefore: 20,
      reminderEnabled: false,
      reminderId: null,
      isArchived: false,
      archivedBy: null,
      archivedAt: null,
      seenBy: {},
      keepVotes: {},
    });
  });

  Array.from({ length: 60 }, (_, index) => index).forEach((index) => {
    const checkIn = index % (TRIP_DAYS - 2);
    const id = `scale-stay-${index}`;
    add(`${tripPath}/stays/${id}`, {
      ...base,
      id,
      name: `${['Lakeside', 'Harbor', 'Summit', 'Cedar', 'Willow'][index % 5]} ${['Lodge', 'Suites', 'Inn', 'Cabin'][index % 4]} ${index + 1}`,
      stayType: ['HOTEL', 'RENTAL', 'FRIEND_FAMILY', 'OTHER'][index % 4],
      address: `${100 + index} Evergreen Way, Seattle, WA`,
      latitude: 47.6 + (index % 20) / 100,
      longitude: -122.3 - (index % 20) / 100,
      checkInAt: null,
      checkOutAt: null,
      plannedArrivalAt: null,
      plannedDepartureAt: null,
      checkInDayIndex: checkIn,
      checkInTime: '15:00',
      checkOutDayIndex: checkIn + 2,
      checkOutTime: '11:00',
      plannedArrivalDayIndex: checkIn,
      plannedArrivalTime: '15:00',
      plannedDepartureDayIndex: checkIn + 2,
      plannedDepartureTime: '11:00',
      checkInTimezone: null,
      confirmationCode: index % 2 === 0 ? `SC-${1000 + index}` : null,
      notes: index % 3 === 0 ? 'Late check-in is fine. Text the host from the lobby.' : null,
      place: null,
      linkUrl: null,
      linkPreview: null,
      changeHistory: [],
      seenBy: {},
    });
  });

  Array.from({ length: 30 }, (_, index) => index).forEach((index) => {
    const id = `scale-rental-${index}`;
    const pickup = index % (TRIP_DAYS - 3);
    add(`${tripPath}/rentals/${id}`, {
      ...base,
      id,
      rentalType: 'CAR',
      name: ['Hertz', 'Avis', 'Enterprise', 'Budget', 'Sixt'][index % 5],
      vehicle: ['Toyota RAV4 or similar', 'Ford Transit van', 'Honda Odyssey'][index % 3],
      pickupAddress: 'Seattle-Tacoma International Airport Rental Car Facility, SeaTac, WA',
      pickupLatitude: 47.4436,
      pickupLongitude: -122.3009,
      pickupPlace: null,
      returnAddress: null,
      returnLatitude: null,
      returnLongitude: null,
      returnPlace: null,
      pickupDayIndex: pickup,
      pickupTime: '10:00',
      returnDayIndex: pickup + 3,
      returnTime: '16:00',
      timezone: null,
      confirmationCode: `R-${7000 + index}`,
      notes: null,
      linkUrl: null,
      linkPreview: null,
    });
  });

  Array.from({ length: 250 }, (_, index) => index).forEach((index) => {
    const id = `scale-check-${index}`;
    const isCompleted = index % 4 === 0;
    add(`${tripPath}/checklist/${id}`, {
      ...base,
      id,
      title: `${['Confirm', 'Pack', 'Book', 'Print', 'Email'][index % 5]} ${['passports', 'rain jackets', 'group dinner', 'tickets', 'shuttle times', 'snacks', 'chargers'][index % 7]} (${index + 1})`,
      category: CHECKLIST_CATEGORIES[index % CHECKLIST_CATEGORIES.length],
      customCategoryLabel: index % 10 === 4 ? CHECKLIST_LABELS[Math.floor(index / 10) % 2] : null,
      note: index % 6 === 0 ? 'Double-check with the group before the trip starts.' : null,
      completeByDayIndex: index % TRIP_DAYS,
      dueRule: 'DAY',
      eventRemovedAt: null,
      assignedToUids: [pickMember(index), pickMember(index + 3)],
      isCompleted,
      markedCompletedByUid: isCompleted ? alexUid : null,
      markedCompletedAt: isCompleted ? context.now - 1_800_000 : null,
      // Every "Book …" to-do belongs to one of the day's activities (slots 1, 5 and 9), so the Timeline's to-do tabs have work to do.
      linkedTo: index % 5 === 2 ? { kind: 'EVENT', id: `scale-event-${(Math.floor(index / 5) % TRIP_DAYS) * 12 + [1, 5, 9][index % 3]}` } : null,
    });
  });

  Array.from({ length: 60 }, (_, index) => index).forEach((index) => {
    const id = `scale-idea-${index}`;
    const isRestaurant = index % 2 === 0;
    add(`${tripPath}/ideas/${id}`, {
      id,
      tripId: TRIP_ID,
      ideaType: isRestaurant ? 'RESTAURANT' : 'ACTIVITY',
      title: isRestaurant ? `${CUISINES[index % CUISINES.length]} at ${PLACES[index % PLACES.length]}` : `${PLACES[index % PLACES.length]} walk`,
      linkUrl: null,
      notes: null,
      stay: null,
      ideaDetails: isRestaurant
        ? { cuisines: [CUISINES[index % CUISINES.length]], suggestedDays: [index % TRIP_DAYS], suggestedTimeBlocks: ['EVENING'] }
        : { settings: ['OUTDOOR'], suggestedDays: [index % TRIP_DAYS], suggestedTimeBlocks: ['MORNING'] },
      addedByUid: pickMember(index),
      voterUids: memberUids.filter((_, memberIndex) => memberIndex % (index + 2) === 0),
      convertedToEntityId: null,
      createdAt: context.now - (index % 9) * DAY_MS,
      lastEditedAt: context.now - (index % 9) * DAY_MS,
    });
  });

  const paidStatus = Object.fromEntries(memberUids.map((uid) => [uid, { isPaid: false, paidAt: null, markedByUid: null, log: [] }]));
  Array.from({ length: 150 }, (_, index) => index).forEach((index) => {
    const id = `scale-expense-${index}`;
    const isPaid = index % 3 !== 0;
    const isRange = !isPaid && index % 2 === 0;
    const isCustomSplit = isPaid && index % 5 === 1 && index % 7 !== 0;
    const amount = 40 + (index % 17) * 12;
    const splitUids = Array.from(new Set([alexUid, taylorUid, pickMember(index + 3), pickMember(index + 8)]));
    const firstCents = Math.round(amount * 40);
    const restCount = splitUids.length - 1;
    const baseRestCents = Math.floor((amount * 100 - firstCents) / restCount);
    const shareCents = splitUids.map((_, position) =>
      position === 0 ? firstCents : position === restCount ? amount * 100 - firstCents - baseRestCents * (restCount - 1) : baseRestCents,
    );
    const payerUid = isPaid ? (isCustomSplit ? alexUid : pickMember(index)) : null;
    // Some paid expenses carry marks with history (one marked by the payer, one flipped back) so the payer's list is seen at 120 people.
    const memberStatus =
      payerUid !== null && (index % 4 === 1 || index === 2)
        ? Object.fromEntries(
            memberUids.map((uid, position) => {
              if (uid === payerUid) {
                return [uid, paidStatus[uid]];
              }
              if (position % 5 === 2) {
                const byUid = position % 10 === 2 ? payerUid : uid;
                return [uid, { isPaid: true, paidAt: context.now - 3_600_000, markedByUid: byUid, log: [{ isPaid: true, byUid, at: context.now - 3_600_000, isReset: false }] }];
              }
              if (position % 11 === 3) {
                return [uid, { isPaid: false, paidAt: null, markedByUid: null, log: [{ isPaid: true, byUid: uid, at: context.now - 7_200_000, isReset: false }, { isPaid: false, byUid: payerUid, at: context.now - 3_600_000, isReset: false }] }];
              }
              return [uid, paidStatus[uid]];
            }),
          )
        : paidStatus;
    add(`${tripPath}/expenses/${id}`, {
      id,
      tripId: TRIP_ID,
      dayIndex: index % TRIP_DAYS,
      title: `${['Dinner', 'Shuttle', 'Tickets', 'Groceries', 'Parking', 'Boat tour'][index % 6]} #${index + 1}`,
      amount: isRange ? null : amount,
      amountMin: isRange ? 100 : null,
      amountMax: isRange ? 180 : null,
      paidAmount: null,
      currency: 'USD',
      isPerPerson: index % 7 === 0,
      payerUid,
      status: isPaid ? 'PAID' : 'EXPECTED',
      category: EXPENSE_CATEGORIES[index % EXPENSE_CATEGORIES.length],
      customCategoryLabel: null,
      targetType: isCustomSplit ? 'SPECIFIC_MEMBERS' : 'EVERYONE_CURRENT',
      targetMemberIds: isCustomSplit ? splitUids : memberUids,
      splitAmounts: isCustomSplit ? Object.fromEntries(splitUids.map((uid, position) => [uid, shareCents[position] / 100])) : null,
      paidMemberStatus: memberStatus,
      earlyPayments: !isPaid && index % 6 === 0 ? { [taylorUid]: { toUid: alexUid, amount: 2, paidAt: context.now - 3_600_000, isReturned: false, returnedAt: null } } : {},
      note: null,
      groupLabel: index % 10 === 0 ? `Day ${(index % TRIP_DAYS) + 1} meals` : null,
      linkedTo: index % 4 === 0 ? { kind: 'EVENT', id: `scale-event-${index}` } : null,
      reopenedAt: null,
      createdBy: alexUid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  });

  // Closed ones: days outside the trip that ended before the trip's first midnight, so about 30 are closed across four days and 8 more sit on day 0.
  const closedCount = 38;
  const closedMemberStatus = Object.fromEntries(memberUids.map((uid) => [uid, { isPaid: false, paidAt: null, markedByUid: null, log: [] }]));
  Array.from({ length: closedCount }, (_, index) => index).forEach((index) => {
    const id = `scale-closed-expense-${index}`;
    const isRange = index % 3 === 0;
    add(`${tripPath}/expenses/${id}`, {
      id,
      tripId: TRIP_ID,
      dayIndex: index < 30 ? -3 + (index % 4) : 0,
      title: `${['Deposit', 'Tour', 'Shuttle', 'Tasting'][index % 4]} (closed) #${index + 1}`,
      amount: isRange ? null : 60 + (index % 9) * 10,
      amountMin: isRange ? 100 : null,
      amountMax: isRange ? 180 : null,
      paidAmount: null,
      currency: 'USD',
      isPerPerson: index % 5 === 0,
      payerUid: null,
      status: 'EXPECTED',
      category: EXPENSE_CATEGORIES[index % EXPENSE_CATEGORIES.length],
      customCategoryLabel: null,
      targetType: 'EVERYONE_CURRENT',
      targetMemberIds: memberUids,
      splitAmounts: null,
      paidMemberStatus: closedMemberStatus,
      earlyPayments: {},
      note: null,
      groupLabel: null,
      linkedTo: null,
      reopenedAt: null,
      createdBy: index % 4 === 0 ? taylorUid : alexUid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  });

  // Expected ones with no payer: the first 37 closed (days before the trip), the rest still open on later days. Half are ranges; scale-expected-0 has an early payment not yet returned.
  Array.from({ length: 62 }, (_, index) => index).forEach((index) => {
    const id = `scale-expected-${index}`;
    const isRange = index % 2 === 0;
    add(`${tripPath}/expenses/${id}`, {
      id,
      tripId: TRIP_ID,
      dayIndex: index < 37 ? -3 + (index % 4) : 1 + (index % (TRIP_DAYS - 1)),
      title: `${['Boat tour', 'Groceries', 'Tickets', 'Parking', 'Dinner'][index % 5]} (expected) #${index + 1}`,
      amount: isRange ? null : 30 + (index % 11) * 8,
      amountMin: isRange ? 40 + (index % 5) * 10 : null,
      amountMax: isRange ? 90 + (index % 5) * 10 : null,
      paidAmount: null,
      currency: 'USD',
      isPerPerson: index % 12 === 1,
      payerUid: null,
      status: 'EXPECTED',
      category: EXPENSE_CATEGORIES[index % EXPENSE_CATEGORIES.length],
      customCategoryLabel: null,
      targetType: 'EVERYONE_CURRENT',
      targetMemberIds: memberUids,
      splitAmounts: null,
      paidMemberStatus: closedMemberStatus,
      earlyPayments:
        index === 0 ? { [taylorUid]: { toUid: alexUid, amount: 2, paidAt: context.now - 3_600_000, isReturned: false, returnedAt: null } } : {},
      note: null,
      groupLabel: null,
      linkedTo: null,
      reopenedAt: null,
      createdBy: index % 10 === 3 ? taylorUid : alexUid,
      createdAt: joinedAt,
      lastEditedAt: context.now,
    });
  });

  Array.from({ length: 2 }).forEach((_, index) => {
    add(`apps/waypoint/personalExpenses/${alexUid}/items/scale-personal-closed-${index}`, {
      id: `scale-personal-closed-${index}`,
      tripId: TRIP_ID,
      dayIndex: -1 - index,
      title: `${['Museum entry', 'Late snack'][index]} (closed)`,
      amount: null,
      amountMin: 12 + index * 6,
      amountMax: 24 + index * 6,
      currency: 'USD',
      status: 'EXPECTED',
      category: EXPENSE_CATEGORIES[index % EXPENSE_CATEGORIES.length],
      customCategoryLabel: null,
      note: null,
      reopenedAt: null,
      createdAt: joinedAt,
      lastEditedAt: joinedAt,
    });
  });

  Array.from({ length: 12 }).forEach((_, index) => {
    add(`apps/waypoint/personalExpenses/${alexUid}/items/scale-personal-${index}`, {
      id: `scale-personal-${index}`,
      tripId: TRIP_ID,
      dayIndex: index % TRIP_DAYS,
      title: `${['Souvenirs', 'Coffee run', 'Sunscreen', 'Taxi home'][index % 4]} #${index + 1}`,
      amount: null,
      amountMin: 8 + (index % 5) * 9,
      amountMax: 20 + (index % 5) * 9,
      currency: 'USD',
      status: 'EXPECTED',
      category: EXPENSE_CATEGORIES[index % EXPENSE_CATEGORIES.length],
      customCategoryLabel: null,
      note: null,
      reopenedAt: null,
      createdAt: joinedAt,
      lastEditedAt: joinedAt,
    });
  });

  const scaleEnd = (label: string, code: string | null) => ({ label, code, placeId: null, latitude: null, longitude: null });
  const scaleJourney = (index: number, direction: 'THERE' | 'HOME', way: string, travellerIds: string[], kind: 'FLIGHT' | 'DRIVE', when: { day: number; time: string } | null) => {
    const id = `scale-travel-${index}`;
    const isFlight = kind === 'FLIGHT';
    const place = direction === 'THERE' ? { from: scaleEnd(isFlight ? 'Denver' : 'Portland', isFlight ? 'DEN' : null), to: scaleEnd(isFlight ? 'Seattle-Tacoma' : 'Seattle', isFlight ? 'SEA' : null) } : { from: scaleEnd(isFlight ? 'Seattle-Tacoma' : 'Seattle', isFlight ? 'SEA' : null), to: scaleEnd(isFlight ? 'Denver' : 'Portland', isFlight ? 'DEN' : null) };
    const number = String(100 + index * 7);
    add(`${tripPath}/travelInfo/${id}`, {
      id,
      tripId: TRIP_ID,
      direction,
      way,
      travellerIds,
      legs:
        when === null
          ? []
          : [
              {
                id: `${id}-leg`,
                kind,
                ...place,
                departDayIndex: direction === 'HOME' ? when.day : null,
                departTime: direction === 'HOME' ? when.time : null,
                departZone: null,
                arriveDayIndex: direction === 'THERE' ? when.day : null,
                arriveTime: direction === 'THERE' ? when.time : null,
                arriveZone: null,
                flight: isFlight ? { airlineIata: 'AS', flightNumber: number, flightKey: `AS${number}` } : null,
                operator: null,
                confirmationCode: null,
              },
            ],
      betweenStops: null,
      createdBy: travellerIds[0],
      createdAt: joinedAt,
      lastEditedAt: joinedAt,
    });
  };
  // Guests 0-4 land on day 0 (a day that folds to "N arriving"), 5-8 share one car; the rest spread over the trip.
  guests.slice(0, 5).forEach((guest, index) => scaleJourney(index, 'THERE', 'FLYING', [guest.uid], 'FLIGHT', { day: 0, time: `${pad(9 + index * 2)}:${pad(index * 10)}` }));
  scaleJourney(5, 'THERE', 'DRIVING', guests.slice(5, 9).map((guest) => guest.uid), 'DRIVE', { day: 0, time: '16:30' });
  guests.slice(9, 20).forEach((guest, index) => scaleJourney(6 + index, 'THERE', index % 3 === 0 ? 'DRIVING' : 'FLYING', [guest.uid], index % 3 === 0 ? 'DRIVE' : 'FLIGHT', { day: 1 + (index % 3), time: `${pad(8 + index)}:15` }));
  guests.slice(20, 30).forEach((guest, index) => scaleJourney(17 + index, 'HOME', 'FLYING', [guest.uid], 'FLIGHT', { day: TRIP_DAYS - 1 - (index % 2), time: `${pad(7 + index)}:40` }));
  scaleJourney(27, 'HOME', 'DRIVING', guests.slice(30, 34).map((guest) => guest.uid), 'DRIVE', { day: TRIP_DAYS - 1, time: '12:00' });
  scaleJourney(28, 'HOME', 'NOT_SURE', [guests[34].uid], 'FLIGHT', null);
  scaleJourney(29, 'THERE', 'LIVES_THERE', [guests[35].uid], 'DRIVE', null);

  // 2,000 History entries over the last three days, every item's chain worked back from its current fields.
  const HISTORY_ENTRIES = 2000;
  const shiftClock = (value: unknown, minutes: number) => {
    const [hours, mins] = String(value).split(':').map(Number);
    return `${pad(Math.floor((hours * 60 + mins + minutes) / 60) % 24)}:${pad((hours * 60 + mins + minutes) % 60)}`;
  };
  const historyDocs = writes.flatMap(({ path, data }) => {
    const [, , , , collection] = path.split('/');
    return path.startsWith(`${tripPath}/`) && ['events', 'stays', 'rentals'].includes(collection) ? [{ collection, data }] : [];
  });
  const stepsFor = (collection: string, count: number, itemIndex: number): HistoryStep[] =>
    Array.from({ length: count }, (_, step): HistoryStep => {
      const at = context.now - 3 * DAY_MS + Math.floor(((step * historyDocs.length + itemIndex) / HISTORY_ENTRIES) * 3 * DAY_MS);
      const by = (itemIndex + step) % 2 === 0 ? alexUid : taylorUid;
      if (step === 0) return { change: 'ADDED', at, by };
      if (collection === 'events') {
        return {
          change: 'CHANGED',
          at,
          by,
          back: (after) => (step % 2 === 1 ? { startTime: shiftClock(after.startTime, -30), endTime: shiftClock(after.endTime, -30) } : { title: `${after.title} (draft)` }),
        };
      }
      return {
        change: 'CHANGED',
        at,
        by,
        back: (after) => (collection === 'stays' ? { checkInTime: after.checkInTime === '15:00' ? '16:00' : '15:00' } : { pickupTime: shiftClock(after.pickupTime, -30) }),
      };
    });
  const historyEntries = buildHistoryEntries(
    TRIP_ID,
    historyDocs.map(({ collection, data }, itemIndex) => ({
      itemKind: collection === 'events' ? ('EVENT' as const) : collection === 'stays' ? ('STAY' as const) : ('RENTAL' as const),
      itemId: String(data.id),
      current: data,
      steps: stepsFor(collection, Math.floor(HISTORY_ENTRIES / historyDocs.length) + (itemIndex < HISTORY_ENTRIES % historyDocs.length ? 1 : 0), itemIndex),
    })),
    (index) => `scale-history-${index}`,
  );
  historyEntries.forEach((entry) => add(`${tripPath}/history/${entry.id}`, entry));

  await writeAll(firestore, writes);

  return writes.length;
}
