import assert from 'node:assert/strict';

import {
  buildHeadsUp,
  wontBeBackAtStay,
  getHeadsUpMoreLabel,
  getHeadsUpWeight,
  getHeadsUpWindow,
  type HeadsUpEvent,
  type HeadsUpHour,
  type HeadsUpRoute,
  type HeadsUpStop,
  type HeadsUpToDo,
} from '../../src/apps/waypoint/utils/headsUp.ts';
import { buildHeadsUpRoute } from '../../src/apps/waypoint/utils/headsUpRoute.ts';
import { formatEventLeaveBy } from '../../src/apps/waypoint/utils/tripTime.ts';
import type { EventLink, Stay, TimelineEvent, TravelInfo, TravelLeg, TripSpace } from '../../src/apps/waypoint/types.ts';
import {
  defaultLegMode,
  estimateWalkMinutes,
  formatLegDistance,
  formatLegLabel,
  formatLegPhrase,
  formatLegMinutes,
  findBookingStops,
  getDayLegs,
  getLegLookups,
  getLegMinutes,
  getLookupKey,
  getViaStayOption,
  isEstimatedWalk,
  isTightLeg,
  type RouteAnswer,
} from '../../src/apps/waypoint/utils/legs.ts';
import { formatBookedLine, readBookedLeg, readBookedLegFit, toFitBooking, type BookedLeg } from '../../src/apps/waypoint/utils/bookedLegs.ts';
import {
  createEventLink,
  getEventLinkImage,
  getPrimaryEventLink,
  readEventLinks,
  setFirstEventLink,
  toSavedLinks,
} from '../../src/apps/waypoint/utils/eventLinks.ts';
import { isGoogleMapsLink, labelLink } from '../../src/apps/waypoint/utils/linkLabels.ts';
import {
  checkTimeFit,
  checkVenueHours,
  getCountedEndMs,
  getHoursOn,
  getTripWeekday,
  getWeekdayLabel,
  type FitStop,
} from '../../src/apps/waypoint/utils/timeFit.ts';

const zone = 'America/Los_Angeles';
// Mon Oct 19 2026 is day 2; Los Angeles is UTC-7 then.
const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 9, 17 + day, hour + 7, minute);
const H = 3_600_000;

const atv: HeadsUpEvent = { id: 'atv', title: 'ATV tour', dayIndex: 2, startsAt: at(2, 8), endsAt: at(2, 12, 30), isIndoor: false, zone: null, attire: null };
const museum: HeadsUpEvent = { id: 'museum', title: 'Heard Museum', dayIndex: 2, startsAt: at(2, 13), endsAt: at(2, 15), isIndoor: true, zone: null, attire: null };
const garden: HeadsUpEvent = { id: 'garden', title: 'Desert Botanical Garden', dayIndex: 2, startsAt: at(2, 15, 30), endsAt: at(2, 17), isIndoor: false, zone: null, attire: null };
const dinner: HeadsUpEvent = { id: 'dinner', title: 'Dinner at Barrio Café', dayIndex: 2, startsAt: at(2, 19, 30), endsAt: at(2, 21), isIndoor: true, zone: null, attire: null };
const hike: HeadsUpEvent = { id: 'hike', title: 'Camelback hike', dayIndex: 3, startsAt: at(3, 6, 30), endsAt: at(3, 9), isIndoor: false, zone: null, attire: null };
const waiver: HeadsUpToDo = { id: 'waiver', title: 'Sign the ATV waiver', eventId: 'atv', dueAt: at(2, 7, 45), isPacking: false };
const water: HeadsUpToDo = { id: 'water', title: 'Bring water', eventId: 'hike', dueAt: null, isPacking: true };

const calm = (from: number, count: number, overrides: Record<number, Partial<HeadsUpHour>> = {}): HeadsUpHour[] =>
  Array.from({ length: count }, (_, index) => ({
    startsAt: from + index * H,
    zone: null,
    temp: 70,
    precipChance: 0,
    weatherCode: 1,
    ...overrides[index],
  }));
const day2 = (overrides: Record<number, Partial<HeadsUpHour>> = {}) => calm(at(2, 0), 48, overrides);

const windowAt = (now: number, hour: number, events: HeadsUpEvent[], todayIndex = 2, dayCount = 5) =>
  getHeadsUpWindow({ now, hour, todayIndex, dayCount, events, tomorrowNoonAt: at(todayIndex + 1, 12) });
const linesAt = (now: number, hour: number, events: HeadsUpEvent[], todos: HeadsUpToDo[], hours: HeadsUpHour[], route: HeadsUpRoute | null = null) =>
  buildHeadsUp({ now, zone, window: windowAt(now, hour, events), events, todos, hours, route });

const day = [atv, museum, garden, dinner, hike];

// The window.
assert.deepEqual(windowAt(at(2, 7), 7, day), { isTomorrow: false, dayIndex: 2, from: at(2, 7), to: at(2, 21) }, 'today runs to the last event');
assert.equal(windowAt(at(2, 22), 22, [atv, hike])?.isTomorrow, true, 'from 20:00 with nothing left, tomorrow');
assert.equal(windowAt(at(2, 22), 22, [atv, hike])?.to, at(3, 12), 'tomorrow runs to noon');
assert.equal(windowAt(at(2, 19, 59), 19, [atv, hike]), null, '19:59 with nothing left is not yet tomorrow');
assert.equal(windowAt(at(2, 20, 30), 20, day)?.isTomorrow, false, '20:30 with dinner still on stays today');
assert.equal(windowAt(at(4, 21), 21, [], 4, 5), null, 'the last evening has no tomorrow');
assert.equal(
  getHeadsUpWindow({ now: at(-1, 18), hour: 18, todayIndex: -1, dayCount: 5, events: [{ ...atv, dayIndex: 0, startsAt: at(0, 8), endsAt: at(0, 15) }], tomorrowNoonAt: at(0, 12) })?.to,
  at(0, 15),
  'the evening before Day 1 covers Day 1',
);
assert.equal(
  getHeadsUpWindow({ now: at(-1, 17), hour: 17, todayIndex: -1, dayCount: 5, events: [{ ...atv, dayIndex: 0, startsAt: at(0, 8) }], tomorrowNoonAt: at(0, 12) }),
  null,
  'not before 18:00 the evening before',
);

assert.equal(windowAt(at(2, 20), 20, [atv, hike])?.isTomorrow, true, '20:00 exactly with nothing left, tomorrow');
assert.equal(windowAt(at(2, 21), 21, [dinner, hike])?.isTomorrow, true, 'an event ending now is over');
const noEnd: HeadsUpEvent = { ...garden, id: 'noEnd', endsAt: null };
assert.equal(windowAt(at(2, 16), 16, [noEnd, hike])?.to, at(2, 16, 30), 'no end time counts one hour');
assert.equal(windowAt(at(2, 16, 30), 16, [noEnd, hike]), null, 'and is over an hour after it starts');

// Line 1: to-dos.
const morning = linesAt(at(2, 7), 7, day, [waiver, water], day2());
assert.equal(morning.length, 1, 'only the window’s to-do');
assert.equal(morning[0].kind, 'TODO_BEFORE_EVENT');
assert.equal(morning[0].isUrgent, true);
assert.equal(morning[0].detail, 'Before ATV tour · by 7:45 AM');
assert.equal(morning[0].text, 'Sign the ATV waiver: before ATV tour · by 7:45 AM');
assert.equal(linesAt(at(2, 9), 9, day, [waiver], day2()).length, 0, 'gone once the event starts');
assert.equal(linesAt(at(2, 22), 22, [atv, hike], [water], calm(at(2, 0), 48))[0]?.title, 'Bring water', 'for tomorrow');

