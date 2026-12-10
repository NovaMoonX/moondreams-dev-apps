import assert from 'node:assert/strict';

import {
  getBankDueState,
  getDueCards,
  getStatementLeft,
} from '../../src/apps/runway/engine/cards.ts';
import { getBankDueByCard } from '../../src/apps/runway/engine/moveTick.ts';
import { getWalletCardName } from '../../src/apps/runway/engine/needsYou.ts';
import type {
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

console.log('runway card due: ok');
