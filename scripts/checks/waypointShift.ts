import assert from 'node:assert/strict';

import type {
  TimelineEvent,
  TripSpace,
} from '../../src/apps/waypoint/types.ts';
import {
  canShiftWithinDay,
  formatShift,
  moveEventFieldsToDay,
  selectShiftFollowers,
  shiftEventFields,
  startingNow,
} from '../../src/apps/waypoint/utils/shift.ts';

const zone = 'America/Phoenix';
// Day 2 is Mon Oct 19 2026; Phoenix is UTC-7 all year.
const DAY_START = Date.UTC(2026, 9, 17);
const trip = {
  timeModel: 'RELATIVE',
  startDate: DAY_START,
  endDate: DAY_START + 4 * 86_400_000,
  timezone: zone,
} as unknown as TripSpace;
const at = (hour: number, minute = 0) =>
  Date.UTC(2026, 9, 19, hour + 7, minute);

const event = (id: string, fields: Partial<TimelineEvent>) =>
  ({
    id,
    title: id,
    eventType: 'ACTIVITY',
    dayIndex: 2,
    endDayIndex: 2,
    startTime: '08:00',
    endTime: null,
    arriveByTime: null,
    partOfDay: null,
    startAt: null,
    endAt: null,
    timezone: null,
    endTimezone: null,
    isArchived: false,
    isPlaceholder: null,
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: ['a'],
    ...fields,
  }) as unknown as TimelineEvent;

const uidsOf = (item: TimelineEvent) => item.assignedMemberIds;
const idsOf = (events: TimelineEvent[]) => events.map((item) => item.id);

const atv = event('atv', { endTime: '12:30', arriveByTime: '07:45' });
const downtown = event('downtown', {
  startTime: '13:00',
  assignedMemberIds: ['a', 'b'],
});
const cubs = event('cubs', { startTime: '15:00', assignedMemberIds: ['b'] });
const mine = event('mine', { startTime: '16:00', assignedMemberIds: ['a'] });
const hold = event('hold', {
  startTime: null,
  partOfDay: 'EVENING',
  isPlaceholder: true,
});
const heldAt = event('held-at', { startTime: '19:00', isPlaceholder: true });
const old = event('old', { startTime: '14:00', isArchived: true });
const flight = event('flight', { startTime: '17:00', eventType: 'TRAVEL' });
const earlier = event('earlier', { startTime: '07:00' });
const nextDay = event('next-day', {
  startTime: '09:00',
  dayIndex: 3,
  endDayIndex: 3,
});
const all = [
  atv,
  downtown,
  cubs,
  mine,
  hold,
  heldAt,
  old,
  flight,
  earlier,
  nextDay,
];

assert.deepEqual(idsOf(selectShiftFollowers(all, 'atv', uidsOf)), [
  'downtown',
  'mine',
  'held-at',
]);
assert.deepEqual(
  idsOf(selectShiftFollowers(all, 'cubs', uidsOf)),
  [],
  'an unrelated person stays and nothing after a late event moves',
);
assert.deepEqual(idsOf(selectShiftFollowers(all, 'downtown', uidsOf)), [
  'cubs',
  'mine',
  'held-at',
]);
assert.deepEqual(idsOf(selectShiftFollowers(all, 'missing', uidsOf)), []);
assert.deepEqual(idsOf(selectShiftFollowers([hold, atv], 'hold', uidsOf)), []);

assert.equal(canShiftWithinDay(atv, 60), true);
assert.equal(
  canShiftWithinDay(event('late', { startTime: '23:00' }), 60),
  false,
);
assert.equal(
  canShiftWithinDay(event('late', { startTime: '22:30' }), 60),
  true,
);
assert.equal(
  canShiftWithinDay(
    event('late-end', { startTime: '20:00', endTime: '23:30' }),
    30,
  ),
  false,
);
assert.equal(
  canShiftWithinDay(
    event('late-end', { startTime: '20:00', endTime: '23:30' }),
    29,
  ),
  true,
);
assert.equal(
  canShiftWithinDay(event('early', { startTime: '00:10' }), -15),
  false,
);
assert.equal(
  canShiftWithinDay(event('early', { startTime: '00:15' }), -15),
  true,
);
assert.equal(
  canShiftWithinDay(atv, -480),
  false,
  'the arrive-by passing midnight refuses it too',
);
assert.equal(
  canShiftWithinDay(hold, 15),
  false,
  'no clock start, nothing to shift',
);

