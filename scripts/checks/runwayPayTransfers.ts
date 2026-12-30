import assert from 'node:assert/strict';

import type { AccountMove } from '../../src/apps/runway/engine/moves.ts';
import {
  getPayTransfers,
  type PayTransfersInput,
} from '../../src/apps/runway/engine/payTransfers.ts';
import {
  findCodesIn,
  getTransferCode,
} from '../../src/apps/runway/engine/transferCodes.ts';

const account = (
  id: string,
  holds: string[] = [],
  isPullAccount = false,
  institution = 'Capital One',
) => ({
  id,
  holds,
  updatedAt: 1,
  isPullAccount,
  institution,
});
const route = (fromAccountId: string, toAccountId: string) => ({
  fromAccountId,
  toAccountId,
});
const move = (
  accountId: string,
  items: { id: string; name: string; cents: number }[],
  balanceCents: number | null = null,
): AccountMove => {
  const pullsCents = items.reduce((sum, item) => sum + item.cents, 0);
  return {
    accountId,
    fromAccountId: 'a',
    byOn: 100,
    pullsCents,
    balanceCents,
    moveCents: Math.max(0, pullsCents - (balanceCents ?? 0)),
    items: items.map((item) => ({
      kind: 'bill' as const,
      dueOn: 100,
      ...item,
    })),
  };
};

const base: PayTransfersInput = {
  dayKey: 'pay_1',
  accounts: [account('a'), account('b', [], true), account('w', ['trip'])],
  routes: [route('a', 'b'), route('b', 'w')],
  landingAccountId: 'a',
  mainAccountId: 'a',
  moves: [],
  windowBillPayFrom: new Map(),
  lines: [],
  freeToSpendCents: 0,
  accountNameById: { a: 'A', b: 'B', w: 'Wealthfront' },
};

const chained = getPayTransfers({
  ...base,
  moves: [move('b', [{ id: 'phone', name: 'Phone', cents: 6000 }])],
  lines: [
    { itemId: 'trip', name: 'Trip', cents: 5000 },
    { itemId: 'rent', name: 'Rent', cents: 9000 },
  ],
  freeToSpendCents: 2500,
});
assert.deepEqual(
  chained.transfers.map((t) => [
    t.lineId,
    t.fromAccountId,
    t.toAccountId,
    t.cents,
  ]),
  [
    ['move:b', 'a', 'b', 11000],
    ['move:b>w', 'b', 'w', 5000],
  ],
  'A to B to C chains, and a hop from the landing account keeps the old tick id',
);
assert.deepEqual(
  chained.transfers[0].parts.map((p) => [p.name, p.cents, p.finalAccountId]),
  [
    ['Phone', 6000, 'b'],
    ['Trip', 5000, 'w'],
  ],
);
assert.equal(chained.transfers[0].byOn, 100);
assert.equal(chained.transfers[1].byOn, null);
assert.deepEqual(
  chained.stays?.items.map((i) => [i.itemId, i.cents]),
  [
    ['rent', 9000],
    [null, 2500],
  ],
  'unplaced lines fall back to main and Free to Spend stays',
);
assert.equal(chained.stays?.totalCents, 11500);

const covered = getPayTransfers({
  ...base,
  accounts: [account('a'), account('b', ['phone'], true)],
  moves: [move('b', [{ id: 'phone', name: 'Phone', cents: 6000 }])],
  windowBillPayFrom: new Map([['phone', null]]),
  lines: [{ itemId: 'phone', name: 'Phone', cents: 6000 }],
});
assert.equal(
  covered.transfers.length,
  1,
  'a bill pulled in window is counted once',
);
assert.equal(covered.transfers[0].cents, 6000);

const keptElsewhere = getPayTransfers({
  ...base,
  accounts: [account('a'), account('b', [], true), account('c', ['phone'])],
  routes: [route('a', 'b'), route('a', 'c')],
  moves: [move('b', [{ id: 'phone', name: 'Phone', cents: 6000 }])],
  windowBillPayFrom: new Map([['phone', 'b']]),
  lines: [{ itemId: 'phone', name: 'Phone', cents: 6000 }],
});
assert.deepEqual(
  keptElsewhere.transfers.map((transfer) => transfer.toAccountId),
  ['b'],
  'a bill pulled from one account and kept in another is asked for once',
);

const paidFromLanding = getPayTransfers({
  ...base,
  accounts: [account('a', [], true), account('c', ['rent'])],
  routes: [route('a', 'c')],
  windowBillPayFrom: new Map([['rent', 'a']]),
  lines: [{ itemId: 'rent', name: 'Rent', cents: 9000 }],
});
assert.equal(paidFromLanding.transfers.length, 0);
assert.equal(
  paidFromLanding.stays?.totalCents,
  9000,
  'a bill the landing account pays stays there and says so',
);

