import assert from 'node:assert/strict';

import {
  type PlanEntry,
  type PlanItem,
  getChangeKind,
  getChangedFields,
  pickTracked,
  planAt,
  toPlanItems,
} from '../../src/apps/waypoint/utils/planAt.ts';

const event = (fields: Record<string, unknown>) => ({
  id: 'e1',
  title: 'Dinner',
  startTime: '19:00',
  dayIndex: 1,
  isArchived: false,
  assignedMemberIds: ['a', 'b'],
  ...fields,
});

const item = (itemId: string, fields: PlanItem['fields']): PlanItem => ({
  itemKind: 'EVENT',
  itemId,
  fields,
});

const entry = (
  itemId: string,
  at: number,
  change: PlanEntry['change'],
  before: PlanEntry['before'],
  after: PlanEntry['after'],
  id = `${itemId}-${at}-${change}`,
  batch: { batchId: string; batchKind: string } | null = null,
): PlanEntry => ({
  id,
  itemKind: 'EVENT',
  itemId,
  at,
  change,
  before,
  after,
  batchId: batch?.batchId ?? null,
  batchKind: batch?.batchKind ?? null,
});

const shift = { batchId: 'shift-1', batchKind: 'SHIFT_DATES' };
const shift2 = { batchId: 'shift-2', batchKind: 'SHIFT_DATES' };

const now = (itemId: string, startTime: string, title = 'Dinner') =>
  item(itemId, { title, startTime, isArchived: false });

const sorted = (items: PlanItem[]) =>
  [...items].sort((a, b) => a.itemId.localeCompare(b.itemId));

interface Case {
  name: string;
  current: PlanItem[];
  entries: PlanEntry[];
  at: number;
  expect: PlanItem[];
}

