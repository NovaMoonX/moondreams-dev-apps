import assert from 'node:assert/strict';

import type { TripHistoryEntry, TripSpace } from '../../src/apps/waypoint/types.ts';
import { describeChange, toRows } from '../../src/apps/waypoint/utils/historyRows.ts';
import {
  type CurrentItems,
  canPutBack,
  canUndo,
} from '../../src/apps/waypoint/utils/undo.ts';

type Fields = Record<string, string | number | boolean | string[] | null>;

const entry = (
  id: string,
  itemId: string,
  at: number,
  change: TripHistoryEntry['change'],
  before: Fields | null,
  after: Fields | null,
  batch: Partial<Pick<TripHistoryEntry, 'batchId' | 'batchKind' | 'relatedId' | 'by'>> = {},
): TripHistoryEntry => ({
  id,
  tripId: 't',
  itemKind: 'EVENT',
  itemId,
  itemTitle: itemId === 'a' ? 'Dinner' : itemId === 'b' ? 'Museum' : itemId,
  change,
  changedFields: Object.keys({ ...(before ?? {}), ...(after ?? {}) }),
  before,
  after,
  by: 'sam',
  at,
  batchId: null,
  batchKind: null,
  relatedId: null,
  ...batch,
});

const current = (items: Record<string, Fields>): CurrentItems =>
  new Map(Object.entries(items).map(([id, fields]) => [`EVENT:${id}`, fields]));

const rowOf = (entries: TripHistoryEntry[], id: string) => {
  const row = toRows(entries).find((candidate) => candidate.id === id);
  assert.ok(row, `row ${id}`);
  return row;
};

const results: string[] = [];
const check = (name: string, run: () => void) => {
  run();
  results.push(name);
};