// Line 3: rain, showers, storms, only while out.
const rain = linesAt(at(2, 7), 7, day, [], day2({ 15: { precipChance: 60 } }));
assert.deepEqual(rain.map((line) => [line.kind, line.title, line.isUrgent]), [['RAIN', 'Rain likely around 3 PM', false]]);
assert.equal(rain[0].text, 'Rain likely around 3 PM: bring an umbrella');
assert.equal(linesAt(at(2, 7), 7, day, [], day2({ 15: { precipChance: 40 } }))[0]?.kind, 'SHOWER');
assert.equal(linesAt(at(2, 7), 7, day, [], day2({ 14: { precipChance: 80 } })).length, 0, 'indoors at the museum');
assert.equal(linesAt(at(2, 7), 7, day, [], day2({ 7: { precipChance: 80 } })).length, 0, 'still at the stay before the first event');
assert.equal(linesAt(at(2, 7), 7, day, [], day2({ 18: { precipChance: 80 } }))[0]?.kind, 'RAIN', 'between events counts as out');
const storm = linesAt(at(2, 7), 7, day, [], day2({ 9: { weatherCode: 95, precipChance: 90 } }));
assert.deepEqual(storm.map((line) => [line.kind, line.isUrgent]), [['STORM', true]], 'a storm replaces the rain line');

// Line 4: cold and heat.
const cold = linesAt(at(2, 7), 7, day, [], day2({ 7: { temp: 72 }, 19: { temp: 52 } }));
assert.deepEqual(cold.map((line) => line.title), ['Down to 52° by Dinner at Barrio Café']);
assert.equal(linesAt(at(2, 7), 7, day, [], day2({ 7: { temp: 80 }, 13: { temp: 64 } }))[0]?.kind, 'COLD', '15° colder than now');
const hot = linesAt(at(2, 7), 7, day, [], day2({ 16: { temp: 92 } }));
assert.deepEqual(hot.map((line) => line.title), ['92° at Desert Botanical Garden at 4 PM']);
assert.equal(linesAt(at(2, 7), 7, day, [], day2({ 14: { temp: 95 } })).length, 0, 'indoor heat asks nothing');

// Order and the fold.
const many = linesAt(at(2, 7), 7, day, [waiver], day2({ 9: { weatherCode: 95 }, 16: { temp: 92 }, 19: { temp: 50 } }));
assert.deepEqual(many.map((line) => line.kind), ['TODO_BEFORE_EVENT', 'STORM', 'COLD', 'HOT']);
assert.equal(getHeadsUpMoreLabel(many), '1 more');
assert.equal(getHeadsUpMoreLabel([...many, { ...many[3], key: 'x' }]), '2 more');
assert.equal(getHeadsUpMoreLabel([many[2], many[3], many[2], many[0]]), '1 more · 1 urgent');
assert.equal(getHeadsUpMoreLabel(many.slice(0, 3)), null);

// Edges.
assert.deepEqual(linesAt(at(2, 7), 7, day, [waiver], []).map((line) => line.kind), ['TODO_BEFORE_EVENT'], 'no forecast keeps the to-do');
assert.equal(linesAt(at(2, 7), 7, day, [], []).length, 0, 'no forecast, no weather');
const day1 = [{ ...atv, dayIndex: 0, startsAt: at(0, 8), endsAt: at(0, 12) }];
const eve = getHeadsUpWindow({ now: at(-1, 19), hour: 19, todayIndex: -1, dayCount: 5, events: day1, tomorrowNoonAt: at(0, 12) });
assert.deepEqual(
  buildHeadsUp({ now: at(-1, 19), zone, window: eve, events: day1, todos: [waiver], hours: calm(at(0, 0), 24, { 9: { precipChance: 70 } }), route: null }).map((line) => line.kind),
  ['TODO_BEFORE_EVENT', 'RAIN'],
  'the evening before Day 1 reads Day 1',
);

// What to wear.
const smart = { ...dinner, attire: 'smart casual' };
assert.deepEqual(
  linesAt(at(2, 7), 7, [atv, smart], [waiver], []).map((line) => [line.kind, line.title, line.isUrgent]),
  [
    ['TODO_BEFORE_EVENT', 'Sign the ATV waiver', true],
    ['ATTIRE', 'Smart casual for Dinner at Barrio Café, 7:30 PM', false],
  ],
  'what to wear comes after the to-dos, for a later event, and is ordinary',
);
assert.equal(linesAt(at(2, 7), 7, [{ ...atv, attire: ' Casual ' }, dinner], [], []).length, 0, 'casual says nothing');
assert.equal(linesAt(at(2, 20), 20, [{ ...atv, attire: 'Active' }, smart], [], []).length, 0, 'not once the event has started');
assert.equal(linesAt(at(2, 22), 22, [atv, { ...hike, attire: 'Active' }], [], [])[0]?.title, 'Active for Camelback hike, 6:30 AM', 'and for tomorrow');

// Zones and the clock change.
const denver: HeadsUpEvent = { ...atv, id: 'denver', zone: 'America/Denver' };
assert.equal(
  buildHeadsUp({ now: at(2, 7), zone, window: windowAt(at(2, 7), 7, [denver]), events: [denver], todos: [{ ...waiver, eventId: 'denver' }], hours: [], route: null })[0]?.detail,
  'Before ATV tour · by 8:45 AM',
  'an event in another zone reads its own clock',
);
assert.equal(
  linesAt(at(2, 7), 7, day, [], day2({ 15: { precipChance: 60, zone: 'America/Denver' } }))[0]?.title,
  'Rain likely around 4 PM',
  'an hour reads its own place’s clock',
);
assert.equal(rain[0].hourAt, at(2, 15), 'a weather line names its hour');
assert.equal(rain[0].eventId, 'garden', 'and the outdoor plan it falls in');
// Sun Nov 1 2026: Los Angeles falls back from UTC-7 to UTC-8 at 2 AM.
const fallBack: HeadsUpEvent = { id: 'fb', title: 'Pier walk', dayIndex: 0, startsAt: Date.UTC(2026, 10, 1, 18), endsAt: Date.UTC(2026, 10, 1, 20), isIndoor: false, zone: null, attire: null };
assert.equal(
  buildHeadsUp({
    now: Date.UTC(2026, 10, 1, 16),
    zone,
    window: { isTomorrow: false, dayIndex: 0, from: Date.UTC(2026, 10, 1, 16), to: Date.UTC(2026, 10, 1, 20) },
    events: [fallBack],
    todos: [],
    hours: [{ startsAt: Date.UTC(2026, 10, 1, 19), zone: null, temp: 60, precipChance: 70, weatherCode: 61 }],
    route: null,
  })[0]?.title,
  'Rain likely around 11 AM',
  'after the clocks go back',
);

