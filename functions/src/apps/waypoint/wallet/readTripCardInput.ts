import type { DocumentData, Firestore } from 'firebase-admin/firestore';

import type {
  CardEvent,
  CardLeg,
  CardRental,
  CardStay,
  CardTravel,
  TripCardInput,
} from './buildTripCard.js';

const readString = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value : null;
const readNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const readStrings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
const readPartOfDay = (value: unknown) =>
  value === 'MORNING' || value === 'AFTERNOON' || value === 'EVENING'
    ? value
    : null;

/** A person's first name for a card, or `null`: a profile name that is the sign-in email, or empty, is treated as unnamed. */
export function readFirstName(displayName: unknown): string | null {
  if (typeof displayName !== 'string' || displayName.includes('@')) return null;
  return displayName.trim().split(/\s+/)[0] || null;
}

/** An event as the card reads it: titles, times, places and who it is for. Notes, links, marks, votes and history are never read. */
export function readCardEvent(id: string, data: DocumentData): CardEvent {
  const stored = data.travelFromPrevious as DocumentData | null | undefined;
  return {
    id,
    title: readString(data.title) ?? 'Something planned',
    eventType: readString(data.eventType),
    isArchived: data.isArchived === true,
    isPlaceholder: data.isPlaceholder === true,
    dayIndex: readNumber(data.dayIndex),
    endDayIndex: readNumber(data.endDayIndex),
    startTime: readString(data.startTime),
    endTime: readString(data.endTime),
    startAt: readNumber(data.startAt),
    endAt: readNumber(data.endAt),
    partOfDay: readPartOfDay(data.partOfDay),
    timezone: readString(data.timezone),
    endTimezone: readString(data.endTimezone),
    locationName: readString(data.locationName),
    attendeeTargetType: readString(data.attendeeTargetType),
    assignedMemberIds: readStrings(data.assignedMemberIds),
    outingId: readString(data.outingId),
    travelFromPrevious:
      stored &&
      typeof stored === 'object' &&
      readString(stored.fromEventId) !== null
        ? {
            fromEventId: stored.fromEventId as string,
            typedMinutes: readNumber(stored.typedMinutes),
            travelInfoId: readString(stored.travelInfoId),
          }
        : null,
  };
}

/** A stay's name, address and times; its confirmation code, notes and link are never read. */
export function readCardStay(id: string, data: DocumentData): CardStay {
  return {
    id,
    name: readString(data.name) ?? 'Your stay',
    stayType: readString(data.stayType),
    address: typeof data.address === 'string' ? data.address : '',
    checkInDayIndex: readNumber(data.checkInDayIndex),
    checkInTime: readString(data.checkInTime),
    checkOutDayIndex: readNumber(data.checkOutDayIndex),
    checkOutTime: readString(data.checkOutTime),
    checkInTimezone: readString(data.checkInTimezone),
    checkInAt: readNumber(data.checkInAt),
    checkOutAt: readNumber(data.checkOutAt),
  };
}

/** A rental's company, car, pick-up place and times; its confirmation code, notes and terms are never read. */
export function readCardRental(
  id: string,
  data: DocumentData,
): CardRental | null {
  const pickupDayIndex = readNumber(data.pickupDayIndex);
  const returnDayIndex = readNumber(data.returnDayIndex);
  const pickupTime = readString(data.pickupTime);
  const returnTime = readString(data.returnTime);
  if (
    pickupDayIndex === null ||
    returnDayIndex === null ||
    pickupTime === null ||
    returnTime === null
  )
    return null;
  return {
    id,
    name: readString(data.name) ?? 'Rental car',
    vehicle: readString(data.vehicle),
    pickupAddress:
      typeof data.pickupAddress === 'string' ? data.pickupAddress : '',
    pickupDayIndex,
    pickupTime,
    returnDayIndex,
    returnTime,
    timezone: readString(data.timezone),
  };
}

const readEnd = (value: unknown): CardLeg['from'] => {
  const end = value as DocumentData | null | undefined;
  const label = end && typeof end === 'object' ? readString(end.label) : null;
  return label === null
    ? null
    : { label, code: readString((end as DocumentData).code) };
};

/** A journey's legs with airports, flight numbers and times; a leg's confirmation code is never read. */
export function readCardTravel(id: string, data: DocumentData): CardTravel {
  const direction =
    data.direction === 'HOME' || data.direction === 'BETWEEN'
      ? data.direction
      : 'THERE';
  const legs = Array.isArray(data.legs) ? (data.legs as DocumentData[]) : [];
  return {
    id,
    direction,
    way: readString(data.way) ?? 'NOT_SURE',
    travellerIds: readStrings(data.travellerIds),
    createdAt: readNumber(data.createdAt) ?? 0,
    legs: legs.map((leg) => {
      const flight = leg.flight as DocumentData | null | undefined;
      const airline = flight ? readString(flight.airlineIata) : null;
      const number = flight ? readString(flight.flightNumber) : null;
      return {
        from: readEnd(leg.from),
        to: readEnd(leg.to),
        departDayIndex: readNumber(leg.departDayIndex),
        departTime: readString(leg.departTime),
        departZone: readString(leg.departZone),
        arriveDayIndex: readNumber(leg.arriveDayIndex),
        arriveTime: readString(leg.arriveTime),
        arriveZone: readString(leg.arriveZone),
        flightNumber:
          number === null ? null : `${airline ?? ''} ${number}`.trim(),
        operator: readString(leg.operator),
      };
    }),
  };
}

/** Reads what one trip's wallet card may use; null when the trip is gone or has no dates. */
export async function readTripCardInput(
  db: Firestore,
  tripId: string,
): Promise<TripCardInput | null> {
  const tripRef = db.doc(`apps/waypoint/trips/${tripId}`);
  const [trip, events, stays, rentals, travel] = await Promise.all([
    tripRef.get(),
    tripRef.collection('events').get(),
    tripRef.collection('stays').get(),
    tripRef.collection('rentals').get(),
    tripRef.collection('travelInfo').get(),
  ]);
  const data = trip.data();
  if (
    !data ||
    typeof data.startDate !== 'number' ||
    typeof data.endDate !== 'number'
  )
    return null;
  const memberUids =
    data.members && typeof data.members === 'object'
      ? Object.keys(data.members)
      : [];
  const profiles = await Promise.all(
    memberUids.map((uid) =>
      db
        .doc(`users/${uid}`)
        .get()
        .catch(() => null),
    ),
  );
  return {
    tripId,
    trip: {
      title: readString(data.title) ?? 'Your trip',
      startDate: data.startDate,
      endDate: data.endDate,
      timezone: readString(data.timezone) ?? 'UTC',
      memberUids,
      sharedAlbumUrl: readString(data.sharedAlbumUrl),
    },
    events: events.docs.map((doc) => readCardEvent(doc.id, doc.data())),
    stays: stays.docs.map((doc) => readCardStay(doc.id, doc.data())),
    rentals: rentals.docs.flatMap((doc) => {
      const rental = readCardRental(doc.id, doc.data());
      return rental ? [rental] : [];
    }),
    travelInfos: travel.docs.map((doc) => readCardTravel(doc.id, doc.data())),
    firstNames: Object.fromEntries(
      memberUids.map((uid, index) => [
        uid,
        readFirstName(profiles[index]?.get('displayName')),
      ]),
    ),
  };
}
