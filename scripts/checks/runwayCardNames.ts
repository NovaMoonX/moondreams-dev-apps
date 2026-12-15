import {
  describeCardDue,
  isCardDueSoon,
} from '../../src/apps/runway/utils/cardText.ts';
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

const today = Date.UTC(2026, 11, 10);
const dueCard = (dueDay: number) =>
  ({ ...venture, dueDay, createdAt: 1 }) as OpenCard;
const dueIn = (days: number, owed: number) => {
  const card = dueCard(10 + days);
  return [
    describeCardDue(card, today, null),
    isCardDueSoon(card, owed, today, null),
  ];
};
assert.deepEqual(dueIn(0, 100), ['Due today', true], 'due today and owed');
assert.deepEqual(dueIn(3, 100), ['Due in 3 days', true], 'three days, owed');
assert.deepEqual(
  dueIn(4, 100),
  ['Due\u00a0Dec\u00a014th', false],
  'four days is a date',
);
assert.deepEqual(
  dueIn(7, 100),
  ['Due\u00a0Dec\u00a017th', false],
  'a week is a date',
);
assert.deepEqual(
  dueIn(1, 0),
  ['Due tomorrow', false],
  'nothing owed is never soon',
);

console.log('Runway card names: ok');
