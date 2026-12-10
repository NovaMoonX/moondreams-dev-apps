import assert from 'node:assert/strict';

import {
  getBankDueState,
  getDueCards,
  getStatementLeft,
} from '../../src/apps/runway/engine/cards.ts';
import { getBankDueByCard } from '../../src/apps/runway/engine/moveTick.ts';
import { getWalletCardName } from '../../src/apps/runway/engine/needsYou.ts';
import { describeWalletCard } from '../../src/apps/runway/engine/walletCardText.ts';
import {
  getWalletAccountLines,
  getWalletCardLines,
} from '../../src/apps/runway/engine/walletLines.ts';
import type {
  OpenAccount,
  OpenCard,
  OpenCardStatement,
  OpenPurchase,
} from '../../src/apps/runway/types.ts';

const d = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const card = {
  id: 'venture',
  issuer: 'Capital One',
  name: null,
  dueDay: 9,
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
  linkId: 'link',
} as unknown as OpenCard;
const statement = (
  patch: Partial<OpenCardStatement> = {},
): OpenCardStatement => ({
  id: 'venture',
  asOf: 1,
  minimumCents: 3_500,
  statementCents: 82_000,
  statementOn: d(2026, 11, 12),
  dueOn: d(2026, 12, 9),
  lastPaymentCents: null,
  lastPaymentOn: null,
  ...patch,
});
const base = {
  card,
  statement: statement(),
  started: [],
  purchases: [] as OpenPurchase[],
  owedCents: 95_000,
  today: d(2026, 12, 8),
  days: 7,
  since: 0,
};
const credit = (cents: number, on: number) =>
  ({
    id: `c${on}`,
    source: 'link',
    paidByCardId: 'venture',
    amountCents: -cents,
    date: on,
  }) as unknown as OpenPurchase;

assert.equal(getBankDueState(base)?.inDays, 1, 'an unpaid statement warns');
assert.equal(
  getBankDueState({
    ...base,
    statement: statement({
      lastPaymentCents: 3_500,
      lastPaymentOn: d(2026, 11, 20),
    }),
  })?.inDays,
  1,
  'a card paid in full still warns while only its minimum is paid',
);
assert.equal(
  getBankDueState({
    ...base,
    purchases: [credit(82_000, d(2026, 12, 2))],
  }),
  null,
  'a statement paid in full by credits on the card is quiet',
);
assert.equal(
  getBankDueState({
    ...base,
    statement: statement({
      lastPaymentCents: 82_000,
      lastPaymentOn: d(2026, 12, 2),
    }),
  }),
  null,
  'the bank showing the statement paid is quiet',
);
assert.equal(
  getBankDueState({
    ...base,
    purchases: [credit(40_000, d(2026, 12, 2))],
  })?.inDays,
  1,
  'a part payment leaves it warned',
);
assert.equal(
  getBankDueState({
    ...base,
    purchases: [credit(82_000, d(2026, 11, 1))],
  })?.inDays,
  1,
  'a credit from before the statement is not a payment for it',
);
assert.equal(
  getBankDueState({ ...base, statement: statement({ minimumCents: 0 }) })
    ?.inDays,
  1,
  'a $0 minimum with a balance still warns',
);
assert.equal(
  getBankDueState({
    ...base,
    statement: statement({ minimumCents: 0, statementCents: 0 }),
  }),
  null,
  'nothing asked, nothing due',
);
assert.equal(
  getBankDueState({ ...base, statement: null }),
  undefined,
  'no statement leaves the answer to the typed due day',
);
assert.equal(
  getBankDueState({
    ...base,
    statement: statement({ minimumCents: null, statementCents: null }),
  }),
  undefined,
  'neither minimum nor balance shared leaves it to the typed due day',
);

assert.equal(
  getBankDueState({
    ...base,
    purchases: [credit(82_000, d(2026, 11, 12))],
  })?.inDays,
  1,
  'a credit on the statement day is already inside that statement',
);

const byCard = (patch: {
  status?: string;
  purchases?: OpenPurchase[];
  started?: Parameters<typeof getBankDueByCard>[0]['started'];
}) =>
  getBankDueByCard({
    owed: { venture: { heldCents: 95_000 } } as unknown as Parameters<
      typeof getBankDueByCard
    >[0]['owed'],
    cards: [card],
    runway: {
      cardStatements: [],
      links: [{ id: 'link', status: patch.status ?? 'active' }],
    },
    started: patch.started ?? [],
    purchases: patch.purchases ?? [],
    startDate: 0,
    today: d(2026, 12, 8),
    days: 7,
    waitedOn: d(2026, 12, 8),
  });
