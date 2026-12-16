import {
  describeCardDue,
  describeDueCard,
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

const warn = (offset: number, isPastDue: boolean, minimum: number | null) =>
  describeDueCard(
    'Chase',
    {
      card: venture,
      dueOn: today + offset * 86_400_000,
      inDays: offset,
      isPastDue,
      rolledFrom: null,
      waitingCents: 12000,
    },
    minimum,
  );
assert.equal(warn(0, false, null), 'Chase is due today · $120.00 waiting');
assert.equal(warn(1, false, null), 'Chase is due tomorrow · $120.00 waiting');
assert.equal(warn(3, false, null), 'Chase is due in 3 days · $120.00 waiting');
assert.equal(
  warn(5, false, null),
  'Chase is due Dec\u00a015th · $120.00 waiting',
  'past the limit it is a date',
);
assert.equal(warn(-1, true, null), 'Chase was due yesterday · $120.00 waiting');
assert.equal(
  warn(-3, true, null),
  'Chase was due 3 days ago · $120.00 waiting',
);
assert.equal(
  warn(-6, true, null),
  'Chase was due Dec\u00a04th · $120.00 waiting',
);
assert.equal(
  warn(1, false, 3500),
  'Chase is due tomorrow · $35.00 minimum, $120.00 waiting',
);
assert.equal(
  warn(-2, true, 3500),
  'Chase was due 2 days ago · $35.00 minimum, $120.00 waiting',
);

console.log('Runway card names: ok');

const pastDue = (daysAgo: number, isShort = false) =>
  describeCardDue(
    dueCard(10),
    today,
    {
      card: dueCard(10),
      dueOn: today - daysAgo * 86_400_000,
      inDays: -daysAgo,
      isPastDue: true,
      rolledFrom: null,
      waitingCents: 100,
    },
    isShort,
  );
assert.equal(pastDue(2, true), 'Overdue', 'a row says overdue in one word');
assert.equal(pastDue(9, true), 'Overdue', 'a row says overdue at any age');
assert.equal(pastDue(1), 'Was due yesterday', 'past due yesterday in words');
assert.equal(pastDue(3), 'Was due 3 days ago', 'three days back in words');
assert.equal(pastDue(4), 'Past due since Dec 6th', 'four days back is a date');

const rolled = (isShort: boolean) =>
  describeCardDue(
    dueCard(10),
    today,
    {
      card: dueCard(10),
      dueOn: today + 20 * 86_400_000,
      inDays: 20,
      isPastDue: false,
      rolledFrom: today - 10 * 86_400_000,
      waitingCents: 100,
    },
    isShort,
  );
assert.ok(
  !rolled(true)?.includes('not paid by'),
  'a row drops the rolled tail',
);
assert.ok(rolled(false)?.includes('not paid by'), 'the sheet keeps it');
assert.equal(
  describeCardDue(dueCard(10), today, null, true),
  describeCardDue(dueCard(10), today, null),
  'a card not yet due reads the same on row and sheet',
);
