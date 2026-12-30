import assert from 'node:assert/strict';

import { rankBillPayments } from '../../src/apps/runway/engine/autoPay.ts';
import {
  getChargeDueWindow,
  toChargePreset,
} from '../../src/apps/runway/utils/billPreset.ts';
import type { OpenPurchase } from '../../src/apps/runway/types.ts';

const utc = (month: number, day: number) => Date.UTC(2026, month - 1, day);
const chargedOn = utc(12, 10);

const window = getChargeDueWindow(chargedOn, null);
const isPickable = (dueOn: number) =>
  rankBillPayments({
    charge: { amountCents: 500, date: chargedOn },
    bills: [
      {
        id: 'bill',
        name: 'Bill',
        paysItself: false,
        since: 0,
        cardId: null,
        accountId: null,
        merchantKeys: [],
        sourceKeys: [],
        undoneDueOn: [],
        payments: [
          { dueOn, payOn: dueOn, lowCents: 500, highCents: 500, paid: null },
        ],
      },
    ],
    matched: new Set(),
  }).length === 1;

for (const [dueOn, isInside] of [
  [window.from - 86_400_000, false],
  [window.from, true],
  [window.to, true],
  [window.to + 86_400_000, false],
] as const) {
  assert.equal(
    isPickable(dueOn),
    isInside,
    'a new bill takes the due days an existing bill could be picked by',
  );
}

assert.equal(
  getChargeDueWindow(chargedOn, utc(12, 5)).from,
  utc(12, 5),
  'a charge inside the plan takes no due day before the plan began',
);
assert.equal(
  getChargeDueWindow(chargedOn, utc(12, 20)).from,
  window.from,
  'a charge from before the plan keeps the whole window',
);

const charge = {
  amountCents: 1234,
  date: chargedOn,
  label: '  ',
  merchant: 'Mint Mobile',
} as OpenPurchase;
assert.equal(toChargePreset(charge).name, 'Mint Mobile');
assert.equal(toChargePreset({ ...charge, label: 'Phone' }).name, 'Phone');
assert.equal(toChargePreset(charge).dueOn, chargedOn);

console.log('runway bill-from-charge checks passed');