// The weight.
const today = { isTomorrow: false };
const tomorrow = { isTomorrow: true };
assert.deepEqual(getHeadsUpWeight(storm, today, atv.startsAt, at(2, 7)), { position: 'LEAD', tone: 'WARNING' }, 'a storm alone');
assert.deepEqual(getHeadsUpWeight(morning, today, atv.startsAt, at(2, 7)), { position: 'LEAD', tone: 'WARNING' }, 'a to-do alone');
assert.deepEqual(getHeadsUpWeight(rain, today, atv.startsAt, at(2, 7)), { position: 'LEAD', tone: 'SECONDARY' }, 'rain alone');
assert.deepEqual(getHeadsUpWeight(storm, today, atv.startsAt, at(2, 9)), { position: 'BELOW', tone: 'MUTED' }, 'after the first event');
assert.equal(storm[0].isUrgent, true, 'the stepped-down storm line keeps its warning');
assert.equal(getHeadsUpWeight([], today, atv.startsAt, at(2, 7)), null, 'no lines, no block');
assert.equal(getHeadsUpWeight([], today, atv.startsAt, at(2, 9)), null, 'no lines after the first event either');
assert.deepEqual(getHeadsUpWeight(rain, tomorrow, null, at(2, 21)), { position: 'BELOW', tone: 'SECONDARY' }, 'for tomorrow sits below');
assert.deepEqual(getHeadsUpWeight(morning, tomorrow, null, at(2, 21)), { position: 'LEAD', tone: 'WARNING' }, 'an urgent tomorrow leads');

// When a time doesn't fit.
const fit = (id: string, title: string, start: [number, number], end: [number, number] | null, uids = ['alex'], eventType: FitStop['eventType'] = 'ACTIVITY'): FitStop => ({
  id,
  title,
  eventType,
  startMs: at(2, ...start),
  endMs: end === null ? null : at(2, ...end),
  uids,
  startLabel: `${start[0] % 12 || 12}:${String(start[1]).padStart(2, '0')}`,
  endLabel: end === null ? null : `${end[0] % 12 || 12}:${String(end[1]).padStart(2, '0')}`,
});
const tour = fit('atv', 'ATV tour', [8, 0], [12, 30]);
const brunch = fit('snooze', 'Snooze', [10, 0], null, ['alex'], 'DINING');
const gardenStop = fit('garden', 'Desert Botanical Garden', [10, 35], [12, 0]);
const textsOf = (stop: FitStop, others: FitStop[], now: number | null = null) => checkTimeFit({ stop, others, now }).map((line) => line.text);
assert.equal(getCountedEndMs(brunch), at(2, 11), 'no end counts an hour');
assert.equal(getCountedEndMs(fit('run', 'Grocery run', [17, 15], null, ['alex'], 'ERRAND')), at(2, 17, 45), 'an errand counts half an hour');
assert.deepEqual(textsOf(brunch, [tour]), ['Overlaps ATV tour (8:00 to 12:30)'], 'inside a longer event');
assert.deepEqual(textsOf(brunch, [gardenStop]), ['Only 35 min at Snooze before Desert Botanical Garden'], 'too little time there');
assert.deepEqual(textsOf(brunch, [fit('garden', 'Desert Botanical Garden', [11, 0], null)]), [], 'an hour exactly is enough');
assert.deepEqual(textsOf(brunch, [fit('other', 'Spa', [10, 20], null, ['sam'])]), [], 'someone else’s plan is never compared');
assert.deepEqual(textsOf(fit('free', 'Lunch', [12, 0], [13, 0]), [tour]), ['Overlaps ATV tour (8:00 to 12:30)'], 'an end inside the other');
assert.deepEqual(textsOf(fit('late', 'Lunch', [12, 30], [13, 30]), [tour]), [], 'starting as the other ends');
assert.deepEqual(textsOf(fit('early', 'Coffee', [7, 30], [8, 15]), [tour]), ['Overlaps ATV tour (8:00 to 12:30)'], 'running into the next one');
assert.deepEqual(textsOf(fit('early', 'Coffee', [7, 30], null), [tour]), ['Only 30 min at Coffee before ATV tour'], 'no end before the next one says the time there');
assert.deepEqual(textsOf(brunch, [tour, gardenStop], at(2, 10, 30)), [
  'Overlaps ATV tour (8:00 to 12:30)',
  'Only 35 min at Snooze before Desert Botanical Garden',
  'That’s earlier than now',
], 'several lines, overlap first, past last');
assert.deepEqual(textsOf(brunch, [], at(2, 9)), [], 'later than now is fine');
assert.deepEqual(
  textsOf(fit('busy', 'Lunch', [12, 0], [13, 0]), [tour, fit('a', 'Call', [12, 10], null), fit('b', 'Nap', [12, 20], null)], at(2, 12, 30)),
  ['Overlaps ATV tour (8:00 to 12:30)', 'Overlaps Call (12:10)', 'That’s earlier than now'],
  'the past line survives many overlaps',
);
assert.deepEqual(textsOf(fit('same', 'Snack', [8, 0], null), [tour]), ['Overlaps ATV tour (8:00 to 12:30)'], 'the same start overlaps');

const week = [
  ...[1, 2, 3, 4, 5, 6].map((day) => ({ openDay: day, openTime: '11:00', closeDay: day, closeTime: '21:00' })),
  { openDay: 0, openTime: '12:00', closeDay: 0, closeTime: '18:00' },
];
const lateBar = [{ openDay: 5, openTime: '18:00', closeDay: 6, closeTime: '02:00' }];
const split = [
  { openDay: 2, openTime: '11:30', closeDay: 2, closeTime: '14:00' },
  { openDay: 2, openTime: '17:00', closeDay: 2, closeTime: '22:00' },
];
assert.deepEqual(getTripWeekday({ startDate: Date.UTC(2026, 11, 11) }, 0), { day: 5, label: 'Fri' }, 'a trip day’s weekday is read in UTC');
assert.deepEqual([0, 5, 6].map(getWeekdayLabel), ['Sun', 'Fri', 'Sat'], 'a weekday’s short name');
assert.deepEqual(getHoursOn(week, 5), { kind: 'OPEN', open: '11:00', close: '21:00', nightBefore: null }, 'a day’s hours');
assert.deepEqual(getHoursOn(lateBar, 1), { kind: 'CLOSED', nightBefore: null }, 'nothing opens that day');
assert.deepEqual(getHoursOn(lateBar, 6), { kind: 'CLOSED', nightBefore: '02:00' }, 'the night before runs past midnight');
assert.deepEqual(getHoursOn(lateBar, 5), { kind: 'OPEN', open: '18:00', close: '02:00', nightBefore: null }, 'a close after midnight keeps its clock time');
assert.deepEqual(getHoursOn(split, 2), { kind: 'OPEN', open: '11:30', close: '22:00', nightBefore: null }, 'a split day runs first open to last close');
assert.equal(getHoursOn([], 2), null, 'no week, no hours');
assert.equal(getHoursOn([{ openDay: 0, openTime: '00:00', closeDay: null, closeTime: null }], 2), null, 'always open has no hours');
const venue = (hours: Parameters<typeof checkVenueHours>[0]['hours'], startTime: string, endTime: string | null, eventType: 'DINING' | 'ERRAND' = 'DINING') =>
  checkVenueHours({ hours, startTime, endTime, eventType, weekdayLabel: 'Fri' })?.text ?? null;
