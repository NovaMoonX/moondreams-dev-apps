import assert from 'node:assert/strict';

import {
  getItemLogos,
  getPurchaseBrands,
} from '../../src/apps/runway/engine/itemLogos.ts';
import type {
  MatchBrand,
  OpenPurchase,
  OpenVersion,
} from '../../src/apps/runway/types.ts';

const bill = (
  itemId: string,
  payload: Record<string, unknown> = {},
): OpenVersion =>
  ({
    id: `v-${itemId}`,
    itemId,
    kind: 'bill',
    createdAt: 1,
    effectiveFrom: 0,
    effectiveUntil: null,
    changeId: 'c',
    payload: { name: itemId, emoji: null, ...payload },
  }) as unknown as OpenVersion;

const envelope = (itemId: string): OpenVersion =>
  ({
    id: `v-${itemId}`,
    itemId,
    kind: 'envelope',
    createdAt: 1,
    effectiveFrom: 0,
    effectiveUntil: null,
    changeId: 'c',
    payload: { name: itemId, emoji: null },
  }) as unknown as OpenVersion;

const charge = (id: string, extra: Record<string, unknown>): OpenPurchase =>
  ({
    id,
    date: 10,
    createdAt: 10,
    merchant: null,
    merchantLogo: null,
    merchantDomain: null,
    billRef: null,
    costRef: null,
    ...extra,
  }) as unknown as OpenPurchase;

const getDomainLogo = (domain: string) => `https://logo.test/${domain}`;
const logosOf = (input: {
  versions: OpenVersion[];
  matchBrands?: Record<string, MatchBrand>;
  purchaseBrands?: Map<string, MatchBrand>;
  cardLogos?: Map<string, string>;
}) =>
  getItemLogos({
    matchBrands: {},
    purchaseBrands: new Map(),
    cardLogos: new Map(),
    getDomainLogo,
    ...input,
  });

// An item with an emoji of its own wears no logo.
assert.equal(
  logosOf({
    versions: [bill('b1', { emoji: '🎬' })],
    matchBrands: { b1: { logo: 'https://x.test/a.png', domain: null } },
  }).has('b1'),
  false,
);

// A card's annual fee wears its card's bank, ahead of anything a charge kept.
assert.equal(
  logosOf({
    versions: [bill('fee', { cardFeeOf: 'card1' })],
    cardLogos: new Map([['card1', 'https://bank.test/logo.png']]),
    matchBrands: { fee: { logo: 'https://x.test/a.png', domain: null } },
  }).get('fee'),
  'https://bank.test/logo.png',
);

// What a bill kept from its matched charges comes before the newest charge's.
assert.equal(
  logosOf({
    versions: [bill('b2')],
    matchBrands: { b2: { logo: 'https://kept.test/a.png', domain: null } },
    purchaseBrands: new Map([
      ['b2', { logo: 'https://new.test/b.png', domain: null }],
    ]),
  }).get('b2'),
  'https://kept.test/a.png',
);
assert.equal(
  logosOf({
    versions: [bill('b3')],
    matchBrands: { b3: { logo: null, domain: 'netflix.com' } },
  }).get('b3'),
  'https://logo.test/netflix.com',
);

// A matched charge's logo wins over its website, and the website is the next resort.
const byRef = getPurchaseBrands(
  [bill('b4'), bill('b5')],
  [
    charge('p1', {
      billRef: { billId: 'b4' },
      merchantLogo: 'https://charge.test/n.png',
      merchantDomain: 'netflix.com',
    }),
    charge('p2', { billRef: { billId: 'b5' }, merchantDomain: 'spotify.com' }),
  ],
  {},
);
const fromCharges = logosOf({
  versions: [bill('b4'), bill('b5')],
  purchaseBrands: byRef,
});
assert.equal(fromCharges.get('b4'), 'https://charge.test/n.png');
assert.equal(fromCharges.get('b5'), 'https://logo.test/spotify.com');

// A charge with neither a logo nor a website gives nothing, and an envelope never wears one.
assert.equal(
  getPurchaseBrands(
    [bill('b6')],
    [charge('p3', { billRef: { billId: 'b6' } })],
    {},
  ).size,
  0,
);
assert.equal(
  logosOf({
    versions: [envelope('e1')],
    matchBrands: { e1: { logo: 'https://x.test/a.png', domain: null } },
    purchaseBrands: new Map([
      ['e1', { logo: 'https://x.test/a.png', domain: null }],
    ]),
  }).has('e1'),
  false,
);

console.log('runway item logos: ok');
