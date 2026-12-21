import { EVENT_TYPE_LABELS, TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import type {
  Rental,
  Stay,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import {
  getLiveOutingId,
  getOutingSpan,
} from '@apps/waypoint/utils/eventGroups';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import { formatOutingSpan } from '@apps/waypoint/utils/outingFormat';
import { isPencilledIn } from '@apps/waypoint/utils/placeholders';
import {
  getLogisticsEntries,
  toMinutes,
} from '@apps/waypoint/utils/timelineLogistics';
import { getTransitSummary } from '@apps/waypoint/utils/transitDetails';
import {
  formatEventTimeRange,
  getEventSortTime,
  getEventTime,
  getPlaceholderMealTime,
  getStayTime,
  isEventUntimed,
} from '@apps/waypoint/utils/tripTime';
import {
  getDayCount,
  getDayDateLabel,
  getDayLabel,
} from '@/utils/dateRangeUtils';
import { formatClockTime } from '@/utils/formatUtils';

export type PrintScope = 'TRIP' | 'MINE';

export type PrintRef =
  | { type: 'event'; id: string }
  | { type: 'stay'; id: string }
  | { type: 'rental'; id: string; leg: 'pickup' | 'return' };

export interface PrintPlanSource {
  trip: TripSpace;
  events: TimelineEvent[];
  stays: Stay[];
  rentals: Rental[];
  /** Display names by uid; a blank name or an email reads as an unnamed member. */
  memberNames: Record<string, string>;
  scope: PrintScope;
  currentUserId: string;
  includeCodes: boolean;
  now: number;
  origin: string;
}

export interface PrintLine {
  key: string;
  text: string;
  ref: PrintRef | null;
}

export interface PrintRow {
  key: string;
  ref: PrintRef | null;
  time: string;
  title: string;
  place: string | null;
  address: string | null;
  arriveBy: string | null;
  who: string | null;
  notes: string | null;
  isStop: boolean;
}

export interface PrintDay {
  key: string;
  heading: string;
  staying: string | null;
  rows: PrintRow[];
}

export interface PrintBooking {
  key: string;
  ref: PrintRef;
  name: string;
  lines: string[];
}

export interface PrintPlan {
  title: string;
  subtitle: string;
  going: string | null;
  scopeNote: string | null;
  sleeps: PrintLine[];
  arrivals: PrintLine[];
  departures: PrintLine[];
  rentals: PrintLine[];
  days: PrintDay[];
  bookings: PrintBooking[];
  footer: string;
  link: string;
}

const DAY_MS = 86_400_000;
const NO_DAY = 'none' as const;
const ON_FOOT_OR_WHEELS = ['WALK', 'BIKE', 'SCOOTER'];

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});
const printedFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});

const compact = <T>(items: (T | null | undefined | false | '')[]) =>
  items.filter((item): item is T => Boolean(item));
const weekday = (trip: TripSpace, dayIndex: number) =>
  weekdayFormatter.format(new Date(trip.startDate + dayIndex * DAY_MS));
const dayAndTime = (
  trip: TripSpace,
  dayIndex: number | null,
  time: string | null,
) =>
  dayIndex === null
    ? time
      ? formatClockTime(time)
      : ''
    : compact([weekday(trip, dayIndex), time && formatClockTime(time)]).join(
        ' ',
      );
const MAX_NAMES = 6;
const joinNames = (names: string[]) =>
  names.length > MAX_NAMES
    ? `${names.slice(0, MAX_NAMES).join(', ')} and ${names.length - MAX_NAMES} more`
    : names.length > 2
      ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      : names.join(' and ');

function getEventTitle(event: TimelineEvent) {
  return (
    event.title.trim() ||
    event.locationName ||
    (event.eventType === 'OTHER' && event.customTypeLabel?.trim()) ||
    EVENT_TYPE_LABELS[event.eventType]
  );
}

function getTransitDetails(event: TimelineEvent) {
  const details = event.eventDetails;
  if (!details || !('transitType' in details)) {
    return { transitType: null, lines: [] };
  }
  return {
    transitType: details.transitType,
    lines: getTransitSummary(
      details.transitType,
      details.transitDetails,
      event.title,
    ),
  };
}

