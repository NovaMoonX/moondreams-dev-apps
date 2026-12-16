import assert from 'node:assert/strict';

import {
  getBankDueState,
  getDueCards,
  getStatementLeft,
} from '../../src/apps/runway/engine/cards.ts';
import { getBankDueByCard } from '../../src/apps/runway/engine/moveTick.ts';
import { getWalletCardName } from '../../src/apps/runway/engine/needsYou.ts';
import {
  describeWalletCard,
  MAX_WALLET_TEXT_MODULES,
  pickWalletFront,
  WALLET_BACK_SECTION_IDS,
  WALLET_LINK_IDS,
} from '../../src/apps/runway/engine/walletCardText.ts';
import {
  backImageModule,
  buildRunwayCard,
  buildRunwayCardClass,
} from '../../functions/src/apps/runway/wallet/walletCard.ts';
import {
  walletBackHash,
  walletBackHtml,
  walletBackText,
} from '../../functions/src/apps/runway/wallet/walletBackImage.ts';
import {
  getWalletAccountLines,
  describeDueSoon,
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
  assert.equal(
    lines[0].soonText,
    describeDueSoon(d(2026, 12, 10), today),
    'a due day close by is said in words',
  );
  assert.equal(lines[1].soonText ?? null, null);
  const late = getWalletCardLines({
    cards,
    reserveByCard: { late: 10_00 },
    runway: { cardStatements: [], links: [] },
    today,
    dueOnByCard: { late: d(2026, 11, 20) },
  });
  assert.equal(late[0].dueOn, d(2026, 11, 20), 'the day the front names');
  assert.equal(late[0].isPastDue, true);
  assert.equal(late[0].soonText, null, 'a missed day is never "soon"');
  assert.equal(late[0].agoText, null, 'a day weeks back stays a date');
  assert.equal(describeDueSoon(today, today), 'due today');
  assert.equal(describeDueSoon(d(2026, 12, 9), today), 'due tomorrow');
  assert.equal(describeDueSoon(d(2026, 12, 11), today), 'due in 3 days');
  assert.equal(describeDueSoon(d(2026, 12, 12), today), null);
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
  const envelope = { id: 'e', name: 'Rent', cents: -5000 };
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
  assert.equal(income(Date.UTC(2026, 11, 12)), '$2,000 · Sat, Dec 12th');
  assert.match(
    income(Date.UTC(2027, 0, 2)) ?? '',
    / · Sat, Jan 2nd, 2027$/,
    "the year comes from the card's own now",
  );
  const many = Array.from({ length: 11 }, (_, index) => ({
    id: `o${index}`,
    name: `Envelope ${index}`,
    cents: 100 + index,
  }));
  const others = card({ others: many }).sections.find(
    ({ id }) => id === 'otherEnvelopes',
  );
  assert.equal(others?.header, 'Other envelopes');
  assert.ok(
    others?.body.startsWith('$1.10 · Envelope 10\n$1.09 · Envelope 9'),
    'the fullest first, amount first',
  );
  const mixed = card({
    others: [
      { id: 'a', name: 'Savings', cents: 0 },
      { id: 'b', name: 'Gifts', cents: 4150 },
      { id: 'c', name: 'Everyday', cents: -10610 },
      { id: 'd', name: 'Coffee', cents: 0 },
    ],
  }).sections.find(({ id }) => id === 'otherEnvelopes');
  assert.equal(
    mixed?.body,
    '−$106.10 · Everyday\n$41.50 · Gifts\n$0 · Savings and Coffee',
    'over first, then the fullest, and empty ones on one line',
  );
  const empties = (count: number) =>
    card({
      others: Array.from({ length: count }, (_, index) => ({
        id: `z${index}`,
        name: `Z${index}`,
        cents: 0,
      })),
    }).sections.find(({ id }) => id === 'otherEnvelopes');
  assert.equal(empties(1)?.body, '$0 · Z0');
  assert.equal(empties(4)?.body, '$0 · Z0 and 3 more');
  const long = card({
    pinned: [{ id: 'l', name: 'Birthday and holiday gifts', cents: 100 }],
  }).rows[0].label;
  assert.equal(long, 'Birthday and holiday…', 'a long name is cut at a word');
  assert.equal(
    card({
      pinned: [{ id: 'm', name: 'Mortgage payment, escrow too', cents: 100 }],
    }).rows[0].label,
    'Mortgage payment…',
    'a cut never ends on punctuation',
  );
  const needs = card({
    needs: [
      { kind: 'bill', id: 'b1', name: 'Rent', when: 'due today' },
      { kind: 'card', id: 'c1', name: 'Card 1', when: 'due Sat' },
    ],
  });
  assert.equal(
    card({ accounts: [{ id: 'a', name: 'Checking', cents: 1 }] }).sections.find(
      ({ id }) => id === 'allMoney',
    )?.body,
    '$5,000.00 across 1 account',
  );
  assert.equal(
    needs.detail?.value,
    'Rent due today · 1 more',
    'the front names one need and counts the rest',
  );
  assert.deepEqual(
    needs.links.map(({ id, label }) => [id, label]),
    [['open', 'Open Runway']],
    'the back has one link; Runway holds what needs the person',
  );
  const accountsOnly = (count: number) =>
    card({
      freeToSpend: { kind: 'unknown' },
      accounts: Array.from({ length: count }, (_, index) => ({
        id: `a${index}`,
        name: `Checking ${index}`,
        cents: 100,
      })),
    }).sections.find(({ id }) => id === 'allMoney');
  assert.equal(accountsOnly(1)?.body, '1 account', 'no total when unknown');
  assert.equal(accountsOnly(12)?.body, '12 accounts');
  const noAccounts = card({}).sections.find(({ id }) => id === 'allMoney');
  assert.deepEqual(
    [noAccounts?.header, noAccounts?.body],
    ['All money', '$5,000.00'],
  );
  const withAccounts = card({
    accounts: [
      { id: 'a', name: 'Checking', cents: 300000 },
      { id: 'b', name: 'Savings', cents: 200000 },
    ],
  }).sections.find(({ id }) => id === 'allMoney');
  assert.deepEqual(
    [withAccounts?.header, withAccounts?.body],
    ['All money', '$5,000.00 across 2 accounts'],
    'one line, no list',
  );
  const longName = (index: number) => `Long envelope name number ${index}`;
  const atScale = card({
    others: Array.from({ length: 50 }, (_, index) => ({
      id: `s${index}`,
      name: longName(index),
      cents: index % 3 === 0 ? 0 : -1234567 - index,
    })),
    cards: Array.from({ length: 12 }, (_, index) => ({
      id: `k${index}`,
      name: longName(index),
      owedCents: 1234567,
      dueOn: Date.UTC(2027, 8, 30),
      isPastDue: true,
      soonText: null,
      agoText: null,
    })),
    accounts: Array.from({ length: 12 }, (_, index) => ({
      id: `q${index}`,
      name: longName(index),
      cents: 123456789,
    })),
    moneyOnHandCents: 123456789,
  });
  assert.ok(
    atScale.sections.every(
      ({ header, body }) => header.length <= 35 && body.length <= 500,
    ),
    `50 envelopes, 12 cards and 12 accounts stay inside Google's limits: ${JSON.stringify(atScale.sections.map(({ header, body }) => [header.length, body.length]))}`,
  );
  const ties = card({
    others: [
      { id: 'p', name: 'First', cents: 5000 },
      { id: 'q', name: 'Second', cents: 5000 },
    ],
  }).sections.find(({ id }) => id === 'otherEnvelopes');
  assert.equal(
    ties?.body,
    '$50 · First\n$50 · Second',
    'a tie keeps plan order',
  );
  const fewNoPins = pickWalletFront(
    [
      { id: 'x', name: 'X', cents: 1 },
      { id: 'y', name: 'Y', cents: 1 },
    ],
    [],
  );
  assert.deepEqual(
    [fewNoPins.pinned.length, fewNoPins.others.length],
    [2, 0],
    'fewer than four envelopes all go on the front',
  );
  const cardLine = (
    id: string,
    name: string,
    owedCents: number,
    dueOn: number,
    isPastDue: boolean,
    soonText: string | null = null,
  ) => ({ id, name, owedCents, dueOn, isPastDue, soonText, agoText: null });
  const sample = [
    cardLine('c1', 'Card 1', 19175, Date.UTC(2026, 11, 7), true),
    cardLine('c2', 'Card 2', 17299, Date.UTC(2026, 11, 12), false),
    cardLine('c3', 'Card 3', 12000, Date.UTC(2027, 0, 20), false),
    cardLine('c4', 'Card 4', 24026, Date.UTC(2027, 0, 25), false),
  ];
  const cardsOf = (dueIds: string[]) =>
    card({
      cards: sample,
      needs: dueIds.map((id) => ({
        kind: 'card' as const,
        id,
        name: id,
        when: 'x',
      })),
    }).sections.find(({ id }) => id === 'cards');
  const twoDue = cardsOf(['c1', 'c2']);
  assert.equal(twoDue?.header, 'Cards · $725 owed');
  assert.equal(
    twoDue?.body,
    '$191.75 · Card 1 · was due Dec 7th\n$172.99 · Card 2 · due Dec 12th',
    'only the cards Needs you lists, in its order, amount first',
  );
  assert.equal(
    cardsOf(['c2', 'c1'])?.body.startsWith('$172.99'),
    true,
    'the order is the Needs you order',
  );
  assert.equal(cardsOf([])?.body, 'Nothing due right now');
  const dueWithNoBalance = card({
    cards: [],
    needs: [{ kind: 'card', id: 'gone', name: 'Visa', when: 'due tomorrow' }],
  }).sections.find(({ id }) => id === 'cards');
  assert.equal(
    dueWithNoBalance?.body,
    'Visa due tomorrow',
    'a card Needs you lists is on the back even with no balance line of its own',
  );
  const manyDue = Array.from({ length: 30 }, (_, index) =>
    cardLine(
      `m${index}`,
      `Long card name number ${index}`,
      123456,
      Date.UTC(2027, 8, 30),
      false,
    ),
  );
  const capped = card({
    cards: manyDue,
    needs: manyDue.map(({ id }) => ({
      kind: 'card' as const,
      id,
      name: id,
      when: 'x',
    })),
  }).sections.find(({ id }) => id === 'cards');
  assert.ok((capped?.body.length ?? 999) <= 500);
  assert.match(capped?.body ?? '', /\nand \d+ more$/);
  assert.ok(
    !card({ isTracking: false }).sections.some(({ id }) => id === 'cards'),
  );

  assert.deepEqual(twoDue?.rows, [
    {
      label: 'Card 1',
      amount: '$191.75',
      note: 'was due Dec 7th',
      isOver: false,
      isSoon: true,
    },
    {
      label: 'Card 2',
      amount: '$172.99',
      note: 'due Dec 12th',
      isOver: false,
      isSoon: false,
    },
  ]);
  const soon = card({
    cards: [
      cardLine(
        's1',
        'Card 5',
        5000,
        Date.UTC(2026, 11, 10),
        false,
        'due in 2 days',
      ),
    ],
    needs: [{ kind: 'card', id: 's1', name: 'Card 5', when: 'due in 2 days' }],
  }).sections.find(({ id }) => id === 'cards');
  assert.deepEqual(
    soon?.rows,
    [
      {
        label: 'Card 5',
        amount: '$50',
        note: 'due in 2 days',
        isOver: false,
        isSoon: true,
      },
    ],
    'a card due within 3 days says so in words and stands out',
  );
  assert.equal(twoDue?.title, 'Cards');
  assert.equal(twoDue?.total, '$725 owed');
  assert.deepEqual(cardsOf([])?.rows, [
    {
      label: 'Nothing due right now',
      amount: null,
      note: null,
      isOver: false,
      isSoon: false,
    },
  ]);
  assert.equal(
    capped?.rows.at(-1)?.amount,
    null,
    'the "and N more" row has no amount',
  );
  assert.match(capped?.rows.at(-1)?.label ?? '', /^and \d+ more$/);
  const backOf = (over: Parameters<typeof card>[0], id: string) =>
    card(over).sections.find((entry) => entry.id === id);
  const moneyBack = backOf(
    {
      accounts: [
        { id: 'a', name: 'A', cents: 1 },
        { id: 'b', name: 'B', cents: 1 },
        { id: 'c', name: 'C', cents: 1 },
      ],
    },
    'allMoney',
  );
  assert.deepEqual(moneyBack?.rows, [
    {
      label: '3 accounts',
      amount: '$5,000.00',
      note: null,
      isOver: false,
      isSoon: false,
    },
  ]);
  assert.equal(moneyBack?.total, null);
  assert.equal(moneyBack?.header, 'All money');
  assert.deepEqual(
    backOf(
      {
        freeToSpend: { kind: 'unknown' },
        accounts: [{ id: 'a', name: 'A', cents: 1 }],
      },
      'allMoney',
    )?.rows,
    [
      {
        label: '1 account',
        amount: null,
        note: null,
        isOver: false,
        isSoon: false,
      },
    ],
  );
  assert.deepEqual(
    backOf({ accounts: [] }, 'allMoney')?.rows.map(({ label, amount }) => [
      label,
      amount,
    ]),
    [['', '$5,000.00']],
  );
  const envelopesBack = backOf(
    {
      others: [
        { id: 'a', name: 'Savings', cents: 0 },
        { id: 'b', name: 'Gifts', cents: 4150 },
        { id: 'c', name: 'Everyday spending', cents: -10610 },
        { id: 'd', name: 'Coffee', cents: 0 },
        { id: 'e', name: 'Travel', cents: 0 },
        { id: 'f', name: 'Fun', cents: 0 },
      ],
    },
    'otherEnvelopes',
  );
  assert.deepEqual(envelopesBack?.rows, [
    {
      label: 'Everyday spending',
      amount: '−$106.10',
      note: null,
      isOver: true,
      isSoon: false,
    },
    {
      label: 'Gifts',
      amount: '$41.50',
      note: null,
      isOver: false,
      isSoon: false,
    },
    {
      label: 'Savings and 3 more',
      amount: '$0',
      note: null,
      isOver: false,
      isSoon: false,
    },
  ]);
  const incomeBack = (low: number, high: number) =>
    backOf(
      {
        nextIncome: {
          on: Date.UTC(2026, 11, 13),
          lowCents: low,
          highCents: high,
          pickedCents: low,
        },
      },
      'nextIncome',
    );
  assert.deepEqual(incomeBack(214000, 214000)?.rows, [
    {
      label: 'Sun, Dec 13th',
      amount: '$2,140',
      note: null,
      isOver: false,
      isSoon: false,
    },
  ]);
  assert.equal(incomeBack(200000, 220000)?.rows[0]?.amount, '$2,000 to $2,200');
}

