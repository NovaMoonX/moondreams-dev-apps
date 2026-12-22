import assert from 'node:assert/strict';

import {
  getAccountShares,
  type AccountSharesInput,
  type CardMoneyHere,
  type SharePurchase,
  type ShareItemInput,
  type WaitingMoveInput,
} from '../../src/apps/runway/engine/accountShares.ts';
import {
  getArrivedCents,
  getMoveInNeed,
  mergeItems,
  splitPassing,
} from '../../src/apps/runway/utils/accountContents.ts';
import {
  getCashPosition,
  getStartedOut,
} from '../../src/apps/runway/engine/cash.ts';
import { getBankOwedByCard } from '../../src/apps/runway/engine/cards.ts';
import type { OpenAccount } from '../../src/apps/runway/types.ts';

const day = (d: number) => Date.UTC(2026, 11, d);

const account = (
  id: string,
  balanceCents: number | null,
  extra: Partial<OpenAccount> = {},
): OpenAccount =>
  ({
    id,
    name: id,
    institution: 'Bank',
    kind: 'checking',
    countedTowardTotal: true,
    isPullAccount: true,
    lastFour: null,
    balanceCents,
    balanceOn: null,
    holds: [],
    apyBps: null,
    interestDay: null,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
    ...extra,
  }) as OpenAccount;

const charge = (
  id: string,
  date: number,
  cardId: string,
  lines: [string | null, number][],
  extra: Partial<SharePurchase> = {},
): SharePurchase => ({
  id,
  date,
  source: 'link',
  status: 'posted',
  amountCents: lines.reduce((sum, [, cents]) => sum + cents, 0),
  accountId: null,
  paidByCardId: cardId,
  lines: lines.map(([envelopeId, cents]) => ({
    envelopeId,
    cents,
    via: 'chosen',
  })) as SharePurchase['lines'],
  pairedWithId: null,
  pairKind: null,
  createdAt: date,
  ...extra,
});

const move = (
  id: string,
  date: number,
  from: string,
  to: string,
  cents: number,
): SharePurchase[] => {
  const base = {
    date,
    source: 'link' as const,
    status: 'posted' as const,
    lines: [],
    pairKind: 'transfer' as const,
  };
  return [
    {
      ...base,
      id: `${id}-out`,
      amountCents: cents,
      accountId: from,
      pairedWithId: `${id}-in`,
    },
    {
      ...base,
      id: `${id}-in`,
      amountCents: -cents,
      accountId: to,
      pairedWithId: `${id}-out`,
    },
  ];
};

interface Setup {
  accounts: OpenAccount[];
  main: string | null;
  assigned: Record<string, number>;
  reserve?: Record<string, number>;
  items: ShareItemInput[];
  horizonGoalIds?: Record<string, string>;
  cards?: { id: string; payFromAccountId: string | null }[];
  purchases?: SharePurchase[];
  covered?: Record<string, number>;
  waiting?: WaitingMoveInput[];
  started?: AccountSharesInput['startedPayments'];
  startedOut?: AccountSharesInput['startedOut'];
  leftPurchaseIds?: AccountSharesInput['leftPurchaseIds'];
  today?: number;
}

const withoutParts = (money: readonly CardMoneyHere[]) =>
  money.map(({ cardId, cents, itemIds }) => ({ cardId, cents, itemIds }));

const sumKind = (setup: Setup, kind: ShareItemInput['kind']) =>
  setup.items
    .filter((entry) => entry.kind === kind && !entry.isReleased)
    .reduce((sum, entry) => {
      const cents = setup.assigned[entry.id] ?? 0;
      return (
        sum +
        (kind === 'envelope' || kind === 'horizon' ? Math.max(0, cents) : cents)
      );
    }, 0);

const run = (setup: Setup) => {
  const reserve = setup.reserve ?? {};
  const covered = setup.covered ?? {};
  const coveredCents = Object.values(covered).reduce((a, b) => a + b, 0);
  const position = getCashPosition({
    accounts: setup.accounts,
    bankBalances: {},
    balances: {
      assignedByItem: setup.assigned,
      assignedToBillsCents: sumKind(setup, 'bill'),
      assignedToHorizonCents: sumKind(setup, 'horizon'),
      assignedToCardsCents: Object.values(reserve).reduce(
        (sum, cents) => sum + Math.max(0, cents),
        0,
      ),
      assignedToEnvelopesCents: sumKind(setup, 'envelope'),
    },
    goalIds: setup.items
      .filter((entry) => entry.kind === 'goal' && !entry.isReleased)
      .map((entry) => entry.id),
    envelopeIds: setup.items
      .filter((entry) => entry.kind === 'envelope')
      .map((entry) => entry.id),
    purchases: setup.purchases ?? [],
    startedOut: setup.startedOut,
  });
  const input: AccountSharesInput = {
    accounts: setup.accounts,
    cashAccounts: position.accounts,
    mainAccountId: setup.main,
    assignedByItem: Object.fromEntries(
      Object.keys({ ...setup.assigned, ...covered }).map((id) => [
        id,
        (setup.assigned[id] ?? 0) + (covered[id] ?? 0),
      ]),
    ),
    reserveByCard: reserve,
    items: setup.items,
    horizonGoalIds: setup.horizonGoalIds ?? {},
    cards: setup.cards ?? [],
    purchases: setup.purchases ?? [],
    waitingMoves: setup.waiting,
    startedPayments: setup.started,
    leftPurchaseIds: setup.leftPurchaseIds,
    today: setup.today ?? day(60),
    startedOut: setup.startedOut,
  };
  const shares = getAccountShares(input);
  const free =
    position.cashCents === null
      ? null
      : position.cashCents -
        position.committedCents -
        position.envelopesCents -
        coveredCents;
  assert.equal(shares.freeCents, free, 'the shares add up to Free to Spend');
  shares.accounts
    .flatMap((entry) => entry.cardMoney)
    .forEach((money) =>
      assert.equal(
        money.parts.reduce((sum, part) => sum + part.cents, 0),
        money.cents,
        'a card figure is always the sum of its parts',
      ),
    );
  const byId = Object.fromEntries(
    shares.accounts.map((entry) => [entry.accountId, entry]),
  );
  return { shares, byId };
};

