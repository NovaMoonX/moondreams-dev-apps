import assert from 'node:assert/strict';

import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import {
  getAccountMoves,
  type AccountMovesInput,
  type CardMoveInput,
} from '../../src/apps/runway/engine/moves.ts';
import { getPayTransfers } from '../../src/apps/runway/engine/payTransfers.ts';
import {
  describeMoveEnvelopes,
  getCardMoveLabel,
} from '../../src/apps/runway/utils/cardMoveText.ts';

const utc = (day: number) => Date.UTC(2026, 10, day);
const account = (id: string, isPullAccount = false) =>
  ({
    id,
    name: id,
    archivedAt: null,
    isPullAccount,
    balanceCents: null,
    balanceOn: null,
    holds: [],
    updatedAt: 1,
  }) as unknown as AccountMovesInput['accounts'][number];
const accounts = [account('a'), account('b', true), account('c'), account('d')];
const dayOn = utc(5);
const card = {
  id: 'venture',
  name: 'Venture X',
  dueOn: utc(20),
  cents: 10_000,
  payFromAccountId: 'b',
};
const bill = {
  id: 'phone',
  name: 'Phone',
  dueOn: utc(12),
  cents: 8_000,
  paidByCardId: null,
  accountId: 'b',
};
const run = (cardMoves?: readonly CardMoveInput[]) =>
  getAccountMoves({
    accounts,
    dayOn,
    nextIncomeOn: utc(30),
    payAccountId: 'a',
    today: dayOn,
    bills: [bill],
    cards: [card],
    cardMoves,
  });
const toTransfers = (moves: ReturnType<typeof run>) =>
  getPayTransfers({
    dayKey: 'pay_1',
    accounts: accounts.map((entry) => ({
      id: entry.id,
      holds: [],
      updatedAt: 1,
      isPullAccount: entry.isPullAccount,
    })),
    routes: [],
    landingAccountId: 'a',
    mainAccountId: 'a',
    moves,
    windowBillPayFrom: new Map(),
    lines: [],
    freeToSpendCents: 0,
    accountNameById: {},
  }).transfers;
const move = (
  fromAccountId: string,
  cents: number,
  label = 'Venture X: Groceries',
): CardMoveInput => ({
  cardId: 'venture',
  label,
  fromAccountId,
  toAccountId: 'b',
  cents,
});

const below = toTransfers(run());
assert.deepEqual(
  below.map((t) => [t.fromAccountId, t.toAccountId, t.cents]),
  [['a', 'b', 18_000]],
  'below Link the bill and the card move from the landing account as a whole',
);

const one = toTransfers(run([move('c', 4_000)]));
assert.deepEqual(
  one.map((t) => [t.lineId, t.fromAccountId, t.toAccountId, t.cents]),
  [
    ['move:b', 'a', 'b', 8_000],
    ['move:c>b', 'c', 'b', 4_000],
  ],
  'a card needs only what waits elsewhere: the bill from the landing account, the card money from where it waits',
);
assert.deepEqual(
  one[1].parts.map((p) => [p.name, p.cents, p.dueOn]),
  [['Venture X: Groceries', 4_000, utc(20)]],
  'the transfer lists its envelopes',
);

const two = toTransfers(
  run([move('c', 4_000), move('d', 2_500, 'Venture X: Dining')]),
);
assert.deepEqual(
  two.map((t) => [t.fromAccountId, t.toAccountId, t.cents]),
  [
    ['a', 'b', 8_000],
    ['c', 'b', 4_000],
    ['d', 'b', 2_500],
  ],
  'several source accounts give one transfer each',
);
assert.equal(new Set(two.map((t) => t.code)).size, 3, 'each has its own code');

const inLanding = toTransfers(run([move('a', 6_000)]));
assert.deepEqual(
  inLanding.map((t) => [t.fromAccountId, t.toAccountId, t.cents]),
  [['a', 'b', 14_000]],
  'money waiting in the landing account joins the one hop from it',
);

assert.deepEqual(
  toTransfers(run([])).map((t) => t.cents),
  [8_000],
  'a card whose envelope sits in the pays-from account needs no move',
);

assert.deepEqual(
  getAccountMoves({
    accounts,
    dayOn,
    nextIncomeOn: utc(30),
    payAccountId: 'a',
    today: dayOn,
    bills: [],
    cards: [{ ...card, dueOn: dayOn + 40 * DAY_MS }],
    cardMoves: [move('c', 4_000)],
  }),
  [],
  'a card due after the window is not moved for yet',
);

assert.equal(describeMoveEnvelopes(['A', 'B', 'C']), 'A, B, C');
assert.equal(
  describeMoveEnvelopes(['A', 'B', 'C', 'D', 'E']),
  'A, B, C and 2 more',
);
assert.equal(getCardMoveLabel('Venture X', []), 'Venture X');
assert.equal(
  getCardMoveLabel('Venture X', ['Groceries']),
  'Venture X: Groceries',
);

console.log('runwayCardMoves: ok');

const freshB = getAccountMoves({
  accounts: accounts.map((entry) =>
    entry.id === 'b'
      ? ({ ...entry, balanceCents: 15_000, balanceOn: dayOn } as typeof entry)
      : entry,
  ),
  dayOn,
  nextIncomeOn: utc(30),
  payAccountId: 'a',
  today: dayOn,
  bills: [bill],
  cards: [card],
  cardMoves: [move('b', 10_000, '')],
});
assert.deepEqual(
  freshB.map((entry) => [
    entry.fromAccountId,
    entry.accountId,
    entry.moveCents,
  ]),
  [['a', 'b', 3_000]],
  "card money already in the pay-from account still counts against its balance, so the bill's move is not under-asked",
);
console.log('runway card moves: pay-from card money ok');
