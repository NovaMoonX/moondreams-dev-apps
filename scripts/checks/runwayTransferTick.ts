import assert from 'node:assert/strict';

import type { ListedDays } from '../../src/apps/runway/engine/depositDays.ts';
import type { BillPayment } from '../../src/apps/runway/engine/demands.ts';
import {
  applyWaitingMoves,
  getAccountShares,
  type AccountShares,
  type SharePurchase,
} from '../../src/apps/runway/engine/accountShares.ts';
import { getHolderById } from '../../src/apps/runway/engine/accounts.ts';
import {
  applyMovedMoney,
  toRecordedMove,
} from '../../src/apps/runway/engine/movedMoney.ts';
import { getHolderClaimedIds } from '../../src/apps/runway/engine/holderMoves.ts';
import {
  getCardHops,
  getAskedArrivals,
  getOtherCardMoves,
  getSentOnCents,
  getIncomingPassingOn,
  getToMoveCents,
  isCardMoveAsked,
  splitPassing,
} from '../../src/apps/runway/utils/accountContents.ts';
import type { WaitingMove } from '../../src/apps/runway/engine/accountShares.ts';
import { getWaitingCardMoves } from '../../src/apps/runway/utils/cardMoveRecords.ts';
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
import {
  getOpenTransfer,
  toLeftTransfer,
  toTickRef,
  type PayTransfer,
} from '../../src/apps/runway/engine/payTransfers.ts';
import {
  getHandTicks,
  getRestoredTicks,
} from '../../src/apps/runway/utils/handTicks.ts';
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
const claimsOn = (today: number) =>
  getHolderClaimedIds({
    moves: [
      {
        id: 'mine',
        kind: 'transfer',
        date: payOn + DAY,
        refId: null,
        reversesMoveId: null,
        createdAt: payOn + DAY,
        payload: {
          cents: 20_000,
          route: { fromAccountId: 'a', toAccountId: 'c' },
        },
      } as never,
    ],
    level: 'link',
    today,
    bankMoves: [
      {
        id: 'x-out',
        purchaseIds: ['x-out', 'x-in'],
        fromAccountId: 'a',
        toAccountId: 'c',
        cents: 20_000,
        on: payOn + DAY,
        text: '',
      },
    ],
    usedBankMoveIds: new Set(),
    accounts: [
      { id: 'a', institution: 'Wealthfront', balanceOn: null },
      { id: 'c', institution: 'Capital One', balanceOn: null },
    ],
    zone: 'UTC',
  });
[8, 9, 400].forEach((later) =>
  assert.equal(
    getMatchedLine(
      pair('x', 'a', 'c', 20_000, payOn + DAY),
      [payday],
      claimsOn(payOn + later * DAY),
    ),
    null,
    `a transfer made for a move never counts for the payday, ${later} days on`,
  ),
);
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
const takeBack = (before: ReturnType<typeof lists>) =>
  getRestoredTicks(getHandTicks(before, ['move:c'], true), ['move:c'], before);
assert.equal(isDone(takeBack(lists()), 0), false, 'Done undone');
assert.equal(
  isDone(takeBack(lists()), 500),
  true,
  'after Done and Undo the transfer still ticks the line',
);
assert.equal(
  isDone(getHandTicks(lists(), ['move:c'], false), 500),
  false,
  'a hand untick would have kept it from ticking itself',
);
assert.equal(
  isDone(takeBack(lists([], [], ['move:c'])), 500),
  false,
  'a line unticked by hand before the tap stays so',
);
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

const sumParts = (hop: PayTransfer) =>
  hop.parts.reduce((sum, part) => sum + part.cents, 0);

/** A row's parts add up to its figure: the whole when done or untouched, what is left when moved in part. */
function checkParts(
  hops: readonly PayTransfer[],
  moved: ReadonlyMap<string, number>,
  tag: string,
) {
  hops
    .filter((hop) => hop.parts.length > 0)
    .forEach((hop) => {
      assert.equal(sumParts(hop), hop.cents, `parts of the whole: ${tag}`);
      const sent = moved.get(toTickRef('d1', hop.lineId)) ?? 0;
      if (sent === 0 || sent >= hop.cents) return;
      const { transfer } = toLeftTransfer(hop, sent);
      assert.equal(transfer.cents, hop.cents - sent);
      assert.equal(sumParts(transfer), transfer.cents, `parts left: ${tag}`);
    });
}

const seeded = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
};

Array.from({ length: 2000 }, (_, at) => at + 1).forEach((seed) => {
  const next = seeded(seed);
  const moves = Array.from({ length: 1 + next(3) }, (_, at) => ({
    at,
    madeOn: payOn + next(12) * DAY,
    cents: 5_000 * (1 + next(3)),
    bankOn: next(8) * DAY,
  }));
  const claimsAt = (today: number) =>
    getHolderClaimedIds({
      moves: moves.map(
        (entry) =>
          ({
            id: `m${entry.at}`,
            kind: 'transfer',
            date: entry.madeOn,
            refId: null,
            reversesMoveId: null,
            createdAt: entry.madeOn,
            payload: {
              cents: entry.cents,
              route: { fromAccountId: 'a', toAccountId: 'c' },
            },
          }) as never,
      ),
      level: 'link',
      today,
      bankMoves: moves.map((entry) => ({
        id: `p${entry.at}-out`,
        purchaseIds: [`p${entry.at}-out`, `p${entry.at}-in`],
        fromAccountId: 'a',
        toAccountId: 'c',
        cents: entry.cents,
        on: entry.madeOn + entry.bankOn,
        text: '',
      })),
      usedBankMoveIds: new Set(),
      accounts: [
        { id: 'a', institution: 'Wealthfront', balanceOn: null },
        { id: 'c', institution: 'Capital One', balanceOn: null },
      ],
      zone: 'UTC',
    });
  const seenOn = payOn + 20 * DAY;
  const claimed = claimsAt(seenOn);
  const later = claimsAt(seenOn + next(500) * DAY);
  assert.ok(claimed.size > 0, `a transfer is claimed: seed ${seed}`);
  assert.deepEqual([...later], [...claimed], `claims stay: seed ${seed}`);
  moves
    .filter((entry) => later.has(`p${entry.at}-in`))
    .forEach((entry) =>
      assert.equal(
        getMatchedLine(
          pair(
            `p${entry.at}`,
            'a',
            'c',
            entry.cents,
            entry.madeOn + entry.bankOn,
          ),
          [payday],
          later,
        ),
        null,
        `a claimed transfer counts for no payday: seed ${seed}`,
      ),
    );
});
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
    checkParts(hops, moved, `seed ${seed}: once`);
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

