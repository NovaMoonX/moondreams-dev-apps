import assert from 'node:assert/strict';

import * as WORDS from '../../src/apps/runway/constants.ts';
import { maskFigures } from '../../src/apps/runway/utils/maskText.ts';

const GAP = String.raw`[\s\u00a0\u2060]*`;
const STATE = '(?:short|over|behind|late|left)';
const SHOWS_STATE = new RegExp(
  String.raw`••••${GAP}${STATE}\b|\b${STATE}${GAP}(?:·${GAP})?••••`,
  'i',
);
// Each function is tried with a figure in every place, and with a count or a date ahead of one.
const ARGS = [
  ['$12.00', '$5.00', '$8.00', '$3.00'],
  ['Rent', '$12.00', 'Dec 20th', '$5.00'],
  ['Dec 20th', '$12.00', '$5.00', 'Rent'],
  [1, 'Dec 20th', '$12.00', '$5.00'],
  [2, '$12.00', 'Dec 20th', '$5.00'],
];

// Here "left" is money leaving an account, or a day's own sentence, not what remains.
const NOT_A_STATE = [
  'constants.PAIR_WORDS.leftOn',
  'constants.PAIR_WORDS.leftFrom',
  'constants.FORM_FLOW_WORDS.differenceWithLines',
];

const read = (copy: (...args: unknown[]) => unknown, args: unknown[]) => {
  try {
    const text = copy(...args.slice(0, copy.length));
    return typeof text === 'string' ? maskFigures(text) : null;
  } catch {
    // Arguments of the wrong kind for this one; another set reads it.
    return null;
  }
};

const findShown = (value: unknown, path: string): string[] => {
  if (typeof value === 'function') {
    const copy = value as (...args: unknown[]) => unknown;
    const shown = ARGS.map((args) => read(copy, args)).find(
      (text) => text !== null && SHOWS_STATE.test(text),
    );
    return shown ? [`${path}: ${JSON.stringify(shown)}`] : [];
  }
  if (typeof value === 'string')
    return SHOWS_STATE.test(maskFigures(value)) ? [`${path}: ${value}`] : [];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, entry]) =>
    findShown(entry, `${path}.${key}`),
  );
};

assert.deepEqual(
  findShown(WORDS, 'constants').filter(
    (line) => !NOT_A_STATE.some((path) => line.startsWith(`${path}:`)),
  ),
  [],
  'a hidden figure says nothing about being short, over, behind, late or left',
);

assert.equal(maskFigures('$40 \u2060short · Nov 1st'), '•••• · Nov 1st');
assert.equal(
  maskFigures('$40\u00a0left and $5\u2060\u2060 short'),
  '•••• and ••••',
);

console.log('runway hidden words: ok');