const lunchHours = { kind: 'OPEN' as const, open: '11:00', close: '21:00' };
assert.equal(venue(lunchHours, '19:00', null), null, 'inside the hours is fine');
assert.equal(venue(lunchHours, '10:30', null), 'Opens at 11:00 AM on Fri', 'before opening');
assert.equal(venue(lunchHours, '20:30', null), 'Closed by 9:00 PM on Fri', 'the counted hour runs past closing');
assert.equal(venue(lunchHours, '20:30', null, 'ERRAND'), null, 'an errand counts half an hour');
assert.equal(venue(lunchHours, '19:00', '21:30'), 'Closed by 9:00 PM on Fri', 'an end after closing');
assert.equal(venue({ kind: 'CLOSED' }, '12:00', null), 'Closed all day on Fri', 'closed that day');
const barHours = { kind: 'OPEN' as const, open: '18:00', close: '02:00' };
assert.equal(venue(barHours, '23:30', '01:30'), null, 'an evening past midnight inside a late close');
assert.equal(venue(barHours, '01:00', null), null, 'after midnight before a late close');
assert.equal(venue(barHours, '01:30', '02:30'), 'Closed by 2:00 AM on Fri', 'past a late close');
assert.equal(venue({ kind: 'CLOSED', nightBefore: '02:00' }, '01:00', '01:45'), null, 'open from the night before, though nothing opens that day');
assert.equal(venue({ kind: 'CLOSED', nightBefore: '02:00' }, '01:30', null), 'Closed by 2:00 AM on Fri', 'past the night before’s close');
assert.equal(venue({ kind: 'OPEN', open: '18:00', close: '02:00', nightBefore: null }, '01:00', null), 'Opens at 6:00 PM on Fri', 'with the week known, an early hour is not the same day’s night');

assert.deepEqual(labelLink('https://www.opentable.com/r/x', []), { kind: 'RESERVATION', label: 'Reservation' });
assert.equal(labelLink('https://resy.com/cities/sea/x', []).kind, 'RESERVATION');
assert.equal(labelLink('https://www.ticketmaster.com/event/1', []).kind, 'TICKETS');
assert.equal(labelLink('https://www.airbnb.com/rooms/1', []).kind, 'BOOKING');
assert.equal(labelLink('https://example.com/menu', []).kind, 'MENU', 'a menu path');
assert.deepEqual(labelLink('https://example.com', []), { kind: 'WEBSITE', label: 'Website' }, 'the first plain site');
assert.deepEqual(labelLink('https://other.example.org/page', ['WEBSITE']), { kind: 'OTHER', label: 'other.example.org' }, 'a second plain site');
assert.equal(isGoogleMapsLink('https://maps.app.goo.gl/abc123'), true);
assert.equal(isGoogleMapsLink('https://www.google.com/maps/place/Pike+Place'), true);
assert.equal(isGoogleMapsLink('https://example.com/maps'), false);

const preview = (imageUrl: string | null) => ({ title: 't', description: null, imageUrl, siteName: null, fetchedAt: 1 });
const link = (id: string, kind: EventLink['kind'], imageUrl: string | null = null): EventLink => ({
  id,
  url: `https://${id}.example.com`,
  label: id,
  kind,
  preview: imageUrl ? preview(imageUrl) : null,
  isFromGoogleMaps: false,
});

const legacy = readEventLinks({ links: [], linkUrl: ' https://old.example.com ', linkKind: 'RESERVATION', linkPreview: null });
assert.equal(legacy.length, 1, 'an old single link reads as one link');
assert.deepEqual([legacy[0].url, legacy[0].kind, legacy[0].label], ['https://old.example.com', 'RESERVATION', 'Reservation']);
assert.equal(readEventLinks({ linkUrl: 'https://old.example.com', linkKind: null }).at(0)?.kind, 'WEBSITE', 'no kind reads as Website');
assert.deepEqual(readEventLinks({ links: [], linkUrl: null }), []);
const saved = [link('a', 'MENU')];
assert.equal(readEventLinks({ links: saved, linkUrl: 'https://old.example.com' }), saved, 'links win over the old fields');

const strict = { isAnyKind: false };
assert.equal(getPrimaryEventLink([link('m', 'MENU'), link('w', 'WEBSITE'), link('r', 'RESERVATION')], strict)?.id, 'r', 'a booking link first');
assert.equal(getPrimaryEventLink([link('m', 'MENU'), link('w', 'WEBSITE'), link('x', 'OTHER')], strict)?.id, 'w', 'else the Website');
assert.equal(getPrimaryEventLink([link('m', 'MENU'), link('x', 'OTHER')], strict), null, 'menu and other never lead the details');
assert.equal(getPrimaryEventLink([link('m', 'MENU')], { isAnyKind: true })?.id, 'm', 'outside the gate a lone menu link still opens');
assert.equal(getPrimaryEventLink([], { isAnyKind: true }), null);

assert.equal(getEventLinkImage([link('r', 'RESERVATION', 'https://img/r.jpg'), link('w', 'WEBSITE', 'https://img/w.jpg')]), 'https://img/w.jpg', 'the Website photo first');
assert.equal(getEventLinkImage([link('w', 'WEBSITE'), link('m', 'MENU', 'https://img/m.jpg')]), 'https://img/m.jpg', 'else the first link with one');
assert.equal(getEventLinkImage([link('w', 'WEBSITE')]), null);

const three = [link('a', 'WEBSITE'), link('b', 'RESERVATION'), link('c', 'MENU')];
const changed = setFirstEventLink(three, { url: 'https://new.example.com', preview: null, kind: null });
assert.deepEqual(changed.map((item) => item.id).slice(1), ['b', 'c'], 'links two and three stay when link one changes');
assert.equal(changed[0].url, 'https://new.example.com');
assert.deepEqual(setFirstEventLink(three, { url: '  ', preview: null, kind: null }).map((item) => item.id), ['b', 'c'], 'an empty first link is dropped');

const tooMany = Array.from({ length: 12 }, (_, index) => createEventLink(`https://site${index}.example.com`, []));
assert.equal(toSavedLinks(tooMany).length, 10, 'at most ten links are saved');
assert.deepEqual(toSavedLinks([link('a', 'WEBSITE'), { ...link('b', 'OTHER'), url: 'javascript:alert(1)' }]).map((item) => item.id), ['a'], 'only web addresses are saved');

const legTrip = {
  startDate: Date.UTC(2026, 9, 17),
  endDate: Date.UTC(2026, 9, 20),
  timeModel: 'RELATIVE',
  timezone: zone,
  members: { a: { uid: 'a', role: 'ADMIN', joinedAt: 0 }, b: { uid: 'b', role: 'EDITOR', joinedAt: 0 } },
  routeSettings: null,
} as unknown as TripSpace;
const legStop = (id: string, start: string, latitude: number | null, longitude: number | null, extra: Partial<TimelineEvent> = {}) =>
  ({
    id,
    title: id,
    eventType: 'ACTIVITY',
    dayIndex: 1,
    endDayIndex: 1,
    startTime: start,
    endTime: null,
    timezone: null,
    endTimezone: null,
    startAt: null,
    endAt: null,
    partOfDay: null,
    latitude,
    longitude,
    place: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    isArchived: false,
    isPlaceholder: false,
    outingId: null,
    arriveByTime: null,
    travelFromPrevious: null,
    viaStayMinutes: null,
    attire: null,
    ...extra,
  }) as unknown as TimelineEvent;
const legStay = {
  id: 'inn',
  name: 'The Inn',
  latitude: 47.62,
  longitude: -122.33,
  place: null,
  checkInDayIndex: 0,
  checkInTime: '15:00',
  checkOutDayIndex: 2,
  checkOutTime: '11:00',
} as unknown as Stay;
const legsOf = (events: TimelineEvent[], stays: Stay[] = []) => getDayLegs({ trip: legTrip, events, stays, dayIndex: 1 });

