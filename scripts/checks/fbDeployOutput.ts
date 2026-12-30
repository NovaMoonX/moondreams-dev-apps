import assert from 'node:assert/strict';

import { unfinishedFunctions } from '../fbDeployOutput.ts';

// Which functions a deploy left without a result (scripts/fbDeployOutput.ts). Run: npm run check:fb-deploy-output

const out = [
  'i  functions: updating Node.js 22 (2nd Gen) function buildSalePhotoArchive(us-central1)...',
  'i  functions: updating Node.js 22 (2nd Gen) function revisePinchRecipe(us-central1)...',
  'i  functions: creating Node.js 22 (2nd Gen) function markWaybiPlaceHeard(us-central1)...',
  '\u001b[33m\u001b[1m⚠  functions:\u001b[22m\u001b[39m  failed to update function projects/p/locations/us-central1/functions/revisePinchRecipe',
  '✔  functions[revisePinchRecipe(us-central1)] Successful update operation.',
  '✔  functions[markWaybiPlaceHeard(us-central1)] Successful create operation.',
  '✔  functions[addRunwayEmailPurchase(us-central1)] Skipped (No changes detected)',
].join('\n');
assert.deepEqual(unfinishedFunctions(out), ['buildSalePhotoArchive']);
assert.deepEqual(
  unfinishedFunctions(`${out}\n✔  functions[buildSalePhotoArchive(us-central1)] Successful update operation.`),
  [],
);
// Coloured names, as the CLI prints them.
assert.deepEqual(
  unfinishedFunctions(
    'i  functions: updating Node.js 22 (2nd Gen) function \u001b[1mclearSaleContacts(us-central1)\u001b[22m...',
  ),
  ['clearSaleContacts'],
);
assert.deepEqual(unfinishedFunctions('i  deploying database, storage'), []);
console.log('fb deploy output: 4 cases pass.');
