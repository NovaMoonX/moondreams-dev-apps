import assert from 'node:assert/strict';

import type { ListedDays } from '../../src/apps/runway/engine/depositDays.ts';
import type { BillPayment } from '../../src/apps/runway/engine/demands.ts';
import {
  getAccountShares,
  type AccountShares,
  type SharePurchase,
} from '../../src/apps/runway/engine/accountShares.ts';
import {
  getDoneLines,
  getMatchedLine,
  getMovedByLine,
  getPaydayTransfers,
  getRecordedTicks,
  type MatchedPair,
  type PaydayMoves,
} from '../../src/apps/runway/engine/moveDone.ts';
import type { DayMovesInput } from '../../src/apps/runway/engine/moveTick.ts';
import { getMoveWindow } from '../../src/apps/runway/engine/moves.ts';
import { toTickRef } from '../../src/apps/runway/engine/payTransfers.ts';
import type {
  OpenAccount,
  OpenCard,
  OpenPurchase,
  OpenVersion,
} from '../../src/apps/runway/types.ts';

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
  kind: 'source' | 'payLine' | 'bill',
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
  bankDue: { owed: {}, runway: [] as never, started: [], purchases: [] },
  today: payOn,
};
const routes = [
  { fromAccountId: 'a', toAccountId: 'c' },
  { fromAccountId: 'c', toAccountId: 'b' },
];
const names = { a: 'a', b: 'b', c: 'c', m: 'm', w: 'w' };
const planOf = (
  dayInput: DayMovesInput,
  extra: Partial<Parameters<typeof getPaydayTransfers>[1]> = {},
) =>
  getPaydayTransfers(dayInput, {
    dayKey: 'd1',
    window: getMoveWindow(payOn, payOn + 14 * DAY),
    routes,
    mainAccountId: 'a',
    split: null,
    accountNameById: names,
    pairs: [],
    claimedIds: new Set(),
    shares: [],
    ...extra,
  });

const chain = planOf(input).transfers;
assert.deepEqual(
  chain.map((hop) => [hop.lineId, hop.fromAccountId, hop.toAccountId]),
  [
    ['move:c', 'a', 'c'],
    ['move:c>b', 'c', 'b'],
  ],
  'a bill in B behind C chains A to C to B',
);

const pair = (
  id: string,
  from: string,
  to: string,
  cents: number,
  on: number,
  extra: Partial<OpenPurchase> = {},
): MatchedPair => {
  const side = (suffix: string, accountId: string, amountCents: number) =>
    ({
      id: `${id}-${suffix}`,
      date: on,
      accountId,
      amountCents,
      merchant: null,
      bankName: null,
      tickedDayKey: null,
      source: 'link',
      status: 'posted',
      lines: [],
      pairKind: 'transfer',
      pairedWithId: `${id}-${suffix === 'out' ? 'in' : 'out'}`,
      ...extra,
    }) as unknown as OpenPurchase;
  return {
    out: side('out', from, cents),
    into: side('in', to, -cents),
    kind: 'transfer',
  };
};

const payday: PaydayMoves = {
  dayKey: 'd1',
  ...getMoveWindow(payOn, payOn + 14 * DAY),
  hops: chain,
};
const match = (entry: MatchedPair, claimed: string[] = []) =>
  getMatchedLine(entry, [payday], new Set(claimed));
assert.equal(
  match(pair('p', 'c', 'b', 100, payOn + DAY)),
  toTickRef('d1', 'move:c>b'),
  'a move from C into B counts for the chained hop',
);
assert.equal(
  match(pair('p', 'a', 'c', 100, payOn + 30 * DAY)),
  null,
  'outside every payday window',
);
assert.equal(
  match(
    pair('p', 'x', 'y', 100, payOn + 300 * DAY, {
      bankName: `Transfer ${chain[1].code}`,
    }),
  ),
  null,
  'a code on another route counts for none',
);
assert.equal(
  match(
    pair('p', 'c', 'b', 100, payOn + 300 * DAY, {
      bankName: `Transfer ${chain[1].code}`,
    }),
  ),
  toTickRef('d1', 'move:c>b'),
  'a code in the bank text wins over the date',
);
assert.equal(
  match(
    pair('p', 'c', 'b', 100, payOn + DAY, { bankName: 'Transfer RW-ZZZZ' }),
  ),
  null,
  'a transfer coded for something else never counts by its route',
);
assert.equal(
  match(pair('p', 'c', 'b', 100, payOn + DAY), ['p-out']),
  null,
  'one a move between two accounts waits for is kept from the payday',
);

