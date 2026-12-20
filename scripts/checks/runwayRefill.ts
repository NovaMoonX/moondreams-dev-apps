import assert from 'node:assert/strict';

import { selectRefillWaitingIds } from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import { runwaySlice } from '../../src/apps/runway/store/runwaySlice.ts';
import type { RootState } from '../../src/store/index.ts';
import { todayAsUtcDate } from '../../src/apps/runway/engine/dates.ts';
import { buildDemands } from '../../src/apps/runway/engine/demands.ts';
import {
  getRefillBelowCents,
  getRefillWaitingIds,
  isRefillPercent,
  isStillWaiting,
  type RefillEnvelope,
} from '../../src/apps/runway/engine/refill.ts';
import type { FundingRule } from '../../src/apps/runway/types.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);

const funding: FundingRule = {
  amount: { kind: 'exact', cents: 10_000 },
  cadence: { kind: 'everyIncomeDay' },
};

const envelope = (overrides: Partial<RefillEnvelope> = {}): RefillEnvelope => ({
  itemId: 'gifts',
  maxCents: 50_000,
  refillBelow: { kind: 'cents', cents: 12_500 },
  heldCents: 30_000,
  movedCents: [],
  ...overrides,
});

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

// Waiting or filling, read from what moved its money, newest first
const waitingOf = (envelopes: RefillEnvelope[]) => [
  ...getRefillWaitingIds(envelopes),
];

assert.deepEqual(
  waitingOf([envelope({ movedCents: [-20_000, 10_000] })]),
  ['gifts'],
  'it reached its limit, then spending took it to $300: it waits',
);
assert.deepEqual(
  waitingOf([envelope({ movedCents: [10_000, 10_000, 10_000] })]),
  [],
  'it has been filling up from $0 and never reached its limit',
);
assert.deepEqual(
  waitingOf([envelope({ movedCents: [-20_000, 10_000, 30_000] })]),
  ['gifts'],
  'it went under the level before, then filled to its limit since',
);
assert.deepEqual(
  waitingOf([envelope({ movedCents: [20_000, -30_000, 10_000] })]),
  [],
  'it reached its limit, then fell under the level, and is filling again',
);
assert.deepEqual(
  waitingOf([envelope({ movedCents: [-5_000, -5_000] })]),
  [],
  'nothing loaded reaches the limit or the level, so it fills as before',
);
assert.deepEqual(
  waitingOf([envelope({ maxCents: 80_000, movedCents: [-20_000] })]),
  [],
  'a raised limit it never reached starts no wait',
);
assert.deepEqual(
  waitingOf([envelope({ heldCents: 12_000, movedCents: [-38_000] })]),
  [],
  'below the level it fills again',
);
assert.deepEqual(
  waitingOf([envelope({ heldCents: 12_500, movedCents: [-37_500] })]),
  ['gifts'],
  'at the level it still waits; it fills once below it',
);
assert.deepEqual(
  waitingOf([envelope({ heldCents: 50_000, movedCents: [10_000] })]),
  [],
  'at the limit it reads as full, not waiting',
);
assert.deepEqual(
  waitingOf([envelope({ refillBelow: null, movedCents: [-20_000] })]),
  [],
  'with no level it fills as soon as it holds less',
);
assert.deepEqual(
  waitingOf([envelope({ movedCents: [] })]),
  [],
  'with nothing loaded it fills, as today',
);
assert.deepEqual(
  waitingOf([
    envelope({
      refillBelow: { kind: 'percent', percent: 25 },
      movedCents: [-20_000],
    }),
  ]),
  ['gifts'],
);
assert.ok(
  isStillWaiting(true, 50_000, { kind: 'cents', cents: 12_500 }, 12_500) &&
    !isStillWaiting(true, 50_000, { kind: 'cents', cents: 12_500 }, 12_000) &&
    !isStillWaiting(false, 50_000, { kind: 'cents', cents: 12_500 }, 30_000),
  'a preview that takes it under its level ends the wait',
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

// The selector reads the envelope's own money: filled to its limit, then $200 moved back out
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
          cents: 50_000,
          note: null,
          isOutside: false,
          route: null,
        },
      },
      {
        id: 'out',
        kind: 'transfer',
        date: today - 20 * DAY,
        refId: 'car',
        reversesMoveId: null,
        createdAt: 0,
        payload: {
          fromId: 'car',
          toId: null,
          cents: 20_000,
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
    'filled to its limit, then spent to $300: it waits',
  );
}

console.log('runwayRefill: all cases pass');
