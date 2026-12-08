import assert from 'node:assert/strict';

import { countOverdue, getDayMarkTone, getEventTodoBlock } from '../../src/apps/waypoint/utils/eventTodoBlock.ts';
import type { ChecklistItem } from '../../src/apps/waypoint/types.ts';

const HOUR = 3_600_000;
const now = 1_000 * HOUR;

const todo = (id: string, fields: Partial<ChecklistItem>): ChecklistItem => ({
  id,
  tripId: 't',
  title: id,
  category: 'BOOKINGS',
  customCategoryLabel: null,
  note: null,
  completeByDayIndex: 2,
  assignedToUids: [],
  isCompleted: false,
  markedCompletedByUid: null,
  markedCompletedAt: null,
  linkedTo: { kind: 'EVENT', id: 'hike' },
  dueRule: 'BEFORE_EVENT',
  eventRemovedAt: null,
  createdBy: 'a',
  createdAt: 1,
  lastEditedAt: 1,
  ...fields,
} as ChecklistItem);

const block = (items: ChecklistItem[], dueAt = now + 48 * HOUR, uid = 'me', canTickAll = true) =>
  getEventTodoBlock({ items, eventId: 'hike', uid, dueAt, startsAt: dueAt, canTickAll, isInEvent: true, now });

// Only someone else's open to-do: the block stays at the bottom, even inside 24 hours.
{
  const result = block([todo('waiver', { assignedToUids: ['jordan'] })], now + 2 * HOUR);
  assert.equal(result.leads, false);
  assert.equal(result.isUrgent, false);
  assert.equal(result.open.length, 1);
  assert.equal(result.open[0].isMine, false);
}

// A to-do linked to the event but due on a day never makes it lead.
{
  const result = block([todo('sunscreen', { dueRule: 'DAY' })], now + 2 * HOUR);
  assert.equal(result.leads, false);
  assert.equal(result.open[0].isDueBefore, false);
}

// The viewer's, due in 23 hours: leads and is urgent; due in 48 hours: leads, not urgent.
{
  assert.deepEqual(
    (({ leads, isUrgent }) => ({ leads, isUrgent }))(block([todo('print', { assignedToUids: ['me'] })], now + 23 * HOUR)),
    { leads: true, isUrgent: true },
  );
  const later = block([todo('print', { assignedToUids: ['me'] })]);
  assert.equal(later.leads, true);
  assert.equal(later.isUrgent, false);
}

// Anyone's counts as the viewer's; done ones never lead; the viewer's come first.
{
  const result = block([
    todo('jordans', { assignedToUids: ['jordan'], createdAt: 0 }),
    todo('anyone', { createdAt: 2 }),
    todo('mine-done', { assignedToUids: ['me'], isCompleted: true }),
  ]);
  assert.equal(result.leads, true);
  assert.deepEqual(result.open.map((row) => row.item.id), ['anyone', 'jordans']);
  assert.deepEqual(result.done.map((row) => row.item.id), ['mine-done']);
  assert.equal(block([todo('mine-done', { isCompleted: true })]).leads, false);
}

// Once the event has started, nothing leads; a to-do for another event is not listed.
{
  const started = getEventTodoBlock({ items: [todo('a', {})], eventId: 'hike', uid: 'me', dueAt: now - HOUR, startsAt: now - HOUR, canTickAll: true, isInEvent: true, now });
  assert.equal(started.leads, false);
  assert.equal(block([todo('other', { linkedTo: { kind: 'EVENT', id: 'dinner' } })]).open.length, 0);
}

// Someone else's to-do, seen by another member, never leads.
{
  const result = block([todo('waiver', { assignedToUids: ['editor'] })], now + 2 * HOUR, 'commenter', false);
  assert.equal(result.leads, false);
}

// An Anyone to-do seen by someone who may not tick it (a Commenter, or an Editor once the trip is on) is listed but never leads.
{
  const result = block([todo('waiver', {})], now + 2 * HOUR, 'commenter', false);
  assert.equal(result.leads, false);
  assert.equal(result.isUrgent, false);
  assert.equal(result.open[0].canTick, false);
}

// One picked for them still leads, whatever their role.
{
  const result = block([todo('waiver', { assignedToUids: ['commenter'] })], now + 2 * HOUR, 'commenter', false);
  assert.equal(result.leads, true);
  assert.equal(result.isUrgent, true);
}

// An untimed event whose day has passed never leads.
{
  const result = getEventTodoBlock({ items: [todo('a', {})], eventId: 'hike', uid: 'me', dueAt: now - HOUR, startsAt: null, canTickAll: true, isInEvent: true, now });
  assert.equal(result.leads, false);
}

// An event the viewer isn't in, or an archived one, never leads.
{
  const result = getEventTodoBlock({ items: [todo('a', {})], eventId: 'hike', uid: 'me', dueAt: now + 2 * HOUR, startsAt: now + 3 * HOUR, canTickAll: true, isInEvent: false, now });
  assert.equal(result.leads, false);
  assert.equal(result.open.length, 1);
}

// Overdue while the event hasn't started: leads and is urgent.
{
  const result = getEventTodoBlock({ items: [todo('a', {})], eventId: 'hike', uid: 'me', dueAt: now - HOUR, startsAt: now + HOUR, canTickAll: true, isInEvent: true, now });
  assert.equal(result.leads, true);
  assert.equal(result.isUrgent, true);
}

// A to-do whose event was removed is listed but never leads.
{
  assert.equal(block([todo('a', { eventRemovedAt: now - HOUR })], now + 2 * HOUR).leads, false);
}

// Day marks: one reading for the dot, the pills and the notice.
{
  const rows = [
    { dayIndex: 2, dueAt: now + 30 * HOUR },
    { dayIndex: 3, dueAt: now + 10 * HOUR },
    { dayIndex: 4, dueAt: now - HOUR },
  ];
  assert.equal(getDayMarkTone(rows, 1, now), 'none');
  assert.equal(getDayMarkTone(rows, 2, now), 'open');
  assert.equal(getDayMarkTone(rows, 3, now), 'warning');
  assert.equal(getDayMarkTone(rows, 4, now), 'warning');
  assert.equal(countOverdue(rows, now), 1);
}

console.log('waypoint to-dos: all cases pass');
