import assert from 'node:assert/strict';

import {
  getCalendarCents,
  scopeToSource,
} from '../../src/apps/runway/engine/calendar.ts';
import {
  planBillPayments,
  planCostShares,
  type DraftBillInput,
} from '../../src/apps/runway/engine/demands.ts';
import {
  isKeptFreePay,
  takesWholePay,
  withAllCarryGuard,
  withDayPairings,
  type ComingDay,
} from '../../src/apps/runway/engine/comingDays.ts';
import { getIncomeDaysPerMonth } from '../../src/apps/runway/engine/groups.ts';
import { getStanceCushion } from '../../src/apps/runway/engine/lookahead.ts';
import { getTimelinePace } from '../../src/apps/runway/engine/pace.ts';
import type {
  HorizonCost,
  Pairing,
  Schedule,
} from '../../src/apps/runway/types.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const stamp = (on: number) =>
  new Date(on).toISOString().slice(0, 10).replaceAll('-', '');
const day = (line: string, on: number, carriesNoShares = false) => ({
  dayKey: `${line}_${stamp(on)}`,
  on,
  sourceId: 'work',
  carriesNoShares,
});

const days = [
  day('pay', utc(2026, 12, 1)),
  day('espp', utc(2026, 12, 2), true),
  day('pay', utc(2026, 12, 15)),
  day('pay', utc(2027, 1, 1)),
];

assert.deepEqual(
  scopeToSource({ sourceId: null, pay: null }, days).map(
    (entry) => entry.dayKey,
  ),
  ['pay_20261201', 'pay_20261215', 'pay_20270101'],
  'a rule on every income day never counts a pay that carries no shares',
);
assert.equal(
  scopeToSource(
    { sourceId: null, pay: { payLineId: 'espp', monthDay: null } },
    days,
  ).length,
  1,
  'a rule that names the extra pay still takes from it',
);
assert.equal(
  scopeToSource(
    {
      sourceId: null,
      pay: null,
      cadence: { kind: 'chosen', dayKeys: ['espp_20261202'] },
    },
    days,
  ).length,
  4,
  'a rule that picks its days may pick the extra pay',
);

const spread = getCalendarCents(
  {
    amount: { kind: 'exact', cents: 30_000 },
    cadence: { kind: 'calendar', period: 'monthly', startsOn: null },
    sourceId: null,
    pay: null,
  },
  days,
);
assert.equal(
  spread?.get('espp_20261202') ?? 0,
  0,
  'a monthly envelope spread over pays asks nothing of the extra pay',
);

const lines = [
  {
    schedule: {
      kind: 'twiceMonthly',
      anchor: utc(2026, 1, 1),
      monthDays: [1, 15],
    } as Schedule,
    startsOn: utc(2026, 1, 1),
    ending: { onDate: null, afterCount: null },
    sourceId: 'work',
    payLineId: 'pay',
  },
  {
    schedule: {
      kind: 'monthly',
      anchor: utc(2026, 1, 2),
      monthDays: [2],
    } as Schedule,
    startsOn: utc(2026, 1, 1),
    ending: { onDate: null, afterCount: null },
    sourceId: 'work',
    payLineId: 'espp',
    carriesNoShares: true,
  },
];
assert.equal(
  getIncomeDaysPerMonth(lines, utc(2026, 12, 1)),
  2,
  'a usual month counts only the pays bills and envelopes lean on',
);
assert.equal(
  getIncomeDaysPerMonth(lines, utc(2026, 12, 1), null, {
    payLineId: 'espp',
    monthDay: null,
  }),
  1,
  'a rule naming the extra pay counts it',
);

const bill = (over: Partial<DraftBillInput> = {}): DraftBillInput => ({
  itemId: 'phone',
  createdAt: 1,
  priority: 'must',
  orderIndex: 1,
  amount: { lowCents: 9_000, highCents: 9_000 },
  ending: { onDate: null, afterCount: null },
  schedule: { kind: 'once', anchor: utc(2027, 1, 5), monthDays: [] },
  fundedBy: { kind: 'suggested' },
  ...over,
});
const horizon = utc(2027, 6, 1);
const partKeys = (input: DraftBillInput) =>
  planBillPayments(input, days, horizon)[0]?.parts.map(
    (part) => part.day.dayKey,
  );