/** One payday walked through time (moves, bills paid or passing, balances typed, unmatching) against what B truly lacks. */
function checkTimeline(seed: number, isChain: boolean) {
  const next = seeded(seed);
  const ids = isChain ? ['b', 'b', 'c'] : ['b', 'b', 'b'];
  const bills = ids.slice(0, 1 + next(2) + (isChain ? 1 : 0)).map((to, at) => ({
    id: `bill${at}`,
    to: isChain && at === 0 ? 'c' : to,
    dueOn: payOn + next(14) * DAY,
    cents: (1 + next(12)) * 5_000,
    paidOn: null as number | null,
  }));
  const startB = next(3) === 0 ? (1 + next(8)) * 5_000 : 0;
  const world = {
    day: 0,
    phase: startB > 0 ? 1 : 0,
    typed: {
      b: startB > 0 ? { cents: startB, on: payOn } : null,
      c: null as { cents: number; on: number } | null,
    } as Record<string, { cents: number; on: number } | null>,
    truth: { a: 0, b: startB, c: 0 } as Record<string, number>,
    moves: [] as { entry: MatchedPair; from: string; to: string }[],
    canUnmatch: false,
    log: [] as string[],
  };
  const today = () => payOn + world.day * DAY;
  const pull = (bill: (typeof bills)[number]) => {
    world.truth[bill.to] = Math.max(0, world.truth[bill.to] - bill.cents);
  };
  const passDay = () => {
    bills
      .filter((bill) => bill.paidOn === null && bill.dueOn === today())
      .forEach(pull);
    world.day += 1;
    world.phase = 0;
    world.canUnmatch = false;
  };
  const enter = (phase: number) => {
    if (world.phase > phase) passDay();
    world.phase = phase;
    world.canUnmatch = false;
  };
  const read = () => {
    const dayInput: DayMovesInput = {
      ...input,
      today: today(),
      versions: [
        version('payLine', 'pay', { name: 'Pay', accountId: 'a' }),
        ...bills.map((bill) =>
          version('bill', bill.id, {
            name: bill.id,
            paidByCardId: null,
            accountId: bill.to,
          }),
        ),
      ],
      billPayments: Object.fromEntries(
        bills.map((bill) => [
          bill.id,
          [
            {
              ...payment(bill.dueOn, bill.cents),
              paid:
                bill.paidOn === null
                  ? null
                  : {
                      paidOn: bill.paidOn,
                      amountCents: bill.cents,
                      cardId: null,
                    },
            } as unknown as BillPayment,
          ],
        ]),
      ),
      accounts: input.accounts.map((entry) => ({
        ...entry,
        balanceCents: world.typed[entry.id]?.cents ?? null,
        balanceOn: world.typed[entry.id]?.on ?? null,
      })),
    };
    const pairs = world.moves.map((move) => move.entry);
    const plan = planOf(dayInput, {
      pairs,
      routes: isChain ? routes : [{ fromAccountId: 'a', toAccountId: 'b' }],
    });
    const moved = getMovedByLine(
      pairs,
      [{ ...payday, hops: plan.transfers }],
      new Set(),
    );
    checkParts(
      plan.transfers,
      moved,
      `seed ${seed} chain ${isChain}\n${world.log.join('\n')}`,
    );
    const done = getDoneLines({
      dayKey: 'd1',
      lists: { doneLineIds: [], handDoneLineIds: [], handUndoneLineIds: [] },
      hops: plan.transfers,
      moved,
      recorded: new Set(),
    });
    return (to: string) => {
      const hop = plan.transfers.find((entry) => entry.toAccountId === to);
      const sent = hop ? (moved.get(toTickRef('d1', hop.lineId)) ?? 0) : 0;
      return {
        isDrawn: hop !== undefined,
        isDone: hop !== undefined && done.has(hop.lineId),
        left: hop ? Math.max(0, hop.cents - sent) : 0,
        sent,
      };
    };
  };
  const owed = (to: string) =>
    bills
      .filter(
        (bill) =>
          bill.to === to && bill.paidOn === null && bill.dueOn >= today(),
      )
      .reduce((sum, bill) => sum + bill.cents, 0);
  const check = () => {
    const tag = `seed ${seed} chain ${isChain}\n${world.log.join('\n')}`;
    const lineOf = read();
    const needB = Math.max(0, owed('b') - world.truth.b);
    const lineB = lineOf('b');
    assert.equal(lineB.left, needB, `B asks what it lacks: ${tag}`);
    assert.equal(lineB.isDone, needB === 0 && lineB.sent > 0, `B done: ${tag}`);
    const isMovedInWindow = world.moves.some(
      (move) => move.to === 'b' && move.entry.into.date < payOn + 14 * DAY,
    );
    assert.ok(!isMovedInWindow || lineB.isDrawn, `a move stays drawn: ${tag}`);
    if (!isChain) {
      return;
    }
    const needC = Math.max(0, owed('c') - world.truth.c);
    const spareC = Math.max(0, world.truth.c - owed('c'));
    const lineC = lineOf('c');
    assert.ok(
      lineC.left >= needC + Math.max(0, needB - spareC),
      `C asks at least what is lacked: ${tag}`,
    );
    assert.ok(lineC.left <= needC + needB, `C asks no more: ${tag}`);
    assert.ok(
      !lineC.isDone || (needC === 0 && needB <= spareC),
      `C not done while short: ${tag}`,
    );
  };
  const steps = [
    () => {
      enter(0);
      const lineOf = read();
      const to = isChain && next(2) === 0 ? 'c' : 'b';
      const from = isChain && to === 'b' ? 'c' : 'a';
      const asked = lineOf(to).left;
      const wanted =
        next(2) === 0 && asked > 0 ? asked : (1 + next(12)) * 5_000;
      const cents = from === 'c' ? Math.min(wanted, world.truth.c) : wanted;
      if (cents === 0) return;
      world.moves.push({
        entry: pair(`m${world.log.length}`, from, to, cents, today()),
        from,
        to,
      });
      if (from !== 'a') world.truth[from] -= cents;
      world.truth[to] += cents;
      world.canUnmatch = true;
      world.log.push(`day ${world.day} move ${from}>${to} ${cents}`);
    },
    () => {
      enter(1);
      const id = isChain && next(2) === 0 ? 'c' : 'b';
      world.typed[id] = { cents: world.truth[id], on: today() };
      world.log.push(`day ${world.day} typed ${id} ${world.truth[id]}`);
    },
    () => {
      const open = bills.filter(
        (bill) => bill.paidOn === null && bill.dueOn >= today(),
      );
      if (open.length === 0) return;
      enter(2);
      const still = bills.filter(
        (bill) => bill.paidOn === null && bill.dueOn >= today(),
      );
      if (still.length === 0) return;
      const bill = still[next(still.length)];
      bill.paidOn = today();
      pull(bill);
      world.log.push(`day ${world.day} paid ${bill.id}`);
    },
    () => {
      passDay();
      world.log.push('next day');
    },
    () => {
      if (!world.canUnmatch) return;
      const move = world.moves.pop();
      if (!move) return;
      if (move.from !== 'a')
        world.truth[move.from] -= move.entry.into.amountCents;
      world.truth[move.to] += move.entry.into.amountCents;
      world.canUnmatch = false;
      world.log.push('unmatched');
    },
  ];
  world.log.push(
    bills
      .map((b) => `${b.id} ${b.to} ${(b.dueOn - payOn) / DAY} ${b.cents}`)
      .join(', ') + ` start ${startB}`,
  );
  Array.from({ length: 14 }).forEach(() => {
    steps[next(steps.length)]();
    check();
  });
}
/**
 * A to C to B with a bill of C's own after B's, the balances read after money is moved along one hop: the move never
 * raises what another hop asks.
 */
