import assert from 'node:assert/strict';

import {
  BILL_QUICK_PICKS,
  ENVELOPE_QUICK_PICKS,
  GOAL_QUICK_PICKS,
  QUICK_PICK_COUNT,
  QUICK_PICK_FILLER_WORDS,
} from '../../src/apps/runway/constants.ts';
import { getOpenQuickPicks } from '../../src/apps/runway/utils/quickPicks.ts';

const names = (picks: readonly { name: string }[]) =>
  picks.map(({ name }) => name);

const bills = (existing: string[]) =>
  names(
    getOpenQuickPicks(
      BILL_QUICK_PICKS,
      existing,
      QUICK_PICK_FILLER_WORDS.bill,
      QUICK_PICK_COUNT.bill,
    ),
  );
const goals = (existing: string[]) =>
  names(
    getOpenQuickPicks(
      GOAL_QUICK_PICKS,
      existing,
      QUICK_PICK_FILLER_WORDS.goal,
      QUICK_PICK_COUNT.goal,
    ),
  );
const envelopes = (existing: string[]) =>
  names(
    getOpenQuickPicks(
      ENVELOPE_QUICK_PICKS,
      existing,
      QUICK_PICK_FILLER_WORDS.envelope,
      QUICK_PICK_COUNT.envelope,
    ),
  );

assert.deepEqual(goals([]), [
  'Emergency fund',
  'Vacation',
  'New car',
  'Home repairs',
  'Holiday gifts',
]);
assert.equal(bills([]).length, 11);

assert.deepEqual(
  goals(['Vacation fund', 'emergency savings']),
  ['New car', 'Home repairs', 'Holiday gifts', 'Down payment', 'Pay off debt'],
  'a filler word or a different case still counts as having it, and the next picks fill in',
);

const withUtilities = bills([
  'Electric bill',
  'Phone and internet',
  'Netflix',
  'Geico car insurance',
  'Rent',
]);
for (const had of [
  'Electricity',
  'Phone',
  'Internet',
  'Streaming',
  'Car insurance',
  'Rent',
])
  assert.ok(!withUtilities.includes(had), `${had} is already in the plan`);
assert.ok(
  withUtilities.includes('Car payment'),
  'car insurance is not a car payment',
);
assert.ok(
  !withUtilities.includes('Mortgage'),
  'someone who rents is not offered a mortgage',
);
assert.ok(
  !bills(['Mortgage']).includes('Rent'),
  'someone with a mortgage is not offered rent',
);
assert.ok(
  !bills(['Renters insurance']).includes('Home insurance'),
  "renter's insurance rules out home insurance",
);
assert.equal(withUtilities.length, 11, 'spots left open are backfilled');

assert.ok(
  !envelopes(['Grocery', 'Restaurants', 'Gas & tolls']).some((name) =>
    ['Groceries', 'Dining out', 'Gas'].includes(name),
  ),
  'a plural, an alias and a longer name each count',
);
assert.ok(
  !envelopes(['Grocerys']).includes('Groceries'),
  'a typo still counts',
);
assert.ok(
  envelopes(['Car wash']).includes('Gas'),
  'an unrelated name hides nothing',
);
assert.ok(
  !envelopes(['Gas station', 'Pet food', 'Coffee shop']).some((name) =>
    ['Gas', 'Pets', 'Coffee'].includes(name),
  ),
  'a place or a thing bought there counts as its envelope',
);

assert.ok(
  names(
    getOpenQuickPicks(
      GOAL_QUICK_PICKS,
      ['Wedding gift'],
      QUICK_PICK_FILLER_WORDS.goal,
      GOAL_QUICK_PICKS.length,
    ),
  ).includes('Wedding'),
  'a word that only describes another thing hides nothing',
);
assert.ok(
  !bills(['Rent for the new place']).includes('Rent'),
  'a name that starts with the pick and says what it is for still counts',
);
assert.ok(
  !goals(['Emergency cushion']).includes('Emergency fund'),
  'an alias counts',
);

const everyBill = bills(names(BILL_QUICK_PICKS));
assert.deepEqual(everyBill, [], 'a plan with every pick shows none');

for (const list of [BILL_QUICK_PICKS, ENVELOPE_QUICK_PICKS, GOAL_QUICK_PICKS]) {
  const pickNames = new Set(list.map((pick) => pick.name));
  list.forEach((pick) =>
    ('ruledOutBy' in pick ? pick.ruledOutBy : []).forEach((name) =>
      assert.ok(
        pickNames.has(name),
        `${pick.name} is ruled out by a real pick`,
      ),
    ),
  );
}

console.log('Runway quick picks: ok');
