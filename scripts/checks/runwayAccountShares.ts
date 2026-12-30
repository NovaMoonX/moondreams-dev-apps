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
  mergeItems,
  splitPassing,
} from '../../src/apps/runway/utils/accountContents.ts';
import {
  getCashPosition,
  getStartedOut,
} from '../../src/apps/runway/engine/cash.ts';
import { getBankOwedByCard } from '../../src/apps/runway/engine/cards.ts';
import type { BillPayment } from '../../src/apps/runway/engine/demands.ts';
import { getHolderMoveCode } from '../../src/apps/runway/engine/holderMoves.ts';
import { toTickRef } from '../../src/apps/runway/engine/payTransfers.ts';
import {
  getCarriedMoves,
  getTickedNotes,
} from '../../src/apps/runway/utils/carriedMoves.ts';
import type { NamedOwnAccountMove } from '../../src/apps/runway/engine/ownAccountMoves.ts';
import {
  getPairCodes,
  type PairCodesInput,
} from '../../src/apps/runway/utils/pairCodes.ts';
import type {
  MoveNote,
  OpenAccount,
  OpenMove,
} from '../../src/apps/runway/types.ts';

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
  carried?: AccountSharesInput['carried'];
  cardCentsByMove?: AccountSharesInput['cardCentsByMove'];
  tickedCardParts?: AccountSharesInput['tickedCardParts'];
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
    carried: setup.carried,
    cardCentsByMove: setup.cardCentsByMove,
    tickedCardParts: setup.tickedCardParts,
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