{
  const envelopes = Array.from({ length: 10 }, (_, index) => ({
    id: `e${index}`,
    name: `Envelope ${index}`,
    cents: 100,
  }));
  const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);
  const none = pickWalletFront(envelopes, []);
  assert.deepEqual(ids(none.pinned), ['e0', 'e1', 'e2', 'e3'], '0 pins fill 4');
  const two = pickWalletFront(envelopes, ['e5', 'e0']);
  assert.deepEqual(
    ids(two.pinned),
    ['e5', 'e0', 'e1', 'e2'],
    '2 pins, then plan order',
  );
  const five = pickWalletFront(envelopes, [
    'e9',
    'e8',
    'e7',
    'e6',
    'e5',
    'gone',
  ]);
  assert.deepEqual(
    ids(five.pinned),
    ['e9', 'e8', 'e7', 'e6'],
    'at most 4 pins',
  );
  const dupes = pickWalletFront(envelopes, ['e2', 'e2']);
  assert.deepEqual(
    ids(dupes.pinned),
    ['e2', 'e0', 'e1', 'e3'],
    'no duplicates',
  );
  [none, two, five, dupes].forEach(({ pinned, others }) => {
    assert.equal(new Set([...ids(pinned), ...ids(others)]).size, 10);
    assert.equal(pinned.length, 4);
  });
  assert.equal(pickWalletFront(envelopes.slice(0, 2), []).pinned.length, 2);

  const full = {
    ...pickWalletFront(envelopes, ['e3']),
    currency: 'USD',
    zone: 'UTC',
    now: Date.UTC(2026, 11, 10, 22, 9),
    isTracking: true,
    freeToSpend: { kind: 'amount', cents: 12345 },
    moneyOnHandCents: 500000,
    newPurchases: 3,
    needs: Array.from({ length: 7 }, (_, index) => ({
      kind: 'bill' as const,
      id: `b${index}`,
      name: `Bill ${index}`,
      when: 'due today',
    })),
    cards: [
      {
        id: 'c',
        name: 'Sapphire',
        owedCents: 4000,
        dueOn: null,
        isPastDue: false,
        soonText: null,
        agoText: null,
      },
    ],
    accounts: [{ id: 'a', name: 'Checking', cents: 100000 }],
    nextIncome: {
      on: Date.UTC(2026, 11, 12),
      lowCents: 100,
      highCents: 200,
      pickedCents: 100,
    },
  } as const;
  const text = describeWalletCard(full);
  assert.match(
    text.footer,
    /^Updated 10:09 PM$/,
    'the footer is only the time',
  );
  assert.deepEqual(
    ids(text.sections),
    [...WALLET_BACK_SECTION_IDS],
    'the fullest back lists every section, in the details order',
  );
  assert.equal(text.sections[1]?.body, '$5,000.00 across 1 account');
  assert.ok(
    text.sections.every(({ header }) => header.length <= 35),
    "every heading fits Google's 35 characters",
  );
  assert.ok(
    text.sections.every(({ body }) => body.length <= 500),
    "every body fits Google's 500 characters",
  );
  const backIdsOf = new Set(WALLET_BACK_SECTION_IDS as readonly string[]);
  const object = buildRunwayCard({ ...full, objectId: 'o', classId: 'c' });
  const modules = object.textModulesData as { id: string }[];
  assert.ok(
    modules.length <= MAX_WALLET_TEXT_MODULES,
    `the fullest card has ${modules.length} text modules`,
  );
  assert.equal(modules.length, 10);
  assert.equal(new Set(ids(modules)).size, modules.length);

  const pictured = buildRunwayCard(
    { ...full, objectId: 'o', classId: 'c' },
    { uri: 'https://example.test/back.png' },
  ) as unknown as {
    textModulesData: { id: string }[];
    imageModulesData: {
      id: string;
      mainImage: {
        sourceUri: { uri: string };
        contentDescription: { defaultValue: { value: string } };
      };
    }[];
  };
  assert.ok(
    pictured.textModulesData.every(({ id }) => !backIdsOf.has(id)),
    'a card with a picture carries none of the back text modules',
  );
  assert.equal(pictured.imageModulesData[0]?.id, 'back');
  assert.equal(
    pictured.imageModulesData[0]?.mainImage.sourceUri.uri,
    'https://example.test/back.png',
  );
  assert.equal(
    pictured.imageModulesData[0]?.mainImage.contentDescription.defaultValue
      .value,
    walletBackText(text.sections),
  );
  assert.deepEqual(
    (object as unknown as { imageModulesData: unknown[] }).imageModulesData,
    [],
    'a card with no picture yet clears the image module and keeps the text',
  );
  const html = walletBackHtml([
    {
      title: 'Cards',
      total: '$1 owed',
      rows: [
        {
          label: '<b>"Ann" & co</b>',
          amount: '$1',
          note: null,
          isOver: true,
          isSoon: false,
        },
      ],
    },
  ]);
  assert.ok(!html.includes('<b>'), 'a name is escaped');
  assert.ok(html.includes('&lt;b&gt;&quot;Ann&quot; &amp; co'));
  assert.ok(!/https?:\/\//.test(html), 'the back loads nothing remote');
  const soonHtml = walletBackHtml([
    {
      title: 'Cards',
      total: null,
      rows: [
        {
          label: 'Card 5',
          amount: '$50',
          note: 'due in 2 days',
          isOver: false,
          isSoon: true,
        },
      ],
    },
  ]);
  assert.ok(
    soonHtml.includes('<span class="note soon">due in 2 days</span>'),
    'a note due soon is drawn to stand out',
  );
  assert.ok(html.includes('<span class="label">') && !html.includes(' soon"'));
  assert.deepEqual(
    backImageModule('https://example.test/b.png', 'Cards'),
    pictured.imageModulesData[0] && {
      ...pictured.imageModulesData[0],
      mainImage: {
        sourceUri: { uri: 'https://example.test/b.png' },
        contentDescription: {
          ...pictured.imageModulesData[0].mainImage.contentDescription,
          defaultValue: {
            ...pictured.imageModulesData[0].mainImage.contentDescription
              .defaultValue,
            value: 'Cards',
          },
        },
      },
    },
    'the drawing swaps in the same module the card sends',
  );
  assert.equal(walletBackHash(text.sections), walletBackHash(text.sections));
  const plainRows = [
    {
      title: 'A',
      total: null,
      rows: [
        { label: 'x', amount: null, note: null, isOver: false, isSoon: null },
      ],
    },
  ];
  assert.equal(
    walletBackHash(plainRows),
    walletBackHash([
      { ...plainRows[0], rows: [{ ...plainRows[0].rows[0], isSoon: false }] },
    ]),
    'a row not due soon hashes as before, so no back is redrawn for the new flag',
  );
  assert.notEqual(
    walletBackHash(plainRows),
    walletBackHash([
      { ...plainRows[0], rows: [{ ...plainRows[0].rows[0], isSoon: true }] },
    ]),
  );
  assert.notEqual(
    walletBackHash(text.sections),
    walletBackHash(text.sections.slice(1)),
  );

  const template = (
    buildRunwayCardClass('k').classTemplateInfo as {
      detailsTemplateOverride: {
        detailsItemInfos: {
          item: { firstValue: { fields: { fieldPath: string }[] } };
        }[];
      };
    }
  ).detailsTemplateOverride.detailsItemInfos.map(
    ({ item }) => item.firstValue.fields[0].fieldPath,
  );
  assert.deepEqual(template, [
    "object.imageModulesData['back']",
    ...WALLET_BACK_SECTION_IDS.map((id) => `object.textModulesData['${id}']`),
    ...WALLET_LINK_IDS.map((id) => `object.linksModuleData.uris['${id}']`),
  ]);
  assert.ok(
    modules.every(
      ({ id }) =>
        backIdsOf.has(id) === template.some((path) => path.includes(`'${id}'`)),
    ),
    'the front modules are not on the back',
  );
  assert.ok(
    text.links.every(({ id }) => WALLET_LINK_IDS.includes(id)),
    'every link the card carries is one the back lists',
  );
}

console.log('runway card due: ok');
