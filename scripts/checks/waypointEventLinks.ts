import assert from 'node:assert/strict';

import {
  isItemInSync,
  isPatchCurrent,
  planEventLinkSync,
} from '../../functions/src/apps/waypoint/eventLinkSync.ts';

const NOW = 1_800_000_000_000;
const live = { isArchived: false, dayIndex: 2, title: 'ATV tour' };
const archived = { ...live, isArchived: true };

assert.equal(planEventLinkSync(undefined, live, NOW), null, 'a new event changes nothing');
assert.equal(planEventLinkSync(live, { ...live, title: 'ATV ride' }, NOW), null, 'a title edit writes nothing');
assert.equal(planEventLinkSync(live, { ...live, startTime: '08:00' }, NOW), null, 'a time edit writes nothing');
assert.deepEqual(planEventLinkSync(live, { ...live, dayIndex: 3 }, NOW), { completeByDayIndex: 3 });
assert.deepEqual(planEventLinkSync(live, archived, NOW), { eventRemovedAt: NOW });
assert.deepEqual(planEventLinkSync(live, undefined, NOW), { eventRemovedAt: NOW });
assert.deepEqual(planEventLinkSync(archived, { ...live, dayIndex: 4 }, NOW), {
  eventRemovedAt: null,
  completeByDayIndex: 4,
});
assert.equal(planEventLinkSync(archived, { ...archived, title: 'x' }, NOW), null, 'an edit to an archived event writes nothing');
assert.equal(planEventLinkSync(live, { ...live, dayIndex: null }, NOW), null, 'an event with no day keeps the last one');

const item = { completeByDayIndex: 2, eventRemovedAt: null };
assert.equal(isItemInSync(item, { completeByDayIndex: 2 }), true);
assert.equal(isItemInSync(item, { completeByDayIndex: 3 }), false);
assert.equal(isItemInSync(item, { eventRemovedAt: NOW }), false);
assert.equal(isItemInSync({ ...item, eventRemovedAt: NOW - 1 }, { eventRemovedAt: NOW }), true, 'a repeated archive writes nothing');
assert.equal(isItemInSync({ ...item, eventRemovedAt: NOW }, { eventRemovedAt: null, completeByDayIndex: 2 }), false);
assert.equal(isItemInSync({ completeByDayIndex: 2 }, { eventRemovedAt: null, completeByDayIndex: 2 }), true, 'an older document reads as not removed');

assert.equal(isPatchCurrent({ eventRemovedAt: NOW }, archived), true);
assert.equal(isPatchCurrent({ eventRemovedAt: NOW }, undefined), true, 'a delete is current once the event is gone');
assert.equal(isPatchCurrent({ eventRemovedAt: NOW }, live), false, 'an archive delivered after its unarchive is dropped');
assert.equal(isPatchCurrent({ eventRemovedAt: null, completeByDayIndex: 2 }, live), true);
assert.equal(isPatchCurrent({ eventRemovedAt: null, completeByDayIndex: 2 }, archived), false, 'an unarchive delivered after a new archive is dropped');
assert.equal(isPatchCurrent({ completeByDayIndex: 2 }, live), true);
assert.equal(isPatchCurrent({ completeByDayIndex: 1 }, live), false, 'an older move is dropped for the newer one');

console.log('waypoint event links: ok');
