import { getLocalClock } from '../../../notifications/localClock.js';
import { zonedDateTimeToEpoch } from '../../../notifications/zonedTime.js';
import type {
  WalletCard,
  WalletDetail,
  WalletLine,
} from '../../../wallet/types.js';
import { formatPushClock } from '../dueBeforeEventPushes.js';
import { getTripLink } from '../tripPushes.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const APP_ORIGIN = 'https://apps.moondreams.dev';
const TRAILING_DAYS = 7;
const NAMES_SHOWN = 4;

/** The last back detail: when the card was built. Left out of a card's hash, since it changes on every build. */
export const UPDATED_LABEL = 'Updated';

const MESSAGES_PER_DAY = 3;
const QUIET_FROM_HOUR = 22;
const QUIET_UNTIL_HOUR = 8;

/** What the main line treats as the end of an event that has none, so "Now" and the roll-forward still work. */
const DEFAULT_EVENT_MS = HOUR_MS;

type PartOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING';

/** A part of day kept as a word has no clock time: it orders by where it starts and stays "next" until it ends. */
const BLOCKS: Record<PartOfDay, { start: string; end: string; word: string }> =
  {
    MORNING: { start: '06:00', end: '12:00', word: 'morning' },
    AFTERNOON: { start: '12:00', end: '17:00', word: 'afternoon' },
    EVENING: { start: '17:00', end: '24:00', word: 'evening' },
  };

export interface CardTrip {
  title: string;
  startDate: number;
  endDate: number;
  timezone: string;
  memberUids: string[];
  sharedAlbumUrl: string | null;
}

export interface CardEvent {
  id: string;
  title: string;
  eventType: string | null;
  isArchived: boolean;
  isPlaceholder: boolean;
  dayIndex: number | null;
  endDayIndex: number | null;
  startTime: string | null;
  endTime: string | null;
  startAt: number | null;
  endAt: number | null;
  partOfDay: PartOfDay | null;
  timezone: string | null;
  endTimezone: string | null;
  locationName: string | null;
  attendeeTargetType: string | null;
  assignedMemberIds: string[];
  outingId: string | null;
  travelFromPrevious: {
    fromEventId: string;
    typedMinutes: number | null;
    travelInfoId: string | null;
  } | null;
}

export interface CardStay {
  id: string;
  name: string;
  stayType: string | null;
  address: string;
  checkInDayIndex: number | null;
  checkInTime: string | null;
  checkOutDayIndex: number | null;
  checkOutTime: string | null;
  checkInTimezone: string | null;
  checkInAt: number | null;
  checkOutAt: number | null;
}

export interface CardRental {
  id: string;
  name: string;
  vehicle: string | null;
  pickupAddress: string;
  pickupDayIndex: number;
  pickupTime: string;
  returnDayIndex: number;
  returnTime: string;
  timezone: string | null;
}

export interface CardLeg {
  from: { label: string; code: string | null } | null;
  to: { label: string; code: string | null } | null;
  departDayIndex: number | null;
  departTime: string | null;
  departZone: string | null;
  arriveDayIndex: number | null;
  arriveTime: string | null;
  arriveZone: string | null;
  flightNumber: string | null;
  operator: string | null;
}

export interface CardTravel {
  id: string;
  direction: 'THERE' | 'HOME' | 'BETWEEN';
  way: string;
  travellerIds: string[];
  legs: CardLeg[];
  createdAt: number;
}

export interface TripCardInput {
  tripId: string;
  trip: CardTrip;
  events: CardEvent[];
  stays: CardStay[];
  rentals: CardRental[];
  travelInfos: CardTravel[];
  /** First names of the members; `null` for a name that is an email or empty. */
  firstNames: Record<string, string | null>;
}

/** One of the person's events today or tomorrow, as far as a lock-screen message needs it. */
export interface WatchedEvent {
  eventId: string;
  title: string;
  /** "7:30 PM", or "the evening" for an event with only a part of day. */
  when: string;
  /** The trip day it falls on, so a move to another day at the same time is a change. */
  dayIndex: number;
  /** "today" or "tomorrow" when the card was built. */
  dayWord: string;
  place: string | null;
}

export interface BuiltTripCard {
  card: WalletCard;
  /** The person's events today and tomorrow, for noticing a change of time or place. */
  watched: WatchedEvent[];
  /** When the next thing for the person starts, for a wallet's own "relevant at" time; `null` when one is on now or none is left. */
  nextItemAt: number | null;
  /** Which of product's columns the card is in; the check reads it, no wallet does. */
  phase: 'BEFORE' | 'TRAVEL' | 'DURING' | 'NOTHING_LEFT' | 'AFTER';
}