function checkNoRaise(seed: number) {
  const next = seeded(seed);
  const rent = 5_000 * (1 + next(12));
  const phone = 5_000 * (1 + next(14));
  const rentOn = payOn + (1 + next(8)) * DAY;
  const phoneOn = rentOn + (1 + next(4)) * DAY;
  const heldC = 5_000 * next(20);
  const heldB = next(3) === 0 ? null : 5_000 * next(6);
  const isFromA = heldC === 0 || next(3) === 0;
  const cents = isFromA
    ? 5_000 * (1 + next(14))
    : 5_000 * (1 + next(heldC / 5_000));
  const [from, to] = isFromA ? ['a', 'c'] : ['c', 'b'];
  const asks = (isMoved: boolean) => {
    const held: Record<string, number | null> = {
      a: null,
      b: isMoved && to === 'b' ? (heldB ?? 0) + cents : heldB,
      c: isMoved ? heldC + (to === 'c' ? cents : -cents) : heldC,
    };
    const pairs = isMoved ? [pair('m', from, to, cents, payOn)] : [];
    const hops = planOf(
      {
        ...input,
        billPayments: {
          rent: [payment(rentOn, rent)],
          phone: [payment(phoneOn, phone)],
        },
        accounts: input.accounts.map((entry) => ({
          ...entry,
          balanceCents: held[entry.id],
          balanceOn: held[entry.id] === null ? null : payOn,
        })),
      },
      { pairs },
    ).transfers;
    const moved = getMovedByLine(pairs, [{ ...payday, hops }], new Set());
    checkParts(hops, moved, `seed ${seed}: no raise`);
    return new Map(
      hops.map((hop) => [
        hop.toAccountId,
        Math.max(0, hop.cents - (moved.get(toTickRef('d1', hop.lineId)) ?? 0)),
      ]),
    );
  };
  const before = asks(false);
  // Only money moved out of C past its spare can raise A to C, less what the move spares C passing on to B.
  const spare = Math.max(0, heldC - phone);
  const beyond =
    from === 'c'
      ? Math.max(
          0,
          Math.max(0, cents - spare) - Math.min(cents, before.get(to) ?? 0),
        )
      : 0;
  asks(true).forEach((left, account) => {
    if (account === to) return;
    assert.ok(
      left <= (before.get(account) ?? 0) + beyond,
      `seed ${seed}: ${cents} ${from}>${to} raised ${account} from ${before.get(account) ?? 0} to ${left}; rent ${rent}, phone ${phone}, C ${heldC}, B ${heldB}`,
    );
  });
}
Array.from({ length: 4000 }, (_, at) => at + 1).forEach(checkNoRaise);

/**
 * Goals kept in B and C, funded by a pay that lands in A: the account sheets call waiting exactly what the checklist and
 * Home say is left, and each account's Free to Spend still adds up to Home's.
 */
const sumCents = (list: readonly { cents: number }[]) =>
  list.reduce((total, entry) => total + entry.cents, 0);