assert.deepEqual(shiftEventFields(atv, 30), {
  startTime: '08:30',
  endTime: '13:00',
  arriveByTime: '08:15',
});
assert.deepEqual(shiftEventFields(downtown, -15), {
  startTime: '12:45',
  endTime: null,
  arriveByTime: null,
});
const instant = event('abs', {
  startTime: null,
  startAt: at(8),
  endAt: at(9, 30),
  dayIndex: null,
  endDayIndex: null,
});
assert.deepEqual(shiftEventFields(instant, 25), {
  startAt: at(8, 25),
  endAt: at(9, 55),
});

assert.equal(formatShift(25), '25 min later');
assert.equal(formatShift(-15), '15 min earlier');
assert.equal(formatShift(60), '1 hr later');
assert.equal(formatShift(65), '1 hr 5 min later');

const live = { ...trip };
const idle = {
  ...trip,
  startDate: DAY_START + 30 * 86_400_000,
  endDate: DAY_START + 34 * 86_400_000,
};
assert.deepEqual(startingNow(live, atv, at(8, 27)), {
  startTime: '08:25',
  minutes: 25,
});
assert.deepEqual(
  startingNow(live, atv, at(8, 28)),
  { startTime: '08:30', minutes: 30 },
  'rounds to the nearest 5',
);
assert.deepEqual(
  startingNow(live, atv, at(6, 3)),
  { startTime: '06:05', minutes: -115 },
  'two hours early is still offered',
);
assert.equal(
  startingNow(live, atv, at(5, 40)),
  null,
  'more than two hours before',
);
assert.deepEqual(startingNow(live, atv, at(10, 0)), {
  startTime: '10:00',
  minutes: 120,
});
assert.equal(
  startingNow(live, atv, at(10, 5)),
  null,
  'more than two hours after',
);
assert.equal(
  startingNow(live, atv, at(8, 1)),
  null,
  'already at the start to the nearest 5 minutes',
);
assert.equal(startingNow(idle, atv, at(8, 27)), null, 'not a live trip');
assert.equal(startingNow(live, hold, at(8, 27)), null, 'no clock start');
assert.equal(startingNow(live, { ...atv, isArchived: true }, at(8, 27)), null);
assert.equal(startingNow(live, nextDay, at(8, 27)), null, 'not today');
assert.equal(
  startingNow(live, event('late', { startTime: '23:50' }), at(23, 58)),
  null,
  'rounding up to midnight is not offered',
);

assert.equal(
  startingNow(
    live,
    event('done', { startTime: '06:30', endTime: '07:30' }),
    at(8, 27),
  ),
  null,
  'an event already over is not current',
);
const after = event('after', { startTime: '09:00', endTime: '09:30' });
assert.equal(
  startingNow(live, after, at(7, 30), [atv, after]),
  null,
  'another event comes first, so this one is not next',
);
assert.deepEqual(
  startingNow(live, atv, at(7, 32), [atv, after]),
  { startTime: '07:30', minutes: -30 },
  'the next event',
);

// Moving to another day keeps the clock and the span.
const dinner = event('dinner', { dayIndex: 1, endDayIndex: 2, startTime: '22:00', endTime: '01:00' });
assert.deepEqual(
  moveEventFieldsToDay(trip, dinner, 3),
  { dayIndex: 3, endDayIndex: 4 },
  'a relative event moved two days keeps its clock and its span',
);
assert.deepEqual(
  moveEventFieldsToDay(trip, event('loose', { dayIndex: null, endDayIndex: null, startTime: null }), 2),
  { dayIndex: 2, endDayIndex: 2 },
  'an event with no day lands on the chosen day',
);
const absolute = { ...trip, timeModel: 'ABSOLUTE' } as unknown as TripSpace;
const walk = event('walk', { dayIndex: null, endDayIndex: null, startTime: null, startAt: new Date(2026, 9, 19, 9, 30).getTime(), endAt: new Date(2026, 9, 19, 11).getTime() });
assert.deepEqual(
  moveEventFieldsToDay(absolute, walk, 4),
  { startAt: new Date(2026, 9, 21, 9, 30).getTime(), endAt: new Date(2026, 9, 21, 11).getTime() },
  'an absolute event moved two days keeps its local clock',
);

console.log('waypoint shift checks passed');
