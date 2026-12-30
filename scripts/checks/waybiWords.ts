import assert from 'node:assert/strict';

import { BLOCKED_WORDS } from '../../packages/shared/src/waybi/words/blockedWords.ts';
import {
  hasBlockedWord,
  NOT_ALLOWED_NAME,
} from '../../packages/shared/src/waybi/words/index.ts';

// Waybi's word check: what it catches, shown with made-up words that are in the list for this, and the real names it
// must never stop. The list itself stays out of the repo.

const WORD = 'waybiblockedtestword';

const caught = [
  WORD,
  `The ${WORD} crew`,
  WORD.toUpperCase(),
  `${WORD}!`,
  `${WORD}s`,
  `my-${WORD}`,
  'w4yb1bl0ck3dt3$tw0rd',
  'wäybiblockedtestword',
  'waybiblockeeeedtestword',
  [...WORD].join(' '),
  [...WORD].join('.'),
  'Waybi Blockedpair',
  'our waybi-blockedpair home',
];
caught.forEach((name) => assert.ok(hasBlockedWord(name), `missed: ${name}`));

// Family, places and names that hold an unkind word inside them, or look like one.
const kind = [
  ...['Us two', 'Family', 'Friends', 'Roommates', 'Home', 'Work', 'School', 'Gym', "Mom's", 'Grandma & Grandpa'],
  ...['Scunthorpe', 'Penistone', 'Essex', 'Sussex', 'Middlesex', 'Niger', 'Nigeria', 'Montenegro', 'Clitheroe'],
  ...['Dick', 'Dick Van Dyke', 'Cox', 'Cockburn', 'Hancock', 'Peacock', 'Gay', 'Gaylord', 'Kike', 'Enrique', 'Coon'],
  ...['Fanny', 'Willy', 'Randy', 'Hooker', 'Cummings', 'Cumberland', 'Shitake', 'Matsushita', 'Assisi', 'Bassett'],
  ...['Therapist', 'Dr. Grape', 'Drapes', 'Skyscraper', 'Analog', 'Pakistan', 'Raccoon', 'Titus', 'Nudelman'],
  ...['The Lesbians', 'Queer Book Club', 'Black Student Union', 'Jewish Center', 'Trans Pride', 'Muslim Moms'],
  ...['Summa cum laude', 'Kill Devil Hills', 'Die Hard fans', 'Damn good coffee'],
  ...['李家', 'Família', 'عائلة', '🏡', '', '   ', '12345', 'A B C'],
];
kind.forEach((name) => assert.ok(!hasBlockedWord(name), `stopped a fine name: ${name}`));

assert.ok(BLOCKED_WORDS.size > 20, 'the list is there');
BLOCKED_WORDS.forEach((mark) => assert.match(mark, /^[0-9a-z]{6,11}$/));
assert.match(NOT_ALLOWED_NAME, /Try a kinder name\.$/);

console.log(
  `Waybi's word check: ${caught.length} caught, ${kind.length} fine names pass.`,
);