check('a change nobody touched since undoes alone, writing only what it changed', () => {
  const entries = [entry('m1', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' })];
  const status = canUndo(rowOf(entries, 'single:m1'), entries, current({ a: { startTime: '19:30', title: 'Dinner' } }));
  assert.equal(status.kind, 'ok');
  assert.deepEqual(status.kind === 'ok' && status.plan, {
    relatedId: 'm1',
    items: [{ itemKind: 'EVENT', itemId: 'a', title: 'Dinner', expected: { startTime: '19:30', title: 'Dinner' }, write: { startTime: '19:00' } }],
  });
});

check('a change made again since takes the later one back too ("Undo both")', () => {
  const entries = [
    entry('m2', 'a', 200, 'CHANGED', { startTime: '19:30' }, { startTime: '20:00' }, { by: 'alex' }),
    entry('m1', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' }),
  ];
  const status = canUndo(rowOf(entries, 'single:m1'), entries, current({ a: { startTime: '20:00' } }));
  assert.equal(status.kind, 'stacked');
  if (status.kind !== 'stacked') return;
  assert.deepEqual(status.later.map((later) => later.id), ['m2']);
  assert.equal(status.otherItemCount, 0);
  assert.deepEqual(status.plan.items[0].write, { startTime: '19:00' });
});

check('a later batch that touched another item pulls that item in and counts it', () => {
  const entries = [
    entry('s-a', 'a', 200, 'CHANGED', { startTime: '19:30' }, { startTime: '20:30' }, { batchId: 'shift', batchKind: 'SHIFT' }),
    entry('s-b', 'b', 200, 'CHANGED', { startTime: '21:00' }, { startTime: '22:00' }, { batchId: 'shift', batchKind: 'SHIFT' }),
    entry('m1', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' }),
  ];
  const status = canUndo(
    rowOf(entries, 'single:m1'),
    entries,
    current({ a: { startTime: '20:30' }, b: { startTime: '22:00' } }),
  );
  assert.equal(status.kind, 'stacked');
  if (status.kind !== 'stacked') return;
  assert.equal(status.otherItemCount, 1);
  assert.equal(status.plan.items.length, 2);
});

check('a batch with one item changed since offers the rest', () => {
  const batch = { batchId: 'b1', batchKind: 'SHIFT' as const };
  const entries = [
    entry('x', 'a', 300, 'CHANGED', { startTime: '20:00' }, { startTime: '21:00' }),
    entry('b1-a', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '20:00' }, batch),
    entry('b1-b', 'b', 100, 'CHANGED', { startTime: '10:00' }, { startTime: '11:00' }, batch),
  ];
  const status = canUndo(rowOf(entries, 'b1'), entries, current({ a: { startTime: '21:00' }, b: { startTime: '11:00' } }));
  assert.equal(status.kind, 'partial');
  if (status.kind !== 'partial') return;
  assert.deepEqual(status.changedTitles, ['Dinner']);
  assert.deepEqual(status.plan.items.map((item) => item.itemId), ['b']);
});

check('undoing an add removes the item', () => {
  const entries = [entry('add', 'a', 100, 'ADDED', null, { startTime: '19:00', isArchived: false })];
  const status = canUndo(rowOf(entries, 'single:add'), entries, current({ a: { startTime: '19:00', isArchived: false } }));
  assert.equal(status.kind === 'ok' && status.plan.items[0].write, 'REMOVE');
});

check('undoing an archive brings the item back', () => {
  const entries = [entry('arc', 'a', 100, 'ARCHIVED', { isArchived: false }, { isArchived: true })];
  const status = canUndo(rowOf(entries, 'single:arc'), entries, current({ a: { isArchived: true } }));
  assert.deepEqual(status.kind === 'ok' && status.plan.items[0].write, { isArchived: false });
});

check('a delete is never undone from History, and an item deleted since blocks', () => {
  const deleted = [entry('del', 'a', 100, 'DELETED', { startTime: '19:00' }, null)];
  assert.equal(canUndo(rowOf(deleted, 'single:del'), deleted, current({})).kind, 'deleted');
  const edited = [entry('m1', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' })];
  assert.equal(canUndo(rowOf(edited, 'single:m1'), edited, current({})).kind, 'blockedByDelete');
});

check("a change already back where it was says so instead of writing nothing", () => {
  const entries = [
    entry('m2', 'a', 200, 'CHANGED', { startTime: '19:30' }, { startTime: '19:00' }),
    entry('m1', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' }),
  ];
  assert.equal(canUndo(rowOf(entries, 'single:m1'), entries, current({ a: { startTime: '19:00' } })).kind, 'already');
});

check('moving the trip dates and restoring are undone elsewhere', () => {
  const entries = [
    entry('d', 'a', 100, 'CHANGED', { dayIndex: 1 }, { dayIndex: 2 }, { batchId: 'dates', batchKind: 'SHIFT_DATES' }),
  ];
  assert.deepEqual(canUndo(rowOf(entries, 'dates'), entries, current({ a: { dayIndex: 2 } })), {
    kind: 'notHere',
    batchKind: 'SHIFT_DATES',
  });
});

check('an undo can be put back while it still reads as it left things, and folds its put-back', () => {
  const original = entry('m1', 'a', 100, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' });
  const undo = entry('u1', 'a', 200, 'CHANGED', { startTime: '19:30' }, { startTime: '19:00' }, {
    batchId: 'undo1',
    batchKind: 'UNDO',
    relatedId: 'm1',
  });
  const entries = [undo, original];
  const undoRow = rowOf(entries, 'undo1');
  assert.equal(undoRow.undone?.id, 'single:m1');
  const status = canPutBack(undoRow, entries, current({ a: { startTime: '19:00' } }));
  assert.deepEqual(status.kind === 'ok' && status.plan, {
    relatedId: 'undo1',
    items: [{ itemKind: 'EVENT', itemId: 'a', title: 'Dinner', expected: { startTime: '19:00' }, write: { startTime: '19:30' } }],
  });
  const later = entry('m3', 'a', 300, 'CHANGED', { startTime: '19:00' }, { startTime: '18:00' }, { by: 'jo' });
  const changed = canPutBack(undoRow, [later, ...entries], current({ a: { startTime: '18:00' } }));
  assert.deepEqual(changed, { kind: 'changed', by: 'jo', at: 300 });
  const redo = entry('r1', 'a', 400, 'CHANGED', { startTime: '19:00' }, { startTime: '19:30' }, {
    batchId: 'redo1',
    batchKind: 'REDO',
    relatedId: 'undo1',
    by: 'alex',
  });
  const rows = toRows([redo, ...entries]);
  assert.equal(rows.some((row) => row.id === 'redo1'), false);
  assert.deepEqual(rows.find((row) => row.id === 'undo1')?.putBack, { by: 'alex', at: 400 });
});

const historyTrip = { timeModel: 'RELATIVE', startDate: Date.UTC(2026, 9, 17), endDate: Date.UTC(2026, 9, 21), timezone: 'America/Phoenix' } as unknown as TripSpace;
const gone = (id: string, itemId: string, at: number, by = 'sam') =>
  entry(id, itemId, at, 'DELETED', { dayIndex: 1, startTime: '10:00' }, null, { by });

check('deletes by one person within 5 seconds fold into one row', () => {
  const rows = toRows([gone('d1', 'a', 1000), gone('d2', 'b', 3000), gone('d3', 'c', 5500)]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entries.length, 3);
  assert.equal(describeChange(rows[0], historyTrip), 'deleted Dinner and 2 more');
});

check('deletes more than 5 seconds apart, or by two people, stay separate', () => {
  assert.equal(toRows([gone('d1', 'a', 1000), gone('d2', 'b', 9000)]).length, 2);
  assert.equal(toRows([gone('d1', 'a', 1000), gone('d2', 'b', 2000, 'alex')]).length, 2);
  assert.equal(toRows([gone('d1', 'a', 1000), gone('d2', 'b', 4000), gone('d3', 'c', 7000)]).length, 2);
});

check('a hand-picked selection moved by minutes reads as one move, not as the ones after it', () => {
  const batch = { batchId: 'b2', batchKind: 'SELECTION' as const };
  const shifted = toRows([
    entry('s1', 'a', 100, 'CHANGED', { dayIndex: 1, startTime: '19:00' }, { dayIndex: 1, startTime: '19:15' }, batch),
    entry('s2', 'b', 100, 'CHANGED', { dayIndex: 1, startTime: '10:00' }, { dayIndex: 1, startTime: '10:15' }, batch),
  ]);
  assert.match(describeChange(shifted[0], historyTrip), /^moved Museum and 1 more 15 min later$/);
});

check('a selection that changed the day reads as one move, and an archive as one archive', () => {
  const batch = { batchId: 'b1', batchKind: 'SELECTION' as const };
  const moved = toRows([
    entry('m1', 'a', 100, 'CHANGED', { dayIndex: 1, startTime: '19:00' }, { dayIndex: 3, startTime: '19:00' }, batch),
    entry('m2', 'b', 100, 'CHANGED', { dayIndex: 1, startTime: '10:00' }, { dayIndex: 3, startTime: '10:00' }, batch),
  ]);
  assert.equal(describeChange(moved[0], historyTrip), 'moved Museum and 1 more to Tue, Oct 20');
  const archived = toRows([
    entry('r1', 'a', 100, 'ARCHIVED', { isArchived: false }, { isArchived: true }, batch),
    entry('r2', 'b', 100, 'ARCHIVED', { isArchived: false }, { isArchived: true }, batch),
  ]);
  assert.equal(describeChange(archived[0], historyTrip), 'archived Dinner and 1 more');
});

console.log(`Waypoint undo: ${results.length} cases passed.`);
results.forEach((name) => console.log(`  ✓ ${name}`));
