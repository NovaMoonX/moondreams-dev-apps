import assert from 'node:assert/strict';

import {
  borrowPurchaseBrand,
  getSyncedBrandsByKey,
} from '../../src/apps/runway/engine/purchaseBrands.ts';
import type { OpenPurchase } from '../../src/apps/runway/types.ts';

const charge = (id: string, extra: Record<string, unknown>): OpenPurchase =>
  ({
    id,
    date: 10,
    createdAt: 10,
    source: 'link',
    merchant: null,
    bankName: null,
    merchantLogo: null,
    merchantDomain: null,
    ...extra,
  }) as unknown as OpenPurchase;

const old = charge('old', {
  merchant: 'Amazon',
  date: 5,
  merchantLogo: 'https://logo.test/old.png',
  merchantDomain: 'amazon.com',
});
const newest = charge('new', {
  merchant: 'Amazon',
  date: 9,
  merchantLogo: 'https://logo.test/new.png',
  merchantDomain: 'amazon.com',
});
const other = charge('other', {
  merchant: 'Target',
  merchantLogo: 'https://logo.test/target.png',
});
const unsynced = charge('typed', {
  source: 'manual',
  merchant: 'Amazon',
  date: 20,
  merchantLogo: 'https://logo.test/typed.png',
});
const byKey = getSyncedBrandsByKey([old, newest, other, unsynced]);

const emailed = charge('mail', { source: 'email', merchant: 'Amazon' });
assert.deepEqual(
  borrowPurchaseBrand(emailed, byKey),
  { logo: 'https://logo.test/new.png', domain: 'amazon.com' },
  'borrows the newest synced charge with the same merchant key',
);
assert.deepEqual(
  borrowPurchaseBrand(
    charge('mail2', { source: 'email', merchant: 'Other', bankName: 'AMAZON' }),
    byKey,
  ),
  { logo: 'https://logo.test/new.png', domain: 'amazon.com' },
  'borrows by the bank name key too',
);
assert.deepEqual(
  borrowPurchaseBrand(
    charge('own', {
      source: 'email',
      merchant: 'Amazon',
      merchantDomain: 'own.test',
    }),
    byKey,
  ),
  { logo: null, domain: 'own.test' },
  'keeps the purchase own values first',
);
assert.equal(
  borrowPurchaseBrand(
    charge('none', { source: 'email', merchant: 'Hardware Store' }),
    byKey,
  ),
  null,
  'returns none when nothing matches',
);
console.log('runwayPurchaseBrands: ok');
