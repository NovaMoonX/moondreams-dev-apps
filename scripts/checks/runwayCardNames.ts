import assert from 'node:assert/strict';

import type { OpenCard } from '../../src/apps/runway/types.ts';
import { getCardName } from '../../src/apps/runway/engine/cardNames.ts';

const card = (
  id: string,
  issuer: string,
  name: string | null,
  createdAt: number,
) => ({ id, issuer, name, createdAt }) as unknown as OpenCard;

const venture = card('a', 'Capital One', 'Venture X', 1);
const onePay = card('b', 'Onepay', 'OnePay Cash Rewards Card', 2);
const chaseNamed = card('c', 'Chase', 'Chase', 3);
const chaseBare = card('d', 'Chase', null, 4);
const all = [venture, onePay, chaseNamed, chaseBare];

assert.equal(getCardName(venture, all), 'Capital One Venture X');
assert.equal(getCardName(onePay, all), 'OnePay Cash Rewards Card');
assert.equal(getCardName(chaseNamed, all), 'Chase');
assert.equal(
  getCardName(chaseBare, all),
  'Chase 2',
  'a name that is only the bank counts as unnamed',
);

console.log('Runway card names: ok');
