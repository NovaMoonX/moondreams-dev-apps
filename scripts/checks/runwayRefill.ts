import assert from 'node:assert/strict';

import type { ComingDay } from '../../src/apps/runway/engine/comingDays.ts';
import { selectRefillWaitingIds } from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import { runwaySlice } from '../../src/apps/runway/store/runwaySlice.ts';
import type { RootState } from '../../src/store/index.ts';
import { todayAsUtcDate } from '../../src/apps/runway/engine/dates.ts';
import { buildDemands } from '../../src/apps/runway/engine/demands.ts';
import {
  getRefillBelowCents,
  getRefillWaitingIds,
  isRefillPercent,
  type RefillEnvelope,
} from '../../src/apps/runway/engine/refill.ts';
import type {
  FundingRule,
  OpenRecord,
  RecordLine,
} from '../../src/apps/runway/types.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);

const funding: FundingRule = {
  amount: { kind: 'exact', cents: 10_000 },
  cadence: { kind: 'everyIncomeDay' },
};

const day = (dayKey: string, on: number): ComingDay => ({
  dayKey,
  payLineId: 'pay',
  sourceId: null,
  on,
  sourceName: null,
  payLineName: 'Pay',
  amount: { minCents: 200_000, maxCents: 200_000 },
  stanceOverride: null,
});

const line = (itemId: string, demandCents: number, cents: number) =>
  ({
    lineId: `${itemId}-line`,
    itemId,
    name: itemId,
    emoji: null,
    tier: 'should',
    demandCents,
    cents,
    shortBy: demandCents - cents,
    paidBy: [],
    costId: null,
  }) as RecordLine;

const confirmed = (dayId: string, lines: RecordLine[]) =>
  ({
    id: `${dayId}-record`,
    dayId,
    kind: 'confirmed',
    payload: { lines },
  }) as unknown as OpenRecord;

const envelope = (overrides: Partial<RefillEnvelope> = {}): RefillEnvelope => ({
  itemId: 'gifts',
  maxCents: 50_000,
  refillBelow: { kind: 'cents', cents: 12_500 },
  funding,
  fundingFrom: utc(2026, 1, 1),
  heldCents: 30_000,
  ...overrides,
});

const days = [day('d1', utc(2026, 11, 15)), day('d2', utc(2026, 11, 30))];

// The level itself
assert.equal(
  getRefillBelowCents(50_000, { kind: 'cents', cents: 12_500 }),
  12_500,
);
assert.equal(
  getRefillBelowCents(50_000, { kind: 'percent', percent: 25 }),
  12_500,
  'a percent is a share of the limit',
);
assert.equal(
  getRefillBelowCents(50_000, { kind: 'cents', cents: 50_000 }),
  null,
  'a level at the limit is no level',
);
assert.equal(
  getRefillBelowCents(null, { kind: 'cents', cents: 12_500 }),
  null,
  'no limit, no level',
);
assert.equal(getRefillBelowCents(50_000, null), null);
assert.ok(isRefillPercent(25) && !isRefillPercent(0) && !isRefillPercent(12.5));
assert.ok(!isRefillPercent(100));

// Waiting or filling
const waitingOf = (
  envelopes: RefillEnvelope[],
  records: OpenRecord[],
  pastDays = days,
) => [...getRefillWaitingIds(envelopes, pastDays, records)];