const getPencilledWhen = (event: TimelineEvent) => {
  if (event.startTime !== null) return null;
  if (event.partOfDay) return TIME_BLOCK_LABELS[event.partOfDay];
  const mealTime = getPlaceholderMealTime(event);
  if (mealTime === null) return null;
  const hour = Number(mealTime.slice(0, 2));
  return TIME_BLOCK_LABELS[
    hour < 12 ? 'MORNING' : hour < 17 ? 'AFTERNOON' : 'EVENING'
  ];
};

// A booking link can carry its code in the query, so without codes only the page itself prints.
const printedLink = (link: string | null, includeCodes: boolean) => {
  const trimmed = link?.trim();
  if (!trimmed || includeCodes) return trimmed || null;
  try {
    const url = new URL(trimmed);
    return `${url.host}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return null;
  }
};

const findLine = (lines: { label: string; value: string }[], label: string) =>
  lines.find((line) => line.label === label)?.value ?? null;

export function buildPrintPlan(source: PrintPlanSource): PrintPlan {
  const {
    trip,
    stays,
    rentals,
    memberNames,
    scope,
    currentUserId,
    includeCodes,
  } = source;
  const memberIds = Object.keys(trip.members);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const nameOf = (uid: string) => getMemberFirstName(memberNames[uid]);
  const isMine = (event: TimelineEvent) =>
    getEventAttendeeIds(event, memberIds).includes(currentUserId);

  const liveEvents = source.events.filter(
    (event) => event.tripId === trip.id && !event.isArchived,
  );
  const events = scope === 'MINE' ? liveEvents.filter(isMine) : liveEvents;
  // Outing membership is read against the whole trip, so a stop whose outing is hidden here never looks like a loose event.
  const outingOf = (event: TimelineEvent) => getLiveOutingId(event, liveEvents);
  const keptOutings = liveEvents.filter(
    (event) =>
      event.eventType === 'OUTING' &&
      (scope === 'TRIP' ||
        isMine(event) ||
        events.some((stop) => outingOf(stop) === event.id)),
  );
  const looseEvents = events.filter(
    (event) => event.eventType !== 'OUTING' && outingOf(event) === null,
  );

  const getWho = (event: TimelineEvent) => {
    const attendeeIds = getEventAttendeeIds(event, memberIds).filter((uid) =>
      memberIds.includes(uid),
    );
    return attendeeIds.length < memberIds.length
      ? attendeeIds.length > 0
        ? joinNames(attendeeIds.map(nameOf))
        : 'Nobody yet'
      : null;
  };

  const getEventRow = (
    event: TimelineEvent,
    isStop: boolean,
    spanned?: Pick<TimelineEvent, 'startTime' | 'endTime'>,
  ): { minutes: number; row: PrintRow } => {
    const timed = spanned ? { ...event, ...spanned } : event;
    const time =
      event.eventType === 'OUTING' && spanned
        ? spanned.startTime === null
          ? ''
          : formatOutingSpan(spanned.startTime, spanned.endTime)
        : formatEventTimeRange(trip, timed);
    const isPencilled = isPencilledIn(event);
    const title = getEventTitle(event);
    return {
      minutes: toMinutes(getEventSortTime(trip, timed)) ?? -1,
      row: {
        key: event.id,
        ref: { type: 'event', id: event.id },
        time: isPencilled
          ? ''
          : time || (isEventUntimed(trip, timed) ? 'Not timed yet' : ''),
        title: isPencilled
          ? compact([
              title,
              getPencilledWhen(event) ?? time,
              'not decided yet',
            ]).join(' · ')
          : title,
        place: event.locationName?.trim() || null,
        address: event.address?.trim() || null,
        arriveBy: event.arriveByTime
          ? `Arrive by ${formatClockTime(event.arriveByTime)}${event.arriveByNote?.trim() ? ` (${event.arriveByNote.trim()})` : ''}`
          : null,
        who: getWho(event),
        notes: event.notes?.trim() || null,
        isStop,
      },
    };
  };

  const getOutingRows = (outing: TimelineEvent) => {
    const stops = events
      .filter((event) => outingOf(event) === outing.id)
      .sort(
        (first, second) => (first.outingOrder ?? 0) - (second.outingOrder ?? 0),
      );
    const span = getOutingSpan(stops);
    const own = getEventRow(outing, false, {
      startTime: outing.startTime ?? span.startTime,
      endTime: outing.endTime ?? span.endTime,
    });
    return {
      dayIndex: outing.dayIndex,
      minutes: own.minutes,
      rows: [own.row, ...stops.map((stop) => getEventRow(stop, true).row)],
    };
  };

  const staysById = new Map(stays.map((stay) => [stay.id, stay]));
  const rentalsById = new Map(rentals.map((rental) => [rental.id, rental]));
  const logisticsItems = getLogisticsEntries(trip, stays, rentals).map(
    (entry) => {
      const stay =
        entry.subject.kind === 'STAY'
          ? staysById.get(entry.subject.id)
          : undefined;
      const rental =
        entry.subject.kind === 'RENTAL'
          ? rentalsById.get(entry.subject.id)
          : undefined;
      const isReturn = entry.key.endsWith('-return');
      const address =
        stay?.address ??
        (isReturn
          ? (rental?.returnAddress ?? rental?.pickupAddress)
          : rental?.pickupAddress);
      const ref: PrintRef = stay
        ? { type: 'stay', id: stay.id }
        : {
            type: 'rental',
            id: entry.subject.id,
            leg: isReturn ? 'return' : 'pickup',
          };
      return {
        dayIndex: entry.dayIndex as number | null,
        minutes: toMinutes(entry.time) ?? -1,
        rows: [
          {
            key: entry.key,
            ref,
            time: entry.time ? formatClockTime(entry.time) : '',
            title: `${entry.verb} · ${entry.name}`,
            place: null,
            address: address?.trim() || null,
            arriveBy: null,
            who: null,
            notes: null,
            isStop: false,
          } satisfies PrintRow,
        ],
      };
    },
  );

  const items = [
    ...looseEvents.map((event) => {
      const { minutes, row } = getEventRow(event, false);
      return { dayIndex: event.dayIndex, minutes, rows: [row] };
    }),
    ...keptOutings.map(getOutingRows),
    ...logisticsItems,
  ];
  const byDay = items.reduce(
    (days, item) =>
      days.set(item.dayIndex ?? NO_DAY, [
        ...(days.get(item.dayIndex ?? NO_DAY) ?? []),
        item,
      ]),
    new Map<number | typeof NO_DAY, typeof items>(),
  );

  const nightsAt = (dayIndex: number) =>
    stays.filter((stay) => {
      const { checkIn, checkOut } = getStayTime(trip, stay);
      return (
        checkIn.dayIndex !== null &&
        checkOut.dayIndex !== null &&
        checkIn.dayIndex <= dayIndex &&
        dayIndex < checkOut.dayIndex
      );
    });

  const inRangeDays = Array.from({ length: dayCount }, (_, index) => index);
  const extraDays = [...byDay.keys()]
    .filter(
      (key): key is number => key !== NO_DAY && (key < 0 || key >= dayCount),
    )
    .sort((first, second) => first - second);
  const dayKeys: (number | typeof NO_DAY)[] = [
    ...extraDays.filter((key) => key < 0),
    ...inRangeDays,
    ...extraDays.filter((key) => key >= dayCount),
    ...(byDay.has(NO_DAY) ? [NO_DAY] : []),
  ];
  const days = dayKeys.map((key): PrintDay => {
    const dayItems = [...(byDay.get(key) ?? [])].sort(
      (first, second) => first.minutes - second.minutes,
    );
    const isInRange = key !== NO_DAY && key >= 0 && key < dayCount;
    const heading =
      key === NO_DAY
        ? 'Not on a day yet'
        : compact([
            getDayLabel(trip.startDate, key, dayCount),
            isInRange && trip.city?.name,
          ]).join(' · ');
    const staying = key === NO_DAY ? [] : nightsAt(key);
    return {
      key: String(key),
      heading,
      staying:
        staying.length > 0
          ? `Staying at ${joinNames(staying.map((stay) => stay.name))}`
          : null,
      rows: dayItems.flatMap((item) => item.rows),
    };
  });

  const sleeps = stays.flatMap((stay): PrintLine[] => {
    const { checkIn, checkOut } = getStayTime(trip, stay);
    const nights =
      checkIn.dayIndex === null
        ? null
        : checkOut.dayIndex === null || checkOut.dayIndex === checkIn.dayIndex
          ? weekday(trip, checkIn.dayIndex)
          : `${weekday(trip, checkIn.dayIndex)} to ${weekday(trip, checkOut.dayIndex)}`;
    return [
      {
        key: stay.id,
        ref: { type: 'stay', id: stay.id },
        text: compact([stay.name, nights, stay.address.trim()]).join(' · '),
      },
    ];
  });

  const travelLine = (event: TimelineEvent, isArrival: boolean): PrintLine => {
    const { lines } = getTransitDetails(event);
    const resolved = getEventTime(trip, event);
    const everyone = getEventAttendeeIds(event, memberIds).filter((uid) =>
      memberIds.includes(uid),
    );
    const who =
      everyone.length === memberIds.length
        ? 'Everyone'
        : joinNames(everyone.map(nameOf));
    const when = isArrival
      ? dayAndTime(
          trip,
          resolved.endDayIndex ?? resolved.dayIndex,
          resolved.endTime ?? resolved.startTime,
        )
      : dayAndTime(trip, resolved.dayIndex, resolved.startTime);
    const number =
      findLine(lines, 'Flight number') ?? findLine(lines, 'Train number');
    const carrier = number
      ? compact([
          findLine(lines, 'Airline') ?? findLine(lines, 'Operator'),
          number,
        ]).join(' ')
      : null;
    return {
      key: event.id,
      ref: { type: 'event', id: event.id },
      text: compact([who, when, carrier || getEventTitle(event)]).join(' · '),
    };
  };
  const travelEvents = events
    .filter(
      (event) =>
        event.eventType === 'TRAVEL' &&
        event.dayIndex !== null &&
        !ON_FOOT_OR_WHEELS.includes(getTransitDetails(event).transitType ?? ''),
    )
    .sort(
      (first, second) =>
        (toMinutes(getEventSortTime(trip, first)) ?? -1) -
        (toMinutes(getEventSortTime(trip, second)) ?? -1),
    );
  const attendeesOf = (event: TimelineEvent) =>
    getEventAttendeeIds(event, memberIds).filter((uid) =>
      memberIds.includes(uid),
    );
  const landing = (event: TimelineEvent) => {
    const resolved = getEventTime(trip, event);
    return (
      (resolved.endDayIndex ?? resolved.dayIndex ?? 0) * 1440 +
      (toMinutes(resolved.endTime ?? resolved.startTime) ?? 0)
    );
  };
  // Per person: the last leg of the first day they travel (connections land them there) and the first leg of the last day, when that is a later day. A leg the whole group takes counts only for someone with no leg of their own.
  const legsByPerson = (scope === 'MINE' ? [currentUserId] : memberIds).map(
    (uid) => {
      const own = travelEvents.filter((event) =>
        attendeesOf(event).includes(uid),
      );
      const personal = own.filter(
        (event) => attendeesOf(event).length < memberIds.length,
      );
      const pool = personal.length > 0 ? personal : own;
      const days = pool.map((event) => event.dayIndex ?? 0);
      const firstDay = Math.min(...days);
      const lastDay = Math.max(...days);
      const arrival = pool
        .filter((event) => event.dayIndex === firstDay)
        .at(-1);
      const departure =
        lastDay > firstDay
          ? pool.find((event) => event.dayIndex === lastDay)
          : undefined;
      return { arrival, departure };
    },
  );
  const pickLegs = (
    legs: (TimelineEvent | undefined)[],
    isArrival: boolean,
  ) => {
    const chosenIds = new Set(legs.flatMap((leg) => (leg ? [leg.id] : [])));
    return travelEvents
      .filter((event) => chosenIds.has(event.id))
      .sort((first, second) =>
        isArrival ? landing(first) - landing(second) : 0,
      )
      .map((event) => travelLine(event, isArrival));
  };
  const arrivals = pickLegs(
    legsByPerson.map((legs) => legs.arrival),
    true,
  );
  const departures = pickLegs(
    legsByPerson.map((legs) => legs.departure),
    false,
  );

  const rentalLines = rentals.map((rental): PrintLine => {
    const pickup = dayAndTime(
      trip,
      rental.pickupDayIndex,
      rental.pickupTime || null,
    );
    const dropOff = dayAndTime(
      trip,
      rental.returnDayIndex,
      rental.returnTime || null,
    );
    return {
      key: rental.id,
      ref: { type: 'rental', id: rental.id, leg: 'pickup' },
      text: compact([
        `Car: ${rental.name}`,
        compact([pickup, dropOff]).join(' to '),
        rental.pickupAddress.trim() &&
          `Pick-up: ${rental.pickupAddress.trim()}`,
      ]).join(' · '),
    };
  });

  const stayBookings = stays.map((stay): PrintBooking => {
    const { checkIn, checkOut } = getStayTime(trip, stay);
    return {
      key: `stay-${stay.id}`,
      ref: { type: 'stay', id: stay.id },
      name: stay.name,
      lines: compact([
        stay.address.trim(),
        checkIn.dayIndex !== null &&
          `Check-in ${dayAndTime(trip, checkIn.dayIndex, checkIn.time)}`,
        checkOut.dayIndex !== null &&
          `Check-out ${dayAndTime(trip, checkOut.dayIndex, checkOut.time)}`,
        printedLink(stay.linkUrl, includeCodes),
        includeCodes &&
          stay.confirmationCode &&
          `Confirmation: ${stay.confirmationCode}`,
      ]),
    };
  });
  const rentalBookings = rentals.map((rental): PrintBooking => {
    const legLine = (label: string, parts: string[]) => {
      const text = compact(parts).join(' · ');
      return text ? `${label} ${text}` : null;
    };
    return {
      key: `rental-${rental.id}`,
      ref: { type: 'rental', id: rental.id, leg: 'pickup' },
      name: compact([
        rental.name,
        rental.vehicle && `(${rental.vehicle})`,
      ]).join(' '),
      lines: compact([
        legLine('Pick-up', [
          dayAndTime(trip, rental.pickupDayIndex, rental.pickupTime || null),
          rental.pickupAddress.trim(),
        ]),
        legLine('Return', [
          dayAndTime(trip, rental.returnDayIndex, rental.returnTime || null),
          (rental.returnAddress ?? rental.pickupAddress).trim(),
        ]),
        printedLink(rental.linkUrl, includeCodes),
        includeCodes &&
          rental.confirmationCode &&
          `Confirmation: ${rental.confirmationCode}`,
      ]),
    };
  });
  const travelBookings = includeCodes
    ? travelEvents.flatMap((event): PrintBooking[] => {
        const code = findLine(getTransitDetails(event).lines, 'Confirmation');
        const resolved = getEventTime(trip, event);
        return code
          ? [
              {
                key: `travel-${event.id}`,
                ref: { type: 'event', id: event.id },
                name: getEventTitle(event),
                lines: compact([
                  dayAndTime(trip, resolved.dayIndex, resolved.startTime),
                  `Confirmation: ${code}`,
                ]),
              },
            ]
          : [];
      })
    : [];

  const lastDay = dayCount - 1;
  const yearOfEnd = new Date(trip.endDate).getUTCFullYear();
  return {
    title: trip.title,
    subtitle: compact([
      `${getDayDateLabel(trip.startDate, 0)} to ${getDayDateLabel(trip.startDate, lastDay)}, ${yearOfEnd}`,
      trip.city && compact([trip.city.name, trip.city.region]).join(', '),
    ]).join(' · '),
    going:
      memberIds.length > 0
        ? `Going: ${joinNames(memberIds.map(nameOf))}`
        : null,
    scopeNote:
      scope === 'MINE'
        ? `${nameOf(currentUserId)}’s plan: their own events and travel, with the trip’s stays and cars`
        : null,
    sleeps,
    arrivals,
    departures,
    rentals: rentalLines,
    days,
    bookings: [...stayBookings, ...rentalBookings, ...travelBookings],
    link: `${source.origin}/waypoint?trip=${trip.id}`,
    footer: `Printed ${printedFormatter.format(new Date(source.now))}. Plans can change: the latest is in Waypoint`,
  };
}
