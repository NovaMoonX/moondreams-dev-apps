import assert from 'node:assert/strict';

import {
  buildScrubberNotches,
  getDayStepIndex,
  getNearestNotchIndex,
  getNotchValueText,
  getNowOffset,
  getScrubberStayLine,
  getTrackX,
} from '../../src/apps/waypoint/utils/scrubber.ts';
import type { Stay, TimelineEvent, TripSpace } from '../../src/apps/waypoint/types.ts';

const DAY_MS = 86_400_000;
const start = Date.UTC(2027, 2, 11);

const trip = (days: number): TripSpace =>
  ({
    id: 't',
    title: 'Trip',
    startDate: start,
    endDate: start + (days - 1) * DAY_MS,
    timeModel: 'RELATIVE',
    timezone: 'America/Phoenix',
    members: { me: {}, sam: {} },
  }) as unknown as TripSpace;

const event = (id: string, dayIndex: number, startTime: string | null, fields: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({
    id,
    title: id,
    dayIndex,
    endDayIndex: dayIndex,
    startTime,
    endTime: null,
    partOfDay: null,
    timezone: null,
    endTimezone: null,
    locationName: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    isArchived: false,
    isPlaceholder: null,
    ...fields,
  }) as unknown as TimelineEvent;

// Four days, 13 events for me (one only Sam's, one archived): one notch per event, an empty day keeps one notch.
{
  const fourDays = trip(4);
  const events = [
    event('land', 0, '12:10'),
    event('groceries', 0, '15:00'),
    event('pizza', 0, '19:00'),
    event('atv', 2, '08:00'),
    event('free', 2, '12:00'),
    event('downtown', 2, '13:00'),
    event('cubs', 2, '13:05', { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['sam'] }),
    event('tacos', 2, '19:00'),
    event('old', 2, '20:00', { isArchived: true }),
    event('brunch', 3, '09:00'),
    event('leave', 3, '14:15'),
  ];
  const layout = buildScrubberNotches(fourDays, events, 'me', 350);
  assert.equal(layout.isDaysOnly, false);
  assert.deepEqual(
    layout.notches.map((notch) => notch.event?.id ?? `day-${notch.dayIndex}`),
    ['land', 'groceries', 'pizza', 'day-1', 'atv', 'free', 'downtown', 'tacos', 'brunch', 'leave'],
  );
  assert.equal(getNotchValueText(fourDays, layout, layout.notches[3]).endsWith('nothing for you yet'), true);

  // Now at 10:52 on Day 3 sits between the ATV tour and the free afternoon.
  const now = getNowOffset(layout, 2, '10:52');
  const atv = layout.notches[4];
  const free = layout.notches[5];
  assert.equal(now.dayIndex, 2);
  assert.ok(now.offset > atv.offset && now.offset < free.offset);
  // Before the first event and after the last, now runs to the day's edges.
  assert.equal(getNowOffset(layout, 1, '12:00').offset, 0.5);
  assert.equal(getNowOffset(layout, 2, '00:00').offset, 0);
  assert.ok(getNowOffset(layout, 2, '23:59').offset < 1);
  assert.deepEqual(getNowOffset(layout, -1, '09:00'), { dayIndex: 0, offset: 0 });
  assert.deepEqual(getNowOffset(layout, 9, '09:00'), { dayIndex: 3, offset: 1 });

  // Snapping: a finger on a notch picks it; Page keys land on a day's first notch.
  const x = getTrackX(350, layout.dayCount, free.dayIndex, free.offset);
  assert.equal(getNearestNotchIndex(layout, 350, x + 2), 5);
  assert.equal(getDayStepIndex(layout, 5, 1), 8);
  assert.equal(getDayStepIndex(layout, 5, -1), 3);
  assert.equal(getDayStepIndex(layout, 0, -1), 0);

  // Days keep their order across the track and the breaks between them.
  const xs = layout.notches.map((notch) => getTrackX(350, layout.dayCount, notch.dayIndex, notch.offset));
  assert.deepEqual([...xs].sort((a, b) => a - b), xs);
  assert.ok(Math.max(...xs) <= 350);
}

// Too many to sit 12px apart: days only, and a 50-day trip still fits its track.
{
  const fifty = trip(50);
  const events = Array.from({ length: 50 }, (_, dayIndex) => [event(`a${dayIndex}`, dayIndex, '09:00'), event(`b${dayIndex}`, dayIndex, '18:00')]).flat();
  const layout = buildScrubberNotches(fifty, events, 'me', 350);
  assert.equal(layout.isDaysOnly, true);
  assert.equal(layout.notches.length, 50);
  assert.ok(layout.notches.every((notch) => notch.event === null));
  assert.ok(getTrackX(350, 50, 49, 1) <= 350.0001);
  assert.equal(getNotchValueText(fifty, layout, layout.notches[3]).includes('Day 4'), true);
  assert.ok(getNotchValueText(fifty, layout, layout.notches[3]).includes('2 plans, first a3'));
  // 4 days at 350px are 80px each: six events on a day sit 13px apart, seven would be 11px.
  const four = trip(4);
  const many = (count: number) => Array.from({ length: count }, (_, index) => event(`e${index}`, index % 4, '10:00'));
  assert.equal(buildScrubberNotches(four, many(24), 'me', 350).isDaysOnly, false);
  assert.equal(buildScrubberNotches(four, many(25), 'me', 350).isDaysOnly, true);
  // One crowded day among quiet ones tips the strip too, though the trip-wide count is low.
  const crowded = [...Array.from({ length: 7 }, (_, index) => event(`c${index}`, 0, '10:00')), event('q1', 1, '10:00'), event('q2', 2, '10:00')];
  assert.equal(buildScrubberNotches(four, crowded, 'me', 350).isDaysOnly, true);
  const sixOnOne = crowded.slice(1);
  const sixLayout = buildScrubberNotches(four, sixOnOne, 'me', 350);
  assert.equal(sixLayout.isDaysOnly, false);
  const sixXs = sixLayout.notches.map((notch) => getTrackX(350, 4, notch.dayIndex, notch.offset));
  assert.ok(sixXs.slice(1).every((x, index) => x - sixXs[index] >= 12));
  // Unmeasured: events, never a flash of days.
  assert.equal(buildScrubberNotches(fifty, events, 'me', null).isDaysOnly, false);
}

// The stay line: the night's stay, or on its last morning, "until" its check-out.
{
  const fourDays = trip(4);
  const stay = { id: 's', name: 'Arcadia house', checkInDayIndex: 0, checkInTime: '16:00', checkOutDayIndex: 3, checkOutTime: '11:00' } as unknown as Stay;
  const clock = (time: string) => (time === '11:00' ? '11:00 AM' : time);
  assert.equal(getScrubberStayLine(fourDays, [stay], 2, clock), 'Arcadia house');
  assert.equal(getScrubberStayLine(fourDays, [stay], 3, clock), 'Arcadia house until 11:00 AM');
  assert.equal(getScrubberStayLine(fourDays, [], 2, clock), null);
}

console.log('waypoint scrubber: ok');