const item = (id: string, kind: ShareItemInput['kind']): ShareItemInput => ({
  id,
  kind,
  isReleased: false,
});

{
  const { byId } = run({
    accounts: [
      account('a', 100_000),
      account('w', 50_000, { holds: ['goal'] }),
    ],
    main: 'a',
    assigned: { goal: 20_000, rent: 30_000 },
    items: [item('goal', 'goal'), item('rent', 'bill')],
  });
  assert.equal(byId.w.freeCents, 30_000, 'goal account share');
  assert.deepEqual(byId.w.held, [{ id: 'goal', cents: 20_000 }]);
  assert.equal(byId.a.freeCents, 70_000, 'main carries the unplaced bill');
  assert.deepEqual(byId.a.counted, [{ id: 'rent', cents: 30_000 }]);
}

const cardSetup = (extra: Partial<Setup> = {}): Setup => ({
  accounts: [
    account('b', 100_000),
    account('c', 80_000, { holds: ['groceries'] }),
  ],
  main: 'b',
  assigned: { groceries: 20_000 },
  reserve: { card: 15_000 },
  items: [item('groceries', 'envelope')],
  cards: [{ id: 'card', payFromAccountId: 'b' }],
  purchases: [charge('p1', day(5), 'card', [['groceries', 15_000]])],
  ...extra,
});

{
  const { byId, shares } = run(cardSetup());
  assert.deepEqual(withoutParts(byId.c.cardMoney), [
    { cardId: 'card', cents: 15_000, itemIds: ['groceries'] },
  ]);
  assert.equal(byId.c.freeCents, 80_000 - 20_000 - 15_000);
  assert.equal(byId.b.freeCents, 100_000);
  assert.deepEqual(shares.cardNeeds, [
    {
      cardId: 'card',
      payFromAccountId: 'b',
      transfers: [
        {
          fromAccountId: 'c',
          toAccountId: 'b',
          cents: 15_000,
          itemIds: ['groceries'],
          hasOther: false,
        },
      ],
    },
  ]);
}

{
  const { byId, shares } = run(
    cardSetup({
      purchases: [
        charge('p1', day(5), 'card', [['groceries', 5_000]]),
        charge('p2', day(6), 'card', [[null, 10_000]]),
      ],
    }),
  );
  assert.deepEqual(withoutParts(byId.b.cardMoney), [
    { cardId: 'card', cents: 10_000, itemIds: [] },
  ]);
  assert.equal(byId.c.cardMoney[0].cents, 5_000);
  assert.equal(shares.cardNeeds[0].transfers[0].cents, 5_000);
}

{
  const { shares } = run(
    cardSetup({
      main: 'c',
      purchases: [
        charge('p1', day(5), 'card', [['groceries', 5_000]]),
        charge('p2', day(6), 'card', [[null, 10_000]]),
      ],
    }),
  );
  assert.deepEqual(
    shares.cardNeeds[0].transfers.map(({ cents, itemIds, hasOther }) => ({
      cents,
      itemIds,
      hasOther,
    })),
    [{ cents: 15_000, itemIds: ['groceries'], hasOther: true }],
    'a transfer that is partly for charges with no envelope says so',
  );
}

{
  const { byId } = run(
    cardSetup({
      reserve: { card: 18_000 },
      purchases: [charge('p1', day(5), 'card', [['groceries', 15_000]])],
    }),
  );
  assert.equal(byId.b.cardMoney[0].cents, 3_000, 'owed beyond charges: main');
  assert.deepEqual(byId.b.cardMoney[0].itemIds, []);
}

{
  const { byId } = run(
    cardSetup({
      reserve: { card: 10_000 },
      purchases: [
        charge('p1', day(4), 'card', [['groceries', 20_000]]),
        charge('p2', day(6), 'card', [['groceries', -10_000]]),
      ],
    }),
  );
  assert.equal(byId.c.cardMoney[0].cents, 10_000, 'a refund nets off its item');
}

