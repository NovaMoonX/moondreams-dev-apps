// Run: npm run check:waypoint-print. Pins the decisions of Waypoint's printed plan (`buildPrintPlan`): who gets an arrival and a departure line, whose events print, what codes and links leave the page, and how a pencilled-in plan reads.
import assert from 'node:assert/strict';

import type {
  Rental,
  Stay,
  TimelineEvent,
  TripSpace,
} from '../../src/apps/waypoint/types.ts';
import {
  buildPrintPlan,
  type PrintPlanSource,
} from '../../src/apps/waypoint/utils/printPlan.ts';

const DAY_MS = 86_400_000;
const START = Date.UTC(2027, 5, 7);

const NAMES: Record<string, string> = {
  ana: 'Ana Lopez',
  ben: 'Ben Ito',
  cal: 'Cal Reed',
  dee: 'Dee Park',
  eli: 'Eli Stone',
  fay: 'Fay Moss',
  gus: 'Gus Hale',
  hal: 'Hal Voss',
};

const makeTrip = (uids: string[], id = 'trip-1') =>
  ({
    id,
    title: 'Lake week',
    startDate: START,
    endDate: START + 4 * DAY_MS,
    timeModel: 'RELATIVE',
    timezone: 'America/Los_Angeles',
    city: null,
    members: Object.fromEntries(uids.map((uid) => [uid, { role: 'MEMBER' }])),
  }) as unknown as TripSpace;

const event = (
  id: string,
  fields: Partial<TimelineEvent> = {},
): TimelineEvent =>
  ({
    id,
    tripId: 'trip-1',
    title: id,
    eventType: 'ACTIVITY',
    customTypeLabel: null,
    dayIndex: 1,
    endDayIndex: null,
    startTime: '10:00',
    endTime: null,
    partOfDay: null,
    timezone: null,
    endTimezone: null,
    locationName: null,
    address: null,
    eventDetails: null,
    notes: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    arriveByTime: null,
    arriveByNote: null,
    outingId: null,
    outingOrder: null,
    isArchived: false,
    isPlaceholder: false,
    ...fields,
  }) as unknown as TimelineEvent;

const only = (...uids: string[]): Partial<TimelineEvent> => ({
  attendeeTargetType: 'SPECIFIC_MEMBERS',
  assignedMemberIds: uids,
});

const leg = (
  id: string,
  dayIndex: number,
  startTime: string,
  endTime: string,
  transitType: string,
  transitDetails: Record<string, string | null>,
  fields: Partial<TimelineEvent> = {},
) =>
  event(id, {
    eventType: 'TRAVEL',
    dayIndex,
    startTime,
    endTime,
    eventDetails: { transitType, transitDetails },
    ...fields,
  } as Partial<TimelineEvent>);

const flight = (
  id: string,
  dayIndex: number,
  startTime: string,
  endTime: string,
  flightNumber: string,
  fields: Partial<TimelineEvent> = {},
  extra: Record<string, string | null> = {},
) =>
  leg(
    id,
    dayIndex,
    startTime,
    endTime,
    'FLIGHT',
    { flightNumber, airline: 'Delta', ...extra },
    fields,
  );

const stay = (id: string, fields: Partial<Stay> = {}): Stay =>
  ({
    id,
    tripId: 'trip-1',
    name: id,
    stayType: 'HOTEL',
    address: '1 Lake Rd',
    checkInDayIndex: 0,
    checkInTime: '15:00',
    checkOutDayIndex: 3,
    checkOutTime: '11:00',
    plannedArrivalDayIndex: null,
    plannedArrivalTime: null,
    plannedDepartureDayIndex: null,
    plannedDepartureTime: null,
    checkInTimezone: null,
    confirmationCode: null,
    linkUrl: null,
    ...fields,
  }) as unknown as Stay;

const rental = (id: string, fields: Partial<Rental> = {}): Rental =>
  ({
    id,
    tripId: 'trip-1',
    name: id,
    vehicle: null,
    pickupAddress: 'Airport',
    returnAddress: null,
    pickupDayIndex: 0,
    pickupTime: '12:00',
    returnDayIndex: 3,
    returnTime: '09:00',
    timezone: null,
    confirmationCode: null,
    linkUrl: null,
    ...fields,
  }) as unknown as Rental;

const plan = (events: TimelineEvent[], fields: Partial<PrintPlanSource> = {}) =>
  buildPrintPlan({
    trip: makeTrip(['ana', 'ben', 'cal', 'dee']),
    events,
    stays: [],
    rentals: [],
    memberNames: NAMES,
    scope: 'TRIP',
    currentUserId: 'ana',
    includeCodes: false,
    now: START,
    origin: 'https://apps.example.dev',
    ...fields,
  });