function checkWaiting(
  goals: readonly { id: string; keptIn: string; cents: number }[],
  balances: Readonly<Record<string, number>>,
  getMoved: (cents: number, toAccountId: string) => number,
  tag: string,
  card?: { toId: string; cents: number },
) {
  const accounts = ['a', 'c', 'b'].map((id) => ({
    ...account(id, id !== 'a'),
    balanceCents: balances[id],
    balanceOn: id === card?.toId ? payOn - DAY : payOn,
    holds: goals.filter((goal) => goal.keptIn === id).map((goal) => goal.id),
  }));
  const planned = planOf(
    { ...input, billPayments: {}, accounts },
    {
      split: {
        lines: goals.map((goal) => ({
          itemId: goal.id,
          name: goal.id,
          cents: goal.cents,
        })),
        freeToSpendCents: 0,
      } as unknown as Parameters<typeof getPaydayTransfers>[1]['split'],
    },
  ).transfers;
  // A card payment the hop into its account also asks for, which no item's money on the source covers.
  const hops = planned.map((hop) =>
    hop.toAccountId !== card?.toId
      ? hop
      : {
          ...hop,
          cents: hop.cents + card.cents,
          parts: [
            ...hop.parts,
            {
              itemId: 'card',
              name: 'card',
              cents: card.cents,
              dueOn: payOn + 5 * DAY,
              finalAccountId: hop.toAccountId,
            },
          ],
        },
  );
  const shares = getAccountShares({
    accounts,
    cashAccounts: accounts.map((entry) => ({
      ...entry,
      cents: entry.balanceCents,
    })) as never,
    mainAccountId: 'a',
    assignedByItem: Object.fromEntries(
      goals.map((goal) => [goal.id, goal.cents]),
    ),
    reserveByCard: {},
    items: goals.map((goal) => ({
      id: goal.id,
      kind: 'goal' as const,
      isReleased: false,
    })),
    horizonGoalIds: {},
    cards: [],
    purchases: [],
    today: payOn,
  });
  const rows = hops.map((hop) => {
    const moved = getMoved(hop.cents, hop.toAccountId);
    const left = Math.max(0, hop.cents - moved);
    const listed =
      moved > 0 && left > 0 ? toLeftTransfer(hop, moved).transfer : hop;
    return {
      hop,
      left,
      checklist: left === 0 ? 0 : listed.cents,
      open: getOpenTransfer(hop, moved),
    };
  });
  const waiting = applyWaitingMoves(
    shares,
    rows.flatMap(({ open }) =>
      open === null || open.fromAccountId === null
        ? []
        : [
            {
              door: { kind: 'payday' as const, dayKey: 'd1' },
              fromAccountId: open.fromAccountId,
              toAccountId: open.toAccountId,
              code: open.code,
              parts: open.parts,
            },
          ],
    ),
  );
  const cardLeftOf = (list: typeof rows) =>
    sumCents(
      list.flatMap(({ open }) =>
        (open?.parts ?? []).filter((part) => part.itemId === 'card'),
      ),
    );
  const homeLeftOf = (list: typeof rows) =>
    sumCents(list.map(({ open }) => ({ cents: open?.cents ?? 0 })));
  rows.forEach(({ hop, left, checklist, open }) => {
    assert.equal(checklist, left, `checklist: ${tag}`);
    assert.equal(open?.cents ?? 0, left, `Home: ${tag}`);
    if (hop.toAccountId !== card?.toId) return;
    assert.equal(
      sumCents(open?.parts.filter((part) => part.itemId === 'card') ?? []),
      Math.max(0, card.cents - (hop.cents - left)),
      `dated stays are covered before onward parts: ${tag}`,
    );
  });
  waiting.accounts.forEach((share) => {
    const x = share.accountId;
    const isKeptHere = (id: string) =>
      goals.some((goal) => goal.id === id && goal.keptIn === x);
    const split = splitPassing(share.waitingIn, share.waitingOut, x);
    const passing = split.passing.flatMap((entry) => entry.items);
    const into = rows.filter((row) => row.hop.toAccountId === x);
    const outOf = rows.filter((row) => row.hop.fromAccountId === x);
    const outHops = outOf.flatMap(({ open }) => (open === null ? [] : [open]));
    const toMove = getToMoveCents(outHops, share.waitingOut, [
      ...split.leaving,
      ...passing,
    ]);
    assert.equal(toMove, homeLeftOf(outOf), `to move, ${x}: ${tag}`);
    assert.equal(
      sumCents(share.waitingOut) + cardLeftOf(outOf),
      homeLeftOf(outOf),
      `the rows add to it, ${x}: ${tag}`,
    );
    assert.equal(
      sumCents(share.waitingIn),
      homeLeftOf(into) - cardLeftOf(into),
      `account sheet, coming into ${x}: ${tag}`,
    );
    const onwardAsk = sumCents(
      into.flatMap(({ hop }) =>
        hop.parts.filter((part) => part.finalAccountId !== x),
      ),
    );
    const onwardLeft = sumCents(
      into.flatMap(({ open }) =>
        (open?.parts ?? []).filter((part) => part.finalAccountId !== x),
      ),
    );
    assert.equal(
      onwardLeft,
      into.reduce((total, { hop, left }) => {
        const own = hop.parts.filter((part) => part.finalAccountId !== x);
        const dated = x === card?.toId ? card.cents : 0;
        return (
          total +
          Math.max(0, sumCents(own) - Math.max(0, hop.cents - left - dated))
        );
      }, 0),
      `what was moved goes to dated stays, then on, ${x}: ${tag}`,
    );
    assert.ok(onwardLeft <= onwardAsk, `never more goes on than asked: ${tag}`);
    assert.ok(
      passing.every((item) => !isKeptHere(item.id)),
      `only money kept elsewhere passes, ${x}: ${tag}`,
    );
    assert.equal(
      sumCents(split.arriving) + sumCents(passing),
      sumCents(share.waitingIn),
      `coming and passing are what is left to arrive, ${x}: ${tag}`,
    );
    assert.equal(
      sumCents(split.leaving) + sumCents(passing),
      sumCents(share.waitingOut),
      `waiting and passing are what is left to send on, ${x}: ${tag}`,
    );
    assert.ok(
      sumCents(passing) <= onwardLeft,
      `no more passes than arrives to go on, ${x}: ${tag}`,
    );
    if (into.length === 0 || outOf.length === 0) {
      assert.equal(passing.length, 0, `an end stop passes nothing: ${tag}`);
    }
  });
  const total = waiting.accounts.reduce(
    (sum, share) => sum + (share.freeCents ?? 0),
    -waiting.unplaced.cents,
  );
  assert.equal(total, waiting.freeCents, `Free to Spend adds up: ${tag}`);
  assert.equal(waiting.freeCents, shares.freeCents, `and stays: ${tag}`);
  return { ...waiting, rows };
}