{
  const { shares, byId } = run(
    cardSetup({
      purchases: [
        charge('p1', day(5), 'card', [['groceries', 15_000]]),
        ...move('m', day(7), 'c', 'b', 15_000),
      ],
    }),
  );
  assert.deepEqual(withoutParts(byId.b.cardMoney), [
    { cardId: 'card', cents: 15_000, itemIds: ['groceries'] },
  ]);
  assert.equal(byId.c.cardMoney.length, 0);
  assert.deepEqual(shares.cardNeeds, [], 'nothing left to move');
}

{
  const { shares } = run(
    cardSetup({
      purchases: [
        charge('p1', day(5), 'card', [['groceries', 15_000]]),
        ...move('m', day(3), 'c', 'b', 15_000),
      ],
    }),
  );
  assert.equal(shares.cardNeeds.length, 1, 'a move before the charge is early');
}

{
  const { byId } = run({
    accounts: [account('a', 100_000)],
    main: 'a',
    assigned: {},
    items: [],
    purchases: [
      {
        ...charge('d', day(5), 'x', []),
        paidByCardId: null,
        accountId: 'a',
        status: 'pending',
        amountCents: 4_000,
      },
    ],
  });
  assert.equal(byId.a.pendingCents, 4_000);
  assert.deepEqual(byId.a.pending, [{ id: 'd', cents: 4_000 }]);
  assert.equal(byId.a.freeCents, 96_000);
}

{
  const { byId } = run({
    accounts: [account('a', 100_000)],
    main: 'a',
    assigned: { rent: 10_000 },
    covered: { rent: 20_000 },
    items: [item('rent', 'bill')],
  });
  assert.equal(byId.a.freeCents, 70_000, 'a bill Free to Spend covers');
}

{
  const { shares } = run({
    accounts: [account('a', 100_000)],
    main: null,
    assigned: { rent: 30_000 },
    items: [item('rent', 'bill')],
  });
  assert.equal(shares.unplaced.cents, 30_000);
  assert.deepEqual(shares.unplaced.itemIds, ['rent']);
  assert.equal(shares.accounts[0].freeCents, 100_000);
  assert.equal(shares.freeCents, 70_000);
}

{
  const { byId } = run({
    accounts: [
      account('a', 100_000),
      account('w', 50_000, { holds: ['trip'] }),
    ],
    main: 'a',
    assigned: { trip: 12_000 },
    items: [item('trip', 'horizon')],
  });
  assert.equal(byId.w.freeCents, 38_000, 'an event kept in an account');
}

{
  const { byId } = run({
    accounts: [
      account('a', 100_000),
      account('w', 50_000, { holds: ['goal'] }),
    ],
    main: 'a',
    assigned: { goal: 10_000, trip: 2_000 },
    items: [item('goal', 'goal'), item('trip', 'horizon')],
    horizonGoalIds: { trip: 'goal' },
  });
  assert.equal(byId.w.freeCents, 38_000, 'an event tied to a goal: its goal');
  assert.equal(byId.a.freeCents, 100_000);
}

{
  const { byId } = run({
    accounts: [
      account('a', 100_000),
      account('u', 50_000, {
        holds: ['rent', 'save'],
        countedTowardTotal: false,
      }),
    ],
    main: 'a',
    assigned: { rent: 30_000, save: 5_000 },
    items: [item('rent', 'bill'), item('save', 'goal')],
  });
  assert.equal(byId.a.freeCents, 70_000, 'a bill held outside still counts');
}

{
  const { shares } = run({
    accounts: [account('a', null)],
    main: 'a',
    assigned: {},
    items: [],
  });
  assert.equal(shares.freeCents, null, 'an unknown balance is unknown');
}

{
  const { byId, shares } = run({
    accounts: [
      account('a', 100_000),
      account('b', 20_000),
      account('u', 50_000, { holds: ['food'], countedTowardTotal: false }),
    ],
    main: 'a',
    assigned: { food: 10_000 },
    items: [item('food', 'envelope')],
    reserve: { card: 4_000 },
    cards: [{ id: 'card', payFromAccountId: 'b' }],
    purchases: [charge('p1', day(3), 'card', [['food', 4_000]])],
  });
  assert.equal(
    byId.a.cardMoney[0]?.cents,
    4_000,
    'card money for an envelope kept outside the counted accounts waits in main',
  );
  assert.deepEqual(
    shares.cardNeeds[0].transfers.map((t) => [t.fromAccountId, t.cents]),
    [['a', 4_000]],
    'and its move leaves main, as the shares say',
  );
}

const hop = (
  from: string,
  to: string,
  cents: number,
  finalAccountId: string,
  code: string | null,
): WaitingMoveInput => ({
  door: { kind: 'payday', dayKey: 'd1' },
  fromAccountId: from,
  toAccountId: to,
  code,
  parts: [{ itemId: 'goal', name: 'Trip', cents, finalAccountId }],
});