interface Item {
  title: string;
  kind: 'EVENT' | 'CHECK_IN' | 'CHECK_OUT' | 'PICK_UP' | 'RETURN' | 'DEPARTURE';
  dayIndex: number;
  at: number;
  endsAt: number;
  /** "1:05 PM", or `null` for a part of day. */
  clock: string | null;
  block: PartOfDay | null;
  isPlaceholder: boolean;
  place: string | null;
  names: string[];
  event: CardEvent | null;
}

interface Journey {
  way: string;
  legs: CardLeg[];
  departAt: number | null;
  arriveAt: number | null;
  departDayIndex: number | null;
  arriveDayIndex: number | null;
}

const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const isKnownZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

const dayFormats = {
  weekday: new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  }),
  month: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }),
  day: new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'UTC' }),
};

const capitalise = (text: string) =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** "6 PM" or "6:30 PM" from "18:00": a time said loosely, after "around". */
const toAround = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  const clock = `${hours % 12 === 0 ? 12 : hours % 12}${minutes === 0 ? '' : `:${String(minutes).padStart(2, '0')}`}`;
  return `${clock} ${hours < 12 ? 'AM' : 'PM'}`;
};

const formatEpochClock = (epoch: number, zone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(epoch));
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '00';
  return formatPushClock(`${read('hour')}:${read('minute')}`);
};

const formatEpochDay = (epoch: number, zone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).formatToParts(new Date(epoch));
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return { weekday: read('weekday'), month: read('month'), day: read('day') };
};

const formatMinutes = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0
    ? `${rest} min`
    : rest === 0
      ? `${hours} h`
      : `${hours} h ${rest} min`;
};

const toMapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

const isHttpUrl = (url: string | null): url is string =>
  url !== null && /^https?:\/\//i.test(url);

