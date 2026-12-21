import assert from 'node:assert/strict';

import { getDayIndex } from '../../src/utils/dateRangeUtils.ts';
import type {
  EventOption,
  EventSuggestion,
  TimelineEvent,
  TripSpace,
} from '../../src/apps/waypoint/types.ts';
import {
  getSwappedEventTime,
  hasOptionTime,
  planOptionSwap,
} from '../../src/apps/waypoint/utils/optionSwap.ts';
import {
  canDeleteOption,
  canSwapOption,
} from '../../src/apps/waypoint/utils/roleGuards.ts';
import {
  getKeepVoterUids,
  getMyVote,
  getOptionViews,
  suggestionToOption,
  type OptionView,
} from '../../src/apps/waypoint/utils/suggestionToOption.ts';

const DAY = 86_400_000;
const relativeTrip = {
  id: 't',
  timeModel: 'RELATIVE',
  startDate: Date.UTC(2031, 5, 1),
  endDate: Date.UTC(2031, 5, 5),
  members: {},
} as unknown as TripSpace;
const absoluteTrip = { ...relativeTrip, timeModel: 'ABSOLUTE' } as TripSpace;

const event = (fields: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({
    id: 'e1',
    tripId: 't',
    title: 'Dinner at Postino',
    locationName: 'Postino',
    address: '1 Main St',
    latitude: 1,
    longitude: 2,
    place: null,
    dayIndex: 1,
    endDayIndex: 1,
    startAt: null,
    endAt: null,
    startTime: '19:00',
    endTime: '21:00',
    partOfDay: null,
    arriveByTime: '18:30',
    arriveByNote: 'Park first',
    isPlaceholder: false,
    placeholderArea: null,
    keepVotes: { a: 1, b: 2 },
    createdBy: 'author',
    ...fields,
  }) as TimelineEvent;

const option = (fields: Partial<EventOption> = {}): EventOption => ({
  id: 'o1',
  tripId: 't',
  eventId: 'e1',
  title: 'Tacos Chiwas',
  locationName: 'Tacos Chiwas',
  address: null,
  latitude: null,
  longitude: null,
  place: null,
  dayIndex: null,
  startTime: null,
  endTime: null,
  startAt: null,
  endAt: null,
  note: null,
  votes: { c: 3 },
  ideaId: null,
  createdBy: 'c',
  createdAt: 100,
  lastEditedAt: 100,
  ...fields,
});

const view = (fields: Partial<EventOption> = {}): OptionView => ({
  ...option(fields),
  suggestionId: null,
});

const suggestion = (
  fields: Partial<EventSuggestion> = {},
): EventSuggestion => ({
  id: 's1',
  tripId: 't',
  eventId: 'e1',
  suggestedTitle: 'Sushi',
  suggestedStartAt: null,
  suggestedEndAt: null,
  suggestedDayIndex: 2,
  suggestedStartTime: '20:00',
  suggestedEndTime: null,
  suggestedLocationName: 'Sushi Bar',
  suggestedAddress: null,
  suggestedLatitude: null,
  suggestedLongitude: null,
  suggestedPlace: null,
  note: 'Cash only',
  upvotedBy: ['a', 'b'],
  createdBy: 'a',
  createdAt: 50,
  ...fields,
});

// A suggestion reads as an option: its upvotes are votes, its fields map across.
const read = suggestionToOption(suggestion());
assert.equal(read.id, 'suggestion:s1');
assert.equal(read.suggestionId, 's1');
assert.equal(read.title, 'Sushi');
assert.equal(read.locationName, 'Sushi Bar');
assert.equal(read.dayIndex, 2);
assert.equal(read.startTime, '20:00');
assert.deepEqual(Object.keys(read.votes), ['a', 'b']);
assert.equal(read.createdAt, 50);
assert.equal(read.ideaId, null);

// Most votes first, then oldest; other events' options stay out.
const views = getOptionViews(
  'e1',
  [
    option({ id: 'few', votes: {}, createdAt: 10 }),
    option({ id: 'many', votes: { a: 1, b: 1, c: 1 }, createdAt: 90 }),
    option({ id: 'old', votes: { a: 1 }, createdAt: 5 }),
    option({
      id: 'elsewhere',
      eventId: 'e2',
      votes: { a: 1, b: 1, c: 1, d: 1 },
    }),
  ],
  [
    suggestion({ id: 'pending', upvotedBy: ['a'], createdAt: 30 }),
    suggestion({ id: 'other', eventId: 'e9' }),
  ],
);
assert.deepEqual(
  views.map((item) => item.id),
  ['many', 'old', 'suggestion:pending', 'few'],
);

// One vote per person: the vote is found wherever it sits, and keep is hidden on a placeholder.
const keepEvent = { keepVotes: { me: 1 }, isPlaceholder: false };
assert.equal(getMyVote('me', keepEvent, views), 'keep');
assert.equal(
  getMyVote('c', { keepVotes: {}, isPlaceholder: false }, views),
  'many',
);
assert.equal(getMyVote('nobody', keepEvent, views), null);
assert.deepEqual(getKeepVoterUids(keepEvent), ['me']);
assert.deepEqual(
  getKeepVoterUids({ keepVotes: { me: 1 }, isPlaceholder: true }),
  [],
  'a placeholder has nothing to keep',
);
assert.equal(
  getMyVote('me', { keepVotes: { me: 1 }, isPlaceholder: true }, views),
  null,
);
assert.deepEqual(
  getKeepVoterUids({ keepVotes: null, isPlaceholder: false }),
  [],
  'older events have no keep votes',
);

// A plain option: words, place and votes move across, the time and the people stay.
const plain = planOptionSwap({
  trip: relativeTrip,
  event: event({ place: null }),
  option: view({ address: '9 Elm', latitude: 5, longitude: 6 }),
  swappedOutId: 'o1',
  now: 1000,
});
assert.equal(plain.eventUpdates.title, 'Tacos Chiwas');
assert.equal(plain.eventUpdates.locationName, 'Tacos Chiwas');
assert.equal(plain.eventUpdates.address, '9 Elm');
assert.equal(plain.eventUpdates.latitude, 5);
assert.equal(
  plain.eventUpdates.startTime,
  '19:00',
  "no time on the option keeps the event's",
);
assert.equal(plain.eventUpdates.dayIndex, 1);
assert.equal(plain.isTimeChanged, false);
assert.equal(plain.eventUpdates.arriveByTime, '18:30');
assert.deepEqual(
  plain.eventUpdates.keepVotes,
  { c: 3 },
  "the option's votes become the keep votes",
);
assert.ok(plain.swappedOut);
assert.equal(plain.swappedOut.id, 'o1');
assert.equal(plain.swappedOut.title, 'Dinner at Postino');
assert.equal(plain.swappedOut.locationName, 'Postino');
assert.deepEqual(
  plain.swappedOut.votes,
  { a: 1, b: 2 },
  'the old keep votes go to the swapped-out option',
);
assert.equal(plain.swappedOut.createdBy, 'author');
assert.equal(plain.swappedOut.note, null);
assert.equal(plain.swappedOut.ideaId, null);
assert.equal(
  plain.swappedOut.startTime,
  null,
  'it had no time of its own, so the swapped-out option has none',
);
assert.equal(plain.swappedOut.lastEditedAt, 1000);
assert.equal(
  plain.swappedOut.createdAt,
  100,
  'a stored option keeps its place in the list',
);

// Swapping back restores what was there.
const back = planOptionSwap({
  trip: relativeTrip,
  event: plain.event,
  option: { ...plain.swappedOut, suggestionId: null },
  swappedOutId: 'o1',
  now: 2000,
});
assert.equal(back.eventUpdates.title, 'Dinner at Postino');
assert.deepEqual(back.eventUpdates.keepVotes, { a: 1, b: 2 });
assert.deepEqual(back.swappedOut?.votes, { c: 3 });

// A different time on a trip planned by day: the event moves, a moved start clears an arrival that is no longer earlier.
const timed = planOptionSwap({
  trip: relativeTrip,
  event: event(),
  option: view({ dayIndex: 2, startTime: '17:00', endTime: '18:30' }),
  swappedOutId: 'o1',
  now: 1,
});
assert.equal(timed.eventUpdates.dayIndex, 2);
assert.equal(timed.eventUpdates.endDayIndex, 2);
assert.equal(timed.eventUpdates.startTime, '17:00');
assert.equal(timed.eventUpdates.endTime, '18:30');
assert.equal(timed.eventUpdates.partOfDay, null);
assert.equal(
  timed.eventUpdates.arriveByTime,
  null,
  'the arrival 18:30 is after the new start',
);
assert.equal(timed.eventUpdates.arriveByNote, null);
assert.equal(timed.isTimeChanged, true);
assert.equal(
  timed.swappedOut?.dayIndex,
  1,
  'the old time rides along when the option had one',
);
assert.equal(timed.swappedOut?.startTime, '19:00');
assert.equal(timed.swappedOut?.endTime, '21:00');

// A later start keeps an arrival that is still earlier.
const later = planOptionSwap({
  trip: relativeTrip,
  event: event(),
  option: view({ startTime: '20:00' }),
  swappedOutId: 'o1',
  now: 1,
});
assert.equal(later.eventUpdates.arriveByTime, '18:30');
assert.equal(
  later.eventUpdates.dayIndex,
  1,
  "no day on the option keeps the event's",
);
assert.equal(later.eventUpdates.endDayIndex, 1);
assert.equal(later.eventUpdates.endTime, null);

// A day alone moves the event's own times to that day, keeping its span.
const dayOnly = getSwappedEventTime(
  relativeTrip,
  event({ dayIndex: 1, endDayIndex: 2 }),
  option({ dayIndex: 3 }),
);
assert.deepEqual(
  [dayOnly.dayIndex, dayOnly.endDayIndex, dayOnly.startTime, dayOnly.endTime],
  [3, 4, '19:00', '21:00'],
);
assert.equal(hasOptionTime(relativeTrip, option()), false);
assert.equal(hasOptionTime(relativeTrip, option({ dayIndex: 0 })), true);

// A trip planned by instants: the day indexes follow the start and end.
const startAt = absoluteTrip.startDate + 2 * DAY + 18 * 3_600_000;
const endAt = startAt + 2 * 3_600_000;
const absolute = planOptionSwap({
  trip: absoluteTrip,
  event: event({
    dayIndex: 1,
    endDayIndex: 1,
    startAt: absoluteTrip.startDate + DAY,
    endAt: absoluteTrip.startDate + DAY + 3_600_000,
    startTime: null,
    endTime: null,
    arriveByTime: null,
  }),
  option: view({ startAt, endAt }),
  swappedOutId: 'o1',
  now: 1,
});
assert.equal(absolute.eventUpdates.startAt, startAt);
assert.equal(absolute.eventUpdates.endAt, endAt);
assert.equal(
  absolute.eventUpdates.dayIndex,
  getDayIndex(absoluteTrip.startDate, startAt),
);
assert.equal(
  absolute.eventUpdates.endDayIndex,
  getDayIndex(absoluteTrip.startDate, endAt),
);
assert.equal(absolute.eventUpdates.startTime, null);
assert.equal(absolute.isTimeChanged, true);
assert.equal(
  absolute.swappedOut?.startAt,
  absoluteTrip.startDate + DAY,
  'the old instants ride along',
);
assert.equal(absolute.swappedOut?.startTime, null);
const absoluteNoTime = planOptionSwap({
  trip: absoluteTrip,
  event: event({ startAt: 5, endAt: 9 }),
  option: view(),
  swappedOutId: 'o1',
  now: 1,
});
assert.equal(absoluteNoTime.eventUpdates.startAt, 5);
assert.equal(absoluteNoTime.swappedOut?.startAt, null);

// A placeholder: nothing to keep, a place decides it, the option's votes become the keep votes.
const placeholder = planOptionSwap({
  trip: relativeTrip,
  event: event({
    title: 'Dinner',
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    isPlaceholder: true,
    placeholderArea: { label: 'downtown', latitude: null, longitude: null },
    keepVotes: {},
    arriveByTime: null,
  }),
  option: view({
    title: 'Pizzeria Bianco',
    locationName: 'Pizzeria Bianco',
    votes: { a: 1, b: 2 },
  }),
  swappedOutId: 'o1',
  now: 1,
});
assert.equal(placeholder.swappedOut, null);
assert.equal(placeholder.eventUpdates.isPlaceholder, false);
assert.equal(placeholder.eventUpdates.placeholderArea, null);
assert.equal(placeholder.eventUpdates.title, 'Pizzeria Bianco');
assert.deepEqual(placeholder.eventUpdates.keepVotes, { a: 1, b: 2 });
const titleOnly = planOptionSwap({
  trip: relativeTrip,
  event: event({
    locationName: null,
    address: null,
    latitude: null,
    longitude: null,
    isPlaceholder: true,
    placeholderArea: { label: 'downtown', latitude: null, longitude: null },
    keepVotes: {},
  }),
  option: view({ locationName: null }),
  swappedOutId: 'o1',
  now: 1,
});
assert.equal(
  titleOnly.eventUpdates.isPlaceholder,
  true,
  'an option with no place leaves it pencilled in',
);
assert.equal(titleOnly.eventUpdates.placeholderArea?.label, 'downtown');

// A pending suggestion becomes a new option for the old event, with a time of its own.
const fromSuggestion = planOptionSwap({
  trip: relativeTrip,
  event: event(),
  option: suggestionToOption(suggestion()),
  swappedOutId: 'fresh',
  now: 777,
});
assert.equal(fromSuggestion.swappedOut?.id, 'fresh');
assert.equal(fromSuggestion.swappedOut?.createdAt, 777);
assert.equal(fromSuggestion.swappedOut?.dayIndex, 1);
assert.equal(fromSuggestion.eventUpdates.dayIndex, 2);
assert.equal(fromSuggestion.eventUpdates.startTime, '20:00');
assert.deepEqual(Object.keys(fromSuggestion.eventUpdates.keepVotes ?? {}), [
  'a',
  'b',
]);

// Who may swap and delete.
const member = (role: string) =>
  ({
    ...relativeTrip,
    startDate: Date.UTC(2099, 0, 1),
    endDate: Date.UTC(2099, 0, 5),
    members: { u: { uid: 'u', role } },
  }) as unknown as TripSpace;
assert.equal(canSwapOption(member('ADMIN'), 'u'), true);
assert.equal(canSwapOption(member('EDITOR'), 'u'), true);
assert.equal(canSwapOption(member('COMMENTER'), 'u'), false);
assert.equal(
  canDeleteOption(member('COMMENTER'), 'u', { createdBy: 'u' }),
  true,
  'the author takes it back',
);
assert.equal(
  canDeleteOption(member('COMMENTER'), 'u', { createdBy: 'x' }),
  false,
);
assert.equal(canDeleteOption(member('EDITOR'), 'u', { createdBy: 'x' }), true);
assert.equal(
  canDeleteOption(member('ADMIN'), 'nobody', { createdBy: 'x' }),
  false,
);

console.log('waypoint options ok');
