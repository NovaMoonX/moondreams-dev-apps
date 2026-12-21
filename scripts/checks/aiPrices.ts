import assert from 'node:assert/strict';

import { MODELS } from '../../functions/src/ai/models.ts';
import { getModelPrice } from '../../src/lib/admin/pipelinePrices.ts';

// The server's budget and the admin's cost view keep separate price tables; they must agree on every model the server calls.
const specs = Object.entries(MODELS);
assert.ok(
  specs.length > 0,
  'No model roles read from functions/src/ai/models.ts',
);

specs.forEach(([role, { id, price }]) => {
  const listed = getModelPrice(id);
  assert.ok(
    listed,
    `${id} (role ${role}) has no row in src/lib/admin/pipelinePrices.ts`,
  );
  assert.deepEqual(
    { input: listed.input, output: listed.output, cacheRead: listed.cacheRead },
    { input: price.input, output: price.output, cacheRead: price.cacheRead },
    `${id} (role ${role}) is priced differently in functions/src/ai/models.ts and src/lib/admin/pipelinePrices.ts`,
  );
  assert.equal(
    price.cacheWrite,
    listed.input * 1.25,
    `${id}: a five-minute write is 1.25x input in the admin's table`,
  );
  assert.equal(
    price.cacheWrite1h,
    listed.input * 2,
    `${id}: a one-hour write is 2x input in the admin's table`,
  );
});

console.log(
  `AI prices: ${specs.length} roles agree with the admin's price table.`,
);