const cases: Case[] = [
  {
    name: 'an add after the moment is taken out',
    current: [now('a', '10:00')],
    entries: [entry('a', 200, 'ADDED', null, { startTime: '10:00' })],
    at: 100,
    expect: [],
  },
  {
    name: 'an add before the moment stays',
    current: [now('a', '10:00')],
    entries: [entry('a', 50, 'ADDED', null, { startTime: '10:00' })],
    at: 100,
    expect: [now('a', '10:00')],
  },
  {
    name: 'a change after the moment is taken back',
    current: [now('a', '11:00')],
    entries: [
      entry(
        'a',
        200,
        'CHANGED',
        { startTime: '10:00' },
        { startTime: '11:00' },
      ),
    ],
    at: 100,
    expect: [now('a', '10:00')],
  },
  {
    name: 'an archive after the moment is taken back',
    current: [item('a', { isArchived: true })],
    entries: [
      entry('a', 200, 'ARCHIVED', { isArchived: false }, { isArchived: true }),
    ],
    at: 100,
    expect: [item('a', { isArchived: false })],
  },
  {
    name: 'an unarchive after the moment is taken back',
    current: [item('a', { isArchived: false })],
    entries: [
      entry(
        'a',
        200,
        'UNARCHIVED',
        { isArchived: true },
        { isArchived: false },
      ),
    ],
    at: 100,
    expect: [item('a', { isArchived: true })],
  },
  {
    name: 'a delete after the moment brings the item back',
    current: [],
    entries: [
      entry('a', 200, 'DELETED', { title: 'Gone', startTime: '09:00' }, null),
    ],
    at: 100,
    expect: [item('a', { title: 'Gone', startTime: '09:00' })],
  },
  {
    name: 'several changes to one item are taken back newest first',
    current: [now('a', '12:00', 'C')],
    entries: [
      entry(
        'a',
        200,
        'CHANGED',
        { startTime: '10:00', title: 'A' },
        { startTime: '11:00', title: 'B' },
      ),
      entry(
        'a',
        300,
        'CHANGED',
        { startTime: '11:00', title: 'B' },
        { startTime: '12:00', title: 'C' },
      ),
    ],
    at: 100,
    expect: [now('a', '10:00', 'A')],
  },
  {
    name: 'only entries after the moment are taken back',
    current: [now('a', '12:00', 'C')],
    entries: [
      entry(
        'a',
        200,
        'CHANGED',
        { startTime: '10:00', title: 'A' },
        { startTime: '11:00', title: 'B' },
      ),
      entry(
        'a',
        300,
        'CHANGED',
        { startTime: '11:00', title: 'B' },
        { startTime: '12:00', title: 'C' },
      ),
    ],
    at: 250,
    expect: [now('a', '11:00', 'B')],
  },
  {
    name: 'an entry exactly at the moment is kept',
    current: [now('a', '11:00')],
    entries: [
      entry(
        'a',
        100,
        'CHANGED',
        { startTime: '10:00' },
        { startTime: '11:00' },
      ),
    ],
    at: 100,
    expect: [now('a', '11:00')],
  },
  {
    name: 'unsorted entries give the same answer',
    current: [now('a', '12:00', 'C')],
    entries: [
      entry(
        'a',
        300,
        'CHANGED',
        { startTime: '11:00', title: 'B' },
        { startTime: '12:00', title: 'C' },
      ),
      entry(
        'a',
        200,
        'CHANGED',
        { startTime: '10:00', title: 'A' },
        { startTime: '11:00', title: 'B' },
      ),
    ],
    at: 100,
    expect: [now('a', '10:00', 'A')],
  },
  ...[false, true].map((isReversed) => {
    const pair = [
      entry('a', 200, 'CHANGED', { startTime: '09:00' }, { startTime: '10:00' }, 'e1'),
      entry('a', 200, 'CHANGED', { startTime: '10:00' }, { startTime: '11:00' }, 'e2'),
    ];
    return {
      name: `two entries at the same moment give one answer (${isReversed ? 'reversed' : 'in order'})`,
      current: [now('a', '11:00')],
      entries: isReversed ? [...pair].reverse() : pair,
      at: 100,
      expect: [now('a', '09:00')],
    };
  }),
  {
    name: 'an item with no entries stays as it is',
    current: [now('a', '10:00'), now('b', '15:00')],
    entries: [
      entry(
        'a',
        200,
        'CHANGED',
        { startTime: '09:00' },
        { startTime: '10:00' },
      ),
    ],
    at: 100,
    expect: [now('a', '09:00'), now('b', '15:00')],
  },
  {
    name: 'a deleted then re-added item chain comes out right',
    current: [now('a', '10:00')],
    entries: [
      entry('a', 200, 'DELETED', { startTime: '08:00' }, null),
      entry('a', 300, 'ADDED', null, { startTime: '10:00' }),
    ],
    at: 100,
    expect: [item('a', { startTime: '08:00' })],
  },
  {
    name: 'a plan from before the dates moved keeps its calendar days',
    current: [item('a', { dayIndex: 1 }), item('b', { dayIndex: 3 })],
    entries: [
      entry('a', 200, 'CHANGED', { dayIndex: 4 }, { dayIndex: 2 }),
      entry('a', 300, 'CHANGED', { dayIndex: 2 }, { dayIndex: 1 }, 'a-shift', shift),
      entry('b', 300, 'CHANGED', { dayIndex: 4 }, { dayIndex: 3 }, 'b-shift', shift),
    ],
    at: 100,
    expect: [item('a', { dayIndex: 3 }), item('b', { dayIndex: 3 })],
  },
  {
    name: 'a plan from after the dates moved is read as it is',
    current: [item('a', { dayIndex: 1 })],
    entries: [
      entry('a', 300, 'CHANGED', { dayIndex: 2 }, { dayIndex: 1 }, 'a-shift', shift),
      entry('a', 400, 'CHANGED', { dayIndex: 5 }, { dayIndex: 1 }),
    ],
    at: 350,
    expect: [item('a', { dayIndex: 5 })],
  },
  {
    name: 'two date moves add up',
    current: [item('a', { dayIndex: 0 }), item('b', { dayIndex: 2 })],
    entries: [
      entry('a', 300, 'CHANGED', { dayIndex: 2 }, { dayIndex: 1 }, 'a-s1', shift),
      entry('a', 400, 'CHANGED', { dayIndex: 1 }, { dayIndex: 0 }, 'a-s2', shift2),
      entry('b', 300, 'CHANGED', { dayIndex: 4 }, { dayIndex: 3 }, 'b-s1', shift),
      entry('b', 350, 'CHANGED', { dayIndex: 1 }, { dayIndex: 3 }),
      entry('b', 400, 'CHANGED', { dayIndex: 3 }, { dayIndex: 2 }, 'b-s2', shift2),
    ],
    at: 100,
    expect: [item('a', { dayIndex: 0 }), item('b', { dayIndex: 2 })],
  },
  {
    name: 'a deleted item comes back in today’s numbering',
    current: [item('a', { dayIndex: 1 })],
    entries: [
      entry('b', 200, 'DELETED', { dayIndex: 5, endDayIndex: 6 }, null),
      entry('a', 300, 'CHANGED', { dayIndex: 2 }, { dayIndex: 1 }, 'a-shift', shift),
    ],
    at: 100,
    expect: [item('a', { dayIndex: 1 }), item('b', { dayIndex: 4, endDayIndex: 5 })],
  },
];

