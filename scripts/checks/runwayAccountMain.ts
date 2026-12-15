import assert from 'node:assert/strict';

import {
  getAccountBreakdown,
  getKeptInAccountId,
  getMainAccountId,
  isKeptInChosen,
} from '../../src/apps/runway/engine/accounts.ts';

const open = [{ id: 'a' }, { id: 'b' }];

assert.equal(getMainAccountId('b', open, []), 'b', 'a saved open id wins');
assert.equal(
  getMainAccountId('gone', open, [{ accountId: 'a' }, { accountId: 'a' }]),
  'a',
  'a saved id that is not open falls to the pay lines',
);
assert.equal(
  getMainAccountId(null, open, [{ accountId: 'a' }, { accountId: 'b' }]),
  null,
  'pay lines that disagree choose nothing',
);
assert.equal(getMainAccountId(null, [{ id: 'a' }], []), 'a');
assert.equal(getMainAccountId(null, open, [{ accountId: null }]), null);

const accounts = [
  { id: 'a', holds: ['bill1'], updatedAt: 1 },
  { id: 'b', holds: [], updatedAt: 2 },
];
assert.equal(getKeptInAccountId('bill1', accounts, 'b'), 'a');
assert.equal(getKeptInAccountId('goal1', accounts, 'b'), 'b');
assert.equal(getKeptInAccountId('goal1', accounts, null), null);
assert.equal(isKeptInChosen('bill1', accounts), true);
assert.equal(isKeptInChosen('goal1', accounts), false);

const main = getAccountBreakdown({
  account: { id: 'b', balanceCents: 100_000 },
  held: [],
  isMain: true,
  openItems: [
    { id: 'bill1', cents: 40_000 },
    { id: 'goal1', cents: 30_000 },
    { id: 'env1', cents: 0 },
  ],
  holderById: { bill1: 'a' },
  freeToSpendCents: 20_000,
});
assert.deepEqual(main.counted, [{ id: 'goal1', cents: 30_000 }]);
assert.equal(main.notExplainedCents, 50_000);

const other = getAccountBreakdown({
  account: { id: 'a', balanceCents: 30_000 },
  held: [{ id: 'bill1', cents: 40_000 }],
  isMain: false,
  openItems: [],
  holderById: { bill1: 'a' },
  freeToSpendCents: 20_000,
});
assert.equal(other.freeToSpendCents, null);
assert.equal(other.notExplainedCents, -10_000);
assert.equal(
  getAccountBreakdown({
    account: { id: 'a', balanceCents: null },
    held: [],
    isMain: true,
    openItems: [],
    holderById: {},
    freeToSpendCents: 1,
  }).notExplainedCents,
  null,
);

console.log('Runway main account: ok');
