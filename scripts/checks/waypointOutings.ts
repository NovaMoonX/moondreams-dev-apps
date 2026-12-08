import assert from 'node:assert/strict';

import type { TimelineEvent } from '../../src/apps/waypoint/types.ts';
import {
  buildTimelineItems,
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
assert.equal(legacy[0].key, 'legacy::ACTIVITY::seattle day');
assert.deepEqual(ids(legacy[0].stops), ['a', 'b']);
assert.deepEqual(
  [legacy[0].dayIndex, legacy[0].startTime, legacy[0].endTime],
  [1, '09:00', '13:30'],
);
assert.equal(selectLegacyOutings([event('a', { groupLabel: 'X', isArchived: true }), event('b', { groupLabel: 'X' })]).length, 0);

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

console.log('waypoint outings ok');