// A pay lands in a, goes a -> b (one bank, a code) -> w (another bank); the goal is kept in w.
{
  const setup: Setup = {
    accounts: [
      account('a', 100_000),
      account('b', 10_000),
      account('w', 50_000, { holds: ['goal'], institution: 'Other' }),
    ],
    main: 'a',
    assigned: { goal: 30_000 },
    items: [item('goal', 'goal')],
  };
  const none = run(setup);
  assert.equal(
    none.byId.w.freeCents,
    20_000,
    'w holds the goal before anything is laid over it',
  );
  assert.equal(
    none.byId.a.freeCents,
    100_000,
    'and a looks as free as the pay that has not left',
  );

  const both = run({
    ...setup,
    waiting: [
      hop('a', 'b', 30_000, 'w', 'RW-AB'),
      hop('b', 'w', 30_000, 'w', null),
    ],
  });
  assert.equal(both.byId.a.freeCents, 70_000, 'a holds what leaves it');
  assert.equal(
    both.byId.b.freeCents,
    10_000,
    'b passes it on and is neither richer nor poorer',
  );
  assert.equal(
    both.byId.w.freeCents,
    50_000,
    'w has the goal but not the money yet',
  );
  assert.deepEqual(
    both.byId.b.waitingIn.map((m) => [m.otherAccountId, m.cents, m.code]),
    [['a', 30_000, 'RW-AB']],
  );
  assert.deepEqual(
    both.byId.b.waitingOut.map((m) => [m.otherAccountId, m.cents, m.code]),
    [['w', 30_000, null]],
    'a hop between banks has no code',
  );
  assert.deepEqual(both.byId.w.waitingIn[0].items, [
    { id: 'goal', name: 'Trip', cents: 30_000 },
  ]);

  const second = run({ ...setup, waiting: [hop('b', 'w', 30_000, 'w', null)] });
  assert.equal(
    second.byId.a.freeCents,
    100_000,
    'once a -> b is ticked a is back to its balance',
  );
  assert.equal(
    second.byId.b.freeCents,
    10_000 - 30_000,
    'b holds what it passes on',
  );
  assert.equal(second.byId.b.waitingIn.length, 0);
  assert.equal(second.byId.w.freeCents, 50_000);
}

// A holder to-do: the goal in w was topped up from a's free, no bank transfer yet.
{
  const { byId } = run({
    accounts: [
      account('a', 100_000),
      account('w', 50_000, { holds: ['goal'], institution: 'Other' }),
    ],
    main: 'a',
    assigned: { goal: 20_000 },
    items: [item('goal', 'goal')],
    waiting: [
      {
        door: { kind: 'todo', moveId: 'm1' },
        fromAccountId: 'a',
        toAccountId: 'w',
        code: null,
        parts: [
          { itemId: 'goal', name: 'Trip', cents: 5_000, finalAccountId: 'w' },
        ],
      },
    ],
  });
  assert.equal(byId.a.freeCents, 95_000);
  assert.equal(byId.w.freeCents, 35_000);
  assert.equal(byId.a.waitingOut[0].door.kind, 'todo');
}

// Money for an item kept in the source, a bill pulled from another account, or Free to Spend, is not laid over: the source already holds it.
{
  const base: Setup = {
    accounts: [account('a', 100_000), account('b', 10_000)],
    main: 'a',
    assigned: { rent: 30_000 },
    items: [item('rent', 'bill')],
  };
  const { byId } = run({
    ...base,
    waiting: [
      {
        door: { kind: 'payday', dayKey: 'd1' },
        fromAccountId: 'a',
        toAccountId: 'b',
        code: 'RW-AB',
        parts: [
          { itemId: 'rent', name: 'Rent', cents: 30_000, finalAccountId: 'b' },
          {
            itemId: null,
            name: 'Free to Spend',
            cents: 9_000,
            finalAccountId: 'b',
          },
        ],
      },
    ],
  });
  assert.equal(byId.a.freeCents, 70_000);
  assert.equal(byId.b.freeCents, 10_000);
  assert.equal(byId.a.waitingOut.length, 0);
}

// A hop and a to-do naming the same goal never claim more than the goal holds.
{
  const { byId, shares } = run({
    accounts: [
      account('a', 100_000),
      account('w', 50_000, { holds: ['goal'], institution: 'Other' }),
    ],
    main: 'a',
    assigned: { goal: 20_000 },
    items: [item('goal', 'goal')],
    waiting: [
      hop('a', 'w', 15_000, 'w', null),
      {
        door: { kind: 'todo', moveId: 'm1' },
        fromAccountId: 'a',
        toAccountId: 'w',
        code: null,
        parts: [
          { itemId: 'goal', name: 'Trip', cents: 15_000, finalAccountId: 'w' },
        ],
      },
    ],
  });
  assert.equal(
    byId.a.waitingOut.reduce((total, move) => total + move.cents, 0),
    20_000,
    'the second move takes only what the goal still holds',
  );
  assert.equal(byId.a.freeCents, 80_000);
  assert.equal(byId.w.freeCents, 50_000);
  assert.equal(shares.freeCents, 130_000, 'and the shares still add up');
}

// Below Link no moves are passed in, and an empty list changes nothing.
{
  const setup: Setup = {
    accounts: [
      account('a', 100_000),
      account('w', 50_000, { holds: ['goal'] }),
    ],
    main: 'a',
    assigned: { goal: 30_000 },
    items: [item('goal', 'goal')],
  };
  assert.deepEqual(run({ ...setup, waiting: [] }).shares, run(setup).shares);
  assert.equal(run(setup).byId.a.waitingOut.length, 0);
}