assert.deepEqual(
  waitingOf([envelope()], [confirmed('d2', [])]),
  ['gifts'],
  'the latest pay asked nothing of it, so it was full and waits',
);
assert.deepEqual(
  waitingOf([envelope()], [confirmed('d2', [line('gifts', 10_000, 10_000)])]),
  [],
  'the latest pay asked for money, so it is still filling',
);
assert.deepEqual(
  waitingOf([envelope()], [confirmed('d2', [line('gifts', 10_000, 0)])]),
  [],
  'a pay cut to $0 still asked, so it never starts the wait',
);
assert.deepEqual(
  waitingOf(
    [envelope()],
    [confirmed('d1', []), confirmed('d2', [line('gifts', 5_000, 5_000)])],
  ),
  [],
  'the latest confirmed pay decides, not an earlier one',
);
assert.deepEqual(
  waitingOf(
    [envelope()],
    [confirmed('d1', [line('gifts', 10_000, 10_000)]), confirmed('d2', [])],
  ),
  ['gifts'],
);
assert.deepEqual(
  waitingOf([envelope({ heldCents: 12_000 })], [confirmed('d2', [])]),
  [],
  'below the level it fills again',
);
assert.deepEqual(
  waitingOf([envelope({ heldCents: 12_500 })], [confirmed('d2', [])]),
  ['gifts'],
  'at the level it still waits; it fills once below it',
);
assert.deepEqual(
  waitingOf([envelope({ heldCents: 50_000 })], [confirmed('d2', [])]),
  [],
  'at the limit it reads as full, not waiting',
);
assert.deepEqual(
  waitingOf([envelope({ refillBelow: null })], [confirmed('d2', [])]),
  [],
  'with no level it fills as soon as it holds less',
);
assert.deepEqual(
  waitingOf([envelope()], []),
  [],
  'with no confirmed pay it fills, as today',
);
assert.deepEqual(
  waitingOf(
    [envelope({ fundingFrom: utc(2026, 12, 1) })],
    [confirmed('d2', [])],
  ),
  [],
  'a pay before the funding changed says nothing about it',
);
assert.deepEqual(
  waitingOf(
    [envelope({ funding: { ...funding, amount: { kind: 'rest' } } })],
    [confirmed('d2', [])],
  ),
  [],
  'whatever is left never waits',
);
assert.deepEqual(
  waitingOf(
    [envelope({ refillBelow: { kind: 'percent', percent: 25 } })],
    [confirmed('d2', [])],
  ),
  ['gifts'],
);

// The draft asks nothing of a waiting envelope
const incomeDays = [
  { dayKey: 'd3', on: utc(2026, 12, 15), moneyCents: 200_000 },
];
const planned = [
  {
    dayKey: 'd3',
    sourceId: null,
    on: utc(2026, 12, 15),
    amount: { minCents: 200_000, maxCents: 200_000 },
  },
];
const askOf = (isWaiting: boolean) =>
  buildDemands(planned, incomeDays, [
    {
      itemId: 'gifts',
      createdAt: 0,
      priority: 'should',
      orderIndex: 0,
      funding,
      maxCents: 50_000,
      heldCents: 30_000,
      isWaiting,
    },
  ]).find((demand) => demand.itemId === 'gifts')?.cents ?? 0;

assert.equal(askOf(false), 10_000, 'filling, it asks its amount');
assert.equal(askOf(true), 0, 'waiting, it asks nothing');

// The selector reads confirmed pays the schedule no longer reaches (a pay line whose version starts later)
{
  const DAY = 86_400_000;
  const today = todayAsUtcDate();
  const paidOn = today - 11 * DAY;
  const envelopePayload = {
    name: 'Car repairs',
    emoji: null,
    priority: 'should',
    orderIndex: 0,
    groupId: null,
    maxCents: 50_000,
    refillBelow: { kind: 'percent', percent: 25 },
    spillTo: [],
    funding,
    extras: null,
  };
  const runway = {
    ...runwaySlice.getInitialState(),
    items: [
      {
        id: 'car',
        kind: 'envelope',
        parentId: null,
        createdAt: 0,
        endedAt: null,
        archivedAt: null,
        heldReleasedOn: null,
        becameItemId: null,
      },
    ],
    versions: [
      {
        id: 'car-v1',
        itemId: 'car',
        kind: 'envelope',
        payload: envelopePayload,
        effectiveFrom: today - 45 * DAY,
        effectiveUntil: null,
        createdAt: 0,
      },
    ],
    days: [
      {
        id: 'pay_1',
        payLineId: 'pay',
        sourceId: null,
        expectedOn: paidOn,
        arrivedOn: paidOn,
        confirmedAt: paidOn,
        status: 'confirmed',
        doneLineIds: [],
        moveNotes: {},
        override: {},
      },
    ],
    plan: {
      ...runwaySlice.getInitialState().plan,
      startDate: today - 45 * DAY,
    },
    records: [confirmed('pay_1', [])],
    moves: [
      {
        id: 'start',
        kind: 'start',
        date: today - 45 * DAY,
        refId: null,
        reversesMoveId: null,
        createdAt: 0,
        payload: { amountCents: 100_000, holding: 'money' },
      },
      {
        id: 'in',
        kind: 'transfer',
        date: today - 30 * DAY,
        refId: 'car',
        reversesMoveId: null,
        createdAt: 0,
        payload: {
          fromId: null,
          toId: 'car',
          cents: 30_000,
          note: null,
          isOutside: false,
          route: null,
        },
      },
    ],
  };
  const waiting = selectRefillWaitingIds({ runway } as unknown as RootState);
  assert.ok(
    waiting.has('car'),
    'a confirmed pay with no scheduled day still starts the wait',
  );
}

console.log('runwayRefill: all cases pass');
