import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { TimelineEvent } from '../../src/apps/waypoint/types.ts';
import { isOwnEvent } from '../../src/apps/waypoint/utils/roleGuards.ts';
import {
  buildTimelineItems,
  getLiveOutingId,
  getOutingAttendees,
  getOutingSpan,
  reorderStopIds,
  selectLegacyOutings,
  selectOutings,
} from '../../src/apps/waypoint/utils/eventGroups.ts';

const event = (id: string, fields: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({
    id,
    title: id,
    eventType: 'ACTIVITY',
    dayIndex: 1,
    startTime: null,
    endTime: null,
    attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
    assignedMemberIds: [],
    groupLabel: null,
    stackLabel: null,
    outingId: null,
    outingOrder: null,
    isArchived: false,
    ...fields,
  }) as TimelineEvent;

const ids = (events: TimelineEvent[]) => events.map((item) => item.id);

// A non-travel group reads as an outing; a travel group and a lone label do not.
const grouped = [
  event('a', { groupLabel: 'Seattle day', startTime: '09:00', endTime: '10:00' }),
  event('b', { groupLabel: ' seattle DAY ', startTime: '11:00', endTime: '13:30' }),
  event('solo', { groupLabel: 'Only one' }),
  event('t1', { eventType: 'TRAVEL', groupLabel: 'Flights' }),
  event('t2', { eventType: 'TRAVEL', groupLabel: 'Flights' }),
];
const legacy = selectLegacyOutings(grouped);
assert.equal(legacy.length, 1);
assert.equal(legacy[0].parent, null);
assert.equal(legacy[0].name, 'Seattle day');
assert.equal(legacy[0].key, 'legacy::ACTIVITY::seattle day::1');
assert.deepEqual(ids(legacy[0].stops), ['a', 'b']);
assert.deepEqual(
  [legacy[0].dayIndex, legacy[0].startTime, legacy[0].endTime],
  [1, '09:00', '13:30'],
);
assert.equal(selectLegacyOutings([event('a', { groupLabel: 'X', isArchived: true }), event('b', { groupLabel: 'X' })]).length, 0);

// An old group on two days is two outings, one per day, so a stop is never stamped onto another day's outing.
const twoDays = selectLegacyOutings([
  event('d1a', { groupLabel: 'Tour', dayIndex: 1 }),
  event('d1b', { groupLabel: 'Tour', dayIndex: 1 }),
  event('d2a', { groupLabel: 'Tour', dayIndex: 2 }),
  event('d2b', { groupLabel: 'Tour', dayIndex: 2 }),
  event('d3', { groupLabel: 'Tour', dayIndex: 3 }),
]);
assert.deepEqual(twoDays.map((outing) => outing.key), ['legacy::ACTIVITY::tour::1', 'legacy::ACTIVITY::tour::2']);
assert.deepEqual(twoDays.map((outing) => ids(outing.stops)), [['d1a', 'd1b'], ['d2a', 'd2b']]);
assert.deepEqual(twoDays.map((outing) => outing.dayIndex), [1, 2]);

// A stop is never an event of someone's own, whatever its kind and people.
const mine = { createdBy: 'u', attendeeTargetType: 'SPECIFIC_MEMBERS', eventType: 'ACTIVITY' } as const;
assert.equal(isOwnEvent(mine, 'u'), true);
assert.equal(isOwnEvent({ ...mine, outingId: 'p' }, 'u'), false);

// An outing replaces its stops at its parent's position.
const parent = event('p', { eventType: 'OUTING', title: 'Day out', startTime: '12:00', endTime: '16:00' });
const stops = [
  event('s2', { outingId: 'p', outingOrder: 1, startTime: '14:00' }),
  event('s1', { outingId: 'p', outingOrder: 0, startTime: '12:30' }),
];
const timeline = [event('before'), parent, ...stops, event('after')];
const items = buildTimelineItems(timeline);
assert.deepEqual(
  items.map((item) => (item.kind === 'outing' ? `outing:${item.outing.key}` : item.kind === 'event' ? item.event.id : item.kind)),
  ['before', 'outing:p', 'after'],
);
const outingItem = items[1];
assert.ok(outingItem.kind === 'outing');
assert.deepEqual(ids(outingItem.outing.stops), ['s1', 's2']);
assert.equal(outingItem.outing.name, 'Day out');
assert.equal(selectOutings(timeline).length, 1);

// A stop whose parent is not in the list stays a plain event.
assert.deepEqual(
  buildTimelineItems([stops[0]]).map((item) => item.kind),
  ['event'],
);

// Legacy groups become outing items at the first stop's position.
const legacyItems = buildTimelineItems([event('x'), ...grouped.slice(0, 2), event('y')]);
assert.deepEqual(
  legacyItems.map((item) => item.kind),
  ['event', 'outing', 'event'],
);

// Travel groups and stacks behave as before.
const travel = [
  event('t1', { eventType: 'TRAVEL', groupLabel: 'Flights', stackLabel: 'Arrivals' }),
  event('t2', { eventType: 'TRAVEL', groupLabel: 'Flights', stackLabel: 'Arrivals' }),
  event('t3', { eventType: 'TRAVEL', groupLabel: 'Back', startTime: '08:00' }),
  event('t4', { eventType: 'TRAVEL', groupLabel: 'Back', startTime: '09:00' }),
  event('d', { eventType: 'DINING', stackLabel: 'Meals' }),
];
const travelItems = buildTimelineItems(travel);
assert.deepEqual(
  travelItems.map((item) => item.kind),
  ['stack', 'group', 'stack'],
);
assert.deepEqual(
  (travelItems[0].kind === 'stack' ? travelItems[0].members : []).map((member) => member.kind),
  ['group'],
);

// The span.
assert.deepEqual(getOutingSpan([]), { dayIndex: null, startTime: null, endTime: null });
assert.deepEqual(
  getOutingSpan([event('u', { dayIndex: 3 }), event('v', { dayIndex: 3, startTime: '08:00', endTime: '09:00' })]),
  { dayIndex: 3, startTime: '08:00', endTime: '09:00' },
);

// Reordering.
assert.deepEqual(reorderStopIds(['a', 'b', 'c'], 'a', 2), ['b', 'c', 'a']);
assert.deepEqual(reorderStopIds(['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);
assert.deepEqual(reorderStopIds(['a', 'b', 'c'], 'b', 9), ['a', 'c', 'b']);
assert.deepEqual(reorderStopIds(['a', 'b'], 'zzz', 0), ['a', 'b']);

// Who an outing is for.
assert.deepEqual(getOutingAttendees([]), { attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE', assignedMemberIds: [] });
assert.deepEqual(getOutingAttendees([event('e1'), event('e2', { attendeeTargetType: 'EVERYONE_CURRENT', assignedMemberIds: ['a', 'b'] })]), {
  attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
  assignedMemberIds: [],
});
assert.deepEqual(
  getOutingAttendees([
    event('p1', { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a', 'b'] }),
    event('p2', { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['b', 'c'] }),
  ]),
  { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a', 'b', 'c'] },
);
assert.deepEqual(
  getOutingAttendees([event('all'), event('p1', { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a'] })], ['a', 'b']),
  { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a', 'b'] },
);

// A stop whose parent is archived or gone is a loose event to every reader.
const archivedParent = event('p', { eventType: 'OUTING', isArchived: true });
const orphan = event('s1', { outingId: 'p', outingOrder: 0 });
assert.equal(getLiveOutingId(orphan, [archivedParent, orphan]), null);
assert.equal(getLiveOutingId(orphan, [orphan]), null);
assert.equal(getLiveOutingId(stops[0], timeline), 'p');
assert.deepEqual(
  buildTimelineItems([archivedParent, orphan]).map((item) => item.kind),
  ['event', 'event'],
);
assert.equal(selectOutings([archivedParent, orphan]).length, 0);

// A filter that drops the parent never makes its stops loose: the row shows with every live stop.
const filtered = buildTimelineItems([stops[0]], { allEvents: timeline });
assert.deepEqual(filtered.map((item) => item.kind), ['outing']);
assert.ok(filtered[0].kind === 'outing' && filtered[0].outing.stops.length === 2);
assert.deepEqual(buildTimelineItems([parent], { allEvents: timeline }).map((item) => item.kind), ['outing']);
assert.deepEqual(buildTimelineItems([event('after')], { allEvents: timeline }).map((item) => item.kind), ['event']);

// An outing sits where its parent sits, even when a stop with no time sorts to the top of the list.
const placed = buildTimelineItems([stops[1], event('early'), parent, stops[0]], { allEvents: timeline });
assert.deepEqual(placed.map((item) => item.kind), ['event', 'outing']);

// Inside the gate an old non-travel stack reads as separate events.
const oldStack = [event('k1', { eventType: 'DINING', stackLabel: 'Meals' }), event('k2', { eventType: 'DINING', stackLabel: 'Meals' })];
assert.deepEqual(buildTimelineItems(oldStack, { splitsStacks: true }).map((item) => item.kind), ['event', 'event']);
assert.equal(selectLegacyOutings([archivedParent, { ...orphan, groupLabel: 'X' }, event('o2', { groupLabel: 'X' })]).length, 1);

// Off, a non-travel group stays the group it was before outings.
const offItems = buildTimelineItems([event('x'), ...grouped.slice(0, 2), event('y')], { readsLegacyOutings: false });
assert.deepEqual(
  offItems.map((item) => item.kind),
  ['event', 'group', 'event'],
);
assert.equal(selectOutings(grouped, { readsLegacyOutings: false }).length, 0);

// Stops keep their own people; the parent is the union of them.
const own = [
  event('m1', { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a'] }),
  event('m2', { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['b'] }),
];
assert.deepEqual(getOutingAttendees(own), { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['a', 'b'] });
assert.deepEqual(own.map((stop) => stop.assignedMemberIds), [['a'], ['b']]);

// The thunks need Firebase, so what they write is checked in the source.
const actions = readFileSync(new URL('../../src/apps/waypoint/store/actions/eventActions.ts', import.meta.url), 'utf8');
const body = (name: string) => {
  const start = actions.indexOf(name);
  assert.ok(start >= 0, name);
  return actions.slice(start, start + 6000);
};
assert.equal(actions.match(/name === null \|\| !canUseOutings\(trip\) \? \[\]/g)?.length, 2, 'Group and Stack write labels on a trip by clock');
assert.match(body('function readOutingContext'), /!canUseOutings\(trip\)[\s\S]*OUTINGS_UNAVAILABLE/);
assert.match(actions, /const OUTINGS_UNAVAILABLE = 'Outings work on trips planned by day\.'/);
const make = actions.slice(actions.indexOf('async function commitOuting'), actions.indexOf('export const makeOuting'));
assert.match(make, /runHeldTransaction/);
assert.doesNotMatch(make, /attendeeTargetType|\.\.\.attendees/, 'a stop is never given the parent people');
const add = make.slice(make.indexOf('async function commitAddToOuting'));
assert.match(add, /already in an outing/);
assert.match(add, /Travel and outings cannot be stops of an outing/);
assert.match(add, /getOutingAttendees\(\[\.\.\.stops, \.\.\.current\]/);
assert.match(add, /throw new Error\(outcome\)/);
const split = body("'waypoint/events/splitOuting'");
assert.match(split, /restoreLabels\?\.\[stop\.id\]/);
assert.doesNotMatch(split.slice(0, split.indexOf('splitLegacyOuting')), /attendeeTargetType/);

// Fit checks and Replan treat an outing as one unit; the helpers import aliased modules, so their source is read.
const read = (path: string) => readFileSync(new URL(`../../src/apps/waypoint/${path}`, import.meta.url), 'utf8');
const fitStops = read('utils/timeFit.ts');
assert.match(
  fitStops.slice(fitStops.indexOf('export function getDayFitStops')),
  /event\.eventType === 'OUTING'\) return false/,
  'a stop never overlaps its own outing',
);
assert.match(read('utils/remainingToday.ts'), /getLiveOutingId\(event, events\) !== null\) return false/, 'Replan lists the outing, not its stops');

console.log('waypoint outings ok');