// Until a move is ticked, money for an item kept in the source, a bill pulled from another account, or Free to Spend is not laid over: the source has the money and already counts it. The bill's part goes with the tick, in the payday cases below.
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
    isSent: false,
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
  const sent = splitPassing(
    [{ ...waiting('a', 80_000, 'RW-AB'), isSent: true }],
    [waiting('w', 50_000, null)],
    'b',
  );
  assert.deepEqual(
    [
      sent.passing.length,
      sent.arriving.map((move) => [move.cents, move.code]),
      sent.staying.map((move) => move.cents),
      sent.leaving.map((move) => move.cents),
      sent.throughCents,
    ],
    [0, [[80_000, 'RW-AB']], [30_000], [50_000], 50_000],
    'a transfer already made is whole on both accounts, and what goes on still waits',
  );
  const sentOn = splitPassing(
    [waiting('a', 80_000, 'RW-AB')],
    [{ ...waiting('w', 50_000, null), isSent: true }],
    'b',
  );
  assert.deepEqual(
    [
      sentOn.passing.length,
      sentOn.arriving.map((move) => move.cents),
      sentOn.leaving.map((move) => [move.cents, move.isSent]),
      sentOn.staying.map((move) => move.cents),
    ],
    [0, [80_000], [[50_000, true]], [30_000]],
    'the same holds when the second transfer is the one made first',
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

// Bills kept in a (nothing chosen) and paid from b, moved a -> b on the payday; c is at another bank.
{
  const RENT = 120_000;
  const CAR = 40_000;
  const names = { rent: 'Rent', car: 'Car', goal: 'Trip', card: 'Card' };
  const part = (
    itemId: keyof typeof names,
    cents: number,
    finalName = 'b',
  ): MoveNote['parts'][number] => ({
    itemId,
    name: names[itemId],
    cents,
    finalName,
    finalAccountId: null,
  });
  const noteOf = (
    parts: MoveNote['parts'],
    from = 'a',
    to = 'b',
  ): MoveNote => ({
    code: 'RW-AB23',
    fromAccountId: from,
    toAccountId: to,
    fromName: from,
    toName: to,
    cents: parts.reduce((sum, entry) => sum + entry.cents, 0),
    parts,
    tickedAt: day(2),
  });
  const payment = (
    payOn: number,
    totalCents: number,
    extra: Partial<BillPayment> = {},
  ) =>
    ({
      dueOn: payOn,
      payOn,
      totalCents,
      heldNowCents: totalCents,
      paid: null,
      ...extra,
    }) as BillPayment;
  const paid = { paid: { on: day(4) } } as unknown as Partial<BillPayment>;

  interface Scene {
    notes: Record<string, MoveNote>;
    done?: string[];
    hasLanded?: boolean;
    assigned?: Record<string, number>;
    payments?: Record<string, BillPayment[]>;
    live?: { id: string; name: string }[];
    setup?: Partial<Setup>;
    waiting?: WaitingMoveInput[];
    movedCents?: number;
    /** The accounts whose balance was read since the tick; every one when left out. */
    readSince?: string[];
    isSameBank?: boolean;
    isSeenMoving?: boolean;
  }
  const scene = (input: Scene) => {
    const landed = input.hasLanded
      ? (input.movedCents ?? input.notes['move:b'].cents)
      : 0;
    const purchases = [
      ...(input.setup?.purchases ?? []),
      ...(landed > 0 ? move('t', day(3), 'a', 'b', landed) : []),
    ];
    const { carried, cardCentsByMove, tickedCardParts, sentMoves } =
      getCarriedMoves({
        notes: getTickedNotes(
          [
            {
              id: 'd1',
              status: 'confirmed',
              expectedOn: day(2),
              arrivedOn: null,
              doneLineIds: input.done ?? Object.keys(input.notes),
              moveNotes: input.notes,
            },
          ],
          [day(2), day(16)],
        ),
        moves:
          landed > 0
            ? [
                {
                  id: 't-out',
                  fromAccountId: 'a',
                  toAccountId: 'b',
                  cents: landed,
                  on: day(3),
                  purchaseIds: ['t-out', 't-in'],
                  text: 'Online transfer',
                },
              ]
            : [],
        tickRefById: {},
        billPayments: input.payments ?? {
          rent: [payment(day(5), RENT)],
          car: [payment(day(9), CAR)],
        },
        coveredByBill: {},
        live:
          input.live ??
          Object.entries(names).map(([id, name]) => ({ id, name })),
        cardIds: new Set(['card', 'later']),
        accounts: ['a', 'b', 'c'].map((id) => ({
          id,
          name: id,
          lastFour: null,
          holds: id === 'c' ? ['goal'] : [],
        })),
        today: input.setup?.today ?? day(3),
        toDay: (at) => at,
        isReadSince: (id) => input.readSince?.includes(id) ?? true,
        isSameBank: () => input.isSameBank ?? true,
        isSeenMoving: () => input.isSeenMoving ?? false,
      });
    return {
      carried,
      sentMoves,
      ...run({
        accounts: [
          account('a', 400_000 - landed),
          account('b', 90_000 + landed),
          account('c', 200_000, { holds: ['goal'], institution: 'Other' }),
        ],
        main: 'a',
        assigned: input.assigned ?? { rent: RENT, car: CAR, goal: 50_000 },
        items: [
          item('rent', 'bill'),
          item('car', 'bill'),
          item('goal', 'goal'),
        ],
        ...input.setup,
        purchases,
        waiting: [...sentMoves, ...(input.waiting ?? [])],
        carried,
        cardCentsByMove,
        tickedCardParts,
      }),
    };
  };
  const heldOf = (result: ReturnType<typeof scene>, id: string) =>
    Object.fromEntries(
      [...result.byId[id].held, ...result.byId[id].counted].map((entry) => [
        entry.id,
        entry.cents,
      ]),
    );
  const notes = { 'move:b': noteOf([part('rent', RENT), part('car', CAR)]) };

  const before = scene({ notes, done: [] });
  assert.deepEqual(heldOf(before, 'a'), { rent: RENT, car: CAR });
  assert.equal(before.byId.a.freeCents, 240_000);
  assert.equal(before.byId.b.freeCents, 90_000);

  const ticked = scene({ notes });
  assert.deepEqual(heldOf(ticked, 'a'), {}, 'the tick takes the bills along');
  assert.deepEqual(heldOf(ticked, 'b'), { rent: RENT, car: CAR });
  const tickedGoal = scene({
    notes: {},
    setup: {
      accounts: [
        account('a', 400_000),
        account('b', 90_000, { holds: ['goal'] }),
        account('c', 200_000),
      ],
      assigned: { goal: RENT + CAR },
      items: [item('goal', 'goal')],
    },
  });
  ['a', 'b'].forEach((id) =>
    assert.equal(
      ticked.byId[id].freeCents,
      tickedGoal.byId[id].freeCents,
      'a bill ticked and not landed reads as a goal ticked and not landed',
    ),
  );
  assert.deepEqual(
    [ticked.byId.a.waitingOut, ticked.byId.b.waitingIn],
    [[], []],
    'and shows no waiting row, as a ticked goal shows none',
  );

  const freeOf = (result: ReturnType<typeof scene>) =>
    ['a', 'b', 'c'].map((id) => result.byId[id].freeCents);
  const sent = scene({ notes, readSince: [] });
  assert.deepEqual(freeOf(sent), freeOf(before), 'a tick alone shorts nobody');
  assert.deepEqual(heldOf(sent, 'b'), { rent: RENT, car: CAR });
  assert.deepEqual(
    [sent.byId.a.waitingOut, sent.byId.b.waitingIn].map((moves) =>
      moves.map(({ otherAccountId, isSent, cents }) => [
        otherAccountId,
        isSent,
        cents,
      ]),
    ),
    [[['b', true, RENT + CAR]], [['a', true, RENT + CAR]]],
    'and both accounts say it is on its way',
  );
  const [renamedGoal] = scene({
    notes: { 'move:b': noteOf([part('goal', 50_000, 'an old name')]) },
    readSince: [],
  }).sentMoves;
  assert.equal(
    renamedGoal.parts[0].finalAccountId,
    'c',
    'after its last account is renamed, a goal is still followed to where it is kept',
  );
  const endsIn = (finalName: string, finalAccountId: string | null) =>
    scene({
      notes: {
        'move:b': noteOf([
          { ...part('goal', 50_000, finalName), finalAccountId },
        ]),
      },
      readSince: [],
    }).sentMoves[0].parts[0].finalAccountId;
  assert.deepEqual(
    [endsIn('a', 'b'), endsIn('an old name', 'b'), endsIn('b', 'archived')],
    ['b', 'b', 'b'],
    'a note’s last account is known by its id, whatever another account is called now, and by name once it is gone',
  );
  const between = { notes, isSameBank: false, readSince: ['a', 'b'] };
  const isSentIn = (input: Scene) => scene(input).sentMoves.length === 1;
  assert.deepEqual(
    [
      { notes, readSince: ['a'] },
      { notes, readSince: ['b'] },
      between,
      { ...between, isSeenMoving: true },
      { ...between, setup: { today: day(5) } },
      { notes, readSince: [], hasLanded: true },
      { notes, readSince: [], done: [] },
      { notes, readSince: [], setup: { today: day(16) } },
    ].map(isSentIn),
    [false, false, true, false, false, false, false, false],
    'a balance read since, the bank showing it, three days between banks, an untick and the next payday each end it',
  );
  const landed = scene({ notes, hasLanded: true });
  assert.deepEqual(heldOf(landed, 'a'), {});
  assert.deepEqual(heldOf(landed, 'b'), { rent: RENT, car: CAR });
  assert.equal(landed.byId.a.freeCents, before.byId.a.freeCents, 'a is even');
  assert.equal(landed.byId.b.freeCents, before.byId.b.freeCents, 'and so is b');
  assert.equal(landed.byId.b.carried.length, 2);

  const rentPaid = scene({
    notes,
    hasLanded: true,
    assigned: { rent: 0, car: CAR, goal: 50_000 },
    payments: {
      rent: [
        payment(day(5), RENT, paid),
        payment(day(36), RENT, { heldNowCents: 0 }),
      ],
      car: [payment(day(9), CAR)],
    },
    setup: {
      accounts: [
        account('a', 240_000),
        account('b', 90_000 + CAR),
        account('c', 200_000, { holds: ['goal'] }),
      ],
    },
  });
  assert.deepEqual(heldOf(rentPaid, 'b'), { car: CAR }, 'paid is gone');
  assert.equal(rentPaid.byId.a.freeCents, 240_000);
  assert.equal(rentPaid.byId.b.freeCents, 90_000);

  const nextMonth = scene({
    notes,
    assigned: { rent: 50_000 },
    payments: {
      rent: [
        payment(day(5), RENT, paid),
        payment(day(36), RENT, { heldNowCents: 50_000 }),
      ],
    },
  });
  assert.deepEqual(
    heldOf(nextMonth, 'a'),
    { rent: 50_000 },
    'what is set aside for the next payment is where the bill is kept',
  );

  const undone = scene({ notes, done: [], hasLanded: false });
  assert.deepEqual(undone.shares, before.shares, 'an undone tick changes back');

  const legacy = (name: string, cents: number) => ({
    ...part('rent', cents),
    itemId: null,
    name,
  });
  const legacyNotes = {
    'move:b': noteOf([legacy('Rent', RENT), legacy('Car', CAR)]),
  };
  assert.deepEqual(
    scene({ notes: legacyNotes, hasLanded: true }).shares,
    landed.shares,
    'a note saved with no id is read by name',
  );
  const twins = [
    { id: 'rent', name: 'Rent' },
    { id: 'rent2', name: 'Rent' },
    { id: 'car', name: 'Car' },
  ];
  const sameName = scene({ notes: legacyNotes, hasLanded: true, live: twins });
  assert.deepEqual(
    [heldOf(sameName, 'a'), heldOf(sameName, 'b')],
    [{ rent: RENT }, { car: CAR }],
    'a name two items share settles nothing',
  );
  assert.deepEqual(
    heldOf(scene({ notes, hasLanded: true, live: twins }), 'b'),
    { rent: RENT, car: CAR },
    'and an id settles it whatever the names',
  );

  const less = scene({
    notes,
    hasLanded: true,
    assigned: { rent: 70_000, car: CAR },
    payments: {
      rent: [payment(day(5), RENT, { heldNowCents: 70_000 })],
      car: [payment(day(9), CAR)],
    },
  });
  assert.deepEqual(
    heldOf(less, 'b'),
    { rent: 70_000, car: CAR },
    'never more than the bill still holds',
  );
  const twice = scene({
    notes,
    hasLanded: true,
    assigned: { rent: 60_000, car: CAR },
    payments: {
      rent: [payment(day(5), 60_000, paid), payment(day(12), 60_000)],
      car: [payment(day(9), CAR)],
    },
  });
  assert.deepEqual(
    heldOf(twice, 'b'),
    { rent: 60_000, car: CAR },
    'a bill paid twice in the window leaves the payment still to make',
  );
  const split = scene({
    notes: { 'move:b': noteOf([part('rent', 80_000)]) },
    hasLanded: true,
  });
  assert.deepEqual(
    [heldOf(split, 'a'), heldOf(split, 'b')],
    [{ rent: 40_000, car: CAR }, { rent: 80_000 }],
    'what the move did not carry stays where the bill is kept',
  );

  // Rent, 30,000 for a card, and 50,000 for the goal passing through b to c; a second card is owed 60,000 the move was not for.
  const mixedNotes = {
    'move:b': noteOf([
      part('rent', RENT),
      part('card', 30_000),
      part('goal', 50_000, 'c'),
    ]),
  };
  const onward = {
    ...hop('b', 'c', 50_000, 'c', null),
  };
  const mixedSetup: Partial<Setup> = {
    reserve: { card: 30_000, later: 60_000 },
    cards: [
      { id: 'card', payFromAccountId: 'b' },
      { id: 'later', payFromAccountId: 'b' },
    ],
    purchases: [
      charge('p1', day(1), 'card', [[null, 30_000]]),
      charge('p2', day(1), 'later', [[null, 60_000]]),
    ],
    today: day(3),
  };
  const mixed = scene({
    notes: mixedNotes,
    hasLanded: true,
    setup: mixedSetup,
    waiting: [onward],
  });
  assert.deepEqual(heldOf(mixed, 'b'), { rent: RENT });
  assert.deepEqual(
    mixed.byId.b.cardMoney.map(({ cardId, cents }) => [cardId, cents]),
    [['card', 30_000]],
    'the move gives cards only what it carried for them',
  );
  assert.deepEqual(
    mixed.byId.a.cardMoney.map(({ cardId, cents }) => [cardId, cents]),
    [['later', 60_000]],
    'a card the move was not for still waits where it did',
  );
  assert.deepEqual(
    mixed.byId.b.waitingOut.map((entry) => [entry.otherAccountId, entry.cents]),
    [['c', 50_000]],
    'the goal is only passing through b',
  );
  assert.equal(mixed.byId.b.freeCents, 90_000, 'so b is where it was');
  const cardsAt = (result: ReturnType<typeof scene>, id: string) =>
    result.byId[id].cardMoney.map(({ cardId, cents }) => [cardId, cents]);
  const mixedSent = scene({
    notes: mixedNotes,
    readSince: [],
    setup: mixedSetup,
    waiting: [onward],
  });
  assert.deepEqual(
    freeOf(mixedSent),
    [100_000, 90_000, 200_000],
    'the bills, card money and passing goal are all still in a',
  );
  assert.equal(
    mixedSent.byId.a.waitingOut[0].cents,
    RENT + 30_000 + 50_000,
    'and the row is the whole transfer',
  );
  const mixedTicked = scene({
    notes: mixedNotes,
    setup: mixedSetup,
    waiting: [onward],
  });
  assert.deepEqual(
    [cardsAt(mixedTicked, 'a'), cardsAt(mixedTicked, 'b')],
    [[['later', 60_000]], [['card', 30_000]]],
    'a tick the bank has not shown moves a card part as it moves a bill',
  );
  const askedFor = (result: ReturnType<typeof scene>) =>
    result.shares.cardNeeds.flatMap((need) =>
      need.transfers.map((entry) => [need.cardId, entry.cents]),
    );
  assert.deepEqual(
    askedFor(mixedTicked),
    [['later', 60_000]],
    'so it is not asked for a second time',
  );
  // The payday was day 2 and the move is ticked on day 7.
  const lateNotes = {
    'move:b': { ...mixedNotes['move:b'], tickedAt: day(7) },
  };
  const paidFromB = (on: number): SharePurchase => ({
    id: `pay-${on}`,
    date: day(on),
    source: 'link',
    status: 'posted',
    amountCents: 30_000,
    accountId: 'b',
    lines: [],
    pairedWithId: 'card-credit',
    pairKind: 'cardPayment',
  });
  assert.deepEqual(
    [6, 7, 8].map((on) =>
      askedFor(
        scene({
          notes: lateNotes,
          setup: {
            ...mixedSetup,
            purchases: [...(mixedSetup.purchases ?? []), paidFromB(on)],
            today: day(9),
          },
        }),
      ).filter(([cardId]) => cardId === 'card'),
    ),
    [[], [], [['card', 30_000]]],
    'a payment made by the day of the tick took none of what it carried; a later one did',
  );
  assert.deepEqual(
    askedFor(
      scene({
        notes: lateNotes,
        setup: {
          ...mixedSetup,
          purchases: [charge('p1', day(6), 'card', [[null, 30_000]])],
          reserve: { card: 30_000 },
          today: day(8),
        },
      }),
    ),
    [],
    'nor is a charge made after the payday that the list held when it was ticked',
  );
  assert.deepEqual(
    askedFor(mixed),
    askedFor(mixedTicked),
    'and the bank showing it changes nothing',
  );
  assert.deepEqual(
    askedFor(scene({ notes: mixedNotes, setup: mixedSetup, done: [] })),
    [
      ['card', 30_000],
      ['later', 60_000],
    ],
    'an untick puts it back',
  );
  assert.deepEqual(
    askedFor(
      scene({ notes: mixedNotes, setup: { ...mixedSetup, today: day(16) } }),
    ),
    [
      ['card', 30_000],
      ['later', 60_000],
    ],
    'and by the next pay a transfer the bank never showed is asked for again',
  );
  assert.deepEqual(
    askedFor(
      scene({
        notes: mixedNotes,
        setup: { ...mixedSetup, reserve: { card: 45_000, later: 60_000 } },
      }),
    ),
    [
      ['card', 15_000],
      ['later', 60_000],
    ],
    'a card that has grown since asks only for the rest',
  );
  const reached = scene({
    notes: {
      ...mixedNotes,
      'move:b>c': noteOf([part('goal', 50_000, 'c')], 'b', 'c'),
    },
    hasLanded: true,
    setup: {
      ...mixedSetup,
      accounts: [
        account('a', 200_000),
        account('b', 240_000),
        account('c', 250_000, { holds: ['goal'] }),
      ],
    },
  });
  assert.equal(reached.byId.b.freeCents, 90_000);
  assert.equal(reached.byId.c.freeCents, 200_000, 'until it reaches c');

  const alreadyMoved = {
    accounts: [
      account('a', 400_000 - RENT - CAR),
      account('b', 90_000 + RENT + CAR),
      account('c', 200_000, { holds: ['goal'], institution: 'Other' }),
    ],
  };
  const late = scene({ notes, readSince: [], setup: alreadyMoved });
  assert.deepEqual(
    [freeOf(late), late.byId.a.waitingOut],
    [[240_000, 90_000, 150_000], []],
    'a tick made after both balances show the transfer takes nothing again',
  );

  const twoHops = {
    'move:b': noteOf([part('rent', RENT, 'c')]),
    'move:b>c': noteOf([part('rent', RENT, 'c')], 'b', 'c'),
  };
  const through = scene({
    notes: twoHops,
    done: ['move:b'],
    hasLanded: true,
    waiting: [
      {
        ...hop('b', 'c', RENT, 'c', null),
        parts: [
          { itemId: 'rent', name: 'Rent', cents: RENT, finalAccountId: 'c' },
        ],
      },
    ],
  });
  assert.equal(through.byId.b.freeCents, 90_000, 'b only passes the bill on');
  assert.deepEqual(
    through.byId.c.waitingIn.map((entry) => entry.cents),
    [RENT],
  );
  const arrived = scene({ notes: twoHops });
  assert.deepEqual(
    arrived.carried.map((entry) => [entry.accountId, entry.cents]),
    [['c', RENT]],
    'two hops with the same bill count it once, where it ends',
  );

  const legacyCard = scene({
    notes: {
      'move:b': noteOf([
        part('rent', RENT),
        { ...part('card', 30_000), itemId: null, name: 'Old card name' },
      ]),
    },
    hasLanded: true,
    setup: mixedSetup,
  });
  assert.equal(
    legacyCard.byId.b.cardMoney.reduce((sum, entry) => sum + entry.cents, 0),
    30_000,
    'a card since renamed still gets its money, and only that much',
  );
}

// A ticked transfer the balances or the bank already show in another shape: the same money never counts twice.
{
  const HOPS = ['a', 'b', 'c'] as const;
  type Sent = { from: string; to: string; cents: number; final: string };
  const noteOf = ({ from, to, cents, final }: Sent): MoveNote => ({
    code: null,
    fromAccountId: from,
    toAccountId: to,
    fromName: from,
    toName: to,
    cents,
    parts: [
      {
        itemId: 'card',
        name: 'Card',
        cents,
        finalName: final,
        finalAccountId: null,
      },
    ],
    tickedAt: day(2),
  });
  // The card owes 500 on food kept in a; it is paid from the last hop's account.
  const cardScene = (input: {
    hops: Sent[];
    ticked?: number;
    landed?: {
      from: string;
      to: string;
      cents: number;
      on?: number;
      text?: string;
    }[];
    payFrom: string;
    isRead?: boolean;
    /** What the two receiving accounts hold of their own. */
    spare?: number;
    renamed?: string;
    holders?: readonly string[];
  }) => {
    const holders = input.holders ?? HOPS;
    const spare = input.spare ?? 100_000;
    const landed = (input.landed ?? []).map((entry, index) => ({
      ...entry,
      id: `l${index}`,
      on: entry.on ?? 3,
    }));
    const moves = landed.map((entry) => ({
      id: `${entry.id}-out`,
      fromAccountId: entry.from,
      toAccountId: entry.to,
      cents: entry.cents,
      on: day(entry.on),
      purchaseIds: [`${entry.id}-out`, `${entry.id}-in`],
      text: entry.text ?? 'Online transfer',
    }));
    const lineIds = input.hops.map((_, index) => `h${index}`);
    const { carried, cardCentsByMove, tickedCardParts, sentMoves } =
      getCarriedMoves({
        notes: getTickedNotes(
          [
            {
              id: 'd1',
              status: 'confirmed',
              expectedOn: day(2),
              arrivedOn: null,
              doneLineIds: lineIds.slice(0, input.ticked ?? lineIds.length),
              moveNotes: Object.fromEntries(
                input.hops.map((entry, index) => [`h${index}`, noteOf(entry)]),
              ),
            },
          ],
          [day(2), day(16)],
        ),
        moves,
        tickRefById: {},
        billPayments: {},
        coveredByBill: {},
        live: [{ id: 'card', name: 'Card' }],
        cardIds: new Set(['card']),
        accounts: holders.map((id) => ({
          id,
          name: id === input.renamed ? 'New name' : id,
          lastFour: null,
          holds: [],
        })),
        today: day(4),
        toDay: (at) => at,
        isReadSince: () => input.isRead ?? true,
        isSameBank: () => true,
        isSeenMoving: () => false,
      });
    const net = (id: string) =>
      landed.reduce(
        (sum, entry) =>
          sum +
          (entry.to === id ? entry.cents : 0) -
          (entry.from === id ? entry.cents : 0),
        0,
      );
    const result = run({
      accounts: [
        account('a', 200_000 + net('a'), { holds: ['food'] }),
        ...holders
          .filter((id) => id !== 'a')
          .map((id) => account(id, spare + net(id))),
      ],
      main: 'a',
      assigned: { food: 0 },
      items: [item('food', 'envelope')],
      cards: [{ id: 'card', payFromAccountId: input.payFrom }],
      reserve: { card: 50_000 },
      purchases: [
        charge('p1', day(1), 'card', [['food', 50_000]]),
        ...landed.flatMap((entry) =>
          move(entry.id, day(entry.on), entry.from, entry.to, entry.cents),
        ),
      ],
      today: day(4),
      carried,
      cardCentsByMove,
      tickedCardParts,
      waiting: sentMoves,
    });
    return {
      card: holders.map((id) =>
        result.byId[id].cardMoney.reduce((sum, entry) => sum + entry.cents, 0),
      ),
      free: holders.map((id) => result.byId[id].freeCents),
      sentOut: holders.map((id) =>
        result.byId[id].waitingOut.reduce((sum, entry) => sum + entry.cents, 0),
      ),
    };
  };
  const toB = (cents = 30_000): Sent => ({
    from: 'a',
    to: 'b',
    cents,
    final: 'b',
  });
  const once = (landed: { cents: number; on?: number }[]) =>
    cardScene({
      hops: [toB()],
      payFrom: 'b',
      landed: landed.map((entry) => ({ from: 'a', to: 'b', ...entry })),
    }).card;
  assert.deepEqual(once([]), [20_000, 30_000, 0], 'ticked');
  assert.deepEqual(once([{ cents: 30_000 }]), [20_000, 30_000, 0], 'landed');
  assert.deepEqual(
    once([{ cents: 31_000 }]),
    [19_000, 31_000, 0],
    'a transfer for a little more takes what it moved, not the tick again',
  );
  assert.deepEqual(
    once([{ cents: 20_000 }, { cents: 10_000 }]),
    [20_000, 30_000, 0],
    'nor does one made in two goes',
  );
  assert.deepEqual(
    once([{ cents: 30_000, on: 1 }]),
    [20_000, 30_000, 0],
    'nor one made the day before the pay arrived',
  );
  assert.deepEqual(
    once([{ cents: 20_000 }]),
    [20_000, 30_000, 0],
    'a first part and the rest still ticked come to the whole',
  );

  const through: Sent[] = [
    { from: 'a', to: 'b', cents: 30_000, final: 'c' },
    { from: 'b', to: 'c', cents: 30_000, final: 'c' },
  ];
  const routed = (ticked: number, landed: number) =>
    cardScene({
      hops: through,
      ticked,
      payFrom: 'c',
      landed: through
        .slice(0, landed)
        .map(({ from, to, cents }) => ({ from, to, cents })),
    }).card;
  assert.deepEqual(routed(0, 0), [50_000, 0, 0]);
  assert.deepEqual(
    [routed(1, 0), routed(1, 1)],
    [
      [20_000, 30_000, 0],
      [20_000, 30_000, 0],
    ],
    'after the first hop the card money waits in the account on the way',
  );
  assert.deepEqual(
    [routed(2, 0), routed(2, 1), routed(2, 2)],
    [
      [20_000, 0, 30_000],
      [20_000, 0, 30_000],
      [20_000, 0, 30_000],
    ],
    'and after both it is where the card is paid from, landed or not',
  );

  const before = { free: [150_000, 0, 0], sentOut: [0, 0, 0] };
  const unread = (ticked: number, renamed?: string) => {
    const { free, sentOut } = cardScene({
      hops: through,
      ticked,
      payFrom: 'c',
      isRead: false,
      spare: 0,
      renamed,
    });
    return { free, sentOut };
  };
  assert.deepEqual(unread(0), before);
  assert.deepEqual(
    [unread(1), unread(2), unread(1, 'c'), unread(2, 'c')],
    [
      { ...before, sentOut: [30_000, 0, 0] },
      { ...before, sentOut: [30_000, 30_000, 0] },
      { ...before, sentOut: [30_000, 0, 0] },
      { ...before, sentOut: [30_000, 30_000, 0] },
    ],
    'a tick no balance shows yet carries its card money on its way, so nobody is short, a renamed account included',
  );

  // Two accounts on the way: with one, the next stop is also the last, which hides money left at the stop between.
  const far = (ticked: number, renamed?: string) => {
    const { free, sentOut } = cardScene({
      hops: [
        { from: 'a', to: 'b', cents: 30_000, final: 'd' },
        { from: 'b', to: 'c', cents: 30_000, final: 'd' },
        { from: 'c', to: 'd', cents: 30_000, final: 'd' },
      ],
      holders: ['a', 'b', 'c', 'd'],
      ticked,
      payFrom: 'd',
      isRead: false,
      spare: 0,
      renamed,
    });
    return { free, sentOut };
  };
  const farFree = [150_000, 0, 0, 0];
  [undefined, 'd'].forEach((renamed) =>
    assert.deepEqual(
      [0, 1, 2, 3].map((ticked) => far(ticked, renamed)),
      [
        { free: farFree, sentOut: [0, 0, 0, 0] },
        { free: farFree, sentOut: [30_000, 0, 0, 0] },
        { free: farFree, sentOut: [30_000, 30_000, 0, 0] },
        { free: farFree, sentOut: [30_000, 30_000, 30_000, 0] },
      ],
      'with two accounts on the way, each tick leaves every account as free as it was',
    ),
  );

  const off = (ticked: number, landed: [string, string, number][]) => {
    const { card, free } = cardScene({
      hops: through,
      ticked,
      payFrom: 'c',
      spare: 0,
      landed: landed.map(([from, to, cents]) => ({ from, to, cents })),
    });
    return { card, isShort: free.some((cents) => (cents ?? 0) < 0) };
  };
  assert.deepEqual(
    [
      off(2, [
        ['a', 'b', 30_000],
        ['b', 'c', 30_000],
      ]),
      off(2, [
        ['a', 'b', 30_000],
        ['b', 'c', 20_000],
        ['b', 'c', 10_000],
      ]),
      off(1, [['a', 'b', 31_000]]),
    ],
    [
      { card: [20_000, 0, 30_000], isShort: false },
      { card: [20_000, 0, 30_000], isShort: false },
      { card: [20_000, 30_000, 0], isShort: false },
    ],
    'and a hop the bank moved for another amount, or in two goes, still carries it on',
  );
}

// The memo code a paired transfer went by.
{
  const transfer = (
    id: string,
    extra: Partial<NamedOwnAccountMove> = {},
  ): NamedOwnAccountMove => ({
    id,
    fromAccountId: 'a',
    toAccountId: 'b',
    cents: 25_000,
    on: day(3),
    purchaseIds: [id, `${id}-in`],
    text: 'Online transfer',
    ...extra,
  });
  const noted = {
    dayKey: 'd1',
    lineId: 'move:b',
    start: day(2),
    end: day(16),
    note: {
      code: 'RW-AB23',
      fromAccountId: 'a',
      toAccountId: 'b',
      fromName: 'a',
      toName: 'b',
      cents: 25_000,
      parts: [],
      tickedAt: day(2),
    },
  };
  const accounts = [
    { id: 'a', institution: 'Bank' },
    { id: 'b', institution: 'Bank' },
    { id: 'c', institution: 'Other' },
  ];
  const holderMove = {
    id: 'm1',
    kind: 'transfer',
    date: day(3),
    reversesMoveId: null,
    payload: {
      cents: 25_000,
      route: { fromAccountId: 'a', toAccountId: 'b' },
    },
  } as unknown as OpenMove;
  const codes = (input: Partial<PairCodesInput>) =>
    getPairCodes({
      transfers: [transfer('t')],
      tickRefById: {},
      notes: [],
      moves: [],
      accounts,
      ...input,
    });
  assert.deepEqual(codes({}), {}, 'a transfer nothing explains has none');
  assert.deepEqual(codes({ notes: [noted] }), { t: 'RW-AB23' });
  assert.deepEqual(
    codes({
      notes: [noted],
      transfers: [transfer('t', { text: 'Transfer memo RW-CD45' })],
    }),
    { t: 'RW-CD45' },
    'the bank text comes first',
  );
  assert.deepEqual(codes({ moves: [holderMove] }), {
    t: getHolderMoveCode(
      'm1',
      { fromAccountId: 'a', toAccountId: 'b' },
      accounts,
    ),
  });
  assert.deepEqual(
    codes({
      notes: [noted],
      transfers: [transfer('t', { cents: 24_000 })],
    }),
    {},
    'another amount is another move',
  );
  assert.deepEqual(
    codes({ notes: [noted], transfers: [transfer('t', { on: day(17) })] }),
    {},
    'and so is one after the payday’s days',
  );
  assert.deepEqual(
    codes({ notes: [noted], transfers: [transfer('t'), transfer('u')] }),
    {},
    'two transfers one move could be get none',
  );
  assert.deepEqual(
    codes({ notes: [noted], moves: [holderMove] }),
    {},
    'nor does a transfer two moves could be',
  );
  assert.deepEqual(
    codes({
      notes: [noted],
      moves: [holderMove],
      tickRefById: { 't-in': toTickRef('d1', 'move:b') },
    }),
    { t: 'RW-AB23' },
    'unless its pairing ticked one of them',
  );
  assert.deepEqual(
    codes({
      notes: [noted],
      transfers: [transfer('t', { cents: 5_000 }), transfer('u')],
      tickRefById: { 't-in': toTickRef('d1', 'move:b') },
    }),
    { u: 'RW-AB23' },
    'a tick for another amount leaves the code to the transfer it is for',
  );
  assert.deepEqual(
    codes({
      moves: [
        holderMove,
        {
          ...holderMove,
          id: 'm2',
          reversesMoveId: 'm1',
          payload: {
            cents: 25_000,
            route: { fromAccountId: 'b', toAccountId: 'a' },
          },
        } as unknown as OpenMove,
      ],
      transfers: [transfer('t', { fromAccountId: 'b', toAccountId: 'a' })],
    }),
    {},
    'an undone move asked for no transfer, so neither side of it lends a code',
  );
  assert.deepEqual(
    codes({
      notes: [{ ...noted, note: { ...noted.note, toAccountId: 'c' } }],
      transfers: [transfer('t', { toAccountId: 'c', text: 'RW-CD45' })],
    }),
    {},
    'no code between two banks',
  );
}

console.log('runwayAccountShares: ok');