/** What one person's wallet card says right now: the trip read as that person's own events, stays, rental and travel. Pure: it calls no service, never reads money, codes, notes or emails, and `input` holds only what the card may use. */
export function buildTripCard(
  input: TripCardInput,
  uid: string,
  now: number,
): BuiltTripCard {
  const { trip, tripId } = input;
  const zone = isKnownZone(trip.timezone) ? trip.timezone : 'UTC';
  const dateOf = (dayIndex: number) =>
    new Date(trip.startDate + dayIndex * DAY_MS).toISOString().slice(0, 10);
  const safeZone = (value: string | null) =>
    value !== null && isKnownZone(value) ? value : zone;
  const instantOf = (
    dayIndex: number,
    time: string,
    zoneOverride: string | null = null,
  ) => zonedDateTimeToEpoch(dateOf(dayIndex), time, safeZone(zoneOverride));
  const dayIndexOf = (epoch: number) =>
    Math.round(
      (Date.parse(`${getLocalClock(epoch, zone).date}T00:00:00Z`) -
        trip.startDate) /
        DAY_MS,
    );
  const dayStartOf = (epoch: number) => instantOf(dayIndexOf(epoch), '00:00');
  const dayName = (dayIndex: number) =>
    dayFormats.weekday.format(trip.startDate + dayIndex * DAY_MS);
  const dayLabel = (dayIndex: number) => {
    const at = trip.startDate + dayIndex * DAY_MS;
    return `${dayFormats.weekday.format(at)} ${dayFormats.month.format(at)} ${dayFormats.day.format(at)}`;
  };

  const dayCount = Math.max(
    1,
    Math.round((trip.endDate - trip.startDate) / DAY_MS) + 1,
  );
  const lastIndex = dayCount - 1;
  const todayIndex = dayIndexOf(now);
  const startsAt = instantOf(0, '00:00');
  const tripEndsAt = instantOf(lastIndex + 1, '00:00');
  const expiresAt = tripEndsAt + TRAILING_DAYS * DAY_MS;
  const endOfToday = instantOf(todayIndex + 1, '00:00');

  const peopleFor = (event: CardEvent) =>
    event.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE'
      ? trip.memberUids
      : event.assignedMemberIds.filter((member) =>
          trip.memberUids.includes(member),
        );
  const isMine = (event: CardEvent) => peopleFor(event).includes(uid);
  const namesFor = (event: CardEvent) => {
    const people = peopleFor(event);
    if (
      event.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE' ||
      people.length >= trip.memberUids.length
    ) {
      return [];
    }
    const names = people.flatMap((member) =>
      input.firstNames[member] ? [input.firstNames[member] as string] : [],
    );
    return names.length <= NAMES_SHOWN
      ? names
      : [...names.slice(0, NAMES_SHOWN), `+${names.length - NAMES_SHOWN}`];
  };

  const journeyOf = (direction: 'THERE' | 'HOME'): Journey | null => {
    const info = input.travelInfos
      .filter(
        (entry) =>
          entry.direction === direction && entry.travellerIds.includes(uid),
      )
      .sort((first, second) => first.createdAt - second.createdAt)[0];
    if (!info) return null;
    const first = info.legs.find(
      (leg) =>
        leg.departDayIndex !== null &&
        leg.departTime !== null &&
        CLOCK_PATTERN.test(leg.departTime),
    );
    const last = [...info.legs]
      .reverse()
      .find(
        (leg) =>
          leg.arriveDayIndex !== null &&
          leg.arriveTime !== null &&
          CLOCK_PATTERN.test(leg.arriveTime),
      );
    return {
      way: info.way,
      legs: info.legs,
      departAt: first
        ? instantOf(
            first.departDayIndex as number,
            first.departTime as string,
            first.departZone,
          )
        : null,
      arriveAt: last
        ? instantOf(
            last.arriveDayIndex as number,
            last.arriveTime as string,
            last.arriveZone,
          )
        : null,
      departDayIndex: first?.departDayIndex ?? null,
      arriveDayIndex: last?.arriveDayIndex ?? null,
    };
  };
  const there = journeyOf('THERE');
  const home = journeyOf('HOME');

  const legClock = (time: string | null) =>
    time !== null && CLOCK_PATTERN.test(time) ? formatPushClock(time) : null;
  const firstLeg = (journey: Journey) => journey.legs[0] ?? null;
  const lastLeg = (journey: Journey) =>
    journey.legs[journey.legs.length - 1] ?? null;
  const tagOf = (journey: Journey) => {
    const flight =
      journey.legs.find((leg) => leg.flightNumber)?.flightNumber ?? null;
    return flight ?? journey.legs.find((leg) => leg.operator)?.operator ?? null;
  };
  const arriveClock = (journey: Journey) =>
    legClock(lastLeg(journey)?.arriveTime ?? null);
  const departClock = (journey: Journey) =>
    legClock(firstLeg(journey)?.departTime ?? null);
  const arriveAround = (journey: Journey) => {
    const time = lastLeg(journey)?.arriveTime;
    return time && CLOCK_PATTERN.test(time) ? toAround(time) : null;
  };
  const leaveAround = (journey: Journey) => {
    const time = firstLeg(journey)?.departTime;
    return time && CLOCK_PATTERN.test(time) ? toAround(time) : null;
  };

  /** Your way there on the front's first line before the trip: when you arrive. */
  const describeArrival = (): string => {
    if (there === null || there.way === 'NOT_SURE') return 'Not added yet';
    if (there.way === 'LIVES_THERE')
      return `Day 1 · ${dayLabel(0).replace(' ', ', ')}`;
    const day =
      there.arriveDayIndex === null ? null : dayName(there.arriveDayIndex);
    const tag = tagOf(there);
    if (there.way === 'DRIVING') {
      const around = arriveAround(there);
      return around !== null && day !== null
        ? `You arrive ${day} around ${around}`
        : 'Driving there';
    }
    const clock = arriveClock(there);
    const verb = there.way === 'FLYING' ? 'land' : 'arrive';
    return clock !== null && day !== null
      ? `You ${verb} ${day} ${clock}${tag ? ` · ${tag}` : ''}`
      : (tag ?? 'Not added yet');
  };

  const describeTravelMain = (journey: Journey): string => {
    const tag = tagOf(journey);
    if (journey.way === 'DRIVING') {
      const around = arriveAround(journey);
      return around !== null ? `Driving · arrive around ${around}` : 'Driving';
    }
    const clock = arriveClock(journey);
    const verb = journey.way === 'FLYING' ? 'lands' : 'arrives';
    return clock !== null
      ? `${tag ? `${tag} · ` : ''}${tag ? verb : capitalise(verb)} ${clock}`
      : (tag ?? 'On your way');
  };

  const describeRoute = (journey: Journey): string | null => {
    const from = firstLeg(journey)?.from ?? null;
    const to = lastLeg(journey)?.to ?? null;
    if (from === null || to === null) return null;
    const clock = departClock(journey);
    return `${from.code ?? from.label}${clock ? ` ${clock}` : ''} → ${to.code ?? to.label}`;
  };

  const describeWayHome = (journey: Journey): string | null => {
    if (journey.way === 'DRIVING') {
      const around = leaveAround(journey);
      return around !== null ? `Driving · leave around ${around}` : 'Driving';
    }
    const clock = departClock(journey);
    const tag = tagOf(journey);
    return clock !== null ? `${tag ?? 'Heading home'} · leaves ${clock}` : tag;
  };

  /** One way, long form for the details: every leg with its airports and times, and the day it starts. */
  const describeWay = (journey: Journey | null, label: string): string => {
    if (journey === null || journey.way === 'NOT_SURE') return 'Not added yet';
    if (journey.way === 'LIVES_THERE') return 'Lives here';
    if (journey.way === 'DRIVING') {
      const around =
        label === 'home' ? leaveAround(journey) : arriveAround(journey);
      return around === null
        ? 'Driving'
        : `Driving · ${label === 'home' ? 'leave' : 'arrive'} around ${around}`;
    }
    const legs = journey.legs.flatMap((leg) => {
      const departs = legClock(leg.departTime);
      const arrives = legClock(leg.arriveTime);
      const route = [
        leg.from
          ? `${leg.from.code ?? leg.from.label}${departs ? ` ${departs}` : ''}`
          : departs,
        leg.to
          ? `${leg.to.code ?? leg.to.label}${arrives ? ` ${arrives}` : ''}`
          : arrives,
      ]
        .filter((part): part is string => part !== null && part !== '')
        .join(' → ');
      const text = [leg.flightNumber ?? leg.operator, route]
        .filter((part): part is string => Boolean(part))
        .join(' · ');
      return text === '' ? [] : [text];
    });
    const day =
      journey.departDayIndex === null ? null : dayLabel(journey.departDayIndex);
    return legs.length === 0
      ? 'Not added yet'
      : `${legs.join('; ')}${day ? `, ${day}` : ''}`;
  };

  // The person's own things, with an instant each.
  const outingIds = new Set(
    input.events.flatMap((event) => (event.outingId ? [event.outingId] : [])),
  );
  const eventItems = input.events.flatMap((event): Item[] => {
    if (
      event.isArchived ||
      !isMine(event) ||
      (event.eventType === 'OUTING' && outingIds.has(event.id))
    )
      return [];
    const startMoment =
      event.dayIndex !== null &&
      event.startTime !== null &&
      CLOCK_PATTERN.test(event.startTime)
        ? instantOf(event.dayIndex, event.startTime, event.timezone)
        : event.startAt;
    const dayIndex =
      event.dayIndex ?? (startMoment === null ? null : dayIndexOf(startMoment));
    if (dayIndex === null) return [];
    const common = {
      title: event.title,
      kind: 'EVENT' as const,
      dayIndex,
      isPlaceholder: event.isPlaceholder,
      place: event.isPlaceholder ? null : event.locationName,
      names: namesFor(event),
      event,
    };
    if (startMoment !== null) {
      const zoneOfStart = safeZone(event.timezone);
      const endMoment =
        event.endTime !== null && CLOCK_PATTERN.test(event.endTime)
          ? instantOf(
              event.endDayIndex ?? dayIndex,
              event.endTime,
              event.endTimezone ?? event.timezone,
            )
          : event.endAt;
      return [
        {
          ...common,
          at: startMoment,
          endsAt:
            endMoment !== null && endMoment > startMoment
              ? endMoment
              : startMoment + DEFAULT_EVENT_MS,
          clock:
            event.startTime !== null && CLOCK_PATTERN.test(event.startTime)
              ? formatPushClock(event.startTime)
              : formatEpochClock(startMoment, zoneOfStart),
          block: null,
        },
      ];
    }
    if (event.partOfDay === null) return [];
    const block = BLOCKS[event.partOfDay];
    return [
      {
        ...common,
        at: instantOf(dayIndex, block.start),
        endsAt: instantOf(
          dayIndex,
          block.end === '24:00' ? '23:59' : block.end,
        ),
        clock: null,
        block: event.partOfDay,
      },
    ];
  });

  const clockItem = (
    title: string,
    kind: Item['kind'],
    at: number,
    zoneName: string,
    place: string | null,
  ): Item => ({
    title,
    kind,
    dayIndex: dayIndexOf(at),
    at,
    endsAt: at,
    clock: formatEpochClock(at, zoneName),
    block: null,
    isPlaceholder: false,
    place,
    names: [],
    event: null,
  });

  const stayMoment = (stay: CardStay, which: 'IN' | 'OUT') => {
    const dayIndex =
      which === 'IN' ? stay.checkInDayIndex : stay.checkOutDayIndex;
    const time = which === 'IN' ? stay.checkInTime : stay.checkOutTime;
    if (dayIndex !== null && time !== null && CLOCK_PATTERN.test(time))
      return instantOf(dayIndex, time, stay.checkInTimezone);
    return which === 'IN' ? stay.checkInAt : stay.checkOutAt;
  };

  const sortedStays = [...input.stays].sort(
    (first, second) =>
      (stayMoment(first, 'IN') ?? 0) - (stayMoment(second, 'IN') ?? 0),
  );
  const stayItems = sortedStays.flatMap((stay) => {
    const checkIn = stayMoment(stay, 'IN');
    const checkOut = stayMoment(stay, 'OUT');
    return [
      ...(checkIn === null
        ? []
        : [
            clockItem(
              `Check in at ${stay.name}`,
              'CHECK_IN',
              checkIn,
              safeZone(stay.checkInTimezone),
              null,
            ),
          ]),
      ...(checkOut === null
        ? []
        : [
            clockItem(
              `Check out of ${stay.name}`,
              'CHECK_OUT',
              checkOut,
              safeZone(stay.checkInTimezone),
              null,
            ),
          ]),
    ];
  });
  const rentalItems = input.rentals.flatMap((rental) => {
    const rentalZone = safeZone(rental.timezone);
    return [
      clockItem(
        'Pick up the rental car',
        'PICK_UP',
        instantOf(rental.pickupDayIndex, rental.pickupTime, rental.timezone),
        rentalZone,
        rental.pickupAddress || null,
      ),
      clockItem(
        'Return the rental car',
        'RETURN',
        instantOf(rental.returnDayIndex, rental.returnTime, rental.timezone),
        rentalZone,
        null,
      ),
    ];
  });
  const departureItems =
    home?.departAt != null
      ? [
          clockItem(
            home.way === 'DRIVING'
              ? 'Head home'
              : `Flight home${tagOf(home) ? ` ${tagOf(home)}` : ''}`,
            'DEPARTURE',
            home.departAt,
            zone,
            null,
          ),
        ]
      : [];

  const items = [
    ...eventItems,
    ...stayItems,
    ...rentalItems,
    ...departureItems,
  ].sort((first, second) => first.at - second.at);
  const upcomingToday = items.filter(
    (item) => item.dayIndex === todayIndex && item.endsAt > now,
  );
  const current =
    upcomingToday.find((item) => item.block === null && item.at <= now) ?? null;
  const next =
    upcomingToday.find(
      (item) => item !== current && (item.block !== null || item.at > now),
    ) ?? null;
  const tomorrowFirst =
    items.find((item) => item.dayIndex === todayIndex + 1) ?? null;

  const whenOf = (item: Item, dayIndex: number) =>
    item.clock ??
    `${dayIndex === todayIndex ? 'This' : dayName(dayIndex)} ${BLOCKS[item.block as PartOfDay].word}`;
  const describeItem = (item: Item): string => {
    if (item.isPlaceholder) {
      return item.clock
        ? `${item.title} around ${item.clock.replace(':00', '')} · place not decided yet`
        : `${item.title} · ${whenOf(item, item.dayIndex).toLowerCase()} · place not decided yet`;
    }
    return `${item === current ? 'Now' : capitalise(whenOf(item, item.dayIndex))} · ${item.title}`;
  };

  /** "Sloan Park · about 55 min from the ATV tour": the minutes only from what someone typed or a booked leg. */
  const describeWhere = (item: Item): string | null => {
    const place =
      item.kind === 'EVENT' || item.kind === 'PICK_UP' ? item.place : null;
    if (place === null || place === '') return null;
    const stored = item.event?.travelFromPrevious ?? null;
    if (stored === null) return place;
    const before =
      items
        .filter(
          (entry) =>
            entry.kind === 'EVENT' &&
            entry.dayIndex === item.dayIndex &&
            entry.at < item.at &&
            !entry.isPlaceholder,
        )
        .pop() ?? null;
    const fromStay = stored.fromEventId.startsWith('stay:')
      ? input.stays.find((stay) => `stay:${stay.id}` === stored.fromEventId)
      : null;
    const origin =
      fromStay && before === null
        ? fromStay.name
        : before !== null && before.event?.id === stored.fromEventId
          ? before.title
          : null;
    if (origin === null) return place;
    const booked = stored.travelInfoId
      ? input.travelInfos.find(
          (info) =>
            info.id === stored.travelInfoId && info.direction === 'BETWEEN',
        )
      : undefined;
    const bookedMinutes = (() => {
      const first = booked?.legs.find(
        (leg) =>
          leg.departDayIndex !== null &&
          leg.departTime !== null &&
          CLOCK_PATTERN.test(leg.departTime),
      );
      const last = [...(booked?.legs ?? [])]
        .reverse()
        .find(
          (leg) =>
            leg.arriveDayIndex !== null &&
            leg.arriveTime !== null &&
            CLOCK_PATTERN.test(leg.arriveTime),
        );
      if (!first || !last) return null;
      const minutes = Math.round(
        (instantOf(
          last.arriveDayIndex as number,
          last.arriveTime as string,
          last.arriveZone,
        ) -
          instantOf(
            first.departDayIndex as number,
            first.departTime as string,
            first.departZone,
          )) /
          60_000,
      );
      return minutes > 0 ? minutes : null;
    })();
    const minutes =
      stored.typedMinutes !== null && stored.typedMinutes > 0
        ? stored.typedMinutes
        : bookedMinutes;
    return minutes === null
      ? place
      : `${place} · about ${formatMinutes(minutes)} from ${origin}`;
  };

  const tonightsStay = sortedStays.find((stay) => {
    const checkIn =
      stay.checkInDayIndex ??
      (stayMoment(stay, 'IN') === null
        ? null
        : dayIndexOf(stayMoment(stay, 'IN') as number));
    const checkOut =
      stay.checkOutDayIndex ??
      (stayMoment(stay, 'OUT') === null
        ? null
        : dayIndexOf(stayMoment(stay, 'OUT') as number));
    return (
      checkIn !== null &&
      checkOut !== null &&
      checkIn <= todayIndex &&
      todayIndex < checkOut
    );
  });
  const firstStay = sortedStays[0] ?? null;

  const line = (label: string, value: string | null): WalletLine | null =>
    value === null || value === '' ? null : { label, value };

  // Which of product's columns we are in.
  const travelStart =
    there?.arriveAt != null
      ? dayStartOf(there.departAt ?? there.arriveAt)
      : null;
  const isTravelDay =
    there !== null &&
    there.arriveAt !== null &&
    travelStart !== null &&
    travelStart <= now &&
    now < there.arriveAt;
  const phase: BuiltTripCard['phase'] = isTravelDay
    ? 'TRAVEL'
    : now >= tripEndsAt
      ? 'AFTER'
      : todayIndex < 0
        ? 'BEFORE'
        : current || next
          ? 'DURING'
          : 'NOTHING_LEFT';

  const startDay = dayLabel(0);
  const endDay = dayLabel(lastIndex);
  const describeDates = (): string => {
    const start = startDay.slice(startDay.indexOf(' ') + 1);
    if (lastIndex === 0) return start;
    const [startMonth] = start.split(' ');
    const [endMonth, endNumber] = endDay
      .slice(endDay.indexOf(' ') + 1)
      .split(' ');
    return `${start} to ${endMonth === startMonth ? endNumber : `${endMonth} ${endNumber}`}`;
  };
  const datesText = describeDates();

  /** "Sun 3:00 PM": the day name and the clock read in the same zone, the stay's own then the trip's. */
  const stayWhen = (stay: CardStay, moment: number) => {
    const stayZone = safeZone(stay.checkInTimezone);
    return `${formatEpochDay(moment, stayZone).weekday} ${formatEpochClock(moment, stayZone)}`;
  };
  const stayLineBefore = firstStay
    ? `${firstStay.name}${stayMoment(firstStay, 'IN') !== null ? ` · check-in ${stayWhen(firstStay, stayMoment(firstStay, 'IN') as number)}` : ''}`
    : null;
  const tomorrowWhen = tomorrowFirst
    ? (tomorrowFirst.clock ?? BLOCKS[tomorrowFirst.block as PartOfDay].word)
    : null;
  const tomorrowLine = tomorrowFirst
    ? `Tomorrow ${tomorrowWhen} · ${tomorrowFirst.title}`
    : null;

  const buildFront = (): {
    subtitle: string | null;
    main: WalletLine;
    lines: [WalletLine | null, WalletLine | null];
    nextChange: number | null;
  } => {
    if (phase === 'AFTER') {
      return {
        subtitle: null,
        main: { label: 'THE TRIP', value: 'Thanks for coming' },
        lines: [
          isHttpUrl(trip.sharedAlbumUrl)
            ? { label: 'PHOTOS', value: 'Add your photos' }
            : null,
          null,
        ],
        nextChange: expiresAt > now ? expiresAt : null,
      };
    }
    if (phase === 'BEFORE') {
      const days = -todayIndex;
      const nextMidnight = endOfToday;
      return {
        subtitle: datesText,
        main: {
          label: 'COMING UP',
          value: days === 1 ? 'Tomorrow' : `In ${days} days`,
        },
        lines: [
          line('GETTING THERE', describeArrival()),
          line('WHERE YOU SLEEP', stayLineBefore),
        ],
        nextChange:
          travelStart !== null && travelStart > now
            ? Math.min(nextMidnight, travelStart)
            : nextMidnight,
      };
    }
    if (phase === 'TRAVEL' && there !== null) {
      return {
        subtitle: datesText,
        main: { label: 'GETTING THERE', value: describeTravelMain(there) },
        lines: [
          line(
            there.way === 'FLYING' ? 'FLIGHT' : 'ROUTE',
            describeRoute(there),
          ),
          line('WHERE YOU SLEEP', stayLineBefore),
        ],
        nextChange: there.arriveAt,
      };
    }
    const subtitle = `Day ${todayIndex + 1} of ${dayCount}`;
    const sleeps = tonightsStay ? line('TONIGHT', tonightsStay.name) : null;
    const wayHome =
      todayIndex === lastIndex && home !== null
        ? line('GETTING HOME', describeWayHome(home))
        : null;
    const line3 = todayIndex === lastIndex ? (wayHome ?? sleeps) : sleeps;
    if (phase === 'NOTHING_LEFT') {
      return {
        subtitle,
        main: { label: 'TODAY', value: 'Nothing else today' },
        lines: [line('COMING UP', tomorrowLine), line3 ?? null],
        nextChange: endOfToday,
      };
    }
    const focus = (current ?? next) as Item;
    const changes = [endOfToday, current ? current.endsAt : (next as Item).at];
    return {
      subtitle,
      main: { label: 'NEXT FOR YOU', value: describeItem(focus) },
      lines: [line('WHERE', describeWhere(focus)), line3 ?? null],
      nextChange: Math.min(...changes.filter((moment) => moment > now)),
    };
  };
  const front = buildFront();

  // The details, in product's order.
  const isLive =
    phase === 'TRAVEL' || phase === 'DURING' || phase === 'NOTHING_LEFT';
  const restOfToday: WalletDetail[] = isLive
    ? upcomingToday.map((item) => ({
        label: 'Rest of today',
        value: `${item === current ? 'Now' : capitalise(whenOf(item, todayIndex))} ${item.title}${item.isPlaceholder ? ' · place not decided yet' : ''}${item.names.length > 0 ? ` · ${item.names.join(', ')}` : ''}`,
        url: null,
      }))
    : [];
  const tomorrowRow: WalletDetail[] =
    isLive && tomorrowFirst
      ? [
          {
            label: "Tomorrow's first",
            value: `${capitalise(tomorrowWhen as string)} ${tomorrowFirst.title}`,
            url: null,
          },
        ]
      : [];
  const ways: WalletDetail[] =
    phase === 'AFTER'
      ? []
      : [
          {
            label: 'Your way there',
            value: describeWay(there, 'there'),
            url: null,
          },
          {
            label: 'Your way home',
            value: describeWay(home, 'home'),
            url: null,
          },
        ];
  const stayOrder =
    phase === 'AFTER'
      ? []
      : [
          ...(tonightsStay ? [tonightsStay] : []),
          ...sortedStays.filter(
            (stay) =>
              stay !== tonightsStay &&
              (stayMoment(stay, 'IN') ?? 0) + HOUR_MS > now,
          ),
        ].slice(0, 2);
  const stayRows = stayOrder.flatMap((stay): WalletDetail[] => {
    const checkIn = stayMoment(stay, 'IN');
    const checkOut = stayMoment(stay, 'OUT');
    const times = [
      checkIn === null ? null : `check-in ${stayWhen(stay, checkIn)}`,
      checkOut === null ? null : `check-out ${stayWhen(stay, checkOut)}`,
    ].filter((part): part is string => part !== null);
    return [
      {
        label: 'Where you sleep',
        value: [stay.name, ...times].join(' · '),
        url: null,
      },
      ...(stay.address.trim() === ''
        ? []
        : [
            {
              label: 'Address',
              value: stay.address.trim(),
              url: toMapsUrl(stay.address.trim()),
            },
          ]),
    ];
  });
  const rentalRows =
    phase === 'AFTER'
      ? []
      : input.rentals.flatMap((rental): WalletDetail[] => [
          {
            label: 'The rental',
            value: [
              rental.name,
              `pick-up ${dayName(rental.pickupDayIndex)} ${formatPushClock(rental.pickupTime)}`,
              `return ${dayName(rental.returnDayIndex)} ${formatPushClock(rental.returnTime)}`,
              rental.vehicle,
            ]
              .filter((part): part is string => Boolean(part))
              .join(' · '),
            url: null,
          },
          ...(rental.pickupAddress.trim() === ''
            ? []
            : [
                {
                  label: 'Pick up at',
                  value: rental.pickupAddress.trim(),
                  url: toMapsUrl(rental.pickupAddress.trim()),
                },
              ]),
        ]);
  const builtDay = formatEpochDay(now, zone);
  const builtAt = `${builtDay.weekday}, ${builtDay.month} ${builtDay.day}, ${formatEpochClock(now, zone)}`;
  const link = `${APP_ORIGIN}${getTripLink(tripId)}`;
  const album: WalletDetail[] = isHttpUrl(trip.sharedAlbumUrl)
    ? [
        {
          label: 'Photo album',
          value: 'Shared album',
          url: trip.sharedAlbumUrl,
        },
      ]
    : [];

  const watched = items.flatMap((item): WatchedEvent[] =>
    item.kind === 'EVENT' &&
    item.event !== null &&
    (item.dayIndex === todayIndex || item.dayIndex === todayIndex + 1)
      ? [
          {
            eventId: item.event.id,
            title: item.title,
            when: item.clock ?? `the ${BLOCKS[item.block as PartOfDay].word}`,
            dayIndex: item.dayIndex,
            dayWord: item.dayIndex === todayIndex ? 'today' : 'tomorrow',
            place: item.place,
          },
        ]
      : [],
  );

  return {
    phase,
    watched,
    nextItemAt:
      phase === 'DURING' &&
      current === null &&
      next !== null &&
      next.block === null
        ? next.at
        : null,
    card: {
      header: { title: trip.title, subtitle: front.subtitle },
      main: front.main,
      lines: front.lines,
      details: [
        ...restOfToday,
        ...tomorrowRow,
        ...ways,
        ...stayRows,
        ...rentalRows,
        ...album,
        { label: 'Open in Waypoint', value: 'Open the trip', url: link },
        { label: UPDATED_LABEL, value: builtAt, url: null },
      ],
      link,
      startsAt,
      expiresAt,
      nextChangeAt:
        front.nextChange !== null && Number.isFinite(front.nextChange)
          ? front.nextChange
          : null,
      changeMessage: null,
    },
  };
}