const rowTitles = (built: ReturnType<typeof plan>) =>
  built.days.flatMap((day) => day.rows.map((row) => row.title));
const cases: [string, () => void][] = [
  [
    'whole trip: every traveller gets an arrival and a departure line, not only first and last-day ones',
    () => {
      const built = plan([
        flight('in-ana', 0, '08:00', '10:00', 'DL 100', only('ana')),
        flight('out-ana', 4, '17:00', '19:00', 'DL 101', only('ana')),
        flight('in-ben', 2, '09:00', '11:00', 'DL 200', only('ben')),
        flight('out-ben', 3, '15:00', '17:00', 'DL 201', only('ben')),
      ]);
      assert.deepEqual(
        built.arrivals.map((line) => line.key),
        ['in-ana', 'in-ben'],
      );
      assert.deepEqual(
        built.departures.map((line) => line.key),
        ['out-ben', 'out-ana'],
      );
      assert.match(
        built.arrivals[1].text,
        /^Ben · Wed 11:00 AM · Delta DL 200$/,
      );
      assert.match(
        built.departures[0].text,
        /^Ben · Thu 3:00 PM · Delta DL 201$/,
      );
    },
  ],
  [
    'connecting legs: the arrival is the last leg of the first travel day, the departure the first leg of the last',
    () => {
      const built = plan([
        flight('in-1', 0, '06:00', '08:00', 'DL 1', only('ana')),
        flight('in-2', 0, '09:30', '12:00', 'DL 2', only('ana')),
        flight('out-1', 4, '07:00', '09:00', 'DL 3', only('ana')),
        flight('out-2', 4, '10:00', '13:00', 'DL 4', only('ana')),
      ]);
      assert.deepEqual(
        built.arrivals.map((line) => line.key),
        ['in-2'],
      );
      assert.deepEqual(
        built.departures.map((line) => line.key),
        ['out-1'],
      );
    },
  ],
  [
    'a leg the whole group takes counts only for someone with no leg of their own; walking, biking and scooting are never arrivals',
    () => {
      const built = plan([
        flight('group', 0, '10:00', '12:00', 'DL 9'),
        flight('ben-own', 0, '08:00', '09:00', 'DL 5', only('ben')),
        leg('walk', 0, '13:00', '13:20', 'WALK', {}, only('ana')),
        leg('bike', 0, '14:00', '14:20', 'BIKE', {}, only('cal')),
        leg('scoot', 0, '15:00', '15:20', 'SCOOTER', {}, only('dee')),
      ]);
      const keys = built.arrivals.map((line) => line.key);
      assert.deepEqual(keys, ['ben-own', 'group']);
      assert.match(built.arrivals[0].text, /^Ben · /);
      assert.ok(!keys.some((key) => ['walk', 'bike', 'scoot'].includes(key)));
    },
  ],
  [
    'arrivals sort by landing time, not by the order they were added',
    () => {
      const built = plan([
        flight('late', 0, '14:00', '18:30', 'DL 3', only('ana')),
        flight('early', 0, '06:00', '08:15', 'DL 1', only('ben')),
        flight('mid', 0, '09:00', '12:45', 'DL 2', only('cal')),
      ]);
      assert.deepEqual(
        built.arrivals.map((line) => line.key),
        ['early', 'mid', 'late'],
      );
    },
  ],
  [
    'just mine: only my events and my own travel print, stays and rentals still do, an outing keeps only my stops',
    () => {
      const outing = event('outing', {
        eventType: 'OUTING',
        title: 'Lake day',
        startTime: null,
      });
      const built = plan(
        [
          event('mine', only('ana')),
          event('theirs', only('ben')),
          event('everyone'),
          flight('in-ana', 0, '08:00', '10:00', 'DL 1', only('ana')),
          flight('in-ben', 0, '08:00', '10:00', 'DL 2', only('ben')),
          outing,
          event('stop-mine', {
            ...only('ana', 'ben'),
            outingId: 'outing',
            outingOrder: 0,
          }),
          event('stop-theirs', {
            ...only('ben'),
            outingId: 'outing',
            outingOrder: 1,
          }),
        ],
        {
          scope: 'MINE',
          stays: [stay('Lodge')],
          rentals: [rental('Hertz')],
        },
      );
      const titles = rowTitles(built);
      assert.ok(titles.includes('mine') && titles.includes('everyone'));
      assert.ok(!titles.includes('theirs') && !titles.includes('in-ben'));
      assert.ok(titles.includes('Lake day') && titles.includes('stop-mine'));
      assert.ok(!titles.includes('stop-theirs'));
      assert.deepEqual(
        built.arrivals.map((line) => line.key),
        ['in-ana'],
      );
      assert.deepEqual(
        built.sleeps.map((line) => line.key),
        ['Lodge'],
      );
      assert.deepEqual(
        built.rentals.map((line) => line.key),
        ['Hertz'],
      );
      assert.ok(
        titles.includes('Check in · Lodge') &&
          titles.includes('Pick up · Hertz'),
      );
    },
  ],
  [
    'codes off: no confirmation anywhere, a link prints as host and path only, no travel bookings; codes on: all of it',
    () => {
      const source = {
        events: [
          flight('trip-flight', 0, '08:00', '10:00', 'DL 1', only('ana'), {
            confirmationCode: 'ZX81QQ',
          }),
        ],
        stays: [
          stay('Lodge', {
            confirmationCode: 'STAY99',
            linkUrl: 'https://lodge.example.com/booking/room?code=SECRET1',
          }),
        ],
        rentals: [rental('Hertz', { confirmationCode: 'CAR77' })],
      };
      const off = plan(source.events, { ...source, includeCodes: false });
      const offText = JSON.stringify(off);
      assert.ok(!offText.includes('Confirmation'));
      assert.ok(!/ZX81QQ|STAY99|CAR77|SECRET1/.test(offText));
      assert.ok(
        off.bookings
          .flatMap((booking) => booking.lines)
          .includes('lodge.example.com/booking/room'),
      );
      assert.ok(
        !off.bookings.some((booking) => booking.key.startsWith('travel-')),
      );

      const on = plan(source.events, { ...source, includeCodes: true });
      const lines = on.bookings.flatMap((booking) => booking.lines);
      assert.ok(lines.includes('Confirmation: STAY99'));
      assert.ok(lines.includes('Confirmation: CAR77'));
      assert.ok(lines.includes('Confirmation: ZX81QQ'));
      assert.ok(
        lines.includes('https://lodge.example.com/booking/room?code=SECRET1'),
      );
      assert.ok(
        on.bookings.some((booking) => booking.key === 'travel-trip-flight'),
      );
    },
  ],
  [
    'an archived event never prints, nor does one that belongs to another trip',
    () => {
      const built = plan([
        event('kept'),
        event('archived', { isArchived: true }),
        event('elsewhere', { tripId: 'trip-2' }),
        flight('archived-flight', 0, '08:00', '10:00', 'DL 7', {
          isArchived: true,
        }),
      ]);
      assert.deepEqual(rowTitles(built), ['kept']);
      assert.deepEqual(built.arrivals, []);
      assert.deepEqual(built.departures, []);
    },
  ],
  [
    'a rental with no return day or time has no dangling "to" or "Return "',
    () => {
      const built = plan([], {
        rentals: [
          rental('Open-ended', {
            pickupAddress: '',
            returnDayIndex: null,
            returnTime: '',
          } as unknown as Partial<Rental>),
        ],
      });
      assert.equal(built.rentals[0].text, 'Car: Open-ended · Mon 12:00 PM');
      assert.ok(!built.rentals[0].text.includes(' to '));
      const lines = built.bookings.flatMap((booking) => booking.lines);
      assert.deepEqual(lines, ['Pick-up Mon 12:00 PM']);
      assert.ok(!lines.some((line) => /^Return\b/.test(line)));
    },
  ],
  [
    'more than six names reads "A, B, C, D, E, F and N more"',
    () => {
      const built = plan(
        [event('big', only('ana', 'ben', 'cal', 'dee', 'eli', 'fay', 'gus'))],
        { trip: makeTrip(Object.keys(NAMES)) },
      );
      assert.equal(
        built.days[1].rows[0].who,
        'Ana, Ben, Cal, Dee, Eli, Fay and 1 more',
      );
      assert.equal(
        built.going,
        'Going: Ana, Ben, Cal, Dee, Eli, Fay and 2 more',
      );
    },
  ],
  [
    'a pencilled-in dinner reads "Dinner · Evening · not decided yet" with no time of its own',
    () => {
      const built = plan([
        event('Dinner', {
          eventType: 'DINING',
          isPlaceholder: true,
          startTime: null,
          eventDetails: { mealType: 'DINNER', cuisines: [] },
        } as Partial<TimelineEvent>),
      ]);
      const row = built.days[1].rows[0];
      assert.equal(row.title, 'Dinner · Evening · not decided yet');
      assert.equal(row.time, '');
    },
  ],
  [
    'a day with nothing on it is still printed, with no rows',
    () => {
      const built = plan([event('only-day-1')]);
      assert.equal(built.days.length, 5);
      assert.deepEqual(built.days[3].rows, []);
      assert.equal(built.days[3].staying, null);
    },
  ],
];

cases.forEach(([title, run]) => {
  run();
  console.log(`ok - ${title}`);
});
