import assert from 'node:assert/strict';

import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import {
  getAccountMoves,
  type AccountMovesInput,
  type CardMoveInput,
} from '../../src/apps/runway/engine/moves.ts';
import { getPayTransfers } from '../../src/apps/runway/engine/payTransfers.ts';
import { getCardMoveCode } from '../../src/apps/runway/engine/cardMoveCodes.ts';
import { getLandedRecordIds } from '../../src/apps/runway/engine/ownAccountMoves.ts';
import {
  getOpenMoveCents,
  pruneCardMoves,
} from '../../src/apps/runway/utils/cardMoveRecords.ts';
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
      institution: 'Capital One',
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

assert.equal(describeMoveEnvelopes(['A', 'B', 'C']), 'A, B and C');
assert.equal(describeMoveEnvelopes(['A']), 'A');
assert.equal(
  describeMoveEnvelopes(['Gifts', 'Gas'], true),
  'Gifts, Gas and other charges',
);
assert.equal(
  describeMoveEnvelopes(['A', 'B', 'C'], true),
  'A, B, C and 1 more',
);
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

const key = {
  cardId: 'venture',
  dueOn: utc(20),
  fromAccountId: 'c',
  toAccountId: 'b',
};
const record = (cents: number, dueOn = utc(20), id = String(cents)) => ({
  id,
  ...key,
  dueOn,
  cents,
  movedOn: utc(14),
  createdAt: 1,
});
assert.equal(getOpenMoveCents(42_000, [], key), 42_000, 'nothing recorded');
assert.equal(
  getOpenMoveCents(42_000, [record(10_000)], key),
  32_000,
  'a partial record leaves the rest open',
);
assert.equal(
  getOpenMoveCents(42_000, [record(10_000), record(20_000)], key),
  12_000,
  'two records, a move 6 days out and another 2 days out, add up',
);
assert.equal(
  getOpenMoveCents(42_000, [record(50_000)], key),
  0,
  'a record bigger than the need leaves nothing, never below 0',
);
assert.equal(
  getOpenMoveCents(42_000, [record(10_000, utc(21))], key),
  42_000,
  "a record for another due day isn't counted",
);
assert.equal(
  getOpenMoveCents(42_000, [{ ...record(10_000), fromAccountId: 'a' }], key),
  42_000,
  "a record from another account isn't counted",
);
const pruned = pruneCardMoves(
  {
    records: [record(1, utc(1)), record(2, utc(20))],
    done: [
      { cardId: 'venture', dueOn: utc(1) },
      { cardId: 'venture', dueOn: utc(20) },
    ],
  },
  utc(20) + 70 * DAY_MS,
);
assert.deepEqual(
  [pruned.records.length, pruned.done.length],
  [0, 0],
  'moves more than 60 days past their due day are dropped',
);
assert.deepEqual(
  pruneCardMoves(null, utc(20)),
  { records: [], done: [] },
  'a plan sealed before it existed reads as empty',
);
console.log('runway card moves: recorded amounts ok');

const bankMove = (cents: number, on: number, fromAccountId = 'c') => ({
  fromAccountId,
  toAccountId: 'b',
  cents,
  on,
});
const landedOf = (
  records: ReturnType<typeof record>[],
  moves = [bankMove(10_000, utc(15))],
) => [...getLandedRecordIds(records, moves, [])];
assert.deepEqual(
  landedOf([record(10_000)]),
  ['10000'],
  'a matching bank move lands it',
);
assert.deepEqual(
  landedOf([record(10_000)], [bankMove(10_000, utc(15), 'a')]),
  [],
  'wrong route',
);
assert.deepEqual(
  landedOf([record(10_000)], [bankMove(9_000, utc(15))]),
  [],
  'amount differs',
);
assert.deepEqual(
  landedOf([record(10_000)], [bankMove(10_000, utc(28))]),
  ['10000'],
  'a bank move paired two weeks late still lands it, so it never subtracts twice',
);
assert.deepEqual(
  landedOf([record(10_000)], [bankMove(10_000, utc(13))]),
  [],
  'the same transfer the day before is an earlier one, not this move',
);
assert.deepEqual(
  landedOf([record(10_000, utc(20), 'x'), record(10_000, utc(20), 'y')]),
  ['x'],
  'one bank move lands one record, the oldest first',
);
assert.equal(
  getOpenMoveCents(42_000, [record(10_000)], key, new Set(['10000'])),
  42_000,
  'a landed record no longer subtracts',
);
console.log('runway card moves: landed records ok');

const banked = (id: string, institution: string) => ({ id, institution });
const sameBank = [banked('c', 'Chase'), banked('b', 'chase')];
const otherBanks = [banked('c', 'Chase'), banked('b', 'Ally')];
const route = { fromAccountId: 'c', toAccountId: 'b' };
const code = getCardMoveCode('venture', utc(20), route, sameBank);
assert.match(
  code ?? '',
  /^RW-[2-9A-Z]{4}$/,
  'a code between two accounts at one bank',
);
assert.equal(
  getCardMoveCode('venture', utc(20), route, sameBank),
  code,
  'the same on every device',
);
assert.notEqual(
  getCardMoveCode('venture', utc(21), route, sameBank),
  code,
  'a new due day, a new code',
);
assert.notEqual(
  getCardMoveCode('other', utc(20), route, sameBank),
  code,
  'another card, another code',
);
assert.equal(
  getCardMoveCode('venture', utc(20), route, otherBanks),
  null,
  'no code between banks',
);

const textMove = (text: string, cents = 10_000, on = utc(15)) => ({
  ...bankMove(cents, on),
  text,
});
assert.deepEqual(
  [
    ...getLandedRecordIds(
      [record(10_000)],
      [textMove(`Transfer ${code}`, 7_700)],
      sameBank,
    ),
  ],
  ['10000'],
  'a transfer carrying the code lands it, whatever the amount',
);
assert.deepEqual(
  [
    ...getLandedRecordIds(
      [record(10_000)],
      [textMove('Transfer RW-ZZZZ')],
      sameBank,
    ),
  ],
  [],
  "a transfer carrying another move's code is never matched by route",
);
assert.deepEqual(
  [...getLandedRecordIds([record(10_000)], [textMove('Transfer')], sameBank)],
  ['10000'],
  'with no code, route and amount still land it',
);
assert.deepEqual(
  [
    ...getLandedRecordIds(
      [record(10_000, utc(20), 'x'), record(10_000, utc(20), 'y')],
      [textMove('plain'), textMove(`pay ${code}`)],
      sameBank,
    ),
  ],
  ['x', 'y'],
  'the code finds its transfer first; the plain one lands the other',
);
assert.deepEqual(
  [
    ...getLandedRecordIds(
      [record(10_000)],
      [textMove(`Transfer ${code}`)],
      otherBanks,
    ),
  ],
  [],
  'between banks the code means nothing, and a coded transfer is not matched by route',
);
console.log('runway card moves: codes ok');