assert.deepEqual(
  partKeys(bill()),
  ['pay_20261201', 'pay_20261215', 'pay_20270101'],
  'a bill spread over pays leaves the extra pay alone',
);
assert.deepEqual(
  partKeys(
    bill({ fundedBy: { kind: 'pay', payLineId: 'espp', monthDay: null } }),
  ),
  ['espp_20261202'],
  'a bill paid from the extra pay takes it from there',
);
assert.ok(
  partKeys(bill({ paired: { espp_20261202: 4_000 } }))?.includes(
    'espp_20261202',
  ),
  'a bill the extra pay pays first still counts that pay',
);
assert.ok(
  partKeys(bill({ fixed: { espp_20261202: 5_000 } }))?.includes(
    'espp_20261202',
  ),
  'a bill the person set a figure for on the extra pay still counts that pay',
);
assert.deepEqual(
  planBillPayments(
    bill(),
    days.map((entry) => ({ ...entry, carriesNoShares: false })),
    horizon,
  )[0]?.parts.length,
  4,
  'with no extra pay every pay shares the bill',
);

const visit: HorizonCost = {
  id: 'visit',
  name: 'Follow-up visit',
  amount: { lowCents: 9_000, highCents: 9_000 },
  schedule: { kind: 'once', anchor: utc(2027, 1, 5), monthDays: [] },
  ending: { onDate: null, afterCount: null },
  isOutside: false,
  pricedOn: null,
  endsAfter: null,
  becameBillId: null,
  becameBillOn: null,
  priority: null,
  note: null,
  hasNoDate: false,
};
const horizonItem = (fixed?: Record<string, Record<string, number>>) => ({
  itemId: 'surgery',
  createdAt: 1,
  priority: 'should' as const,
  orderIndex: 1,
  rest: { kind: 'pays' as const },
  costs: [visit],
  heldCents: 0,
  ...(fixed ? { fixed } : {}),
});
const costKeys = (input: ReturnType<typeof horizonItem>) =>
  planCostShares(input, days, horizon, 'conservative')[0]?.parts.map(
    (part) => part.day.dayKey,
  );
assert.deepEqual(
  costKeys(horizonItem()),
  ['pay_20261201', 'pay_20261215', 'pay_20270101'],
  'a Horizon cost saved up over pays leaves the extra pay alone',
);
assert.ok(
  costKeys(horizonItem({ visit: { espp_20261202: 2_000 } }))?.includes(
    'espp_20261202',
  ),
  'a cost the person set the extra pay to put toward still counts it',
);

const rangedDay = (payLineId: string, carriesNoShares: boolean) => ({
  on: utc(2026, 12, 2),
  sourceId: null,
  payLineId,
  amount: { lowCents: 50_000, highCents: 150_000 },
  stanceOverride: null,
  carriesNoShares,
});
assert.equal(
  getStanceCushion(
    'conservative',
    utc(2026, 12, 1),
    [rangedDay('espp', true)],
    {},
  ),
  null,
  'a ranged extra pay holds nothing back for the bills it never pays',
);
assert.notEqual(
  getStanceCushion(
    'conservative',
    utc(2026, 12, 1),
    [rangedDay('pay', false)],
    {},
  ),
  null,
  'a ranged regular pay still holds back its cushion',
);

const paceOf = (pay: { payLineId: string; monthDay: null } | null) =>
  getTimelinePace(
    [
      {
        from: utc(2026, 11, 1),
        until: null,
        isSaving: true,
        goal: {
          targetCents: 30_000,
          targetDate: utc(2027, 1, 1),
          funding: {
            amount: { kind: 'exact', cents: 10_000 },
            cadence: { kind: 'everyIncomeDay' },
            ...(pay ? { pay } : {}),
          },
        },
      },
    ],
    0,
    days,
  );
assert.equal(
  paceOf(null).dayCount,
  3,
  'a goal on every pay counts only the pays it can lean on',
);
assert.equal(
  paceOf({ payLineId: 'espp', monthDay: null }).dayCount,
  4,
  'a goal that names the extra pay counts it',
);