assert.equal(defaultLegMode(1.0, null), 'WALK', 'a short hop is a walk');
assert.equal(defaultLegMode(3, null), 'DRIVE', 'a longer one drives');
assert.equal(defaultLegMode(3, { usualMode: 'TRANSIT', avoidTolls: false, avoidHighways: false }), 'TRANSIT', 'the trip setting picks the usual mode');
assert.equal(estimateWalkMinutes(1), 16, '1 km winds to 16 min');
assert.equal(estimateWalkMinutes(0.01), 1, 'at least a minute');
assert.equal(isEstimatedWalk(0.5), true, 'a short walk is estimated');
assert.equal(isEstimatedWalk(1.1), false, '18 min walks are asked of Google');

const stopA = legStop('a', '09:00', 47.6, -122.33);
const stopB = legStop('b', '10:30', 47.63, -122.33, { title: 'Pencilled', isPlaceholder: true });
const stopC = legStop('c', '12:00', 47.65, -122.33);
const skipped = legsOf([stopA, stopB, stopC]);
assert.deepEqual(skipped.map((leg) => leg.key), ['a>c'], 'a placeholder between two stops is skipped');

const stale = legsOf([stopA, { ...stopC, travelFromPrevious: { mode: 'BIKE', fromEventId: 'gone', typedMinutes: 40, travelInfoId: null } }]);
assert.equal(stale[0].mode, 'DRIVE', 'a choice about another stop falls back to the default');
assert.equal(stale[0].typedMinutes, null);
assert.equal(stale[0].isChosen, false);
const kept = legsOf([stopA, { ...stopC, travelFromPrevious: { mode: 'BIKE', fromEventId: 'a', typedMinutes: 40, travelInfoId: null } }])[0];
assert.deepEqual([kept.mode, kept.typedMinutes, kept.isChosen], ['BIKE', 40, true], 'a matching choice holds');

