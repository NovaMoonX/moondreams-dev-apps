import assert from 'node:assert/strict';

import { hideAmountsAndNames } from './hideDetailsUtils.ts';

interface Shape {
  [key: string]: unknown;
  nested: { balances: { current: number }; city: string; zip: number };
  raw: { json: string };
  payment_meta: { payee: string; reference_number: string };
  account_owner: string;
  location: { lat: unknown; lon: unknown };
}

const hidden = hideAmountsAndNames({
  id: 'abc123',
  status: 'posted',
  isPending: false,
  date: '2026-11-02',
  amount: 12.5,
  priceCents: 1250,
  merchant_name: 'Corner Cafe',
  names: ['A', 'B'],
  amounts: [1, 2],
  counts: [1, 2],
  nested: { balances: { current: 5, available: 4 }, city: 'Paris', zip: 12345 },
  list: [{ title: 'x', ref: 'r1', total: 9 }],
  payment_meta: { payee: 'Jo', reference_number: 'r9' },
  account_owner: 'Sam',
  location: { lat: 48.85, lon: 2.35, region: 'IDF' },
  raw: {
    truncated: true,
    json: '{"id":"q","amount": 4.5,"name":"Cafe \\"X\\"","fee":2,"city":"Rome","mode":"card"}',
  },
}) as Shape;

assert.equal(hidden.id, 'abc123');
assert.equal(hidden.status, 'posted');
assert.equal(hidden.isPending, false);
assert.equal(hidden.date, '2026-11-02');
assert.equal(hidden.amount, '•••');
assert.equal(hidden.priceCents, '•••');
assert.equal(hidden.merchant_name, '•••');
assert.deepEqual(hidden.names, ['•••', '•••']);
assert.deepEqual(hidden.amounts, ['•••', '•••']);
assert.deepEqual(hidden.counts, [1, 2]);
assert.equal(hidden.nested.balances.current, 5);
assert.equal(hidden.nested.city, '•••');
assert.equal(hidden.nested.zip, 12345);
assert.equal(hidden.payment_meta.payee, '•••');
assert.equal(hidden.payment_meta.reference_number, '•••');
assert.equal(hidden.account_owner, '•••');
assert.equal(hidden.location.lat, '•••');
assert.equal(hidden.location.lon, '•••');
assert.deepEqual(hidden.list, [{ title: '•••', ref: 'r1', total: '•••' }]);
assert.equal(
  hidden.raw.json,
  '{"id":"q","amount": "•••","name": "•••","fee": "•••","city": "•••","mode":"card"}',
);

const hiddenNew = hideAmountsAndNames({
  by_order_of: 'Sam',
  reference: 'r',
  ppd_id: 'p',
  processor: 'x',
  check_number: '12',
  region: 'IDF',
  country: 'FR',
  store_number: '7',
  mode: 'card',
}) as Record<string, string>;
assert.deepEqual(Object.values(hiddenNew), [
  '•••',
  '•••',
  '•••',
  '•••',
  '•••',
  '•••',
  '•••',
  '•••',
  'card',
]);
assert.equal(
  (
    hideAmountsAndNames({
      raw: { truncated: true, json: '{"id":"q","merchant_name":"Corner Ca' },
    }) as { raw: { json: string } }
  ).raw.json,
  '{"id":"q","merchant_name": "•••',
);
assert.equal(
  (
    hideAmountsAndNames({
      raw: { truncated: true, json: '{"mode":"car' },
    }) as { raw: { json: string } }
  ).raw.json,
  '{"mode":"car',
);

const loop: Record<string, unknown> = { id: 1 };
loop.self = loop;
assert.equal(
  (hideAmountsAndNames(loop) as { self: string }).self,
  '[circular]',
);

const deep = Array.from({ length: 40 }).reduce<unknown>(
  (inner) => ({ inner }),
  1,
);
assert.doesNotThrow(() => hideAmountsAndNames(deep));
assert.doesNotThrow(() => hideAmountsAndNames(undefined));
assert.doesNotThrow(() => hideAmountsAndNames(10n));

console.log('hide-details check passed');

import { buildReport } from './debugReportUtils.ts';

const report = buildReport({
  title: 'T',
  sections: [
    { heading: 'A', value: { amount: 3, id: 'x' } },
    { heading: 'B', value: 'plain' },
    { heading: 'C', value: '{"merchant_name":"Cafe","id":"y"}' },
  ],
  isHidingDetails: true,
  page: '/p',
  version: 'dev',
  now: new Date(0),
});
assert.equal(
  report,
  'T\nPage: /p\nVersion: dev\nTime: 1970-01-01T00:00:00.000Z\n\n## A\n{\n  "amount": "•••",\n  "id": "x"\n}\n\n## B\nplain\n\n## C\n{"merchant_name": "•••","id":"y"}',
);
console.log('report check passed');