assert.equal(
  byCard({})?.venture?.inDays,
  1,
  'a working link with no statement warns by its typed due day',
);
assert.equal(
  byCard({ purchases: [credit(20_000, d(2026, 11, 5))] }).venture?.inDays,
  1,
  'a credit that paid last due day leaves this one warning',
);
assert.equal(
  byCard({
    purchases: [credit(20_000, d(2026, 11, 5)), credit(20_000, d(2026, 12, 1))],
  }).venture,
  null,
  'a credit on the card since its last due day quiets the typed due day',
);
assert.equal(
  byCard({
    purchases: [credit(20_000, d(2026, 11, 5))],
    started: [
      {
        id: 's',
        cardId: 'venture',
        amountCents: 20_000,
        startedOn: d(2026, 12, 2),
      } as unknown as Parameters<typeof getBankDueByCard>[0]['started'][number],
    ],
  }).venture,
  null,
  'a started payment quiets the typed due day',
);
assert.equal(
  byCard({ status: 'broken' }).venture,
  null,
  'a broken link stays quiet',
);

const reserve = { venture: 95_000 };
const typedDue = (bankDue: Record<string, null>) =>
  getDueCards(
    [{ ...card, dueDay: 9 }],
    reserve,
    [],
    d(2026, 12, 8),
    7,
    0,
    bankDue,
  );
assert.equal(
  typedDue({}).length,
  1,
  'a card left out of the bank answers falls back to its typed due day',
);
assert.equal(typedDue({ venture: null }).length, 0, 'a null answer is final');

assert.equal(
  getStatementLeft({
    card,
    statement: statement(),
    purchases: [],
    waitingCents: [3_500],
    owedCents: 90_000,
  }),
  78_500,
  'a started payment of the minimum lowers what is left but does not quiet an unpaid statement',
);

const named = (id: string, name: string | null, createdAt: number) =>
  ({ ...card, id, name, createdAt }) as OpenCard;
const wallet = [
  named('a', 'Venture X', 1),
  named('b', 'Capital One Savor', 2),
  named('c', null, 3),
  named('d', null, 4),
];
const twoBanks = [
  named('c', null, 3),
  { ...named('e', null, 5), issuer: 'Citi' },
];
assert.deepEqual(
  twoBanks.map((entry) => getWalletCardName(entry, twoBanks)),
  ['Card 1', 'Card 2'],
  'unnamed cards at two banks still read apart',
);
assert.deepEqual(
  wallet.map((entry) => getWalletCardName(entry, wallet)),
  ['Venture X', 'Savor', 'Card 1', 'Card 2'],
  'the Wallet card names a card without its bank',
);

{
  const today = d(2026, 12, 8);
  const mk = (id: string, name: string, dueDay: number | null, extra = {}) =>
    ({
      ...named(id, name, 1),
      issuer: 'Citi',
      dueDay,
      linkId: null,
      ...extra,
    }) as OpenCard;
  const cards = [
    mk('late', 'Late', 20),
    mk('soon', 'Soon', 10),
    mk('none', 'None', null),
    mk('zero', 'Zero', 5),
    mk('gone', 'Gone', 5, { archivedAt: 5 }),
  ];
  const lines = getWalletCardLines({
    cards,
    reserveByCard: {
      late: 10_00,
      soon: 20_00,
      none: 30_00,
      zero: 0,
      gone: 9_00,
    },
    runway: { cardStatements: [], links: [] },
    today,
    dueOnByCard: {},
  });
  assert.deepEqual(
    lines.map(({ id }) => id),
    ['soon', 'late', 'none'],
    'soonest due first, no due day last, zero owed and archived left out',
  );
  assert.equal(lines[0].dueOn, d(2026, 12, 10));
  assert.equal(lines[0].isPastDue, false);
  const late = getWalletCardLines({
    cards,
    reserveByCard: { late: 10_00 },
    runway: { cardStatements: [], links: [] },
    today,
    dueOnByCard: { late: d(2026, 11, 20) },
  });
  assert.equal(late[0].dueOn, d(2026, 11, 20), 'the day the front names');
  assert.equal(late[0].isPastDue, true);
  const acct = (id: string, patch: Partial<OpenAccount>) =>
    ({
      id,
      name: id,
      institution: 'Bank',
      kind: 'checking',
      countedTowardTotal: true,
      isPullAccount: false,
      balanceCents: 1_00,
      createdAt: 1,
      archivedAt: null,
      ...patch,
    }) as OpenAccount;
  assert.deepEqual(
    getWalletAccountLines([
      acct('big', { balanceCents: 900_00 }),
      acct('small', { balanceCents: 5_00 }),
      acct('pull', { isPullAccount: true, balanceCents: 1_00 }),
      acct('off', { countedTowardTotal: false }),
      acct('old', { archivedAt: 3 }),
      acct('blank', { balanceCents: null }),
    ]).map(({ id }) => id),
    ['pull', 'big', 'small'],
    'pull accounts first, then the largest; uncounted, archived and unread left out',
  );
  const nameOf = (name: string, institution: string, kind = 'checking') =>
    getWalletAccountLines([
      acct('n', { name, institution, kind } as Partial<OpenAccount>),
    ])[0].name;
  assert.equal(nameOf('Chase Joint ••1234', 'Chase'), 'Joint');
  assert.equal(nameOf('Joint Chase', 'Chase'), 'Joint');
  assert.equal(nameOf('Cash •• 9876', 'Wealthfront', 'cashManagement'), 'Cash');
  assert.equal(
    nameOf('Wealthfront ••9876', 'Wealthfront', 'cashManagement'),
    'Cash account',
  );
  assert.equal(nameOf('Total Checking XXXXXXX3153', 'Chase'), 'Total Checking');
  assert.equal(
    nameOf('Capital One 360 Checking', 'Capital One'),
    '360 Checking',
  );
  assert.equal(
    getWalletCardName(
      { ...named('m', 'Venture X ••4421', 1), issuer: 'Capital One' },
      [],
    ),
    'Venture X',
    'a card never carries its masked number',
  );
  assert.equal(
    getWalletCardName(
      { ...named('y', 'Venture X 2024', 1), issuer: 'Capital One' },
      [],
    ),
    'Venture X 2024',
    "a name's own digits stay",
  );
  assert.equal(nameOf('Total Checking 6789', 'Chase'), 'Total Checking');
  assert.equal(nameOf('Checking Acct 12345678', 'Chase'), 'Checking');
  assert.equal(
    nameOf('Everyday Checking Account ending 1234', 'Chase'),
    'Everyday Checking Account',
  );
  assert.equal(
    nameOf('JPMorgan Chase Total Checking', 'Chase'),
    'Total Checking',
  );
  assert.equal(nameOf('Ally Savings', 'Ally'), 'Savings');
  const cardOf = (name: string, issuer: string) =>
    getWalletCardName({ ...named('z', name, 1), issuer }, []);
  assert.equal(cardOf('Citi Double Cash', 'Citibank'), 'Double Cash');
  assert.equal(cardOf('Amex Gold', 'American Express'), 'Gold');
  assert.equal(cardOf('US Bank Cash+', 'U.S. Bank'), 'Cash+');
  assert.equal(
    cardOf('Navy Federal Flagship', 'Navy Federal Credit Union'),
    'Flagship',
  );
  assert.equal(cardOf('Chase Sapphire Chase', 'Chase'), 'Sapphire');
  assert.equal(cardOf('Discover it', 'Discover'), 'Card', 'no "Pay it"');
  assert.equal(cardOf('Apple Card', 'Apple'), 'Card');
}