// A card's money held in c that moves to b shows as coming into b, and no share changes.
{
  const setup = cardSetup();
  const base = run(setup);
  const cardMove: WaitingMoveInput = {
    door: { kind: 'card', cardId: 'card' },
    fromAccountId: 'c',
    toAccountId: 'b',
    code: 'RW-CARD',
    parts: [
      {
        itemId: 'card:card',
        name: 'For Venture X',
        cents: 15_000,
        finalAccountId: 'b',
      },
    ],
  };
  const withCard = run({ ...setup, waiting: [cardMove] });
  assert.deepEqual(
    withCard.byId.b.waitingIn.map((m) => [m.otherAccountId, m.cents, m.code]),
    [['c', 15_000, 'RW-CARD']],
    'the pay-from account is told what is coming',
  );
  assert.equal(
    withCard.byId.c.waitingOut.length,
    0,
    'c already shows it as card money',
  );
  assert.deepEqual(
    withCard.shares.accounts.map((entry) => [entry.accountId, entry.freeCents]),
    base.shares.accounts.map((entry) => [entry.accountId, entry.freeCents]),
    'no account share changes',
  );
  assert.equal(
    withCard.shares.freeCents,
    base.shares.freeCents,
    'the sum is intact',
  );
}

// What arrives from one account and leaves to another for the same thing is one passing row.
{
  const waiting = (
    other: string,
    cents: number,
    code: string | null,
    id = 'goal',
  ) => ({
    otherAccountId: other,
    cents,
    code,
    door: { kind: 'payday', dayKey: 'd1' } as const,
    items: [{ id, name: 'Trip', cents }],
  });
  const split = splitPassing(
    [waiting('a', 30_000, 'RW-AB')],
    [waiting('w', 30_000, null)],
    'b',
  );
  assert.deepEqual(
    split.passing.map((p) => [
      p.fromAccountId,
      p.viaAccountId,
      p.toAccountId,
      p.cents,
      p.codes,
    ]),
    [['a', 'b', 'w', 30_000, ['RW-AB']]],
  );
  assert.deepEqual(
    [split.arriving, split.leaving],
    [[], []],
    'nothing is also coming or waiting',
  );
  const partial = splitPassing(
    [waiting('a', 30_000, 'RW-AB')],
    [waiting('w', 50_000, null), waiting('x', 5_000, null, 'other')],
    'b',
  );
  assert.deepEqual(
    [
      partial.passing[0].cents,
      partial.leaving.map((m) => [m.otherAccountId, m.cents]),
    ],
    [
      30_000,
      [
        ['w', 20_000],
        ['x', 5_000],
      ],
    ],
    'only the overlap passes; the rest still waits to move',
  );
  assert.equal(
    splitPassing([], [waiting('w', 10_000, null)], 'b').passing.length,
    0,
    'a hop already done is the plain waiting row',
  );
  assert.deepEqual(
    split.passing.map((p) => [
      p.items.reduce((sum, item) => sum + item.cents, 0),
      p.doors.length,
    ]),
    [[30_000, 2]],
    'what passes through opens to the items that add up to it, with a door for each side',
  );
  assert.deepEqual(
    [
      getArrivedCents(10_000, 4_000),
      getArrivedCents(10_000, 12_000),
      getArrivedCents(-3_000, 0),
      getArrivedCents(-3_000, 4_000),
    ],
    [6_000, 0, -3_000, -3_000],
    'an amount below zero keeps its own figure, so the list still adds up',
  );
  assert.deepEqual(
    mergeItems([
      { id: 'x', name: 'X', cents: 100 },
      { id: 'y', name: 'Y', cents: 50 },
      { id: 'x', name: 'X', cents: 25 },
    ]).map((item) => [item.id, item.cents]),
    [
      ['x', 125],
      ['y', 50],
    ],
  );
}

const pay = (
  id: string,
  date: number,
  from: string,
  cents: number,
  extra: Partial<SharePurchase> = {},
): SharePurchase => ({
  ...charge(id, date, 'x', []),
  paidByCardId: null,
  accountId: from,
  amountCents: cents,
  category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  ...extra,
});

const needCents = (shares: ReturnType<typeof run>['shares'], cardId: string) =>
  shares.cardNeeds
    .filter((need) => need.cardId === cardId)
    .flatMap((need) => need.transfers)
    .reduce((sum, one) => sum + one.cents, 0);

const leanSetup = (bCents: number | null, extra: Partial<Setup>): Setup => ({
  accounts: [account('a', 200_000), account('b', bCents)],
  main: 'a',
  assigned: {},
  items: [],
  reserve: { card: 40_000, other: 30_000 },
  cards: [
    { id: 'card', payFromAccountId: 'b' },
    { id: 'other', payFromAccountId: 'b' },
  ],
  ...extra,
});
const bankOf = (...ids: string[]) =>
  ids.map((id) => ({
    id,
    cents: 19_000,
    availableCents: null,
    limitCents: null,
    hasInstantBalance: null,
    asOf: day(9),
  }));
const sinceCharges = [
  charge('new1', day(3), 'card', [['food', 40_000]]),
  charge('new2', day(4), 'other', [['food', 30_000]]),
];

