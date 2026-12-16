import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

import { canOpenApp } from '../../../appAccess.js';
import type {
  LiveQueryRequest,
  LiveQueryResult,
  SourceAdapter,
  SourceCtx,
  SyncPageRequest,
  SyncPageResult,
} from '../../../connections/registry.js';
import { dayRangeMs } from '../../../connections/liveDay.js';
import { zonedDateTimeToEpoch } from '../../../notifications/zonedTime.js';
import {
  MAX_RECORDS_PER_CATEGORY,
  SHARED_RECORD_KEYS,
  type SharedRecord,
} from '../../../vendor/connectionsContract.js';
import { computeBalance, readExpense } from './balances.js';
import { WAYPOINT_SHARES } from './manifest.js';

const readManifest = () => {
  const [declared] = WAYPOINT_SHARES.shares;
  if (!declared) throw new Error('Waypoint declares nothing to share.');
  return declared;
};

const manifest = readManifest();

const DAY_MS = 86_400_000;
const TRIP_LIMIT = 100;
const DOC_LIMIT = 500;
// A plan may be dated this many days before the first day or after the last.
const DAYS_OUTSIDE_TRIP = 3;
const DETAIL_CHARS = 120;
const NAME_CHARS = 60;
// The trip's rules and the app's tag field hold the same two caps.
const TAG_CHARS = 24;
const TAG_LIMIT = 3;
const TAGS_SCOPE = 2;
const LISTED_NAMES = 3;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const EMPTY_RECORD: SharedRecord = {
  sourceRef: '',
  kind: 'event',
  title: '',
  subtitle: null,
  detail: null,
  startAt: null,
  endAt: null,
  isAllDay: false,
  dueAt: null,
  timeZone: null,
  placeLabel: null,
  amountCents: null,
  currency: null,
  sourceUpdatedAt: null,
  extra: {},
};

type RecordFields = Pick<SharedRecord, 'sourceRef' | 'kind' | 'title'> &
  Partial<SharedRecord>;

/** The only way a record leaves: exactly the contract's keys, nothing the source added. */
const toRecord = (fields: RecordFields): SharedRecord => {
  const full: SharedRecord = { ...EMPTY_RECORD, ...fields };
  return Object.fromEntries(
    SHARED_RECORD_KEYS.map((key) => [key, full[key]]),
  ) as unknown as SharedRecord;
};

const readText = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const readNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const clip = (value: string, chars: number) =>
  value.length > chars ? `${value.slice(0, chars - 1)}…` : value;

const readIds = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];

interface CategoryRead {
  records: SharedRecord[];
  isFull: boolean;
}

interface Trip {
  id: string;
  ref: FirebaseFirestore.DocumentReference;
  title: string;
  startDate: number;
  endDate: number;
  isRelative: boolean;
  zone: string | null;
  city: string | null;
  currency: string | null;
  updatedAt: number | null;
  tags: string[];
}

interface Moment {
  at: number;
  isAllDay: boolean;
  zone: string | null;
}

const TRIP_FIELDS = [
  'title',
  'startDate',
  'endDate',
  'timeModel',
  'timezone',
  'city.name',
  'defaultCurrency',
  'isArchived',
  'lastEditedAt',
  'tags',
];

const TRAVELER_TRIP_LIMIT = 3;

/** A name is shared only when it reads as one: a profile named with the person's email is left out. */
const toTravelerName = (displayName: unknown) =>
  typeof displayName === 'string' &&
  !displayName.includes('@') &&
  displayName.trim() !== ''
    ? displayName.trim()
    : null;