const fromStay = legsOf([stopA], [legStay]);
assert.equal(fromStay.length, 1, 'the first stop gets a leg from the night’s stay');
assert.deepEqual([fromStay[0].fromEventId, fromStay[0].from.name, fromStay[0].fromEvent, fromStay[0].gapMinutes], ['stay:inn', 'The Inn', null, null]);
assert.equal(legsOf([stopA], []).length, 0, 'no stay, no first leg');
assert.equal(getDayLegs({ trip: legTrip, events: [stopA], stays: [legStay], dayIndex: 0 }).length, 0, 'nobody slept at the stay before its first day');
assert.equal(legsOf([stopA, legStop('p', '11:00', null, null), stopC]).length, 0, 'a stop with no place gets no leg and is not skipped over');
assert.deepEqual(legsOf([stopA, legStop('q', '11:00', 47.64, -122.33, { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['b'] }), legStop('r', '12:00', 47.65, -122.33, { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a'] })]).map((leg) => leg.key), ['a>q'], 'no shared people, no leg');

const drive = legsOf([stopA, stopC])[0];
assert.equal(getViaStayOption({ trip: legTrip, stays: [legStay], dayIndex: 1, leg: drive })?.name, 'The Inn', 'a stay away from both ends can be stopped at');
assert.equal(getViaStayOption({ trip: legTrip, stays: [], dayIndex: 1, leg: drive }), null, 'no stay, nothing to stop at');
assert.equal(drive.gapMinutes, 120, 'the gap runs from the counted end of the stop before');
const answers: Record<string, RouteAnswer> = {};
const [directLookup] = getLegLookups(drive);
assert.equal(directLookup.mode, 'DRIVE');
answers[directLookup.key] = { minutes: 18, meters: 5000 };
assert.deepEqual(getLegMinutes(drive, answers), { minutes: 18, source: 'ROUTES' });
assert.deepEqual(getLegMinutes(drive, {}), { minutes: null, source: null }, 'no answer yet');
assert.equal(getLookupKey('TRANSIT', drive.from.point, drive.to.point, 1_000_000, 't0h0'), getLookupKey('TRANSIT', drive.from.point, drive.to.point, 1_000_000 + 60_000, 't0h0'), 'transit rounds to 15 minutes');
assert.equal(getLookupKey('DRIVE', drive.from.point, drive.to.point, 1_000_000, 't0h0'), getLookupKey('DRIVE', drive.from.point, drive.to.point, null, 't0h0'), 'other modes ignore the time');
assert.notEqual(getLookupKey('DRIVE', drive.from.point, drive.to.point, null, 't0h0'), getLookupKey('DRIVE', drive.from.point, drive.to.point, null, 't1h0'), 'a drive asks again when tolls change');
assert.equal(getLookupKey('WALK', drive.from.point, drive.to.point, null, 't0h0'), getLookupKey('WALK', drive.from.point, drive.to.point, null, 't1h1'), 'a walk ignores the drive settings');
assert.equal(legsOf([stopA, legStop('t', '10:00', 47.62, -122.33, { eventType: 'TRAVEL' }), stopC]).length, 0, 'a gap your own travel covers has no leg');
assert.equal(legsOf([stopA, legStop('t', '08:00', 47.62, -122.33, { eventType: 'TRAVEL' }), stopC]).length, 1, 'travel before the stop before leaves the leg');

const typed = legsOf([stopA, { ...stopC, travelFromPrevious: { mode: 'DRIVE', fromEventId: 'a', typedMinutes: 25, travelInfoId: null } }])[0];
assert.deepEqual(getLegMinutes(typed, answers), { minutes: 25, source: 'TYPED' }, 'typed beats Google');
assert.equal(getLegLookups(typed).length, 0, 'a typed leg asks nothing');
assert.equal(getLegLookups(typed, 'WALK').length, 1, 'trying another mode does ask');
assert.equal(getLegMinutes(typed, {}, 'WALK').source, null, 'typed minutes belong to their own mode');

const walk = legsOf([stopA, legStop('w', '10:00', 47.6045, -122.33)])[0];
assert.deepEqual([walk.mode, getLegMinutes(walk, {}).source, getLegLookups(walk).length], ['WALK', 'ESTIMATE', 0], 'a short walk is estimated, not asked');

const viaLeg = legsOf([stopA, { ...stopC, travelFromPrevious: { mode: 'DRIVE', fromEventId: 'a', typedMinutes: null, travelInfoId: null }, viaStayMinutes: 10 }], [legStay])[1];
assert.notEqual(viaLeg.viaStay, null, 'a stop at the stay first is a via leg');
assert.equal(getLegLookups(viaLeg).length, 3, 'direct, to the stay and on from it');
const viaAnswers = Object.fromEntries(getLegLookups(viaLeg).map((lookup, index) => [lookup.key, { minutes: [30, 8, 12][index], meters: 1 }]));
assert.deepEqual(getLegMinutes(viaLeg, viaAnswers), { minutes: 30, source: 'ROUTES' }, 'both drives plus the stop at the stay');
assert.equal(getLegMinutes(viaLeg, { [getLegLookups(viaLeg)[1].key]: { minutes: 8, meters: 1 } }).minutes, null, 'unknown until both drives are');

// A flight or boat booked between two stops.
const bookedLeg = (kind: 'FLIGHT' | 'BOAT', departTime: string, arriveTime: string, day: number): TravelLeg => ({
  id: 'leg-1',
  kind,
  from: null,
  to: null,
  departDayIndex: day,
  departTime,
  departZone: null,
  arriveDayIndex: day,
  arriveTime,
  arriveZone: null,
  flight: kind === 'FLIGHT' ? { airlineIata: 'AS', flightNumber: '2140', flightKey: 'AS2140' } : null,
  operator: kind === 'BOAT' ? 'Washington State Ferries' : null,
  confirmationCode: 'SECRET1',
});
const booking = (kind: 'FLIGHT' | 'BOAT', departTime: string, arriveTime: string, day = 1): TravelInfo => ({
  id: 'trip-1',
  tripId: 't',
  direction: 'BETWEEN',
  way: kind === 'FLIGHT' ? 'FLYING' : 'BOAT',
  travellerIds: ['a', 'b', 'c'],
  legs: [bookedLeg(kind, departTime, arriveTime, day)],
  betweenStops: { fromEventId: 'a', toEventId: 'c' },
  createdBy: 'a',
  createdAt: 0,
  lastEditedAt: 0,
});
const flight = booking('FLIGHT', '19:05', '20:20');
const bookedStop = { ...stopC, startTime: '21:00', travelFromPrevious: { mode: 'FLIGHT' as const, fromEventId: 'a', typedMinutes: null, travelInfoId: 'trip-1' } };
const flightLeg = getDayLegs({ trip: legTrip, events: [stopA, bookedStop], stays: [], dayIndex: 1, travelInfos: [flight] })[0];
assert.equal(flightLeg.booking?.info.id, 'trip-1', 'a leg that names a booking between these stops rides it');
assert.deepEqual(getLegMinutes(flightLeg, {}), { minutes: 75, source: 'BOOKING' }, 'the booking’s times are the leg’s minutes');
assert.equal(formatBookedLine(legTrip, flightLeg.booking as BookedLeg), 'Flight AS 2140 · 7:05 → 8:20\u00a0PM · 3 going', 'the leg reads from the booking');
assert.equal(formatBookedLine(legTrip, readBookedLeg(legTrip, booking('BOAT', '09:00', '09:40'))), 'Washington State Ferries · 9:00 → 9:40\u00a0AM · 3 going', 'a boat reads its operator');
assert.equal(getLegMinutes({ ...flightLeg, typedMinutes: 20 }, {}).source, 'TYPED', 'typed minutes come first');
assert.equal(getDayLegs({ trip: legTrip, events: [stopA, bookedStop], stays: [], dayIndex: 1 })[0].booking, null, 'no journeys, no booking');
assert.equal(getDayLegs({ trip: legTrip, events: [stopA, bookedStop], stays: [], dayIndex: 1, travelInfos: [{ ...flight, betweenStops: { fromEventId: 'a', toEventId: 'z' } }] })[0].booking, null, 'a booking for other stops does not apply');
assert.equal(getDayLegs({ trip: legTrip, events: [stopA, legStop('m', '10:30', 47.63, -122.33), bookedStop], stays: [], dayIndex: 1, travelInfos: [flight] }).every((leg) => leg.booking === null), true, 'a stop that comes between ends the booking’s hold');
assert.deepEqual(findBookingStops(legTrip, [stopA, { ...stopC, startTime: '21:00' }], flight), { fromEventId: 'a', toEventId: 'c' }, 'Fix finds the stops the booking fits between');
assert.equal(findBookingStops(legTrip, [stopA, { ...stopC, startTime: '19:30' }], flight), null, 'no stop starts after landing');
const fitOf = (stop: FitStop, others: FitStop[], info: TravelInfo) =>
  checkTimeFit({ stop, others, now: null, booking: toFitBooking(legTrip, readBookedLeg(legTrip, info), 'snooze', 'garden') }).map((line) => line.text);
const flightFit = booking('FLIGHT', '12:30', '13:40', 2);
assert.deepEqual(fitOf(fit('garden', 'Garden', [14, 0], null), [fit('snooze', 'Snooze', [10, 0], [11, 40])], flightFit), ['Your flight leaves at 12:30\u00a0PM, only 50 min after Snooze ends (airports want about 90)', 'Your flight lands at 1:40\u00a0PM, only 20 min before Garden starts'], 'a flight needs 90 minutes before and the stop after needs 30');
assert.deepEqual(fitOf(fit('garden', 'Garden', [15, 0], null), [fit('snooze', 'Snooze', [9, 0], [10, 55])], flightFit), [], 'enough time on both sides');
assert.deepEqual(fitOf(fit('garden', 'Garden', [15, 0], null), [fit('snooze', 'Snooze', [9, 0], [12, 15])], booking('BOAT', '12:30', '13:40', 2)), ['Your boat leaves at 12:30\u00a0PM, only 15 min after Snooze ends (ferries want about 30)'], 'a boat needs 30 minutes before');
assert.deepEqual(fitOf(fit('garden', 'Garden', [15, 0], null), [fit('snooze', 'Snooze', [10, 0], [12, 45])], flightFit), ['Your flight leaves at 12:30\u00a0PM, before Snooze ends at 12:45'], 'a stop that runs past departure says so');
assert.deepEqual(fitOf(fit('garden', 'Garden', [13, 0], null), [fit('snooze', 'Snooze', [9, 0], [10, 55])], flightFit), ['Your flight lands at 1:40\u00a0PM, after Garden starts at 1:00'], 'a stop that starts before landing says so');
const fitProblem = readBookedLegFit(legTrip, readBookedLeg(legTrip, flightFit), { ...stopA, id: 'snooze' } as TimelineEvent, { ...stopC, id: 'garden', startTime: '13:00' } as TimelineEvent);
assert.equal(fitProblem?.short?.startsWith('Lands after'), true, 'the leg row gets a short line when the flight lands after the next stop starts');
const danglingStop = { ...stopC, startTime: '21:00', travelFromPrevious: { mode: 'FLIGHT' as const, fromEventId: 'a', typedMinutes: null, travelInfoId: 'gone' } };
assert.equal(getDayLegs({ trip: legTrip, events: [stopA, danglingStop], stays: [], dayIndex: 1, travelInfos: [] })[0].isChosen, false, 'a pointer at a deleted booking reads as not chosen');
assert.equal(getDayLegs({ trip: legTrip, events: [stopA, { ...danglingStop, travelFromPrevious: { ...danglingStop.travelFromPrevious, typedMinutes: 40 } }], stays: [], dayIndex: 1, travelInfos: [] })[0].mode, 'FLIGHT', 'typed minutes keep a flight leg whose booking is gone');

assert.deepEqual(
  (['WALK', 'DRIVE', 'BIKE', 'SCOOTER', 'TRANSIT', 'BOAT', 'FLIGHT'] as const).map((mode) => formatLegLabel(mode, mode === 'FLIGHT' ? 65 : mode === 'BOAT' ? 40 : 12)),
  ['12 min walk', '12 min drive', '12 min bike', '12 min scooter', '12 min by transit', '40 min boat', '1 h 5 min flight'],
);
assert.deepEqual(
  (['WALK', 'DRIVE', 'BIKE', 'SCOOTER', 'TRANSIT', 'BOAT', 'FLIGHT'] as const).map((mode) => formatLegLabel(mode, null)),
  [null, null, null, null, 'Transit', 'Add the boat', 'Add the flight'],
);
assert.deepEqual([formatLegMinutes(60), formatLegMinutes(65), formatLegMinutes(12)], ['1 h', '1 h 5 min', '12 min']);
assert.deepEqual([formatLegDistance(4.6, 'en-US'), formatLegDistance(4.6, 'en-GB'), formatLegDistance(25, 'en-US')], ['2.9 mi', '4.6 km', '16 mi']);
assert.deepEqual([isTightLeg(30, 20), isTightLeg(20, 20), isTightLeg(null, 20), isTightLeg(30, null)], [true, false, false, false], 'tight only when both are known and the leg is longer');

// Line 2: won't be back at the stay, and what to wear when they will be.
const stopOf = (event: HeadsUpEvent, extra: Partial<HeadsUpStop> = {}): HeadsUpStop => ({
  eventId: event.id,
  arriveAt: event.startsAt,
  legMinutes: null,
  isFromStay: false,
  passesStay: false,
  ...extra,
});
const routeFor = (events: HeadsUpEvent[], extra: Record<string, Partial<HeadsUpStop>> = {}, checkInAt: number | null = null): HeadsUpRoute => ({
  checkInAt,
  stops: events.map((event) => stopOf(event, extra[event.id])),
});
const smartMuseum: HeadsUpEvent = { ...museum, attire: 'Smart casual' };
const tourWithLeg = { atv: { legMinutes: 42, isFromStay: true, arriveAt: at(2, 7, 45) } };
const wontBe = (now: number, events: HeadsUpEvent[], route: HeadsUpRoute | null, hours = day2(), todos: HeadsUpToDo[] = []) =>
  linesAt(now, now === at(2, 7) ? 7 : 12, events, todos, hours, route);
const notBackOf = (lines: ReturnType<typeof linesAt>) => lines.find((line) => line.kind === 'NOT_BACK_AT_STAY');

const stayless = notBackOf(wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum])));
assert.equal(stayless?.title, "You won't be back before Heard Museum", 'no stop at the stay and a short gap');
assert.equal(stayless?.detail, 'Bring smart casual clothes for it, 1:00 PM', 'it names what the event needs');
assert.equal(stayless?.isUrgent, true, 'and is urgent');
assert.equal(stayless?.eventId, 'museum', 'opening the event');
assert.equal(stayless?.text, "You won't be back before Heard Museum: bring smart casual clothes for it, 1:00 PM");
assert.deepEqual(
  wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum])).map((line) => line.kind),
  ['NOT_BACK_AT_STAY'],
  'what to wear is said once, in line 2',
);
assert.equal(notBackOf(wontBe(at(2, 7), [atv, smartMuseum], null)), undefined, 'never with no stay that night');
assert.equal(notBackOf(wontBe(at(2, 7), [atv, { ...museum, attire: null }], routeFor([atv, museum]))), undefined, 'never for an event that needs nothing');
assert.equal(notBackOf(wontBe(at(2, 7), [smartMuseum], routeFor([smartMuseum]))), undefined, 'never for the first stop: they leave from the stay');