// Money moved for a statement that has since been paid is gone: what the card owes since waits where its envelopes are kept.
{
  const setup = leanSetup(19_000, {
    purchases: [
      ...sinceCharges,
      ...move('m', day(8), 'a', 'b', 50_000),
      pay('p', day(9), 'b', 50_000),
    ],
  });
  const { byId, shares } = run(setup);
  assert.deepEqual(byId.b.cardMoney, [], 'b holds nothing for the new charges');
  assert.equal(byId.b.freeCents, 19_000, 'so the lean account is not short');
  assert.equal(byId.a.freeCents, 130_000);
  assert.equal(
    shares.cardNeeds.reduce(
      (sum, need) => sum + need.transfers.reduce((t, one) => t + one.cents, 0),
      0,
    ),
    70_000,
    'all of it still has to move',
  );
}

// The same when the bank gives the payment no category but Runway paired it with the card.
{
  const { byId } = run(
    leanSetup(19_000, {
      purchases: [
        ...sinceCharges,
        ...move('m', day(8), 'a', 'b', 50_000),
        pay('p', day(9), 'b', 50_000, {
          category: null,
          pairKind: 'cardPayment',
          pairedWithId: 'credit',
        }),
      ],
    }),
  );
  assert.deepEqual(byId.b.cardMoney, []);
}

// A transfer made after a payment is for what is owed now, and says where it came from.
{
  const { byId, shares } = run(
    leanSetup(25_000, {
      purchases: [
        ...sinceCharges,
        ...move('old', day(5), 'a', 'b', 50_000),
        pay('p', day(6), 'b', 50_000),
        ...move('new', day(8), 'a', 'b', 25_000),
      ],
    }),
  );
  assert.deepEqual(byId.b.cardMoney, [
    {
      cardId: 'card',
      cents: 25_000,
      parts: [
        {
          kind: 'moved',
          purchaseId: 'new-out',
          otherAccountId: 'a',
          on: day(8),
          cents: 25_000,
        },
      ],
      itemIds: ['food'],
    },
  ]);
  assert.equal(byId.b.freeCents, 0);
  assert.deepEqual(
    byId.a.cardMoney.find((money) => money.cardId === 'card')?.parts,
    [
      { kind: 'charge', purchaseId: 'new1', itemId: 'food', cents: 40_000 },
      {
        kind: 'moved',
        purchaseId: 'new-out',
        otherAccountId: 'b',
        on: day(8),
        cents: -25_000,
      },
    ],
  );
  assert.equal(needCents(shares, 'card'), 15_000);
}

// Moved money is never more than the account still holds, whatever took the rest; an unknown balance sets no limit.
{
  const purchases = [...sinceCharges, ...move('m', day(8), 'a', 'b', 50_000)];
  const { byId, shares } = run(leanSetup(12_000, { purchases }));
  assert.equal(byId.b.cardMoney[0].cents, 12_000);
  assert.equal(byId.b.freeCents, 0, 'never short from money that has gone');
  assert.equal(needCents(shares, 'card') + needCents(shares, 'other'), 58_000);
  const unknown = run(leanSetup(null, { purchases }));
  assert.equal(
    unknown.byId.b.cardMoney.reduce((sum, money) => sum + money.cents, 0),
    50_000,
  );
}

// What was moved for a payment already started stays that card's until it leaves, never another card's.
{
  const purchases = [...sinceCharges, ...move('m', day(8), 'a', 'b', 19_000)];
  const started = [{ cardId: 'other', cents: 19_000, on: day(9) }];
  const { byId, shares } = run(leanSetup(19_000, { purchases, started }));
  assert.deepEqual(
    byId.b.cardMoney.map(({ cardId, cents }) => [cardId, cents]),
    [['other', 19_000]],
  );
  assert.equal(byId.b.freeCents, 0);
  assert.equal(needCents(shares, 'card'), 40_000);
  assert.equal(needCents(shares, 'other'), 11_000);

  // The card's bank balance already dropped, so nothing is owed on it: still no other card's money.
  const dropped = run(
    leanSetup(19_000, { purchases, started, reserve: { card: 40_000 } }),
  );
  assert.deepEqual(dropped.byId.b.cardMoney, []);
  assert.equal(needCents(dropped.shares, 'card'), 40_000);
}