/** The other members of the person's trips, one record each however many trips they share. */
const syncTravelers = async (
  firestore: Firestore,
  uid: string,
): Promise<CategoryRead> => {
  const read = await readTrips(firestore, uid, 0, ['members']);
  const tripsByPerson = new Map<string, string[]>();
  read.docs.forEach((doc) => {
    const title = readText(doc.get('title'));
    if (title === null || doc.get('isArchived') === true) return;
    Object.keys((doc.get('members') ?? {}) as Record<string, unknown>)
      .filter((member) => member !== uid)
      .forEach((member) =>
        tripsByPerson.set(member, [
          ...(tripsByPerson.get(member) ?? []),
          title,
        ]),
      );
  });
  const ids = Array.from(tripsByPerson.keys());
  if (ids.length === 0) return { records: [], isFull: read.isFull };
  const snapshots = await firestore
    .getAll(...ids.map((id) => firestore.doc(`users/${id}`)), {
      fieldMask: ['displayName'],
    })
    .catch(() => null);
  if (snapshots === null) return { records: [], isFull: false };
  const records = snapshots.flatMap((snapshot) => {
    const name = toTravelerName(snapshot.get('displayName'));
    if (name === null) return [];
    const titles = tripsByPerson.get(snapshot.id) ?? [];
    const shown = titles
      .slice(0, TRAVELER_TRIP_LIMIT)
      .map((title) => clip(title, 30));
    const more = titles.length - shown.length;
    return [
      toRecord({
        sourceRef: `users/${snapshot.id}`,
        kind: 'person',
        title: name,
        detail: clip(
          `Travels with you: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
          DETAIL_CHARS,
        ),
      }),
    ];
  });
  return {
    records: records.slice(0, MAX_RECORDS_PER_CATEGORY),
    isFull: read.isFull && records.length <= MAX_RECORDS_PER_CATEGORY,
  };
};

const TRANSIT_LABELS: Record<string, string> = {
  FLIGHT: 'Flight',
  DRIVE: 'Drive',
  FERRY: 'Ferry',
  TRAIN: 'Train',
  WALK: 'Walk',
  BIKE: 'Bike ride',
  SCOOTER: 'Scooter ride',
};

const readDocs = async (query: FirebaseFirestore.Query) => {
  const snapshot = await query.limit(DOC_LIMIT).get();
  return { docs: snapshot.docs, isFull: snapshot.size < DOC_LIMIT };
};

/** Only the trips whose members hold the person, from the window on and not archived; a trip they left no longer lists them. */
async function readTrips(
  firestore: Firestore,
  uid: string,
  windowStart: number,
  extraFields: string[] = [],
) {
  const snapshot = await firestore
    .collection('apps/waypoint/trips')
    .where(`members.${uid}.uid`, '==', uid)
    .select(...TRIP_FIELDS, ...extraFields)
    .limit(TRIP_LIMIT)
    .get();
  const trips = snapshot.docs.flatMap((doc): Trip[] => {
    const title = readText(doc.get('title'));
    const startDate = readNumber(doc.get('startDate'));
    const endDate = readNumber(doc.get('endDate'));
    if (
      title === null ||
      startDate === null ||
      endDate === null ||
      doc.get('isArchived') === true ||
      endDate + DAY_MS < windowStart
    )
      return [];
    return [
      {
        id: doc.id,
        ref: doc.ref,
        title,
        startDate,
        endDate,
        isRelative: doc.get('timeModel') === 'RELATIVE',
        zone: readText(doc.get('timezone')),
        city: readText(doc.get('city.name')),
        currency: readText(doc.get('defaultCurrency')),
        updatedAt: readNumber(doc.get('lastEditedAt')),
        tags: readIds(doc.get('tags'))
          .map((tag) => clip(tag.trim(), TAG_CHARS))
          .filter((tag) => tag !== '')
          .slice(0, TAG_LIMIT),
      },
    ];
  });
  return { trips, docs: snapshot.docs, isFull: snapshot.size < TRIP_LIMIT };
}

const inEveryTrip = async (
  firestore: Firestore,
  uid: string,
  windowStart: number,
  read: (trip: Trip) => Promise<CategoryRead>,
): Promise<CategoryRead> => {
  const { trips, isFull } = await readTrips(firestore, uid, windowStart);
  const reads = await Promise.all(trips.map(read));
  return {
    records: reads.flatMap((one) => one.records),
    isFull: isFull && reads.every((one) => one.isFull),
  };
};

const isInTripRange = (trip: Trip, dayIndex: number) =>
  dayIndex >= -DAYS_OUTSIDE_TRIP &&
  dayIndex <
    Math.max(1, Math.floor((trip.endDate - trip.startDate) / DAY_MS) + 1) +
      DAYS_OUTSIDE_TRIP;

/** A trip day and floating clock time as an instant in the item's zone (else the trip's); with no time, or no zone to place it in, the day alone. */
const toMoment = (
  trip: Trip,
  dayIndex: number | null,
  time: string | null,
  zoneOverride: string | null,
): Moment | null => {
  if (dayIndex === null || !isInTripRange(trip, dayIndex)) return null;
  const dayStart = trip.startDate + dayIndex * DAY_MS;
  const zone = zoneOverride ?? trip.zone;
  const allDay = { at: dayStart, isAllDay: true, zone: null };
  if (time === null || !TIME_PATTERN.test(time) || zone === null) return allDay;
  try {
    const date = new Date(dayStart).toISOString().slice(0, 10);
    return {
      at: zonedDateTimeToEpoch(date, time, zone),
      isAllDay: false,
      zone,
    };
  } catch {
    return allDay;
  }
};

const toInstant = (value: unknown): Moment | null => {
  const at = readNumber(value);
  return at === null ? null : { at, isAllDay: false, zone: null };
};

interface Item {
  sourceRef: string;
  title: string;
  subtitle: string;
  start: Moment | null;
  end: Moment | null;
  placeLabel: string | null;
  detail?: string | null;
  updatedAt: number | null;
}

const toItemRecords = (item: Item, windowStart: number): SharedRecord[] => {
  const { start, end } = item;
  if (start === null) return [];
  const last = end?.at ?? (start.isAllDay ? start.at + DAY_MS : start.at);
  if (last < windowStart) return [];
  return [
    toRecord({
      sourceRef: item.sourceRef,
      kind: 'event',
      title: item.title,
      subtitle: item.subtitle,
      detail: item.detail ?? null,
      startAt: start.at,
      endAt:
        end !== null && end.isAllDay === start.isAllDay && end.at > start.at
          ? end.at
          : null,
      isAllDay: start.isAllDay,
      timeZone: start.zone,
      placeLabel: item.placeLabel,
      sourceUpdatedAt: item.updatedAt,
    }),
  ];
};

const TRANSIT_FIELD_NAMES: Record<
  string,
  { name: string[]; from: string; to: string }
> = {
  FLIGHT: {
    name: ['airline', 'flightNumber'],
    from: 'departureAirportCode',
    to: 'arrivalAirportCode',
  },
  TRAIN: {
    name: ['operator', 'trainNumber'],
    from: 'departureStation',
    to: 'arrivalStation',
  },
  FERRY: { name: ['operator'], from: 'departurePort', to: 'arrivalPort' },
};

const TRANSIT_DETAIL_FIELDS = Object.values(TRANSIT_FIELD_NAMES).flatMap(
  (fields) =>
    [...fields.name, fields.from, fields.to].map(
      (name) => `eventDetails.transitDetails.${name}`,
    ),
);

const readTransitDetail = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const type = readText(doc.get('eventDetails.transitType'));
  if (type === null || !Object.hasOwn(TRANSIT_FIELD_NAMES, type)) return null;
  const fields = TRANSIT_FIELD_NAMES[type];
  const read = (name: string) =>
    readText(doc.get(`eventDetails.transitDetails.${name}`));
  const carrier = fields.name
    .flatMap((name) => {
      const part = read(name);
      return part === null ? [] : [clip(part, NAME_CHARS)];
    })
    .join(' ');
  const from = read(fields.from);
  const to = read(fields.to);
  const route =
    from !== null && to !== null
      ? `${clip(from, NAME_CHARS)} → ${clip(to, NAME_CHARS)}`
      : from !== null
        ? `from ${clip(from, NAME_CHARS)}`
        : to !== null
          ? `to ${clip(to, NAME_CHARS)}`
          : '';
  const detail = [carrier, route].filter((part) => part !== '').join(' · ');
  return detail === '' ? null : clip(detail, DETAIL_CHARS);
};

const readTimeText = (value: unknown) => {
  const text = readText(value);
  return text !== null && TIME_PATTERN.test(text) ? text : null;
};

/** Trip-relative clock times stay words; they are never turned into instants. */
const readArriveBy = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const time = readTimeText(doc.get('arriveByTime'));
  if (time === null) return null;
  const note = readText(doc.get('arriveByNote'));
  return note === null
    ? `Arrive by ${time}`
    : `Arrive by ${time} (${clip(note, NAME_CHARS)})`;
};

const readOpenHours = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const open = readTimeText(doc.get('venueOpenTime'));
  const close = readTimeText(doc.get('venueCloseTime'));
  if (open !== null && close !== null) return `Open ${open}–${close}`;
  if (open !== null) return `Opens ${open}`;
  return close === null ? null : `Closes ${close}`;
};

const joinDetail = (parts: (string | null)[]) => {
  const kept = parts.filter((part): part is string => part !== null);
  return kept.length === 0 ? null : clip(kept.join(' · '), DETAIL_CHARS);
};

const LINK_KIND_LABELS: Record<string, string> = {
  WEBSITE: 'Website',
  RESERVATION: 'Reservation',
  TICKETS: 'Tickets',
  MENU: 'Menu',
  BOOKING: 'Booking',
  OTHER: 'Link',
};

/** An event's links by name and site only ("Links: Reservation (opentable.com)"); the address itself never leaves. */
const readEventLinksDetail = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const saved: unknown = doc.get('links');
  const links = (Array.isArray(saved) ? saved : []).flatMap((link): { label: string; host: string | null }[] => {
    const host = readLinkHost(link?.url);
    if (host === null) return [];
    const label =
      readSharedText(link?.label, NAME_CHARS) ?? LINK_KIND_LABELS[readText(link?.kind) ?? ''] ?? 'Link';
    return [{ label, host }];
  });
  const legacyHost = links.length === 0 ? readLinkHost(doc.get('linkUrl')) : null;
  const all =
    legacyHost === null
      ? links
      : [{ label: LINK_KIND_LABELS[readText(doc.get('linkKind')) ?? ''] ?? 'Website', host: legacyHost }];
  return all.length === 0 ? null : `Links: ${all.map(({ label, host }) => `${label} (${host})`).join(', ')}`;
};

const ATTIRE_EVENT_TYPES = ['DINING', 'ACTIVITY'];

/** What to wear, for the two kinds of plan that can say it; written text that holds a link is left out. */
const readAttire = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  if (!ATTIRE_EVENT_TYPES.includes(readText(doc.get('eventType')) ?? '')) return null;
  const attire = readSharedText(doc.get('attire'), NAME_CHARS);
  return attire === null ? null : `Wear: ${attire}`;
};

const readEventDetail = (doc: FirebaseFirestore.QueryDocumentSnapshot, stopTitles: string[]) => {
  const address = readText(doc.get('address'));
  return joinDetail([
    stopTitles.length > 0 ? `Stops: ${stopTitles.join(', ')}` : null,
    readTransitDetail(doc),
    readArriveBy(doc),
    readOpenHours(doc),
    readAttire(doc),
    address,
    readEventLinksDetail(doc),
  ]);
};

const PART_OF_DAY_LABELS: Record<string, string> = {
  MORNING: 'Morning',
  AFTERNOON: 'Afternoon',
  EVENING: 'Evening',
};

const readEventKind = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const type = readText(doc.get('eventType'));
  if (type === 'TRAVEL')
    return (
      TRANSIT_LABELS[readText(doc.get('eventDetails.transitType')) ?? ''] ??
      'Travel'
    );
  if (type === 'DINING') return 'Dining';
  if (type === 'ACTIVITY') return 'Activity';
  if (type === 'ERRAND') return 'Errand';
  if (type === 'OUTING') return 'Outing';
  return readText(doc.get('customTypeLabel')) ?? 'Plan';
};

/** The kind of plan, with its part of day after it when it has no clock time ("Errand · Evening"). */
const readEventSubtitle = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const kind = readEventKind(doc);
  const partOfDay = PART_OF_DAY_LABELS[readText(doc.get('partOfDay')) ?? ''];
  return partOfDay && readText(doc.get('startTime')) === null ? `${kind} · ${partOfDay}` : kind;
};

async function readEvents(trip: Trip, uid: string) {
  const { docs, isFull } = await readDocs(
    trip.ref
      .collection('events')
      .select(
        'eventType',
        'customTypeLabel',
        'eventDetails.transitType',
        ...TRANSIT_DETAIL_FIELDS,
        'links',
        'linkUrl',
        'linkKind',
        'address',
        'arriveByTime',
        'arriveByNote',
        'attire',
        'venueOpenTime',
        'venueCloseTime',
        'title',
        'dayIndex',
        'endDayIndex',
        'startAt',
        'endAt',
        'startTime',
        'partOfDay',
        'endTime',
        'timezone',
        'endTimezone',
        'locationName',
        'attendeeTargetType',
        'assignedMemberIds',
        'isArchived',
        'isPlaceholder',
        'outingId',
        'outingOrder',
        'lastEditedAt',
      ),
  );
  const isShownTo = (doc: FirebaseFirestore.QueryDocumentSnapshot) =>
    readText(doc.get('title')) !== null &&
    (doc.get('attendeeTargetType') === 'EVERYONE_INCLUDING_FUTURE' ||
      readIds(doc.get('assignedMemberIds')).includes(uid)) &&
    doc.get('isArchived') !== true &&
    doc.get('eventType') !== 'FREE_TIME';
  const liveParentIds = new Set(
    docs
      .filter((doc) => doc.get('eventType') === 'OUTING' && doc.get('isArchived') !== true)
      .map((doc) => doc.id),
  );
  const isStopOfLiveParent = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
    const outingId = readText(doc.get('outingId'));
    return outingId !== null && liveParentIds.has(outingId);
  };
  const toStopTitle = (doc: FirebaseFirestore.QueryDocumentSnapshot) =>
    `${readText(doc.get('title')) ?? ''}${doc.get('isPlaceholder') === true ? ' (to decide)' : ''}`;
  const stopTitlesByOuting = docs
    .filter((doc) => isStopOfLiveParent(doc) && isShownTo(doc))
    .sort((first, second) => (readNumber(first.get('outingOrder')) ?? 0) - (readNumber(second.get('outingOrder')) ?? 0))
    .reduce<Record<string, string[]>>((acc, doc) => {
      const outingId = readText(doc.get('outingId')) ?? '';
      return { ...acc, [outingId]: [...(acc[outingId] ?? []), toStopTitle(doc)] };
    }, {});
  const stopSpansByOuting = docs
    .filter((doc) => isStopOfLiveParent(doc) && isShownTo(doc))
    .reduce<Record<string, { starts: string[]; ends: string[]; dayIndex: number | null }>>((acc, doc) => {
      const outingId = readText(doc.get('outingId')) ?? '';
      const found = acc[outingId] ?? { starts: [], ends: [], dayIndex: readNumber(doc.get('dayIndex')) };
      const start = readText(doc.get('startTime'));
      const end = readText(doc.get('endTime'));
      return {
        ...acc,
        [outingId]: {
          ...found,
          starts: start === null ? found.starts : [...found.starts, start],
          ends: end === null ? found.ends : [...found.ends, end],
        },
      };
    }, {});
  const items = docs.flatMap((doc): Item[] => {
    const title = readText(doc.get('title'));
    const isPlaceholder = doc.get('isPlaceholder') === true;
    const isForPerson =
      doc.get('attendeeTargetType') === 'EVERYONE_INCLUDING_FUTURE' ||
      readIds(doc.get('assignedMemberIds')).includes(uid);
    if (
      title === null ||
      !isForPerson ||
      doc.get('isArchived') === true ||
      doc.get('eventType') === 'FREE_TIME' ||
      isStopOfLiveParent(doc)
    )
      return [];
    const zone = readText(doc.get('timezone'));
    // An outing with no clock time of its own spans its stops.
    const stopSpan = readText(doc.get('startTime')) === null ? stopSpansByOuting[doc.id] : undefined;
    const startTime = readText(doc.get('startTime')) ?? [...(stopSpan?.starts ?? [])].sort()[0] ?? null;
    const endTime = stopSpan ? ([...stopSpan.ends].sort().pop() ?? null) : readText(doc.get('endTime'));
    const dayIndex = readNumber(doc.get('dayIndex')) ?? stopSpan?.dayIndex ?? null;
    const endDayIndex = stopSpan ? dayIndex : readNumber(doc.get('endDayIndex'));
    return [
      {
        sourceRef: `trips/${trip.id}/events/${doc.id}`,
        title: isPlaceholder ? `${title} (to decide)` : title,
        subtitle: readEventSubtitle(doc),
        detail: isPlaceholder ? null : readEventDetail(doc, stopTitlesByOuting[doc.id] ?? []),
        start: trip.isRelative
          ? toMoment(trip, dayIndex, startTime, zone)
          : toInstant(doc.get('startAt')),
        end: trip.isRelative
          ? toMoment(
              trip,
              endDayIndex,
              endTime,
              readText(doc.get('endTimezone')) ?? zone,
            )
          : toInstant(doc.get('endAt')),
        placeLabel: isPlaceholder ? null : readText(doc.get('locationName')),
        updatedAt: readNumber(doc.get('lastEditedAt')),
      },
    ];
  });
  return { items, isFull };
}

async function readStays(trip: Trip) {
  const { docs, isFull } = await readDocs(
    trip.ref
      .collection('stays')
      .select(
        'name',
        'address',
        'checkInAt',
        'checkOutAt',
        'checkInTimezone',
        'checkInDayIndex',
        'checkInTime',
        'checkOutDayIndex',
        'checkOutTime',
        'lastEditedAt',
      ),
  );
  const items = docs.flatMap((doc): Item[] => {
    const title = readText(doc.get('name'));
    if (title === null) return [];
    const zone = readText(doc.get('checkInTimezone'));
    return [
      {
        sourceRef: `trips/${trip.id}/stays/${doc.id}`,
        title,
        subtitle: 'Stay',
        start: trip.isRelative
          ? toMoment(
              trip,
              readNumber(doc.get('checkInDayIndex')),
              readText(doc.get('checkInTime')),
              zone,
            )
          : toInstant(doc.get('checkInAt')),
        end: trip.isRelative
          ? toMoment(
              trip,
              readNumber(doc.get('checkOutDayIndex')),
              readText(doc.get('checkOutTime')),
              zone,
            )
          : toInstant(doc.get('checkOutAt')),
        placeLabel: readText(doc.get('address')),
        updatedAt: readNumber(doc.get('lastEditedAt')),
      },
    ];
  });
  return { items, isFull };
}

const readRentalDetail = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
  const vehicle = readText(doc.get('vehicle'));
  const returnAddress = readText(doc.get('returnAddress'));
  return joinDetail([
    vehicle === null ? null : clip(vehicle, NAME_CHARS),
    returnAddress === null ? null : `Return to ${returnAddress}`,
  ]);
};

async function readRentals(trip: Trip) {
  const { docs, isFull } = await readDocs(
    trip.ref
      .collection('rentals')
      .select(
        'name',
        'pickupAddress',
        'returnAddress',
        'vehicle',
        'pickupDayIndex',
        'pickupTime',
        'returnDayIndex',
        'returnTime',
        'timezone',
        'lastEditedAt',
      ),
  );
  const items = docs.flatMap((doc): Item[] => {
    const title = readText(doc.get('name'));
    if (title === null) return [];
    const zone = readText(doc.get('timezone'));
    return [
      {
        sourceRef: `trips/${trip.id}/rentals/${doc.id}`,
        title,
        subtitle: 'Rental car',
        detail: readRentalDetail(doc),
        start: toMoment(
          trip,
          readNumber(doc.get('pickupDayIndex')),
          readText(doc.get('pickupTime')),
          zone,
        ),
        end: toMoment(
          trip,
          readNumber(doc.get('returnDayIndex')),
          readText(doc.get('returnTime')),
          zone,
        ),
        placeLabel: readText(doc.get('pickupAddress')),
        updatedAt: readNumber(doc.get('lastEditedAt')),
      },
    ];
  });
  return { items, isFull };
}

/** A flight or boat booked between two stops: the carrier and its ends, never the confirmation code. */
async function readBookings(trip: Trip, uid: string) {
  const { docs, isFull } = await readDocs(
    trip.ref
      .collection('travelInfo')
      .select('direction', 'way', 'travellerIds', 'legs', 'lastEditedAt'),
  );
  const items = docs.flatMap((doc): Item[] => {
    const [leg] = Array.isArray(doc.get('legs')) ? (doc.get('legs') as Record<string, unknown>[]) : [];
    if (
      doc.get('direction') !== 'BETWEEN' ||
      !readIds(doc.get('travellerIds')).includes(uid) ||
      leg === undefined
    )
      return [];
    const flight = leg.flight as Record<string, unknown> | null;
    const operator = readText(leg.operator);
    const isFlight = doc.get('way') === 'FLYING';
    const carrier = isFlight
      ? flight
        ? `Flight ${readText(flight.airlineIata) ?? ''} ${readText(flight.flightNumber) ?? ''}`.replace(/\s+/g, ' ').trim()
        : 'Flight'
      : (operator ?? 'Boat');
    const endLabel = (end: unknown) => {
      const found = end as Record<string, unknown> | null;
      return found ? (readText(found.code) ?? readText(found.label)) : null;
    };
    const from = endLabel(leg.from);
    const to = endLabel(leg.to);
    const zoneOf = (key: string) => readText(leg[key]);
    return [
      {
        sourceRef: `trips/${trip.id}/travelInfo/${doc.id}`,
        title: from !== null && to !== null ? `${carrier}: ${from} to ${to}` : carrier,
        subtitle: isFlight ? 'Flight' : 'Boat',
        detail: null,
        start: toMoment(trip, readNumber(leg.departDayIndex), readText(leg.departTime), zoneOf('departZone')),
        end: toMoment(trip, readNumber(leg.arriveDayIndex), readText(leg.arriveTime), zoneOf('arriveZone')),
        placeLabel: from,
        updatedAt: readNumber(doc.get('lastEditedAt')),
      },
    ];
  });
  return { items, isFull };
}

/** Tags arrived in the category's second scope, so a grant whose person hasn't seen that read yet gets none. */
const syncTrips = async (
  firestore: Firestore,
  uid: string,
  windowStart: number,
  hasSeenTags: boolean,
): Promise<CategoryRead> => {
  const { trips, isFull } = await readTrips(firestore, uid, windowStart);
  return {
    records: trips.map((trip) =>
      toRecord({
        sourceRef: `trips/${trip.id}`,
        kind: 'trip',
        title: trip.title,
        subtitle: hasSeenTags && trip.tags.length > 0 ? trip.tags.join(' · ') : null,
        startAt: trip.startDate,
        endAt: trip.endDate,
        isAllDay: true,
        timeZone: trip.zone,
        placeLabel: trip.city,
        sourceUpdatedAt: trip.updatedAt,
      }),
    ),
    isFull,
  };
};

const syncItinerary = (
  firestore: Firestore,
  uid: string,
  windowStart: number,
) =>
  inEveryTrip(firestore, uid, windowStart, async (trip) => {
    const [events, stays, rentals, bookings] = await Promise.all([
      readEvents(trip, uid),
      readStays(trip),
      readRentals(trip),
      readBookings(trip, uid),
    ]);
    return {
      records: [...events.items, ...stays.items, ...rentals.items, ...bookings.items].flatMap(
        (item) => toItemRecords(item, windowStart),
      ),
      isFull: events.isFull && stays.isFull && rentals.isFull && bookings.isFull,
    };
  });

const toTaskRecord = (
  trip: Trip,
  sourceRef: string,
  doc: FirebaseFirestore.QueryDocumentSnapshot,
): SharedRecord[] => {
  const title = readText(doc.get('title'));
  if (title === null || doc.get('isCompleted') === true) return [];
  const dueDay = readNumber(doc.get('completeByDayIndex'));
  return [
    toRecord({
      sourceRef,
      kind: 'task',
      title,
      subtitle: trip.title,
      dueAt: dueDay === null ? null : trip.startDate + dueDay * DAY_MS,
      isAllDay: dueDay !== null,
      sourceUpdatedAt: readNumber(doc.get('lastEditedAt')),
    }),
  ];
};

const TASK_FIELDS = [
  'title',
  'isCompleted',
  'completeByDayIndex',
  'lastEditedAt',
];

/** Open tasks assigned to the person on trips that have not ended, and their own private ones; no one else's private task is ever read, and a finished trip's leftovers never ask for them. */
const syncTasks = async (
  firestore: Firestore,
  uid: string,
  windowStart: number,
  now: number,
): Promise<CategoryRead> => {
  const read = await readTrips(firestore, uid, windowStart);
  const { isFull } = read;
  // No person time zone here: a day of slack keeps the last day's to-dos on every zone.
  const trips = read.trips.filter((trip) => trip.endDate + 2 * DAY_MS > now);
  const tripsById = new Map(trips.map((trip) => [trip.id, trip]));
  const [assigned, privateRead] = await Promise.all([
    Promise.all(
      trips.map(async (trip) => {
        const read = await readDocs(
          trip.ref
            .collection('checklist')
            .where('assignedToUids', 'array-contains', uid)
            .select(...TASK_FIELDS),
        );
        return {
          isFull: read.isFull,
          records: read.docs.flatMap((doc) =>
            toTaskRecord(trip, `trips/${trip.id}/checklist/${doc.id}`, doc),
          ),
        };
      }),
    ),
    readDocs(
      firestore
        .collection(`apps/waypoint/personalChecklist/${uid}/items`)
        .select('tripId', ...TASK_FIELDS),
    ),
  ]);
  const own = privateRead.docs.flatMap((doc) => {
    const trip = tripsById.get(readText(doc.get('tripId')) ?? '');
    return trip === undefined
      ? []
      : toTaskRecord(trip, `trips/${trip.id}/personalChecklist/${doc.id}`, doc);
  });
  return {
    records: [...assigned.flatMap((one) => one.records), ...own],
    isFull: isFull && privateRead.isFull && assigned.every((one) => one.isFull),
  };
};

const CHECKLIST_FIELDS = [
  'title',
  'category',
  'customCategoryLabel',
  'isCompleted',
  'lastEditedAt',
];

const CHECKLIST_LABELS: Record<string, string> = {
  DOCUMENTS: 'Documents',
  PACKING: 'Packing',
  BOOKINGS: 'Bookings',
  LOGISTICS: 'Logistics',
};

interface ChecklistLine {
  tripId: string;
  group: string;
  title: string;
  isDone: boolean;
  updatedAt: number | null;
}

const toChecklistLine = (
  tripId: string,
  doc: FirebaseFirestore.QueryDocumentSnapshot,
): ChecklistLine[] => {
  const title = readText(doc.get('title'));
  if (title === null) return [];
  const category = readText(doc.get('category')) ?? 'OTHER';
  const custom = readText(doc.get('customCategoryLabel'));
  return [
    {
      tripId,
      group: clip(
        category === 'OTHER'
          ? (custom ?? 'Other')
          : (CHECKLIST_LABELS[category] ?? 'Other'),
        NAME_CHARS,
      ),
      title: clip(title, NAME_CHARS),
      isDone: doc.get('isCompleted') === true,
      updatedAt: readNumber(doc.get('lastEditedAt')),
    },
  ];
};

const toChecklistRecord = (
  trip: Trip,
  group: string,
  lines: ChecklistLine[],
) => {
  const names = (isDone: boolean) =>
    lines
      .filter((line) => line.isDone === isDone)
      .map((line) => line.title)
      .sort();
  const todo = names(false);
  const done = names(true);
  const listed = (label: string, titles: string[]) =>
    titles.length === 0
      ? null
      : `${label}: ${titles.slice(0, LISTED_NAMES).join(', ')}${titles.length > LISTED_NAMES ? ` and ${titles.length - LISTED_NAMES} more` : ''}`;
  const detail = [listed('To do', todo), listed('Done', done)]
    .flatMap((part) => (part === null ? [] : [part]))
    .join('. ');
  return toRecord({
    sourceRef: `trips/${trip.id}/checklist/${encodeURIComponent(group)}`,
    kind: 'artifact',
    title: `${clip(trip.title, NAME_CHARS)}: ${group}`,
    subtitle: `${done.length} of ${lines.length} done`,
    detail: clip(detail, DETAIL_CHARS),
    sourceUpdatedAt: lines.reduce<number | null>(
      (latest, line) =>
        line.updatedAt === null
          ? latest
          : Math.max(latest ?? 0, line.updatedAt),
      null,
    ),
  });
};

const syncChecklist = async (
  firestore: Firestore,
  uid: string,
  windowStart: number,
): Promise<CategoryRead> => {
  const { trips, isFull } = await readTrips(firestore, uid, windowStart);
  const tripsById = new Map(trips.map((trip) => [trip.id, trip]));
  const [assigned, privateRead] = await Promise.all([
    Promise.all(
      trips.map(async (trip) => {
        const read = await readDocs(
          trip.ref
            .collection('checklist')
            .where('assignedToUids', 'array-contains', uid)
            .select(...CHECKLIST_FIELDS),
        );
        return {
          isFull: read.isFull,
          lines: read.docs.flatMap((doc) => toChecklistLine(trip.id, doc)),
        };
      }),
    ),
    readDocs(
      firestore
        .collection(`apps/waypoint/personalChecklist/${uid}/items`)
        .select('tripId', ...CHECKLIST_FIELDS),
    ),
  ]);
  const own = privateRead.docs.flatMap((doc) => {
    const tripId = readText(doc.get('tripId')) ?? '';
    return tripsById.has(tripId) ? toChecklistLine(tripId, doc) : [];
  });
  const groups = [...assigned.flatMap((one) => one.lines), ...own].reduce(
    (found, line) =>
      found.set(`${line.tripId}\n${line.group}`, [
        ...(found.get(`${line.tripId}\n${line.group}`) ?? []),
        line,
      ]),
    new Map<string, ChecklistLine[]>(),
  );
  return {
    records: [...groups.values()].flatMap((lines) => {
      const trip = tripsById.get(lines[0].tripId);
      return trip === undefined
        ? []
        : [toChecklistRecord(trip, lines[0].group, lines)];
    }),
    isFull: isFull && privateRead.isFull && assigned.every((one) => one.isFull),
  };
};

const formatAmount = (cents: number, currency: string | null) =>
  `${(cents / 100).toFixed(2)}${currency === null ? '' : ` ${currency}`}`;

const readSubtitle = (oweCents: number, owedCents: number) => {
  if (oweCents > 0 && owedCents > 0) return 'You owe and are owed';
  return oweCents > 0 ? 'You owe' : "You're owed";
};

/** Only the money fields of a trip's expenses are read, never a title, note, link or receipt. */
const syncBalances = async (
  firestore: Firestore,
  uid: string,
  windowStart: number,
): Promise<CategoryRead> => {
  const { trips, docs, isFull } = await readTrips(firestore, uid, windowStart, [
    'members',
  ]);
  const membersByTrip = new Map(
    docs.map((doc) => [
      doc.id,
      Object.keys((doc.get('members') as Record<string, unknown>) ?? {}),
    ]),
  );
  const reads = await Promise.all(
    trips.map(async (trip) => {
      const read = await readDocs(
        trip.ref
          .collection('expenses')
          .select(
            'status',
            'payerUid',
            'amount',
            'amountMin',
            'amountMax',
            'paidAmount',
            'isPerPerson',
            'targetType',
            'targetMemberIds',
            'splitAmounts',
            'paidMemberStatus',
            'earlyPayments',
          ),
      );
      const { oweCents, owedCents } = computeBalance(
        read.docs.map(readExpense),
        membersByTrip.get(trip.id) ?? [],
        uid,
      );
      return {
        isFull: read.isFull,
        records:
          oweCents === 0 && owedCents === 0
            ? []
            : [
                toRecord({
                  sourceRef: `trips/${trip.id}/balance`,
                  kind: 'moneySummary',
                  title: trip.title,
                  subtitle: readSubtitle(oweCents, owedCents),
                  detail: `You owe ${formatAmount(oweCents, trip.currency)}; you are owed ${formatAmount(owedCents, trip.currency)}`,
                  amountCents: owedCents - oweCents,
                  currency: trip.currency,
                  sourceUpdatedAt: trip.updatedAt,
                }),
              ],
      };
    }),
  );
  return {
    records: reads.flatMap((one) => one.records),
    isFull: isFull && reads.every((one) => one.isFull),
  };
};

interface LiveArgs {
  text: string | null;
  from: number | null;
  to: number | null;
  fromText: string | null;
  toText: string | null;
  fromMs: number | null;
  toMsExclusive: number | null;
}

const readDayText = (value: unknown) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    ? value
    : null;

const readLiveArgs = (args: unknown): LiveArgs => {
  const source =
    typeof args === 'object' && args !== null
      ? (args as Record<string, unknown>)
      : {};
  const fromText = readDayText(source.from);
  const toText = readDayText(source.to);
  return {
    text: readText(source.text)?.toLowerCase() ?? null,
    from: fromText === null ? null : Date.parse(`${fromText}T00:00:00Z`),
    to: toText === null ? null : Date.parse(`${toText}T00:00:00Z`) + DAY_MS,
    fromText,
    toText,
    ...dayRangeMs(
      fromText,
      toText,
      typeof source.timeZone === 'string' ? source.timeZone : null,
    ),
  };
};

const matchesText = (text: string | null, ...names: (string | null)[]) =>
  text === null ||
  names.some((name) => name !== null && name.toLowerCase().includes(text));

const isInRange = (args: LiveArgs, at: number | null) =>
  (args.from === null && args.to === null) ||
  (at !== null &&
    (args.from === null || at >= args.from) &&
    (args.to === null || at < args.to));

const isInstantInRange = (args: LiveArgs, at: number | null) =>
  (args.fromMs === null && args.toMsExclusive === null) ||
  (at !== null &&
    (args.fromMs === null || at >= args.fromMs) &&
    (args.toMsExclusive === null || at < args.toMsExclusive));

const LINK_RE = /[a-z][a-z0-9+.-]*:\/\/|\bwww\./i;
const EMAIL_RE = /\S@\S+\.\S|@\w{2,}/;
const MEETING_WORDS_RE =
  /\b(?:zoom|webex|google meet|microsoft teams|teams meeting|facetime)\b/i;
const DIAL_RE =
  /(?:\+|\btel:)\s?\d|\(\d{3}\)\s?\d{3}|\b\d{3}[\s.-]\d{3}[\s.-]\d{4}\b|\bpin\b\s*[:#]?\s*\d{4,}|\bdial\b[^a-z]*\d/i;

/** Text another traveler wrote is kept only when it holds no link, email, number to dial or meeting; otherwise it is dropped whole. */
const readSharedText = (value: unknown, chars: number) => {
  const text = readText(value);
  return text === null ||
    LINK_RE.test(text) ||
    EMAIL_RE.test(text) ||
    MEETING_WORDS_RE.test(text) ||
    DIAL_RE.test(text) ||
    (text.match(/\d/g)?.length ?? 0) >= 7
    ? null
    : clip(text, chars);
};

const readLinkHost = (value: unknown) => {
  const text = readText(value);
  if (text === null) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.hostname.replace(/^www\./, '')
      : null;
  } catch {
    return null;
  }
};

const formatDay = (at: number, zone: string | null) => {
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(at);
  try {
    return format(zone ?? 'UTC');
  } catch {
    return format('UTC');
  }
};

const toFirstName = (displayName: unknown) =>
  typeof displayName === 'string' && !displayName.includes('@')
    ? (displayName.trim().split(/\s+/)[0] ?? '') || null
    : null;

const toLiveResult = (
  args: LiveArgs,
  records: SharedRecord[],
  isFull: boolean,
): LiveQueryResult => ({
  records: records.slice(0, MAX_RECORDS_PER_CATEGORY),
  matchedCount: records.length,
  totalCents: null,
  currency: null,
  isPartial: !isFull || records.length > MAX_RECORDS_PER_CATEGORY,
  from: args.fromText,
  to: args.toText,
});

/** Every trip the person is on, whatever its dates, with who is on it. */
const readLiveTrips = async (firestore: Firestore, uid: string) => {
  const read = await readTrips(firestore, uid, 0, ['members']);
  const members = new Map(
    read.docs.map((doc) => [
      doc.id,
      Object.keys((doc.get('members') ?? {}) as Record<string, unknown>),
    ]),
  );
  return { trips: read.trips, members, isFull: read.isFull };
};

const readTripDocs = async (
  trips: Trip[],
  collection: string,
  fields: string[],
  orderField: string | null,
) => {
  const reads = await Promise.all(
    trips.map(async (trip) => ({
      trip,
      ...(await readDocs(
        (orderField === null
          ? trip.ref.collection(collection)
          : trip.ref.collection(collection).orderBy(orderField, 'desc')
        ).select(...fields),
      )),
    })),
  );
  return { reads, isFull: reads.every((one) => one.isFull) };
};

const LIVE_CHECKLIST_FIELDS = [
  ...CHECKLIST_FIELDS,
  'completeByDayIndex',
  'assignedToUids',
];

const readFirstNames = async (firestore: Firestore, uids: string[]) => {
  const unique = Array.from(new Set(uids));
  if (unique.length === 0) return new Map<string, string | null>();
  const snapshots = await firestore.getAll(
    ...unique.map((uid) => firestore.doc(`users/${uid}`)),
    { fieldMask: ['displayName'] },
  );
  return new Map(
    snapshots.map((snapshot) => [
      snapshot.id,
      toFirstName(snapshot.get('displayName')),
    ]),
  );
};

const toAssignedLine = (
  uids: string[],
  members: string[],
  names: Map<string, string | null>,
) => {
  const assigned = uids.filter((uid) => members.includes(uid));
  if (assigned.length === 0) return null;
  const named = assigned.flatMap((uid) => names.get(uid) ?? []);
  const unnamed = assigned.length - named.length;
  return [
    ...named,
    ...(unnamed === 0 ? [] : [unnamed === 1 ? 'someone' : `${unnamed} others`]),
  ].join(', ');
};

async function queryFullChecklist(
  firestore: Firestore,
  uid: string,
  args: LiveArgs,
): Promise<LiveQueryResult> {
  const { trips, members, isFull } = await readLiveTrips(firestore, uid);
  const { reads, isFull: isReadFull } = await readTripDocs(
    trips,
    'checklist',
    LIVE_CHECKLIST_FIELDS,
    null,
  );
  const names = await readFirstNames(
    firestore,
    reads.flatMap((one) =>
      one.docs.flatMap((doc) =>
        readIds(doc.get('assignedToUids')).filter((id) =>
          (members.get(one.trip.id) ?? []).includes(id),
        ),
      ),
    ),
  );
  const records = reads.flatMap(({ trip, docs }) =>
    docs.flatMap((doc) => {
      const line = toChecklistLine(trip.id, doc)[0];
      if (line === undefined) return [];
      const dueDay = readNumber(doc.get('completeByDayIndex'));
      const dueAt = dueDay === null ? null : trip.startDate + dueDay * DAY_MS;
      const assigned = toAssignedLine(
        readIds(doc.get('assignedToUids')),
        members.get(trip.id) ?? [],
        names,
      );
      if (
        !isInRange(args, dueAt) ||
        !matchesText(args.text, line.title, trip.title, line.group, assigned)
      )
        return [];
      return [
        {
          dueAt,
          isDone: line.isDone,
          record: toRecord({
            sourceRef: `trips/${trip.id}/checklist/${doc.id}`,
            kind: 'task',
            title: line.title,
            subtitle: clip(trip.title, NAME_CHARS),
            detail: joinDetail([
              line.group,
              assigned === null ? 'Not assigned yet' : `For ${assigned}`,
              line.isDone ? 'Done' : 'To do',
            ]),
            dueAt,
            isAllDay: dueAt !== null,
            sourceUpdatedAt: line.updatedAt,
          }),
        },
      ];
    }),
  );
  const ordered = records.sort(
    (a, b) =>
      Number(a.isDone) - Number(b.isDone) ||
      (a.dueAt ?? Number.MAX_SAFE_INTEGER) -
        (b.dueAt ?? Number.MAX_SAFE_INTEGER),
  );
  return toLiveResult(
    args,
    ordered.map((entry) => entry.record),
    isFull && isReadFull,
  );
}

async function queryTripIdeas(
  firestore: Firestore,
  uid: string,
  args: LiveArgs,
): Promise<LiveQueryResult> {
  const { trips, isFull } = await readLiveTrips(firestore, uid);
  const { reads, isFull: isReadFull } = await readTripDocs(
    trips,
    'ideas',
    ['title', 'notes', 'linkUrl', 'createdAt'],
    'createdAt',
  );
  const records = reads.flatMap(({ trip, docs }) =>
    docs.flatMap((doc) => {
      const title = readText(doc.get('title'));
      const createdAt = readNumber(doc.get('createdAt'));
      const notes = readSharedText(doc.get('notes'), NAME_CHARS);
      const host = readLinkHost(doc.get('linkUrl'));
      if (
        title === null ||
        !isInstantInRange(args, createdAt) ||
        !matchesText(args.text, title, trip.title, notes)
      )
        return [];
      return [
        toRecord({
          sourceRef: `trips/${trip.id}/ideas/${doc.id}`,
          kind: 'artifact',
          title: clip(title, NAME_CHARS),
          subtitle: clip(trip.title, NAME_CHARS),
          detail: joinDetail([
            createdAt === null
              ? null
              : `Added ${formatDay(createdAt, trip.zone)}`,
            notes,
            host === null ? null : `Link on ${host}`,
          ]),
          startAt: createdAt,
        }),
      ];
    }),
  );
  return toLiveResult(args, records, isFull && isReadFull);
}

async function queryAnnouncements(
  firestore: Firestore,
  uid: string,
  args: LiveArgs,
): Promise<LiveQueryResult> {
  const { trips, isFull } = await readLiveTrips(firestore, uid);
  const { reads, isFull: isReadFull } = await readTripDocs(
    trips,
    'announcements',
    ['title', 'body', 'createdAt'],
    'createdAt',
  );
  const records = reads.flatMap(({ trip, docs }) =>
    docs.flatMap((doc) => {
      const createdAt = readNumber(doc.get('createdAt'));
      const title = readSharedText(doc.get('title'), NAME_CHARS);
      const body = readSharedText(doc.get('body'), NAME_CHARS * 2);
      if (
        (title === null && body === null) ||
        !isInstantInRange(args, createdAt) ||
        !matchesText(args.text, title, body, trip.title)
      )
        return [];
      return [
        toRecord({
          sourceRef: `trips/${trip.id}/announcements/${doc.id}`,
          kind: 'artifact',
          title: title ?? 'Announcement',
          subtitle: clip(trip.title, NAME_CHARS),
          detail: joinDetail([
            createdAt === null
              ? null
              : `Posted ${formatDay(createdAt, trip.zone)}`,
            body,
          ]),
          startAt: createdAt,
        }),
      ];
    }),
  );
  return toLiveResult(args, records, isFull && isReadFull);
}

export interface WaypointAdapterDeps {
  firestore: () => Firestore;
  canOpen: (uid: string) => Promise<boolean>;
  now?: () => number;
}

const defaultDeps: WaypointAdapterDeps = {
  firestore: () => getFirestore(),
  canOpen: async (uid) => {
    const user = await getAuth().getUser(uid);
    return canOpenApp(getFirestore(), 'waypoint', {
      uid,
      token: {
        email: user.email,
        admin: user.customClaims?.admin,
        dev: user.customClaims?.dev,
      },
    });
  },
};

export function createWaypointAdapter(
  deps: WaypointAdapterDeps = defaultDeps,
): SourceAdapter {
  const readCategory = (ctx: SourceCtx, req: SyncPageRequest) => {
    const firestore = deps.firestore();
    const { uid } = ctx;
    switch (req.category) {
      case 'trips':
        return syncTrips(
          firestore,
          uid,
          req.windowStart,
          (ctx.grant.categories.trips?.seenScopeVersion ?? 1) >= TAGS_SCOPE,
        );
      case 'itinerary':
        return syncItinerary(firestore, uid, req.windowStart);
      case 'myTasks':
        return syncTasks(
          firestore,
          uid,
          req.windowStart,
          (deps.now ?? Date.now)(),
        );
      case 'tripChecklist':
        return syncChecklist(firestore, uid, req.windowStart);
      case 'travelers':
        return syncTravelers(firestore, uid);
      case 'tripBalances':
        return syncBalances(firestore, uid, req.windowStart);
      default:
        throw new Error('Unknown category.');
    }
  };

  return {
    manifest,
    status: async (ctx: SourceCtx) =>
      (await deps.canOpen(ctx.uid)) ? 'ok' : 'noAccess',
    syncPage: async (ctx, req): Promise<SyncPageResult> => ({
      ...(await readCategory(ctx, req)),
      deletedRefs: [],
      cursor: null,
      isDone: true,
      resumeState: null,
    }),
    query: async (ctx, req: LiveQueryRequest): Promise<LiveQueryResult> => {
      const firestore = deps.firestore();
      const args = readLiveArgs(req.args);
      switch (req.category) {
        case 'fullChecklist':
          return queryFullChecklist(firestore, ctx.uid, args);
        case 'tripIdeas':
          return queryTripIdeas(firestore, ctx.uid, args);
        case 'announcements':
          return queryAnnouncements(firestore, ctx.uid, args);
        default:
          throw new Error('Unknown category.');
      }
    },
    deepLink: (ref) => {
      const tripId = /^trips\/([^/]+)/.exec(ref)?.[1];
      return tripId === undefined
        ? '/waypoint'
        : `/waypoint?trip=${encodeURIComponent(tripId)}`;
    },
  };
}