/** What a person's card says once they are no longer on the trip, or it is gone: nothing of the trip beyond its name. */
export function buildVoidedCard(
  title: string,
  expiresAt: number,
  link: string,
): WalletCard {
  return {
    header: { title, subtitle: null },
    main: { label: 'Trip', value: 'No longer on this trip' },
    lines: [null, null],
    details: [],
    link,
    startsAt: expiresAt,
    expiresAt,
    nextChangeAt: null,
    changeMessage: null,
  };
}

/** The lock-screen sentence for a change of time or place among today's and tomorrow's events, or `null`: a new title, an added or a removed event is never one. */
export function describeCardChange(
  previous: WatchedEvent[],
  next: WatchedEvent[],
): string | null {
  const before = new Map(previous.map((event) => [event.eventId, event]));
  const changes = next.flatMap((event) => {
    const old = before.get(event.eventId);
    if (!old) return [];
    const isOtherDay = old.dayIndex !== event.dayIndex;
    const isLater = isOtherDay || old.when !== event.when;
    const isElsewhere = old.place !== event.place && event.place !== null;
    if (!isLater && !isElsewhere) return [];
    return [
      `${event.title} moved to ${[
        isLater
          ? isOtherDay
            ? `${event.dayWord} at ${event.when}`
            : event.when
          : null,
        isElsewhere ? `${isLater ? 'at ' : ''}${event.place}` : null,
      ]
        .filter((part) => part !== null)
        .join(' ')}`,
    ];
  });
  if (changes.length === 0) return null;
  const rest = changes.length - 1;
  return `${changes[0]}${rest === 0 ? '' : ` and ${rest} more change${rest === 1 ? '' : 's'}`}`;
}

export interface CardMessageDecision {
  message: string | null;
  messageDay: string;
  messagesSent: number;
}

/** Whether a lock-screen message goes out now: at most three per trip-local day, never from 10 PM to 8 AM trip time. A new day starts the count again. */
export function decideCardMessage(input: {
  candidate: string | null;
  now: number;
  timezone: string;
  messageDay: string | null;
  messagesSent: number;
}): CardMessageDecision {
  const { date, hour } = getLocalClock(input.now, input.timezone);
  const sent = input.messageDay === date ? input.messagesSent : 0;
  const isQuiet = hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
  const canSend =
    input.candidate !== null && !isQuiet && sent < MESSAGES_PER_DAY;
  return {
    message: canSend ? input.candidate : null,
    messageDay: date,
    messagesSent: canSend ? sent + 1 : sent,
  };
}