// A started payment its card no longer asks for is still leaving the account it is paid from, so that money is not free there.
{
  const linked = (id: string, extra: Partial<OpenAccount> = {}) =>
    account(id, 19_000, { linkId: 'link', ...extra });
  const owed = (heldCents: number, hasLeft = false) => ({
    other: {
      postedCents: heldCents,
      pendingCents: 0,
      heldCents,
      waiting: [
        {
          payment: {
            id: 's',
            cardId: 'other',
            amountCents: 19_000,
            startedOn: day(9),
            createdAt: 1,
          },
          hasLeft,
          hasOtherLanded: false,
        },
      ],
      landedNotLeft: [],
      leftPurchaseIds: [],
    },
  });
  const cards = [{ id: 'other', payFromAccountId: 'b' }];
  const accounts = [linked('a'), linked('b')];
  const banks = bankOf('a', 'b');
  assert.deepEqual(getStartedOut(owed(0), cards, accounts, banks), [
    { cardId: 'other', accountId: 'b', cents: 19_000 },
  ]);
  assert.deepEqual(
    getStartedOut(owed(5_000), cards, accounts, banks),
    [{ cardId: 'other', accountId: 'b', cents: 14_000 }],
    'only what the card does not hold back itself',
  );
  assert.deepEqual(getStartedOut(owed(19_000), cards, accounts, banks), []);
  assert.deepEqual(
    getStartedOut(owed(0, true), cards, accounts, banks),
    [],
    'money that has left is already out of the balance',
  );
  assert.deepEqual(
    getStartedOut(owed(0), cards, [linked('a'), account('b', 19_000)], banks),
    [],
    'a typed balance never shows a payment leave, so it is not waited for',
  );
  assert.deepEqual(
    getStartedOut(
      owed(0),
      cards,
      [linked('a'), linked('b', { countedTowardTotal: false })],
      banks,
    ),
    [],
  );

  const { byId, shares } = run({
    accounts,
    main: 'a',
    assigned: {},
    items: [],
    cards,
    started: [{ cardId: 'other', cents: 19_000, on: day(9) }],
    startedOut: getStartedOut(owed(0), cards, accounts, banks),
  });
  assert.equal(byId.b.freeCents, 0);
  assert.deepEqual(byId.b.startedOut, [{ cardId: 'other', cents: 19_000 }]);
  assert.equal(byId.a.freeCents, 19_000);
  assert.equal(shares.freeCents, 19_000);
}

// A transfer for the next statement that lands before this one's payment is not what that payment used.
{
  const one = (bCents: number, purchases: SharePurchase[]) =>
    run(
      leanSetup(bCents, {
        reserve: { card: 30_000 },
        purchases: [
          charge('new', day(3), 'card', [['food', 30_000]]),
          ...purchases,
        ],
      }),
    );
  const exact = one(30_000, [
    ...move('old', day(1), 'a', 'b', 40_000),
    ...move('next', day(15), 'a', 'b', 30_000),
    pay('p', day(16), 'b', 40_000),
  ]);
  assert.equal(exact.byId.b.cardMoney[0].cents, 30_000);
  assert.equal(exact.byId.b.freeCents, 0);
  assert.equal(needCents(exact.shares, 'card'), 0, 'not asked for twice');

  const twoCards = one(30_000, [
    ...move('old1', day(1), 'a', 'b', 40_000),
    ...move('old2', day(2), 'a', 'b', 20_000),
    ...move('next', day(15), 'a', 'b', 30_000),
    pay('p1', day(16), 'b', 40_000),
    pay('p2', day(18), 'b', 20_000),
  ]);
  assert.equal(needCents(twoCards.shares, 'card'), 0);

  const lumped = one(30_000, [
    ...move('old', day(1), 'a', 'b', 60_000),
    ...move('next', day(15), 'a', 'b', 30_000),
    pay('p1', day(16), 'b', 40_000),
    pay('p2', day(18), 'b', 20_000),
  ]);
  assert.equal(needCents(lumped.shares, 'card'), 0, 'one move, two payments');

  const sameEachTime = one(30_000, [
    ...move('old', day(1), 'a', 'b', 30_000),
    ...move('next', day(15), 'a', 'b', 30_000),
    pay('p', day(16), 'b', 30_000),
  ]);
  assert.equal(needCents(sameEachTime.shares, 'card'), 0, 'the same amount');
}

// A payment the account shows and no card does yet leaves the card asking, so what was moved for it still answers that.
{
  const setup = (extra: SharePurchase[], today: number) =>
    leanSetup(0, {
      reserve: { card: 50_000 },
      today,
      purchases: [
        charge('c', day(1), 'card', [['food', 50_000]]),
        ...move('m', day(8), 'a', 'b', 50_000),
        pay('p', day(9), 'b', 50_000),
        ...extra,
      ],
    });
  assert.equal(needCents(run(setup([], day(10))).shares, 'card'), 0);
  const refund = charge('cr', day(11), 'card', [], { amountCents: -50_000 });
  assert.equal(
    needCents(run(setup([refund], day(12))).shares, 'card'),
    0,
    'a refund of the same amount is not the payment',
  );
  const credit = {
    ...refund,
    category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  };
  const twin = pay('p2', day(9), 'b', 50_000);
  assert.equal(
    needCents(run(setup([credit, twin], day(12))).shares, 'card'),
    50_000,
    'one credit answers for one payment',
  );
  assert.equal(
    needCents(run(setup([credit], day(12))).shares, 'card'),
    50_000,
    'once the card shows it, what it still owes is new',
  );
  assert.equal(
    needCents(run(setup([], day(40))).shares, 'card'),
    50_000,
    'never waited for past the window',
  );
}