assert.equal(notBackOf(wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum], { museum: { passesStay: true } }))), undefined, 'a stop at the stay first on the way there');
assert.equal(notBackOf(wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum], { atv: { passesStay: true } }))), undefined, 'an event at the stay');
assert.equal(notBackOf(wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum], {}, at(2, 11)))), undefined, 'a check-in before it');
assert.notEqual(notBackOf(wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum], {}, at(2, 6)))), undefined, 'a check-in already past does not count');
const lateMuseum: HeadsUpEvent = { ...smartMuseum, startsAt: at(2, 14, 40), endsAt: at(2, 16) };
assert.equal(notBackOf(wontBe(at(2, 7), [atv, lateMuseum], routeFor([atv, lateMuseum]))), undefined, 'a 130 min gap is long enough when the drive is unknown');
const midMuseum: HeadsUpEvent = { ...smartMuseum, startsAt: at(2, 14, 30), endsAt: at(2, 16) };
assert.equal(notBackOf(wontBe(at(2, 7), [atv, midMuseum], routeFor([atv, midMuseum]))), undefined, 'exactly 120 min is enough');
const nearMuseum: HeadsUpEvent = { ...smartMuseum, startsAt: at(2, 14, 29), endsAt: at(2, 16) };
assert.notEqual(notBackOf(wontBe(at(2, 7), [atv, nearMuseum], routeFor([atv, nearMuseum]))), undefined, '119 min is not');
const knownMuseum: HeadsUpEvent = { ...smartMuseum, startsAt: at(2, 13, 45), endsAt: at(2, 15) };
assert.equal(notBackOf(wontBe(at(2, 7), [atv, knownMuseum], routeFor([atv, knownMuseum], { atv: { legMinutes: 20, isFromStay: true, arriveAt: at(2, 7, 45) } }))), undefined, 'a 75 min gap covers a 20 min drive each way and 30 spare, when the drive is known');
const knownLong: HeadsUpStop = { ...stopOf(atv), legMinutes: 20, isFromStay: true };
assert.notEqual(notBackOf(wontBe(at(2, 7), [atv, knownMuseum], { ...routeFor([atv, knownMuseum]), stops: [{ ...knownLong, legMinutes: 25, arriveAt: atv.startsAt }, stopOf(knownMuseum)] })), undefined, 'a 25 min drive needs 80, so 75 is short');
assert.notEqual(notBackOf(wontBe(at(2, 7), [atv, knownMuseum], routeFor([atv, knownMuseum]))), undefined, 'the same 75 min gap with no known drive is short of 120');

assert.equal(
  wontBeBackAtStay({ now: at(2, 13), dayEvents: [atv, lateMuseum], event: lateMuseum, route: routeFor([atv, lateMuseum]) }),
  true,
  'a gap already under way counts only what is left of it',
);
assert.equal(
  wontBeBackAtStay({ now: at(2, 12), dayEvents: [atv, lateMuseum], event: lateMuseum, route: routeFor([atv, lateMuseum]) }),
  false,
  'and still counts while enough of it is left',
);
const layered = notBackOf(wontBe(at(2, 7), [atv, { ...museum, attire: 'Warm layers' }], routeFor([atv, museum])));
assert.equal(layered?.detail, 'Bring warm layers for it, 1:00 PM', 'what to wear in the person\'s own words is not turned into "clothes"');

const chill = day2({ 13: { temp: 50 } });
const gathered = wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum]), chill);
assert.equal(notBackOf(gathered)?.detail, 'Bring smart casual clothes and a jacket for it, 1:00 PM', 'what to wear and a jacket in one line');
assert.deepEqual(gathered.map((line) => line.kind), ['NOT_BACK_AT_STAY'], 'the wear and chill lines are dropped for it');
const coldOnly = wontBe(at(2, 7), [atv, museum], routeFor([atv, museum]), chill);
assert.equal(notBackOf(coldOnly)?.detail, 'Bring a jacket for it, 1:00 PM', 'chill alone');
const rainy = wontBe(at(2, 7), [atv, { ...museum, isIndoor: false }], routeFor([atv, museum]), day2({ 13: { precipChance: 60 } }));
assert.equal(notBackOf(rainy)?.detail, 'Bring an umbrella for it, 1:00 PM', 'rain at its hour');
const packing: HeadsUpToDo = { id: 'water', title: 'Bring water', eventId: 'museum', dueAt: null, isPacking: true };
const packed = wontBe(at(2, 7), [atv, museum], routeFor([atv, museum]), day2(), [packing]);
assert.equal(notBackOf(packed)?.detail, 'Bring water for it, 1:00 PM', 'an open Packing to-do');
assert.deepEqual(packed.map((line) => line.kind), ['NOT_BACK_AT_STAY'], 'and its own line is dropped');
const notPacking = wontBe(at(2, 7), [atv, museum], routeFor([atv, museum]), day2(), [{ ...packing, isPacking: false }]);
assert.deepEqual(notPacking.map((line) => line.kind), ['TODO_BEFORE_EVENT'], 'another kind of to-do is not something to bring');

