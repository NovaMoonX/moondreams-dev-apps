import assert from 'node:assert/strict';

import {
  getAccountShares,
  type AccountSharesInput,
  type SharePurchase,
  type ShareItemInput,
} from '../../src/apps/runway/engine/accountShares.ts';
import { getCashPosition } from '../../src/apps/runway/engine/cash.ts';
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
}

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
  assert.deepEqual(byId.c.cardMoney, [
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
  assert.deepEqual(byId.b.cardMoney, [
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
  assert.deepEqual(byId.b.cardMoney, [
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

console.log('runwayAccountShares: ok');