{
  const now = Date.UTC(2026, 11, 10, 15);
  const base = {
    currency: 'USD',
    zone: 'UTC',
    now,
    isTracking: true,
    freeToSpend: { kind: 'amount', cents: 12345 },
    moneyOnHandCents: 500000,
    isBacked: false,
    pinned: [],
    others: [],
    newPurchases: null,
    needs: [],
    cards: [],
    accounts: [],
    nextIncome: null,
  } as const;
  const card = (over: Partial<Parameters<typeof describeWalletCard>[0]>) =>
    describeWalletCard({ ...base, ...over });
  assert.equal(card({}).header, '$123.45');
  assert.equal(card({}).subheader, 'Free to Spend');
  const over = card({ freeToSpend: { kind: 'over', cents: 5000 } });
  assert.equal(over.header, '−$50.00', 'over never reads as money to spend');
  assert.equal(over.subheader, 'Free to Spend · over');
  const unknown = card({ freeToSpend: { kind: 'unknown' } });
  assert.equal(unknown.header, 'Not set yet');
  assert.ok(!unknown.sections.some(({ id }) => id === 'allMoney'));
  const envelope = { id: 'e', name: 'Rent', emoji: null, cents: -5000 };
  assert.equal(card({ pinned: [envelope] }).rows[0].value, '$50 over');
  assert.ok(!JSON.stringify(card({ pinned: [envelope] })).includes('\u2060'));
  const income = (on: number) =>
    card({
      nextIncome: {
        on,
        lowCents: 200000,
        highCents: 200000,
        pickedCents: 200000,
      },
    }).sections.find(({ id }) => id === 'nextIncome')?.body;
  assert.match(income(Date.UTC(2026, 11, 12)) ?? '', /^Sat, Dec 12th · /);
  assert.match(
    income(Date.UTC(2027, 0, 2)) ?? '',
    /^Sat, Jan 2nd, 2027 · /,
    "the year comes from the card's own now",
  );
  const many = Array.from({ length: 11 }, (_, index) => ({
    id: `o${index}`,
    name: `Envelope ${index}`,
    emoji: null,
    cents: 100,
  }));
  const others = card({ others: many }).sections.find(
    ({ id }) => id === 'otherEnvelopes',
  )?.body;
  assert.match(others ?? '', /and 3 more$/);
  const cardsBody = (isPastDue: boolean) =>
    card({
      cards: [
        {
          id: 'c',
          name: 'Sapphire',
          owedCents: 4000,
          dueOn: isPastDue ? Date.UTC(2026, 11, 7) : Date.UTC(2027, 0, 7),
          isPastDue,
        },
      ],
    }).sections.find(({ id }) => id === 'cards')?.body;
  assert.match(
    cardsBody(true) ?? '',
    /was due Dec 7th$/,
    'a missed day reads as missed',
  );
  assert.match(cardsBody(false) ?? '', /· due Jan 7th, 2027$/);
}

console.log('runway card due: ok');