// Money moved in for a bill that has since left is not card money, so it never makes the account short.
{
  const bill = pay('rent', day(9), 'b', 50_000, { category: 'RENT' });
  const setup = (bCents: number, heldCents: number) =>
    run(
      leanSetup(bCents, {
        assigned: { water: heldCents },
        accounts: [
          account('a', 200_000),
          account('b', bCents, { holds: ['water'] }),
        ],
        items: [item('water', 'bill')],
        purchases: [
          ...sinceCharges,
          ...move('m', day(8), 'a', 'b', 50_000),
          { ...bill, source: 'link' },
        ],
      }),
    );
  const short = setup(19_000, 10_000);
  assert.equal(short.byId.b.freeCents, 0);
  assert.equal(
    short.byId.b.cardMoney.reduce((sum, money) => sum + money.cents, 0),
    9_000,
  );
}

// A bill takes what had arrived by its day, never a later move for a card, however old an unused one is.
{
  const { byId, shares } = run(
    leanSetup(50_000, {
      accounts: [
        account('a', 200_000),
        account('b', 50_000, { holds: ['rent'] }),
      ],
      assigned: { rent: 150_000 },
      items: [item('rent', 'bill')],
      reserve: { card: 50_000 },
      purchases: [
        charge('c', day(1), 'card', [['food', 50_000]]),
        ...move('old', day(2), 'a', 'b', 10_000),
        pay('rent-out', day(5), 'b', 150_000, { category: 'RENT' }),
        ...move('new', day(8), 'a', 'b', 50_000),
      ],
    }),
  );
  assert.equal(byId.b.cardMoney[0].cents, 50_000);
  assert.equal(needCents(shares, 'card'), 0);
}

// A started payment matched on both sides, on one side only, or paid as another amount.
{
  const cards = [{ id: 'card', payFromAccountId: 'b' }];
  const accounts = [
    account('a', 0, { linkId: 'link' }),
    account('b', 0, { linkId: 'link' }),
  ];
  const owedFor = (postedCents: number, purchases: SharePurchase[]) =>
    getBankOwedByCard({
      cards: [{ id: 'card', postedCents }],
      purchases,
      started: [
        {
          id: 's',
          cardId: 'card',
          amountCents: 40_000,
          startedOn: day(9),
          createdAt: 1,
        },
      ],
      today: day(11),
    });
  const outFor = (postedCents: number, purchases: SharePurchase[]) =>
    getStartedOut(
      owedFor(postedCents, purchases),
      cards,
      accounts,
      bankOf('a', 'b'),
    ).map((entry) => entry.cents);
  const credit = (cents: number) =>
    pay('credit', day(10), 'x', -cents, {
      paidByCardId: 'card',
      accountId: null,
      source: 'link',
    });
  const debit = (cents: number) =>
    pay('debit', day(10), 'b', cents, { source: 'link' });
  assert.deepEqual(outFor(30_000, [credit(40_000)]), [40_000], 'all of it');
  assert.deepEqual(outFor(30_000, [credit(40_000), debit(40_000)]), []);
  assert.deepEqual(
    owedFor(30_000, [credit(40_000), debit(40_000)]).card.leftPurchaseIds,
    ['debit'],
  );
  assert.deepEqual(
    outFor(70_000, [{ ...credit(40_000), category: null }]),
    [],
    'a refund of the same amount is not the payment',
  );
  assert.deepEqual(outFor(0, [credit(38_000), debit(38_000)]), []);
  assert.deepEqual(outFor(70_000, []), [], 'the card still holds it back');
  assert.equal(
    owedFor(70_000, [debit(40_000)]).card.leftPurchaseIds[0],
    'debit',
  );
  assert.deepEqual(
    getStartedOut(owedFor(0, []), cards, accounts, bankOf('a')),
    [],
    'no balance from the bank yet',
  );
}

{
  const need = (input: Partial<Parameters<typeof getMoveInNeed>[0]>) =>
    getMoveInNeed({
      level: 'link',
      balanceCents: 10_000,
      gapCents: 0,
      nettedCents: 0,
      onWayCents: 0,
      ...input,
    });
  assert.equal(
    need({ gapCents: 5_000, nettedCents: 2_000, onWayCents: 2_000 }).shortCents,
    5_000,
    'a gap that already nets waiting moves is not netted twice',
  );
  assert.deepEqual(
    need({ gapCents: 5_000, onWayCents: 5_000 }),
    { shortCents: null, isCovered: true },
    'a move of free money the gap does not count takes the card away at Link',
  );
  assert.deepEqual(
    need({ level: 'track', gapCents: 5_000, onWayCents: 5_000 }),
    { shortCents: null, isCovered: true },
    'below Link a saved move takes the card away',
  );
  assert.equal(
    need({ level: 'track', balanceCents: -3_000, gapCents: 8_000 }).shortCents,
    8_000,
    'below zero with a larger gap asks for the gap',
  );
  assert.equal(
    need({ balanceCents: -3_000, nettedCents: 1_000, onWayCents: 1_000 })
      .shortCents,
    2_000,
    'below zero takes off what is already on its way',
  );
  assert.deepEqual(
    need({ balanceCents: -3_000, onWayCents: 3_000 }),
    { shortCents: null, isCovered: true },
    'a move that covers the hole leaves nothing to move',
  );
  assert.deepEqual(
    need({ level: 'plan', balanceCents: -3_000, gapCents: 5_000 }),
    { shortCents: null, isCovered: false },
    'Plan is offered no move',
  );
}

console.log('runwayAccountShares: ok');
