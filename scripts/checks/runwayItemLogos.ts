import assert from 'node:assert/strict';

import {
  findBrandKeeps,
  hasBareBill,
  getItemLogos,
  getPurchaseBrands,
} from '../../src/apps/runway/engine/itemLogos.ts';
import { isDrawableLogoSrc } from '../../src/utils/brandLogoUtils.ts';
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
const logosOf = ({
  byRef = new Map(),
  byKey = new Map(),
  ...input
}: {
  versions: OpenVersion[];
  matchBrands?: Record<string, MatchBrand>;
  byRef?: ReadonlyMap<string, MatchBrand>;
  byKey?: ReadonlyMap<string, MatchBrand>;
  cardLogos?: Map<string, string>;
}) =>
  getItemLogos({
    matchBrands: {},
    purchaseBrands: { byRef, byKey },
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

// The newest ref-matched charge comes before what the bill kept, and a key-matched one comes last.
assert.equal(
  logosOf({
    versions: [bill('b2')],
    matchBrands: { b2: { logo: 'https://kept.test/a.png', domain: null } },
    byRef: new Map([['b2', { logo: 'https://new.test/b.png', domain: null }]]),
  }).get('b2'),
  'https://new.test/b.png',
);
assert.equal(
  logosOf({
    versions: [bill('b2')],
    matchBrands: { b2: { logo: 'https://kept.test/a.png', domain: null } },
    byKey: new Map([['b2', { logo: 'https://key.test/b.png', domain: null }]]),
  }).get('b2'),
  'https://kept.test/a.png',
);
assert.equal(
  logosOf({
    versions: [bill('b2')],
    byKey: new Map([['b2', { logo: 'https://key.test/b.png', domain: null }]]),
  }).get('b2'),
  'https://key.test/b.png',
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
  byRef: byRef.byRef,
});
assert.equal(fromCharges.get('b4'), 'https://charge.test/n.png');
assert.equal(fromCharges.get('b5'), 'https://logo.test/spotify.com');

// A charge with neither a logo nor a website gives nothing, and an envelope never wears one.
assert.equal(
  getPurchaseBrands(
    [bill('b6')],
    [charge('p3', { billRef: { billId: 'b6' } })],
    {},
  ).byRef.size,
  0,
);

// A charge matched only by a learned name is key-only: the backfill reads byRef, so it never keeps it.
const learned = getPurchaseBrands(
  [bill('b7')],
  [charge('p4', { merchant: 'Netflix', merchantDomain: 'netflix.com' })],
  { b7: ['netflix'] },
);
assert.equal(learned.byRef.has('b7'), false);
assert.equal(learned.byKey.has('b7'), true);
assert.equal(
  logosOf({
    versions: [envelope('e1')],
    matchBrands: { e1: { logo: 'https://x.test/a.png', domain: null } },
    byRef: new Map([['e1', { logo: 'https://x.test/a.png', domain: null }]]),
  }).has('e1'),
  false,
);

// The tile draws an https address and an inline image, and nothing else.
assert.equal(isDrawableLogoSrc('https://x.test/a.png'), true);
assert.equal(isDrawableLogoSrc('data:image/png;base64,AAAA'), true);
assert.equal(isDrawableLogoSrc('http://x.test/a.png'), false);
assert.equal(isDrawableLogoSrc('javascript:alert(1)'), false);

// The server keeps a bill's newest matched charge's brand; a bill that already has it, a fee bill and a charge-less bill are left alone.
const keeps = (matchBrands: Record<string, MatchBrand>) =>
  findBrandKeeps({
    versions: [
      bill('k1'),
      bill('k2'),
      bill('k3', { cardFeeOf: 'card1' }),
      bill('k4'),
    ],
    purchases: [
      charge('kp1', {
        billRef: { billId: 'k1' },
        merchantDomain: 'netflix.com',
      }),
      charge('kp2', {
        billRef: { billId: 'k2' },
        merchantDomain: 'spotify.com',
      }),
      charge('kp3', { billRef: { billId: 'k3' }, merchantDomain: 'bank.com' }),
    ],
    matchKeys: {},
    matchBrands,
  });
assert.deepEqual(keeps({ k2: { logo: null, domain: 'spotify.com' } }), [
  { itemId: 'k1', brand: { logo: null, domain: 'netflix.com' } },
]);
// A kept logo stands only while the charge names no other website, so a bill that moved to another company drops the old one's logo.
assert.deepEqual(
  keeps({ k1: { logo: 'https://kept.test/a.png', domain: 'old.com' } })[0],
  { itemId: 'k1', brand: { logo: null, domain: 'netflix.com' } },
);
assert.deepEqual(
  keeps({ k1: { logo: 'https://kept.test/a.png', domain: null } })[0],
  {
    itemId: 'k1',
    brand: { logo: 'https://kept.test/a.png', domain: 'netflix.com' },
  },
);

// A live bill with no kept logo sends the server looking back; a card fee, a kept logo or a skipped bill does not.
assert.equal(
  hasBareBill({ versions: [bill('h1')], matchBrands: {}, skip: new Set() }),
  true,
);
assert.equal(
  hasBareBill({
    versions: [bill('h1'), bill('h2', { cardFeeOf: 'card1' })],
    matchBrands: { h1: { logo: 'https://kept.test/h.png', domain: null } },
    skip: new Set(),
  }),
  false,
);
assert.equal(
  hasBareBill({
    versions: [bill('h1')],
    matchBrands: {},
    skip: new Set(['h1']),
  }),
  false,
);

console.log('runway item logos: ok');
