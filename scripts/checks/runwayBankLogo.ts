import assert from 'node:assert/strict';

import { findKnownBankSite } from '../../src/apps/runway/utils/bankLogo.ts';

const cases: [string, string | null][] = [
  ['Chase', 'chase.com'],
  ['Capital One, N.A.', 'capitalone.com'],
  ['Capital One Bank (USA), N.A.', 'capitalone.com'],
  ['Capital One 360', 'capitalone.com'],
  ['Capital One Quicksilver', 'capitalone.com'],
  ['Citi', 'citi.com'],
  ['Citibank, N.A.', 'citi.com'],
  ['Citibank Online', 'citi.com'],
  ['Citi Double Cash Card', 'citi.com'],
  ['Navy Federal Credit Union', 'navyfederal.org'],
  ['Marcus by Goldman Sachs', 'marcus.com'],
  ['U.S. Bank', 'usbank.com'],
  ['The Bank of America', 'bankofamerica.com'],
  ['Apple Card', 'apple.com'],
  ['Corner Credit Union', null],
  ['Capital Bank', null],
  ['', null],
];

cases.forEach(([name, site]) =>
  assert.equal(findKnownBankSite(name), site, `"${name}"`),
);

console.log('runway bank logo: ok');