const failures = cases.flatMap(({ name, current, entries, at, expect }) => {
  try {
    assert.deepEqual(
      sorted(planAt(current, entries, at)),
      sorted(expect),
      name,
    );
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
});

const extra: (() => void)[] = [
  () =>
    assert.deepEqual(
      getChangedFields(
        'EVENT',
        event({}),
        event({ notes: 'x', seenBy: { a: 1 }, startTime: '20:00' }),
      ),
      ['startTime'],
    ),
  () =>
    assert.deepEqual(
      getChangedFields('EVENT', event({}), event({ notes: 'x' })),
      [],
    ),
  () =>
    assert.deepEqual(
      getChangedFields(
        'EVENT',
        event({}),
        event({ assignedMemberIds: ['a', 'b'] }),
      ),
      [],
    ),
  () =>
    assert.deepEqual(
      getChangedFields(
        'EVENT',
        event({}),
        event({ assignedMemberIds: ['b', 'a'] }),
      ),
      ['assignedMemberIds'],
    ),
  () =>
    assert.deepEqual(
      getChangedFields('EVENT', event({ links: undefined }), event({ links: [] })),
      [],
      'a missing list and an empty one are the same',
    ),
  () =>
    assert.deepEqual(
      getChangedFields(
        'EVENT',
        event({ links: undefined }),
        event({ links: [{ id: 'l1', url: 'https://a.test', label: 'Website', kind: 'WEBSITE' }] }),
      ),
      ['links'],
    ),
  () =>
    assert.deepEqual(
      getChangedFields(
        'EVENT',
        event({ linkUrl: 'https://a.test', links: undefined }),
        event({ linkUrl: null, links: [{ id: 'l1', url: 'https://a.test', label: 'Website', kind: 'WEBSITE' }] }),
      ),
      [],
      'the old single link moved into the list is no change',
    ),
  () =>
    assert.deepEqual(
      getChangedFields(
        'EVENT',
        event({ linkUrl: 'https://a.test', links: undefined }),
        event({ linkUrl: null, links: [{ id: 'l1', url: 'https://b.test', label: 'Website', kind: 'WEBSITE' }] }),
      ),
      ['linkUrl', 'links'],
    ),
  () => assert.equal(getChangeKind(null, event({})), 'ADDED'),
  () => assert.equal(getChangeKind(event({}), null), 'DELETED'),
  () =>
    assert.equal(
      getChangeKind(event({}), event({ isArchived: true })),
      'ARCHIVED',
    ),
  () =>
    assert.equal(
      getChangeKind(event({ isArchived: true }), event({})),
      'UNARCHIVED',
    ),
  () =>
    assert.equal(getChangeKind(event({}), event({ title: 'x' })), 'CHANGED'),
  () => {
    const stamp = { toMillis: () => 1234 };
    const picked = pickTracked(
      'EVENT',
      event({ startAt: stamp, endAt: { nested: 1 } }),
    );
    assert.equal(picked.startAt, 1234);
    assert.equal(picked.endAt, null);
    assert.equal(picked.latitude, null);
    assert.equal('notes' in picked, false);
  },
  () =>
    assert.deepEqual(
      toPlanItems({
        events: [event({})],
        stays: [{ id: 's1', name: 'Hotel', confirmationCode: 'X' }],
        rentals: [],
      }).map(({ itemKind, itemId }) => `${itemKind}:${itemId}`),
      ['EVENT:e1', 'STAY:s1'],
    ),
];

const extraFailures = extra.flatMap((run, index) => {
  try {
    run();
    return [];
  } catch (error) {
    return [
      `helper case ${index + 1}: ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
});

[...failures, ...extraFailures].forEach((message) =>
  console.error(`FAIL ${message}\n`),
);
const total = cases.length + extra.length;
console.log(
  `${total - failures.length - extraFailures.length}/${total} planAt cases passed`,
);
if (failures.length + extraFailures.length > 0) process.exit(1);
