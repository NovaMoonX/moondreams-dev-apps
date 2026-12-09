import assert from 'node:assert/strict';

import type { TimelineEvent, TripIdea, TripSpace } from '../../src/apps/waypoint/types.ts';
import { getPencilPartner, planIdeaOffers } from '../../src/apps/waypoint/utils/ideaOffers.ts';
import {
  canStopPlanning,
  countPlanned,
  countVoters,
  formatTimeToPlanReason,
  getShowingSigns,
  getStrongVoteCount,
  getTimeToPlanSigns,
  getTripPhase,
  getTripStartsAt,
  shouldShowTimeToPlan,
} from '../../src/apps/waypoint/utils/tripPhase.ts';

const DAY_MS = 86_400_000;
const start = Date.UTC(2027, 2, 11);
const trip = {
  id: 't',
  startDate: start,
  endDate: start + 3 * DAY_MS,
  timezone: 'America/Phoenix',
  timeModel: 'RELATIVE',
  planningStartedAt: null,
  planningStartedBy: null,
  areDatesTentative: false,
  watchedMeals: null,
  members: {
    a: { uid: 'a', role: 'ADMIN', joinedAt: 0 },
    b: { uid: 'b', role: 'EDITOR', joinedAt: 0 },
    c: { uid: 'c', role: 'EDITOR', joinedAt: 0 },
    d: { uid: 'd', role: 'COMMENTER', joinedAt: 0 },
    e: { uid: 'e', role: 'VIEWER', joinedAt: 0 },
  },
} as unknown as TripSpace;
const startsAt = getTripStartsAt(trip);
const before = startsAt - 40 * DAY_MS;