const pairing = (amount: Pairing['amount']): Pairing => ({
  targetItemId: 'emergency',
  amount,
  topUpFromAnySource: false,
});
const fixed = { lowCents: 90_000, highCents: 90_000 };
const ranged = { lowCents: 80_000, highCents: 100_000 };
assert.equal(
  takesWholePay([], fixed),
  false,
  'no rows leave the pay planned with',
);
assert.equal(
  takesWholePay(
    [pairing({ kind: 'percent', bps: 10_000, of: 'dayMoney' })],
    ranged,
  ),
  true,
  'All of it (100% of the pay) takes the whole pay at any amount',
);
assert.equal(
  takesWholePay([pairing({ kind: 'rest' })], fixed),
  false,
  'The rest only takes what other rows leave, so it never takes the pay out',
);
assert.equal(
  takesWholePay(
    [pairing({ kind: 'percent', bps: 5_000, of: 'dayMoney' })],
    fixed,
  ),
  false,
  'half of the pay leaves it planned with',
);
assert.equal(
  takesWholePay([pairing({ kind: 'exact', cents: 90_000 })], fixed),
  true,
  'an exact amount equal to a fixed pay takes all of it',
);
assert.equal(
  takesWholePay([pairing({ kind: 'exact', cents: 90_000 })], ranged),
  false,
  'an exact amount below the top of a range leaves the rest planned with',
);
assert.equal(
  takesWholePay(
    [
      pairing({ kind: 'exact', cents: 50_000 }),
      pairing({ kind: 'percent', bps: 5_000, of: 'dayMoney' }),
    ],
    ranged,
  ),
  true,
  'exact and percent rows that add to the top of the range take it all',
);

const coming = (
  dayKey: string,
  isKeptFree: boolean,
  carriesNoShares: boolean,
): ComingDay => ({
  dayKey,
  payLineId: 'espp',
  sourceId: 'work',
  on: utc(2026, 12, 2),
  sourceName: 'Work',
  payLineName: 'ESPP',
  amount: fixed,
  stanceOverride: null,
  isKeptFree,
  carriesNoShares,
});
const whole = [pairing({ kind: 'percent', bps: 10_000, of: 'dayMoney' })];
const half = [pairing({ kind: 'percent', bps: 5_000, of: 'dayMoney' })];
const regular = {
  ...coming('pay', false, false),
  payLineId: 'paycheck',
  on: utc(2026, 12, 9),
};
assert.equal(
  withDayPairings(
    [coming('a', false, false), regular],
    new Map([['a', whole]]),
  )[0].carriesNoShares,
  true,
  "a day's own All of it takes that day out of the shares",
);
assert.equal(
  withDayPairings(
    [coming('a', false, true), regular],
    new Map([['a', half]]),
  )[0].carriesNoShares,
  false,
  'changing that day to half gives the shares back',
);
assert.equal(
  withDayPairings([coming('a', true, true), regular], new Map([['a', half]]))[0]
    .carriesNoShares,
  true,
  'a pay kept free stays out of the shares whatever its rows take',
);
assert.deepEqual(
  withDayPairings(
    [
      coming('a', false, false),
      { ...coming('b', false, false), on: utc(2026, 12, 16) },
    ],
    new Map([
      ['a', whole],
      ['b', whole],
    ]),
  ).map((entry) => entry.carriesNoShares),
  [false, false],
  'when every pay is taken whole, they all carry shares again so bills show as short',
);
assert.equal(
  withDayPairings(
    [coming('a', false, true), regular],
    new Map([['a', null]]),
  )[0].carriesNoShares,
  true,
  "a day without its own set keeps its pay's answer",
);

const onceSchedule = { kind: 'once' };
const monthlySchedule = { kind: 'monthly' };
assert.equal(
  isKeptFreePay({ isKeptFree: true, schedule: onceSchedule }),
  true,
  'a one-time pay kept free carries no shares',
);
assert.equal(
  isKeptFreePay({ isKeptFree: true, schedule: monthlySchedule }),
  false,
  'a repeating pay with isKeptFree still carries shares',
);
assert.deepEqual(
  withAllCarryGuard([{ carriesNoShares: true }, { carriesNoShares: true }]).map(
    (entry) => entry.carriesNoShares,
  ),
  [false, false],
  'the usual month counts every pay when all of them would carry none',
);
assert.deepEqual(
  withAllCarryGuard([
    { carriesNoShares: true },
    { carriesNoShares: false },
  ]).map((entry) => entry.carriesNoShares),
  [true, false],
  'one pay left to carry shares keeps the others out',
);

console.log(
  'runway no-shares pays: pays taken whole or kept free are left to what names them',
);