const example = checkWaiting(
  [{ id: 'rent', keptIn: 'b', cents: 50_000 }],
  { a: 170_000, b: 30_000, c: 0 },
  () => 30_000,
  '$300 of a $500 rent hop',
);
assert.deepEqual(
  example.accounts.map((share) => [share.accountId, share.freeCents]),
  [
    ['a', 150_000],
    ['c', 0],
    ['b', 0],
  ],
);
const cardAndOnward = getOpenTransfer(
  {
    lineId: 'move:b',
    code: null,
    fromAccountId: 'a',
    toAccountId: 'b',
    cents: 87_299,
    byOn: null,
    isUnrouted: false,
    parts: [
      ['savings', 'b', 10_000],
      ['groceries', 'w', 15_000],
      ['cushion', 'w', 15_000],
      ['vacation', 'w', 30_000],
      ['card', 'b', 17_299],
    ].map(([itemId, finalAccountId, cents]) => ({
      itemId,
      name: itemId,
      cents,
      dueOn: itemId === 'card' ? payOn + 5 * DAY : null,
      finalAccountId,
    })) as PayTransfer['parts'],
  },
  25_000,
);
assert.deepEqual(
  cardAndOnward?.parts.map((part) => [part.itemId, part.cents]),
  [
    ['savings', 10_000],
    ['groceries', 7_299],
    ['cushion', 15_000],
    ['vacation', 30_000],
  ],
  'dated stays are covered before onward parts, and other stays after them',
);
const byDueDate = getOpenTransfer(
  {
    lineId: 'move:b',
    code: null,
    fromAccountId: 'a',
    toAccountId: 'b',
    cents: 46_299,
    byOn: null,
    isUnrouted: false,
    parts: (
      [
        ['card', 'b', 17_299, 9],
        ['phone', 'b', 5_000, 7],
        ['water', 'b', 1_000, 5],
        ['rent', 'w', 8_000, 5],
        ['groceries', 'w', 15_000, null],
      ] as const
    ).map(([itemId, finalAccountId, cents, days]) => ({
      itemId,
      name: itemId,
      cents,
      dueOn: days === null ? null : payOn + days * DAY,
      finalAccountId,
    })),
  },
  10_000,
);
assert.deepEqual(
  byDueDate?.parts.map((part) => [part.itemId, part.cents]),
  [
    ['card', 17_299],
    ['phone', 4_000],
    ['groceries', 15_000],
  ],
  'the earliest due is covered first wherever it ends up, onward before a stay on the same day',
);
const carded = checkWaiting(
  [
    { id: 'groceries', keptIn: 'b', cents: 15_000 },
    { id: 'cushion', keptIn: 'b', cents: 15_000 },
    { id: 'vacation', keptIn: 'b', cents: 30_000 },
  ],
  { a: 500_000, c: 65_000, b: 0 },
  (_cents, toAccountId) => (toAccountId === 'c' ? 25_000 : 0),
  'a card part in the hop, the stop balance dated before the pay',
  { toId: 'c', cents: 17_299 },
);
assert.deepEqual(
  carded.rows.map(({ hop, left }) => [
    hop.fromAccountId,
    hop.toAccountId,
    left,
  ]),
  [
    ['a', 'c', 52_299],
    ['c', 'b', 60_000],
  ],
);
['b', 'c'].forEach((keptIn) =>
  checkWaiting(
    [{ id: 'trip', keptIn, cents: 50_000 }],
    { a: 500_000, b: 0, c: 0 },
    (cents) => cents,
    `a whole hop moved, kept in ${keptIn}`,
  ),
);

Array.from({ length: 3000 }, (_, at) => at + 1).forEach((seed) => {
  const next = seeded(seed);
  const goals = Array.from({ length: 1 + next(4) }, (_, at) => ({
    id: `goal${at}`,
    keptIn: next(3) === 0 ? 'c' : 'b',
    cents: 5_000 * (1 + next(12)),
  }));
  const kind = next(3);
  const share = 1 + next(9);
  checkWaiting(
    goals,
    { a: 5_000 * next(80), b: 5_000 * next(30), c: 5_000 * next(30) },
    (cents) =>
      kind === 0
        ? 0
        : kind === 1
          ? Math.round((cents * share) / 10)
          : cents + 5_000 * next(2),
    `seed ${seed} kind ${kind}`,
    next(2) === 0
      ? undefined
      : { toId: next(2) === 0 ? 'b' : 'c', cents: 100 * (1 + next(300)) },
  );
});

/** Rent pulls after half the ask was moved: the move covers none of the phone bill that is left. */
function checkRentThenPhone(phoneCents: number) {
  const bills = [
    { id: 'rent', dueOn: payOn + 4 * DAY, cents: 50_000 },
    { id: 'phone', dueOn: payOn + 11 * DAY, cents: phoneCents },
  ];
  const plan = planOf(
    {
      ...input,
      today: payOn + 6 * DAY,
      versions: [
        input.versions[0],
        ...bills.map((bill) =>
          version('bill', bill.id, {
            name: bill.id,
            paidByCardId: null,
            accountId: 'b',
          }),
        ),
      ],
      billPayments: Object.fromEntries(
        bills.map((bill) => [bill.id, [payment(bill.dueOn, bill.cents)]]),
      ),
    },
    {
      routes: [{ fromAccountId: 'a', toAccountId: 'b' }],
      pairs: [pair('half', 'a', 'b', 50_000, payOn + DAY)],
    },
  );
  assert.deepEqual(
    plan.transfers.map((hop) => hop.cents),
    [50_000 + phoneCents],
    `rent then a ${phoneCents} phone bill`,
  );
  assert.deepEqual(
    plan.transfers[0].parts.map((part) => part.cents),
    [phoneCents, 50_000],
    'what it is for adds up to the row',
  );
}
[60_000, 6_000].forEach(checkRentThenPhone);