let nextId = 0;
const event = (patch: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({
    id: `e${(nextId += 1)}`,
    eventType: 'ACTIVITY',
    isArchived: false,
    outingId: null,
    dayIndex: 1,
    endDayIndex: 1,
    startTime: null,
    partOfDay: null,
    eventDetails: { settings: [] },
    isPlaceholder: false,
    ...patch,
  }) as TimelineEvent;
const idea = (id: string, votes: number, patch: Partial<TripIdea> = {}): TripIdea =>
  ({
    id,
    title: id,
    ideaType: 'ACTIVITY',
    voterUids: Array.from({ length: votes }, (_, index) => `v${index}`),
    convertedToEntityId: null,
    createdAt: votes,
    ideaDetails: { suggestedDays: [], suggestedTimeBlocks: [] },
    ...patch,
  }) as TripIdea;

// The phase.
assert.equal(getTripPhase(trip, 0, before), 'ideating');
assert.equal(getTripPhase(trip, 2, before), 'ideating', 'two hand-built events stay ideating');
assert.equal(getTripPhase(trip, 3, before), 'planning', 'the third event flips it');
assert.equal(getTripPhase({ ...trip, planningStartedAt: before }, 0, before), 'planning', 'the tap flips it with nothing planned');
assert.equal(getTripPhase(trip, 0, startsAt - 1), 'ideating');
assert.equal(getTripPhase(trip, 0, startsAt), 'live', 'Day 1 in the trip zone');
assert.ok(startsAt > start, 'Phoenix midnight is after UTC midnight');
assert.equal(getTripPhase(trip, 0, startsAt + 4 * DAY_MS), 'after');
assert.equal(getTripPhase({ ...trip, timezone: null }, 0, start), 'live', 'a trip with no zone starts at UTC midnight');

// What counts toward the plan.
assert.equal(countPlanned([event(), event({ eventType: 'TRAVEL' }), event({ isArchived: true })]), 1);
assert.equal(countPlanned([event({ outingId: 'o' }), event({ outingId: 'o' }), event({ isPlaceholder: true })]), 2, 'an outing counts once, a spot counts');
assert.equal(canStopPlanning([event(), event()]), true);
assert.equal(canStopPlanning([event(), event(), event()]), false);

// Voters and the votes needed.
assert.equal(countVoters(trip), 4, 'viewers do not vote; invitations are not members');
assert.equal(getStrongVoteCount(4), 2);
assert.equal(getStrongVoteCount(5), 3);
assert.equal(getStrongVoteCount(120), 5, 'never more than five');
assert.equal(getStrongVoteCount(1), 1);

// The signs.
const strong = ['p', 'q', 'r', 's'].map((id) => idea(id, 2));
assert.equal(getTimeToPlanSigns({ ...trip, areDatesTentative: true }, strong, null, 4, before), null, 'no sign while the dates might change');
const farSigns = getTimeToPlanSigns(trip, strong, null, 4, before);
assert.deepEqual(farSigns, { isSoon: false, strongIdeaCount: 4, dayCount: 4 });
assert.deepEqual(getShowingSigns(farSigns), ['votes']);
assert.deepEqual(getShowingSigns(getTimeToPlanSigns(trip, strong.slice(0, 3), null, 4, before)), [], 'fewer strong ideas than days');
assert.deepEqual(
  getShowingSigns(getTimeToPlanSigns(trip, [...strong.slice(0, 3), idea('stay', 4, { ideaType: 'STAY' })], null, 4, before)),
  [],
  'stays do not count',
);
assert.deepEqual(
  getShowingSigns(getTimeToPlanSigns(trip, strong.map((item) => ({ ...item, convertedToEntityId: 'x' })), null, 4, before)),
  [],
  'ideas on the plan do not count',
);
const nearSigns = getTimeToPlanSigns(trip, strong, null, 4, startsAt - 21 * DAY_MS);
assert.deepEqual(getShowingSigns(nearSigns), ['soon', 'votes']);
assert.equal(formatTimeToPlanReason(nearSigns!, ['soon', 'votes'], startsAt, startsAt - 21 * DAY_MS), '3 weeks away · 4 ideas have votes from most of you');
assert.equal(formatTimeToPlanReason(nearSigns!, ['soon'], startsAt, startsAt - 2 * DAY_MS), '2 days away');
assert.deepEqual(getShowingSigns(getTimeToPlanSigns(trip, [], null, 4, startsAt - 22 * DAY_MS)), []);
const oneDay = { ...trip, endDate: trip.startDate };
assert.deepEqual(getShowingSigns(getTimeToPlanSigns(oneDay, [idea('p', 2)], null, 4, before)), ['votes'], 'a 1-day trip needs one idea');

// "Not yet".
assert.equal(shouldShowTimeToPlan(['votes'], null), true);
assert.equal(shouldShowTimeToPlan(['votes'], { timeToPlanDismissedSigns: ['votes'] }), false, 'hidden on the same sign');
assert.equal(shouldShowTimeToPlan(['soon', 'votes'], { timeToPlanDismissedSigns: ['votes'] }), true, 'back on a new sign');
assert.equal(shouldShowTimeToPlan([], null), false);

// The offers.
const food = (id: string, votes: number, patch: Partial<TripIdea> = {}) => idea(id, votes, { ideaType: 'RESTAURANT', ...patch });
const arrive = event({ eventType: 'TRAVEL', dayIndex: 0, endDayIndex: 0, startTime: '15:40' });
const leave = event({ eventType: 'TRAVEL', dayIndex: 3, endDayIndex: 3, startTime: '11:00' });
const phoenix = [
  food('Pizzeria Bianco', 4),
  idea('Camelback hike', 4, { createdAt: 0 }),
  food('Tacos Chiwas', 3),
  idea('Cubs spring training', 3, { ideaDetails: { suggestedDays: [2], suggestedTimeBlocks: ['AFTERNOON'] } as TripIdea['ideaDetails'] }),
  food('Barrio Cafe', 2),
  idea('Desert Botanical Garden', 2, { createdAt: 0 }),
  idea('Hole in the Rock', 1),
];
const plan = planIdeaOffers(trip, phoenix, [arrive, leave], null);
const on = (dayIndex: number) => plan.days[dayIndex].offers.map((offer) => offer.idea.title);
assert.deepEqual(on(0), ['Pizzeria Bianco', 'Desert Botanical Garden'], 'Fri and Sat are full, so an activity goes on a travel day');
assert.equal(plan.days[0].offers[0].mealType, 'DINNER', 'lunch is before the arrival, so dinner');
assert.equal(plan.days[0].offers[0].startTime, '19:00');
assert.deepEqual(on(1), ['Camelback hike', 'Tacos Chiwas']);
assert.equal(plan.days[1].offers[1].mealType, 'LUNCH');
assert.deepEqual(on(2), ['Cubs spring training', 'Barrio Cafe'], 'the named day wins');
assert.equal(plan.days[2].offers[1].mealType, 'DINNER');
assert.equal(plan.days[2].offers[0].partOfDay, 'AFTERNOON', 'a named part of day is kept');
assert.deepEqual(on(3), ['Hole in the Rock']);
assert.deepEqual(plan.rest.map((item) => item.title), []);
assert.ok(plan.days.every((day) => day.offers.length <= 2));
assert.equal(getPencilPartner(phoenix[0], phoenix, null)?.title, 'Tacos Chiwas');

const busy = planIdeaOffers(trip, phoenix, [arrive, leave, event({ eventType: 'DINING', dayIndex: 0, eventDetails: { mealType: 'DINNER', cuisines: [] } })], null);
assert.ok(!busy.days[0].offers.some((offer) => offer.idea.ideaType === 'RESTAURANT'), 'a planned dinner closes the day to food');
assert.equal(planIdeaOffers(trip, [], [], null).rest.length, 0);
assert.equal(planIdeaOffers(trip, [idea('x', 1, { convertedToEntityId: 'gone' })], [], new Set()).days[0].offers.length, 1, 'an idea whose event is gone is offered again');

const scaleTrip = { ...trip, endDate: trip.startDate + 13 * DAY_MS };
const scaleIdeas = Array.from({ length: 60 }, (_, index) => (index % 2 === 0 ? idea(`a${index}`, index % 7) : food(`f${index}`, index % 5)));
const scale = planIdeaOffers(scaleTrip, scaleIdeas, [], null);
assert.ok(scale.days.every((day) => day.offers.length <= 2), 'at most two a day on the scale trip');
assert.equal(scale.days.reduce((total, day) => total + day.offers.length, 0) + scale.rest.length, 60);
assert.equal(scale.rest.length, 32, 'the scale trip leaves 32 in Ideas');

console.log('waypoint phase: ok');