// Rent is kept in a and paid from b: the transfer takes this pay's share and what a held before.
const leavingRent = (balanceCents: number | null) =>
  getPayTransfers({
    ...base,
    accounts: [account('a', ['rent']), account('b', [], true)],
    moves: [
      move('b', [{ id: 'rent', name: 'Rent', cents: 125_000 }], balanceCents),
    ],
    windowBillPayFrom: new Map([['rent', 'b']]),
    lines: [
      { itemId: 'rent', name: 'Rent', cents: 62_500 },
      { itemId: 'gym', name: 'Gym', cents: 2_000 },
    ],
  }).stays?.items.map((item) => [item.itemId, item.cents]);
assert.deepEqual(
  leavingRent(null),
  [['gym', 2_000]],
  'a bill the same list sends away is not also said to stay',
);
assert.deepEqual(
  leavingRent(125_000),
  [
    ['rent', 62_500],
    ['gym', 2_000],
  ],
  'and stays when nothing has to be sent',
);

const freeToMain = getPayTransfers({
  ...base,
  mainAccountId: 'b',
  freeToSpendCents: 2500,
});
assert.deepEqual(
  freeToMain.transfers.map((transfer) => [
    transfer.toAccountId,
    transfer.cents,
  ]),
  [['b', 2500]],
  'Free to Spend goes on to a main account the pay did not land in',
);
assert.equal(freeToMain.stays?.totalCents, 0);

const balanced = getPayTransfers({
  ...base,
  moves: [
    move(
      'b',
      [
        { id: 'x', name: 'X', cents: 4000 },
        { id: 'y', name: 'Y', cents: 3000 },
      ],
      5000,
    ),
  ],
});
assert.equal(
  balanced.transfers[0].cents,
  2000,
  'a balance covers the earliest first',
);
assert.deepEqual(
  balanced.transfers[0].parts.map((p) => [p.name, p.cents]),
  [['Y', 2000]],
);

const unrouted = getPayTransfers({
  ...base,
  routes: [],
  lines: [{ itemId: 'trip', name: 'Trip', cents: 5000 }],
});
assert.deepEqual(
  unrouted.transfers.map((t) => [t.fromAccountId, t.toAccountId, t.isUnrouted]),
  [['a', 'w', true]],
);

const same = getPayTransfers({
  ...base,
  lines: [{ itemId: 'rent', name: 'Rent', cents: 9000 }],
});
assert.deepEqual(
  same.transfers,
  [],
  'money kept where it landed is no transfer',
);

const none = getPayTransfers({
  ...base,
  landingAccountId: null,
  moves: [move('b', [{ id: 'phone', name: 'Phone', cents: 6000 }])],
});
assert.equal(none.stays, null);
assert.equal(none.transfers[0].fromAccountId, null);
assert.equal(none.transfers[0].lineId, 'move:b');

const code = getTransferCode('pay_1', 'a', 'b');
assert.match(code, /^RW-[2-9A-HJKMNP-Z]{4}$/);
assert.equal(code, getTransferCode('pay_1', 'a', 'b'), 'deterministic');
assert.notEqual(code, getTransferCode('pay_2', 'a', 'b'));
assert.notEqual(code, getTransferCode('pay_1', 'b', 'a'));
assert.equal(chained.transfers[0].code, getTransferCode('pay_1', 'a', 'b'));

assert.deepEqual(findCodesIn(`Xfer ${code} rent`), [code]);
assert.deepEqual(findCodesIn(code.toLowerCase().replace('-', '')), [code]);
assert.deepEqual(
  findCodesIn(code.toLowerCase().replace('-', ' ')),
  [code],
  'a space for the dash',
);
assert.deepEqual(findCodesIn(`${code} ${code}`), [code], 'each once');
assert.deepEqual(findCodesIn('RW-0O1I'), [], 'look-alikes are never in a code');
assert.deepEqual(findCodesIn('NEWARK K7P2'), []);

const crossBank = getPayTransfers({
  ...base,
  accounts: [
    account('a'),
    account('b', [], true),
    account('x', [], true, 'Wealthfront'),
  ],
  routes: [route('a', 'b'), route('b', 'x')],
  moves: [move('x', [{ id: 'phone', name: 'Phone', cents: 6000 }])],
});
assert.deepEqual(
  crossBank.transfers.map((hop) => [hop.fromAccountId, hop.toAccountId]),
  [
    ['a', 'b'],
    ['b', 'x'],
  ],
);
assert.equal(crossBank.transfers[0].code, getTransferCode('pay_1', 'a', 'b'));
assert.equal(crossBank.transfers[1].code, null, 'between banks takes no memo');
assert.equal(crossBank.transfers[1].cents, 6000, 'the hop is still listed');

console.log('runway pay transfers: ok');