const overMoved = planOf(input, {
  routes: [{ fromAccountId: 'a', toAccountId: 'b' }],
  pairs: [pair('over', 'a', 'b', 100_000, payOn + DAY)],
}).transfers.find((hop) => hop.toAccountId === 'b');
assert.ok(overMoved);
assert.equal(overMoved.cents, 100_000, 'more than asked shows what moved');
assert.equal(sumParts(overMoved), 100_000, 'and its parts add up to it');
assert.equal(overMoved.parts.at(-1)?.name, 'Extra moved');
Array.from({ length: 4000 }, (_, at) => at + 1).forEach((seed) =>
  checkTimeline(seed, false),
);
Array.from({ length: 4000 }, (_, at) => at + 1).forEach((seed) =>
  checkTimeline(seed, true),
);

const sheetTotal = (
  hop: { toAccountId: string } | null,
  rowCents: number,
  isDone = false,
) => {
  const hops =
    hop === null
      ? []
      : [
          {
            ...hop,
            fromAccountId: 'a',
            cents: 50_000,
            parts: [
              { itemId: 'rent', finalAccountId: 'b', cents: 30_000 },
              { itemId: 'v', finalAccountId: 'b', cents: 20_000 },
            ],
          },
        ];
  const rows = [
    { cardId: 'v', fromAccountId: 'a', toAccountId: 'b', cents: rowCents },
  ];
  const due = { card: { id: 'v' }, dueOn: payOn + 5 * DAY };
  const waiting = getWaitingCardMoves(
    rows,
    { done: isDone ? [{ cardId: 'v', dueOn: due.dueOn }] : [] } as never,
    [due] as never,
  );
  const cardHops = getCardHops(
    hops,
    rows,
    'a',
    new Set(waiting.map((entry) => entry.due.card.id)),
  );
  return (
    getToMoveCents(hops, [], []) +
    cardHops.reduce((sum, row) => sum + row.cents, 0)
  );
};
assert.equal(
  sheetTotal({ toAccountId: 'c' }, 20_000),
  50_000,
  'through a middle',
);
assert.equal(sheetTotal({ toAccountId: 'b' }, 20_000), 50_000, 'direct');
assert.equal(sheetTotal({ toAccountId: 'c' }, 35_000), 65_000, 'more on card');
assert.equal(sheetTotal(null, 20_000), 20_000, 'no payday transfer');
assert.equal(sheetTotal(null, 20_000, true), 0, "That's all for now");

const payHop = [{ fromAccountId: 'a', parts: [{ itemId: 'v' }] }];
assert.equal(isCardMoveAsked([], 'a', 'v', new Set(['v'])), true, 'on Home');
assert.equal(isCardMoveAsked(payHop, 'a', 'v', new Set()), true, 'on payday');
assert.equal(isCardMoveAsked(payHop, 'w', 'v', new Set()), false, 'other hop');
assert.equal(isCardMoveAsked([], 'a', 'v', new Set()), false, 'not due yet');

const comingToB: WaitingMove = {
  otherAccountId: 'a',
  cents: 295_30,
  items: [],
  code: null,
  door: { kind: 'card', cardId: 'v' },
};
assert.deepEqual(getAskedArrivals([comingToB], [], new Set()), [], 'unasked');
assert.deepEqual(
  getAskedArrivals([comingToB], payHop, new Set()),
  [comingToB],
  'asked on payday',
);
assert.deepEqual(
  getAskedArrivals([comingToB], [], new Set(['v'])),
  [comingToB],
  'asked on Home',
);
// A ticked move is no longer waiting, so nothing is left to list as coming.
assert.deepEqual(getAskedArrivals([], payHop, new Set(['v'])), [], 'ticked');

// One card, pay-from b, its money held in a ($50), w ($20) and x ($30).
const spread = [
  { id: 'fun', from: 'a', cents: 50_00 },
  { id: 'gas', from: 'w', cents: 20_00 },
  { id: 'pet', from: 'x', cents: 30_00 },
];
const spreadAccounts = ['a', 'b', 'w', 'x'].map((id) => ({
  ...account(id, true),
  balanceCents: 1_000_00,
  holds: spread.filter((entry) => entry.from === id).map((entry) => entry.id),
}));
const spreadCharges = spread.map((entry) => ({
  id: `charge-${entry.id}`,
  date: payOn,
  source: 'link',
  status: 'posted',
  amountCents: entry.cents,
  accountId: null,
  paidByCardId: 'v',
  lines: [{ envelopeId: entry.id, cents: entry.cents, via: 'chosen' }],
  pairedWithId: null,
  pairKind: null,
  createdAt: payOn,
})) as never;
const spreadCard = { id: 'v', payFromAccountId: 'b' };
const spreadShares = getAccountShares({
  accounts: spreadAccounts,
  cashAccounts: spreadAccounts.map((entry) => ({
    ...entry,
    cents: entry.balanceCents,
  })) as never,
  mainAccountId: 'a',
  assignedByItem: {},
  reserveByCard: { v: 100_00 },
  items: spread.map(({ id }) => ({ id, kind: 'envelope', isReleased: false })),
  horizonGoalIds: {},
  cards: [spreadCard],
  purchases: spreadCharges,
  today: payOn,
});
const toCardRows = (shares: typeof spreadShares) =>
  shares.cardNeeds.flatMap((need) =>
    need.transfers.map((transfer) => ({
      cardId: need.cardId,
      fromAccountId: transfer.fromAccountId,
      cents: transfer.cents,
    })),
  );