const lists = (
  doneLineIds: string[] = [],
  handDoneLineIds: string[] = [],
  handUndoneLineIds: string[] = [],
) => ({ doneLineIds, handDoneLineIds, handUndoneLineIds });
const key = toTickRef('d1', 'move:c');
const isDone = (
  stored: ReturnType<typeof lists>,
  moved: number,
  isRecorded = false,
) =>
  getDoneLines({
    dayKey: 'd1',
    lists: stored,
    hops: [{ lineId: 'move:c', cents: 500 }],
    moved: new Map([[key, moved]]),
    recorded: new Set(isRecorded ? [key] : []),
  }).has('move:c');
assert.equal(isDone(lists(), 499), false);
assert.equal(isDone(lists(), 500), true, 'done once covered, nothing stored');
assert.equal(isDone(lists(['move:c']), 0), true, 'an older tick by hand');
assert.equal(
  isDone(lists(['move:c']), 250, true),
  false,
  'an older match tick',
);
assert.equal(isDone(lists(['move:c']), 500, true), true);
assert.equal(
  isDone(lists(), 500, true),
  false,
  'an older match tick the person took off',
);
assert.equal(isDone(lists([], [], ['move:c']), 500), false, 'unticked by hand');
assert.equal(
  isDone(lists(['move:c'], ['move:c']), 250, true),
  true,
  'ticked by hand over an older match tick',
);
assert.equal(
  isDone(lists(['move:c'], [], ['move:c']), 0),
  true,
  'ticked again on an older version',
);
assert.equal(
  isDone(lists([], ['move:c']), 0),
  false,
  'unticked on an older version',
);
assert.deepEqual(
  [
    ...getRecordedTicks([
      pair('p', 'a', 'c', 1, payOn, {
        tickedDayKey: 'd1 move:c',
      }).into,
    ]),
  ].length <= 1,
  true,
);

const seeded = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
};
const without = <T>(list: readonly T[], value: T) =>
  list.filter((entry) => entry !== value);

/** Pairs, unpairs, reprices and hand ticks in any order, over one or several payday runs, against the plain rule. */
function checkTicks(seed: number) {
  const next = seeded(seed);
  const hopCents = 100 * (1 + next(8));
  const day: PaydayMoves = {
    ...payday,
    hops: [{ ...chain[0], cents: hopCents }],
  };
  let pairs: MatchedPair[] = [];
  let stored = lists();
  let hand: boolean | null = null;
  Array.from({ length: 3 + next(12) }).forEach((_, at) => {
    const step = next(6);
    if (step <= 1) {
      pairs = [
        ...pairs,
        pair(`p${at}`, 'a', 'c', 100 * (1 + next(6)), payOn + DAY * next(10)),
      ];
    } else if (step === 2 && pairs.length > 0) {
      pairs = without(pairs, pairs[next(pairs.length)]);
    } else if (step === 3 && pairs.length > 0) {
      const gone = pairs[next(pairs.length)];
      // A repriced side no longer cancels its partner, so the two stop being a pair.
      pairs = without(pairs, gone);
    } else {
      hand = step === 4;
      stored = hand
        ? lists(['move:c'], ['move:c'], [])
        : lists([], [], ['move:c']);
    }
    const moved = getMovedByLine(pairs, [day], new Set());
    const total = pairs.reduce((sum, entry) => sum + entry.out.amountCents, 0);
    assert.equal(moved.get(key) ?? 0, total, `seed ${seed}: moved`);
    assert.equal(
      getMovedByLine([...pairs].reverse(), [day], new Set()).get(key) ?? 0,
      total,
    );
    assert.equal(
      getDoneLines({
        dayKey: 'd1',
        lists: stored,
        hops: day.hops,
        moved,
        recorded: new Set(),
      }).has('move:c'),
      hand ?? total >= hopCents,
      `seed ${seed}: done`,
    );
  });
}
Array.from({ length: 3000 }, (_, at) => at + 1).forEach(checkTicks);

const card = {
  id: 'v',
  issuer: 'Bank',
  name: 'Card',
  dueDay: new Date(payOn + 6 * DAY).getUTCDate(),
  payFromAccountId: 'b',
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
  linkId: null,
} as OpenCard;

const linkAccount = (id: string, balanceCents: number, isPull: boolean) => ({
  ...account(id, isPull),
  linkId: 'l',
  balanceCents,
  balanceOn: payOn + 3 * DAY,
  holds: id === 'w' ? ['trip'] : [],
});

/**
 * Card money, a goal and a bill on the same routes, and a transfer dated inside or outside the window that the
 * receiving balance has or has not taken in: it counts once, on the move it was for.
 */
