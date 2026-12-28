import assert from 'node:assert/strict';

import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import type {
  OpenPurchase,
  PurchaseLine,
} from '../../src/apps/runway/types.ts';
import {
  getEnvelopeUse,
  sortByUse,
} from '../../src/apps/runway/utils/envelopeUse.ts';

const today = Date.UTC(2026, 11, 28);

const line = (
  envelopeId: string | null,
  via: PurchaseLine['via'] = 'chosen',
): PurchaseLine => ({ envelopeId, cents: 1000, via });

const purchase = (
  daysAgo: number,
  lines: PurchaseLine[],
  patch: Partial<OpenPurchase> = {},
) =>
  ({
    date: today - daysAgo * DAY_MS,
    amountCents: 1000,
    needsHome: false,
    ruleId: null,
    lines,
    ...patch,
  }) as OpenPurchase;

const times = (count: number, daysAgo: number, id: string) =>
  Array.from({ length: count }, () => purchase(daysAgo, [line(id)]));

const order = (purchases: OpenPurchase[]) =>
  sortByUse(
    ['rent', 'gas', 'dining', 'pets'],
    (id) => id,
    getEnvelopeUse(purchases, today),
  );

assert.deepEqual(order([]), ['rent', 'gas', 'dining', 'pets'], 'plan order');
assert.deepEqual(
  order([...times(3, 5, 'dining'), ...times(1, 5, 'pets')]),
  ['dining', 'pets', 'rent', 'gas'],
  'most picked first, never picked keep the plan order',
);
assert.deepEqual(
  order([...times(6, 150, 'gas'), ...times(2, 3, 'pets')]),
  ['pets', 'gas', 'rent', 'dining'],
  'a recent habit passes an old one',
);
assert.deepEqual(
  order([...times(5, 2, 'dining'), ...times(1, 0, 'gas')]),
  ['dining', 'gas', 'rent', 'pets'],
  'one pick today does not pass a steady habit',
);
assert.deepEqual(
  order([
    purchase(1, [line('gas')], { ruleId: 'rule' }),
    purchase(1, [line('gas')], { needsHome: true }),
    purchase(1, [line('gas')], { amountCents: -1000 }),
    purchase(1, [line('dining'), line('gas', 'spill'), line(null)]),
  ]),
  ['dining', 'rent', 'gas', 'pets'],
  'rules, waiting charges, refunds and overflow are not picks',
);
assert.equal(
  getEnvelopeUse([purchase(0, [line('gas'), line('gas')])], today).get('gas'),
  1,
  'one purchase is one pick',
);
assert.equal(
  getEnvelopeUse([purchase(-3, [line('gas')])], today).get('gas'),
  1,
  'a purchase dated ahead counts as today',
);

console.log('Runway envelope use: ok');