const ordered = wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum]), day2({ 9: { weatherCode: 95 } }), [waiver]);
assert.deepEqual(ordered.map((line) => line.kind), ['TODO_BEFORE_EVENT', 'NOT_BACK_AT_STAY', 'STORM'], 'urgent, after to-dos and before storms');
assert.deepEqual(getHeadsUpWeight(wontBe(at(2, 7), [atv, smartMuseum], routeFor([atv, smartMuseum])), today, atv.startsAt, at(2, 7)), { position: 'LEAD', tone: 'WARNING' }, 'line 2 alone makes the block warning');

const leaveBy = routeFor([atv, smartMuseum], tourWithLeg);
assert.notEqual(notBackOf(wontBe(at(2, 7), [atv, smartMuseum], leaveBy)), undefined, 'before the first leave-by (7:03)');
assert.equal(notBackOf(linesAt(at(2, 7, 3), 7, [atv, smartMuseum], [], day2(), leaveBy)), undefined, 'gone at the first leave-by');
assert.equal(wontBe(at(2, 7, 4), [atv, smartMuseum], leaveBy).map((line) => line.kind).join(), 'ATTIRE', 'and the wear line comes back on its own');
assert.notEqual(notBackOf(linesAt(at(2, 7, 59), 7, [atv, smartMuseum], [], day2(), routeFor([atv, smartMuseum]))), undefined, 'with no leave-by, still there a minute before the first start');
assert.equal(notBackOf(linesAt(at(2, 8), 8, [atv, smartMuseum], [], day2(), routeFor([atv, smartMuseum]))), undefined, 'and gone at the first start');

const backMuseum = routeFor([atv, smartMuseum], { museum: { passesStay: true } });
assert.equal(linesAt(at(2, 9, 59), 9, [atv, smartMuseum], [], day2(), backMuseum).length, 0, 'back at the stay: what to wear waits until 3 h before');
assert.equal(linesAt(at(2, 10), 10, [atv, smartMuseum], [], day2(), backMuseum)[0]?.kind, 'ATTIRE', 'and shows from 3 h before');
assert.equal(linesAt(at(2, 7), 7, [atv, smartMuseum], [], day2(), null)[0]?.kind, 'ATTIRE', 'with no stay to reason about it shows as it always did');
assert.equal(linesAt(at(2, 22), 22, [atv, { ...hike, attire: 'Active' }], [], calm(at(2, 0), 48), routeFor([{ ...hike, dayIndex: 3 }]))[0]?.kind, 'ATTIRE', 'for tomorrow it is never held back');

const routeDay = [legStop('a', '09:00', 47.6, -122.33), legStop('h', '12:00', 47.62, -122.33), legStop('c', '15:00', 47.65, -122.33, { viaStayMinutes: 10 })];
const routeLegs = legsOf(routeDay, [legStay]);
const routeAnswers = Object.fromEntries(routeLegs.flatMap((leg) => getLegLookups(leg)).map((lookup) => [lookup.key, { minutes: 20, meters: 1 }]));
const built = buildHeadsUpRoute({ trip: legTrip, stays: [legStay], events: routeDay, legs: routeLegs, answers: routeAnswers, dayIndex: 1, eventIds: ['a', 'h', 'c'] });
assert.notEqual(built, null, 'a route for the stay slept at that night');
assert.deepEqual(built?.stops.map((stop) => [stop.eventId, stop.isFromStay, stop.passesStay]), [['a', true, false], ['h', false, true], ['c', false, true]], 'the first stop starts at the stay; one at its place and one by way of it pass it');
assert.equal(built?.stops[0].legMinutes, 20, 'with the minutes the legs already hold');
assert.equal(buildHeadsUpRoute({ trip: legTrip, stays: [], events: routeDay, legs: [], answers: {}, dayIndex: 1, eventIds: ['a'] }), null, 'no stay, no route');
assert.equal(buildHeadsUpRoute({ trip: legTrip, stays: [legStay], events: routeDay, legs: [], answers: {}, dayIndex: 2, eventIds: ['a'] }), null, 'the night of check-out day is slept elsewhere');


// Leave by, and the time step's travel warning.
const dinnerStop = legStop('x', '19:00', 47.6, -122.33, { arriveByTime: '18:45' });
assert.equal(formatEventLeaveBy(legTrip, dinnerStop, 25), '6:20 PM', 'from the arrive-by time');
assert.equal(formatEventLeaveBy(legTrip, { ...dinnerStop, arriveByTime: null }, 25), '6:35 PM', 'from the start when there is none');
assert.equal(formatEventLeaveBy(legTrip, { ...dinnerStop, startTime: null, arriveByTime: null }, 25), null, 'nothing without a clock time');
assert.equal(formatEventLeaveBy(legTrip, { ...dinnerStop, timezone: 'America/Denver', arriveByTime: null }, 25), '6:35 PM MDT', 'in the event’s own zone');
assert.equal(formatEventLeaveBy(legTrip, { ...dinnerStop, startTime: '00:10', arriveByTime: null }, 25), '11:45 PM the night before', 'wrapping past midnight says so');

const heard = fit('heard', 'Heard Museum', [12, 40], [14, 0]);
const driveTo = { fromId: 'atv', minutes: 25, phrase: formatLegPhrase('DRIVE', 25) };
const travelTexts = (stop: FitStop, others: FitStop[], travel: Parameters<typeof checkTimeFit>[0]['travel']) => checkTimeFit({ stop, others, now: null, travel }).map((line) => line.text);
assert.deepEqual(travelTexts(heard, [tour], driveTo), ['Only 10 min after ATV tour for a 25 min drive'], 'a 10 min gap and a 25 min drive');
assert.deepEqual(travelTexts(fit('heard', 'Heard Museum', [13, 5], [14, 0]), [tour], driveTo), [], 'a 35 min gap is enough');
assert.deepEqual(travelTexts(fit('heard', 'Heard Museum', [13, 5], [14, 0]), [tour], { ...driveTo, minutes: 35 }), [], 'exactly the drive is enough');
assert.deepEqual(travelTexts(heard, [tour], null), [], 'no minutes known, no warning');
assert.deepEqual(travelTexts(fit('heard', 'Heard Museum', [12, 30], [14, 0]), [tour], driveTo), ['No time after ATV tour for a 25 min drive'], 'back to back');
assert.deepEqual(travelTexts(heard, [tour], { ...driveTo, fromId: 'other' }), [], 'only for the stop the leg starts at');
assert.deepEqual(travelTexts(heard, [fit('atv', 'ATV tour', [8, 0], [12, 30], ['sam'])], driveTo), [], 'someone else’s plan is not the stop before');
assert.deepEqual(travelTexts(fit('heard', 'Heard Museum', [12, 0], [14, 0]), [tour], driveTo), ['Overlaps ATV tour (8:00 to 12:30)'], 'an overlap says that and not a gap');
assert.deepEqual(
  [formatLegPhrase('WALK', 8), formatLegPhrase('DRIVE', 18), formatLegPhrase('TRANSIT', 25), formatLegPhrase('BIKE', 65)],
  ['an 8 min walk', 'an 18 min drive', '25 min by transit', 'a 1 h 5 min bike'],
  'a leg in a sentence',
);

console.log('waypointLive: ok');