assert.deepEqual(
  getOtherCardMoves(toCardRows(spreadShares), 'v', 'a'),
  { cents: 50_00, fromAccountIds: ['w', 'x'] },
  'also from two, none moved',
);
const gasMoved = applyMovedMoney(spreadShares, {
  accounts: spreadAccounts.map(({ id }) => ({
    id,
    balanceOn: null,
    isFromBank: true,
  })),
  purchases: spreadCharges,
  ticked: [
    {
      id: 'r',
      fromAccountId: 'w',
      toAccountId: 'b',
      cents: 20_00,
      matchedCents: 0,
      tickedOn: payOn,
      dayOn: payOn,
      cardParts: [{ cardId: 'v', cents: 20_00 }],
    },
  ],
  recordedPayments: [],
  cards: [{ id: 'v', payFromId: 'b' }],
  holderById: getHolderById(spreadAccounts),
  mainAccountId: 'a',
  today: payOn,
});
assert.deepEqual(
  getOtherCardMoves(toCardRows(gasMoved), 'v', 'a'),
  { cents: 30_00, fromAccountIds: ['x'] },
  'a moved share leaves the line',
);
assert.equal(getOtherCardMoves(toCardRows(gasMoved), 'v', 'x')?.cents, 50_00);
assert.equal(getOtherCardMoves([], 'v', 'a'), null, 'nothing else to send');

// a sends to the card's pay-from b through m: two payday hops, one card move from a to b.
const routePart = {
  itemId: 'v',
  name: 'Card',
  cents: 40_00,
  finalAccountId: 'b',
};
const routeHops = [
  { fromAccountId: 'a', toAccountId: 'm', parts: [routePart] },
  { fromAccountId: 'm', toAccountId: 'b', parts: [routePart] },
];
const emptyShare = (accountId: string) => ({
  accountId,
  held: [],
  counted: [],
  freeCents: 100_00,
  waitingOut: [],
  waitingIn: [],
});
const layRoute = (
  hops: typeof routeHops,
  cardFrom: string | null,
): ReturnType<typeof applyWaitingMoves> =>
  applyWaitingMoves(
    {
      accounts: ['a', 'm', 'b'].map(emptyShare),
      unplaced: { cents: 0 },
      freeCents: 300_00,
    } as never,
    [
      ...hops.map((hop) => ({
        ...hop,
        door: { kind: 'payday' as const, dayKey: 'd' },
        code: null,
      })),
      ...(cardFrom === null
        ? []
        : [
            {
              door: { kind: 'card' as const, cardId: 'v' },
              fromAccountId: cardFrom,
              toAccountId: 'b',
              code: null,
              parts: [{ ...routePart, itemId: 'card:v' }],
            },
          ]),
    ],
  );
const arrivals = (
  laid: ReturnType<typeof applyWaitingMoves>,
  accountId: string,
  hops: typeof routeHops,
) =>
  getAskedArrivals(
    laid.accounts.find((entry) => entry.accountId === accountId)!.waitingIn,
    hops,
    new Set(),
  ).map((entry) => [entry.otherAccountId, entry.cents]);
const untouched = layRoute(routeHops, 'a');
assert.deepEqual(arrivals(untouched, 'b', routeHops), [['a', 40_00]], 'asked');
assert.deepEqual(arrivals(untouched, 'm', routeHops), [], 'middle');
assert.deepEqual(arrivals(untouched, 'b', []), [], 'sender not asking');
const firstLeg = routeHops.slice(1);
const atMiddle = layRoute(firstLeg, 'm');
assert.deepEqual(arrivals(atMiddle, 'b', firstLeg), [['m', 40_00]], 'from m');
assert.deepEqual(arrivals(atMiddle, 'm', firstLeg), [], 'middle, one tick');
const allTicked = layRoute([], null);
assert.deepEqual(arrivals(allTicked, 'b', []), [], 'ticked, final');
assert.deepEqual(arrivals(allTicked, 'm', []), [], 'ticked, middle');
assert.equal(allTicked.freeCents, 300_00);

