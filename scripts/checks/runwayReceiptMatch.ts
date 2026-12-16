import assert from 'node:assert/strict';

import {
  findReceiptMatches,
  isClearMatch,
} from '../../src/apps/runway/engine/receiptMatch.ts';
import type { OpenPurchase } from '../../src/apps/runway/types.ts';

const day = (month: number, date: number) => Date.UTC(2026, month - 1, date);
const today = day(12, 16);
const purchase = (
  id: string,
  amountCents: number,
  date: number,
  merchant: string | null,
  bankName: string | null = null,
  extra: Partial<OpenPurchase> = {},
) =>
  ({
    id,
    amountCents,
    date,
    merchant,
    bankName,
    pairedWithId: null,
    category: null,
    ...extra,
  }) as OpenPurchase;

const amazon = purchase('amazon', 2399, day(12, 12), 'AMAZON MKTPL*AB12C');
const target = purchase('target', 2399, day(12, 10), 'Target');
const old = purchase('old', 2399, day(11, 1), 'Amazon');
const other = purchase('other', 1500, day(12, 12), 'Amazon');
const refund = purchase('refund', -2399, day(12, 12), 'Amazon');
const paired = purchase('paired', 2399, day(12, 11), 'Amazon', null, {
  pairedWithId: 'other-side',
});
const cardPayment = purchase('card', 2399, day(12, 11), 'Amazon', null, {
  category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
});
const all = [target, amazon, old, other, refund, paired, cardPayment];

const read = { totalCents: 2399, merchant: 'Amazon.com', day: day(12, 10) };
const found = findReceiptMatches(all, read, today);
assert.deepEqual(
  found.map(({ id }) => id),
  ['amazon', 'target'],
  'same amount near the day, the same store first even with a bank code, never a refund, a move or another amount',
);
assert.equal(
  isClearMatch(found, read),
  false,
  'two purchases of the same amount ask which one',
);
assert.equal(
  isClearMatch(findReceiptMatches([amazon, other], read, today), read),
  true,
  'one same-store purchase of the amount is clear',
);
assert.equal(
  isClearMatch(findReceiptMatches([target], read, today), read),
  false,
  'another store at the same amount is offered, never taken as clear',
);
assert.deepEqual(
  findReceiptMatches(all, { ...read, day: null }, today).map(({ id }) => id),
  ['amazon', 'old', 'target'],
  'with no day read, the last 60 days are searched, the same store first and then the most recent',
);
assert.deepEqual(
  findReceiptMatches(all, { ...read, totalCents: null }, today),
  [],
  'no total, no match',
);
assert.deepEqual(
  findReceiptMatches(
    [purchase('late', 2399, day(12, 30), 'Walmart')],
    { totalCents: 2399, merchant: 'Walmart', day: day(12, 10) },
    today,
  ),
  [],
  'a charge more than two weeks after the receipt is not it',
);

const depotRead = { totalCents: 4500, merchant: 'Home Depot', day: day(12, 10) };
assert.equal(
  isClearMatch(
    findReceiptMatches(
      [purchase('goods', 4500, day(12, 10), 'Home Goods')],
      depotRead,
      today,
    ),
    depotRead,
  ),
  false,
  'two full names that share only a first word are different stores',
);
assert.equal(
  isClearMatch(
    findReceiptMatches(
      [purchase('depot', 4500, day(12, 11), 'HOME DEPOT #4410')],
      depotRead,
      today,
    ),
    depotRead,
  ),
  true,
  'the same store with the bank\'s store number is clear',
);

const oneWordRead = { totalCents: 1250, merchant: 'Starbucks', day: day(12, 10) };
assert.equal(
  isClearMatch(
    findReceiptMatches(
      [purchase('sbux', 1250, day(12, 10), 'STARBUCKS COFFEE 0123')],
      oneWordRead,
      today,
    ),
    oneWordRead,
  ),
  true,
  'a one-word store name matches the bank\'s longer name',
);

console.log('Runway receipt matching: ok');