function checkOnce(seed: number) {
  const next = seeded(seed);
  const from = next(2) === 0 ? 'a' : 'w';
  const on = payOn + DAY * [1, 2, 5, 9, -5, 20][next(6)];
  const cents = 1_000 * (1 + next(60));
  const startB = 1_000 * next(30);
  const isTaken = payOn + 3 * DAY >= on;
  const goalCharge = 1_000 * next(30);
  const freeCharge = 1_000 * next(20);
  const bill = 1_000 * (1 + next(50));
  const charges: SharePurchase[] = [
    ['g', 'trip', goalCharge],
    ['f', null, freeCharge],
  ]
    .filter(([, , amount]) => (amount as number) > 0)
    .map(
      ([id, envelopeId, amount]) =>
        ({
          id,
          date: payOn - 10 * DAY,
          source: 'link',
          status: 'posted',
          amountCents: amount,
          accountId: null,
          paidByCardId: 'v',
          lines: [{ envelopeId, cents: amount, via: 'chosen' }],
          pairedWithId: null,
          pairKind: null,
          createdAt: 1,
        }) as unknown as SharePurchase,
    );
  const paired = pair('t', from, 'b', cents, on);

  const world = (hasArrived: boolean, isPaired: boolean) => {
    const balanceB = startB + (hasArrived && isTaken ? cents : 0);
    const accounts = [
      linkAccount('a', 1_000_000, false),
      linkAccount('b', balanceB, true),
      linkAccount('w', 1_000_000, false),
    ];
    const shares: AccountShares = getAccountShares({
      accounts,
      cashAccounts: accounts.map((entry) => ({
        ...entry,
        cents: entry.balanceCents,
      })) as never,
      mainAccountId: 'a',
      assignedByItem: {},
      reserveByCard: { v: goalCharge + freeCharge },
      items: [{ id: 'trip', kind: 'goal', isReleased: false }],
      horizonGoalIds: {},
      cards: [card],
      purchases: isPaired
        ? [
            ...charges,
            paired.out as unknown as SharePurchase,
            paired.into as unknown as SharePurchase,
          ]
        : charges,
      today: payOn + 3 * DAY,
    });
    const cardMoves = [
      ...shares.cardNeeds.flatMap((need) =>
        need.transfers.map((transfer) => ({
          cardId: need.cardId,
          label: 'Card',
          fromAccountId: transfer.fromAccountId,
          toAccountId: transfer.toAccountId,
          cents: transfer.cents,
        })),
      ),
      ...(shares.accounts
        .find((share) => share.accountId === 'b')
        ?.cardMoney.map((money) => ({
          cardId: money.cardId,
          label: '',
          fromAccountId: 'b',
          toAccountId: 'b',
          cents: money.cents,
        })) ?? []),
    ];
    const dayInput: DayMovesInput = {
      ...input,
      billPayments: { rent: [payment(payOn + 5 * DAY, bill)] },
      accounts,
      allCards: [card],
      reserveByCard: { v: goalCharge + freeCharge },
      level: 'link',
      startDate: payOn - 30 * DAY,
      today: payOn,
      cardMoves,
    };
    const hops = planOf(dayInput, {
      routes: [],
      pairs: isPaired ? [paired] : [],
      shares: shares.accounts,
    }).transfers;
    const moved = getMovedByLine(
      isPaired ? [paired] : [],
      [{ ...payday, hops }],
      new Set(),
    );
    return {
      hops,
      moved,
      free: shares.freeCents,
      asked: shares.cardNeeds
        .flatMap((need) => need.transfers)
        .reduce((sum, transfer) => sum + transfer.cents, 0),
      left: new Map(
        hops.map((hop) => [
          hop.fromAccountId ?? '',
          Math.max(
            0,
            hop.cents - (moved.get(toTickRef('d1', hop.lineId)) ?? 0),
          ),
        ]),
      ),
    };
  };

  const before = world(false, false);
  const after = world(true, true);
  const unpaired = world(true, false);
  const tag = `seed ${seed}: ${from} ${cents} on ${(on - payOn) / DAY}, B ${startB}, goal ${goalCharge}, free ${freeCharge}, bill ${bill}`;
  assert.equal(after.free, unpaired.free, `${tag}: Free to Spend`);
  assert.ok(after.asked <= unpaired.asked, `${tag}: card asks only drop`);
  assert.ok(unpaired.asked - after.asked <= cents, `${tag}: by at most it`);
  assert.deepEqual(world(true, false).left, unpaired.left, `${tag}: unpairing`);
  const isInside = on >= payOn && on < payOn + 14 * DAY;
  if (!isInside) return;
  const asked = before.left.get(from) ?? 0;
  const spare = Math.max(0, cents - asked);
  if (asked === 0) return;
  assert.equal(after.left.get(from) ?? 0, Math.max(0, asked - cents), tag);
  assert.ok(
    after.hops.some((hop) => hop.fromAccountId === from),
    `${tag}: a move made in full is still drawn`,
  );
  before.left.forEach((left, source) => {
    if (source === from) return;
    const now = after.left.get(source) ?? 0;
    assert.ok(now <= left && now >= left - spare, `${tag}: other moves`);
  });
}
Array.from({ length: 4000 }, (_, at) => at + 1).forEach(checkOnce);

console.log('runwayTransferTick: all checks passed');
