import assert from 'node:assert/strict';

import type { ListedDays } from '../../src/apps/runway/engine/depositDays.ts';
import type { BillPayment } from '../../src/apps/runway/engine/demands.ts';
import {
  getDayTransfers,
  getTransferTick,
  type DayMovesInput,
  type TransferPlan,
} from '../../src/apps/runway/engine/moveTick.ts';
import type { OpenAccount, OpenVersion } from '../../src/apps/runway/types.ts';

const DAY = 86_400_000;
const payOn = Date.UTC(2026, 10, 1);

const account = (id: string, isPullAccount: boolean): OpenAccount =>
  ({
    id,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
    name: id,
    institution: 'Capital One',
    kind: 'checking',
    countedTowardTotal: true,
    isPullAccount,
    lastFour: null,
    balanceCents: null,
    balanceOn: null,
    holds: [],
    apyBps: null,
    interestDay: null,
  }) as unknown as OpenAccount;

const version = (
  kind: 'payLine' | 'bill',
  itemId: string,
  payload: Record<string, unknown>,
) =>
  ({
    id: `v_${itemId}`,
    itemId,
    createdAt: 1,
    effectiveFrom: 0,
    effectiveUntil: null,
    changeId: `c_${itemId}`,
    kind,
    payload,
  }) as unknown as OpenVersion;

const confirmedDay = (dayKey: string, on: number) => ({
  dayKey,
  payLineId: 'pay',
  sourceId: null,
  on,
  sourceName: null,
  payLineName: 'Pay',
  amount: { minCents: 200_000, maxCents: 200_000 },
  stanceOverride: null,
  status: 'confirmed',
  isOverdue: false,
  arrivedOn: null,
});

const payment = (dueOn: number, totalCents: number) =>
  ({ dueOn, payOn: dueOn, totalCents, paid: null }) as unknown as BillPayment;

const input: DayMovesInput = {
  listed: {
    open: [],
    confirmed: [
      confirmedDay('d2', payOn + 14 * DAY),
      confirmedDay('d1', payOn),
    ],
  } as unknown as ListedDays,
  billPayments: {
    rent: [payment(payOn + 5 * DAY, 50_000)],
    phone: [payment(payOn + 20 * DAY, 6_000)],
  },
  accounts: [account('a', false), account('c', true), account('b', true)],
  allCards: [],
  reserveByCard: {},
  level: 'plan',
  versions: [
    version('payLine', 'pay', { name: 'Pay', accountId: 'a' }),
    version('bill', 'rent', {
      name: 'Rent',
      paidByCardId: null,
      accountId: 'b',
    }),
    version('bill', 'phone', {
      name: 'Phone',
      paidByCardId: null,
      accountId: 'c',
    }),
  ],
  moves: [],
  startDate: payOn - 30 * DAY,
  bankDue: { owed: {}, runway: [] as never, started: [] },
  today: payOn,
};
const plan: TransferPlan = {
  routes: [
    { fromAccountId: 'a', toAccountId: 'c' },
    { fromAccountId: 'c', toAccountId: 'b' },
  ],
  savedMainAccountId: null,
};
const openDays = [{ id: 'd1', doneLineIds: ['move:c'] }];

const firstHops = getDayTransfers(input, plan, 'd1');
assert.deepEqual(
  firstHops.map((hop) => [hop.lineId, hop.fromAccountId, hop.toAccountId]),
  [
    ['move:c', 'a', 'c'],
    ['move:c>b', 'c', 'b'],
  ],
  'a bill in B behind C chains A to C to B, from the plan the pay lands in',
);

const chained = getTransferTick(input, plan, openDays, {
  codes: [],
  toAccountId: 'b',
  fromAccountId: 'c',
  on: payOn + 1 * DAY,
});
assert.deepEqual(
  chained && [chained.dayKey, chained.lineId, chained.isDone],
  ['d1', 'move:c>b', false],
  'a move from C into B ticks the chained hop, not the first one into B',
);

const landing = getTransferTick(input, plan, openDays, {
  codes: [],
  toAccountId: 'c',
  fromAccountId: 'a',
  on: payOn + 1 * DAY,
});
assert.deepEqual(
  landing && [landing.lineId, landing.isDone, landing.doneIds],
  ['move:c', true, ['move:c']],
  "a hop already ticked says so, with the day's ticks",
);

assert.equal(
  getTransferTick(input, plan, openDays, {
    codes: [],
    toAccountId: 'b',
    fromAccountId: 'c',
    on: payOn + 30 * DAY,
  }),
  null,
  'a move outside every payday window ticks nothing',
);

const coded = firstHops[1].code;
const byCode = getTransferTick(input, plan, openDays, {
  codes: [coded],
  toAccountId: 'zzz',
  fromAccountId: null,
  on: payOn + 300 * DAY,
});
assert.deepEqual(
  byCode && [byCode.dayKey, byCode.lineId],
  ['d1', 'move:c>b'],
  'a code in the bank text wins over the date and the accounts',
);

console.log('runwayTransferTick: all checks passed');