// A to B to W: $600 of groceries kept in W. Balances A $1,000, B $650, W $200.
const passed = (isFromBank: boolean, ticked: ('a' | 'b')[]) => {
  const balances = { a: 1_000_00, b: 650_00, w: 200_00 };
  const routeAccounts = (['a', 'b', 'w'] as const).map((id) => ({
    ...account(id, true),
    balanceCents: balances[id],
    balanceOn: isFromBank ? payOn : payOn - 5 * DAY,
    holds: id === 'w' ? ['food'] : [],
  }));
  const shares = getAccountShares({
    accounts: routeAccounts,
    cashAccounts: routeAccounts.map((entry) => ({
      ...entry,
      cents: entry.balanceCents,
    })) as never,
    mainAccountId: 'a',
    assignedByItem: { food: 600_00 },
    reserveByCard: {},
    items: [{ id: 'food', kind: 'envelope', isReleased: false }],
    horizonGoalIds: {},
    cards: [],
    purchases: [],
    today: payOn,
  });
  const legs = { a: ['a', 'b'], b: ['b', 'w'] } as const;
  const moved = applyMovedMoney(shares, {
    accounts: routeAccounts.map(({ id, balanceOn }) => ({
      id,
      balanceOn,
      isFromBank,
    })),
    purchases: [],
    ticked: ticked.map((leg) => ({
      id: leg,
      fromAccountId: legs[leg][0],
      toAccountId: legs[leg][1],
      cents: 600_00,
      matchedCents: 0,
      tickedOn: payOn,
      dayOn: payOn,
      cardParts: [],
    })),
    recordedPayments: [],
    cards: [],
    holderById: getHolderById(routeAccounts),
    mainAccountId: 'a',
    today: payOn,
  });
  const hops = (['a', 'b'] as const)
    .filter((leg) => !ticked.includes(leg))
    .map((leg) => ({
      door: { kind: 'payday' as const, dayKey: 'd' },
      fromAccountId: legs[leg][0],
      toAccountId: legs[leg][1],
      code: null,
      parts: [
        { itemId: 'food', name: 'Food', cents: 600_00, finalAccountId: 'w' },
      ],
    }));
  const laid = applyWaitingMoves(moved, hops);
  const sheets = laid.accounts.map((share) => {
    const movedNet = share.moved.reduce((sum, entry) => sum + entry.cents, 0);
    const kept = [...share.held, ...share.counted]
      .map((entry) => entry.cents)
      .reduce((sum, cents) => sum + cents, 0);
    const arriving = share.waitingIn.reduce((sum, m) => sum + m.cents, 0);
    const bar = share.accountId === 'w' ? Math.max(0, kept - arriving) : kept;
    const out = share.waitingOut.reduce((sum, m) => sum + m.cents, 0);
    const leaving = Math.max(0, out - arriving);
    const rest =
      share.balanceCents! + movedNet - share.freeCents! - bar - leaving;
    const sentOn = getSentOnCents(
      rest,
      getIncomingPassingOn(
        hops,
        share.accountId,
        share.moved.flatMap((entry) =>
          entry.cents < 0 ? [entry.otherAccountId] : [],
        ),
      ).reduce((sum, part) => sum + part.cents, 0),
      -Math.min(0, movedNet),
    );
    return [
      share.accountId,
      share.freeCents,
      movedNet,
      0 - sentOn,
      rest + sentOn,
    ];
  });
  return { free: laid.freeCents, sheets };
};
// Each row: account, Free to Spend, moved and not shown, "Waiting on", "Everything else".
[false, true].forEach((isFromBank) => {
  const label = isFromBank ? 'linked' : 'typed';
  assert.deepEqual(
    passed(isFromBank, []),
    {
      free: 1_250_00,
      sheets: [
        ['a', 400_00, 0, 0, 0],
        ['b', 650_00, 0, 0, 0],
        ['w', 200_00, 0, 0, 0],
      ],
    },
    `${label}: none ticked`,
  );
  assert.deepEqual(
    passed(isFromBank, ['b']),
    {
      free: 1_250_00,
      sheets: [
        ['a', 400_00, 0, 0, 0],
        ['b', 650_00, -600_00, -600_00, 0],
        ['w', 200_00, 600_00, 0, 0],
      ],
    },
    `${label}: onward ticked first`,
  );
  assert.deepEqual(
    passed(isFromBank, ['a']),
    {
      free: 1_250_00,
      sheets: [
        ['a', 400_00, -600_00, 0, 0],
        ['b', 650_00, 600_00, 0, 0],
        ['w', 200_00, 0, 0, 0],
      ],
    },
    `${label}: first leg ticked first`,
  );
  assert.deepEqual(
    passed(isFromBank, ['a', 'b']),
    {
      free: 1_250_00,
      sheets: [
        ['a', 400_00, -600_00, 0, 0],
        ['b', 650_00, 0, 0, 0],
        ['w', 200_00, 600_00, 0, 0],
      ],
    },
    `${label}: both ticked`,
  );
});
// The onward leg recorded by hand as a card move: $100 for a card w pays, still in a, sent on by b.
[false, true].forEach((isFromBank) => {
  const routeAccounts = (['a', 'b', 'w'] as const).map((id) => ({
    ...account(id, true),
    balanceCents: { a: 1_000_00, b: 650_00, w: 200_00 }[id],
    balanceOn: isFromBank ? payOn : payOn - 5 * DAY,
  }));
  const purchases = [
    { ...(spreadCharges as object[])[0], amountCents: 100_00, lines: [] },
  ] as never;
  const shares = getAccountShares({
    accounts: routeAccounts,
    cashAccounts: routeAccounts.map((entry) => ({
      ...entry,
      cents: entry.balanceCents,
    })) as never,
    mainAccountId: 'a',
    assignedByItem: {},
    reserveByCard: { v: 100_00 },
    items: [],
    horizonGoalIds: {},
    cards: [{ id: 'v', payFromAccountId: 'w' }],
    purchases,
    today: payOn,
  });
  const recorded = applyMovedMoney(shares, {
    accounts: routeAccounts.map(({ id, balanceOn }) => ({
      id,
      balanceOn,
      isFromBank,
    })),
    purchases,
    ticked: [
      toRecordedMove(
        {
          id: 'r',
          cardId: 'v',
          dueOn: payOn + 20 * DAY,
          fromAccountId: 'b',
          toAccountId: 'w',
          cents: 100_00,
          movedOn: payOn,
          createdAt: payOn,
        },
        payOn,
      ),
    ],
    recordedPayments: [],
    cards: [{ id: 'v', payFromId: 'w' }],
    holderById: getHolderById(routeAccounts),
    mainAccountId: 'a',
    today: payOn,
  });
  const b = recorded.accounts.find((entry) => entry.accountId === 'b')!;
  const movedNet = b.moved.reduce((sum, entry) => sum + entry.cents, 0);
  const rest = b.balanceCents! + movedNet - b.freeCents!;
  // A card move takes b's own Free to Spend down, so nothing is left unexplained and no row is added.
  assert.deepEqual(
    [recorded.freeCents, b.freeCents, movedNet, rest],
    [1_750_00, 550_00, -100_00, 0],
  );
  assert.equal(getSentOnCents(rest, 100_00, -movedNet), 0);
  assert.deepEqual(
    recorded.accounts.map((entry) => entry.freeCents),
    [900_00, 550_00, 300_00],
  );
});
const onward = (finalAccountId: string, cents: number) => ({
  finalAccountId,
  cents,
});
assert.deepEqual(
  getIncomingPassingOn(
    [
      {
        fromAccountId: 'a',
        toAccountId: 'b',
        parts: [onward('w', 600_00), onward('b', 50_00), onward('x', 20_00)],
      },
      { fromAccountId: 'w', toAccountId: 'b', parts: [onward('b', 56_40)] },
      { fromAccountId: null, toAccountId: 'b', parts: [onward('w', 1_00)] },
    ],
    'b',
    ['w', 'x'],
  ),
  [
    { fromAccountId: 'a', toAccountId: 'w', cents: 600_00 },
    { fromAccountId: 'a', toAccountId: 'x', cents: 20_00 },
  ],
);
assert.equal(getSentOnCents(-700_00, 600_00, 700_00), 600_00, 'truly short');
assert.equal(getSentOnCents(-600_00, 0, 600_00), 0, 'nothing coming');
assert.equal(getSentOnCents(-600_00, 600_00, 0), 0, 'nothing sent');
assert.equal(getSentOnCents(50_00, 600_00, 600_00), 0, 'not short');

console.log('runwayTransferTick: all checks passed');
