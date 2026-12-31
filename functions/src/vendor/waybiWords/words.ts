// Generated from packages/shared/src/waybi/words/words.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { BLOCKED_WORDS } from './blockedWords.js';
import { markOf } from './marks.js';

// The small word check behind rule 3, "Keep it kind": slurs, sexual and threatening words in what people name things.
// Not everyday swearing, and never a person's or a place's real name. It looks at whole words, so "Scunthorpe" and
// "Sussex" pass. The list is kept out of this public repo; `blockedWords.ts` holds only a mark for each word
// (`scripts/waybi/blockedWords.ts` makes it). Used by the app as people type and by the server when a sign-in name
// joins a circle. Pure.

/** What someone reads when a name has one of the words in it. */
export const NOT_ALLOWED_NAME = "Waybi doesn't allow one of these words. Try a kinder name.";

const LOOKALIKES: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
};

const withLetters = (word: string) => word.replace(/[0134578@$!]/g, (sign) => LOOKALIKES[sign] ?? sign);

/** The ways a written word is looked up: as it is, with look-alike signs read as letters, long letters shortened, and singular. */
function formsOf(word: string): string[] {
  const bare = word.replace(/^[@$!]+|[@$!]+$/g, '');
  const read = /[a-z]/.test(word) ? [bare, withLetters(word), withLetters(bare)] : [];
  const short = read.flatMap((form) =>
    /(.)\1{2,}/.test(form) ? [form, form.replace(/(.)\1{2,}/g, '$1$1'), form.replace(/(.)\1{2,}/g, '$1')] : [form],
  );
  return short.flatMap((form) => (form.length > 3 && form.endsWith('s') ? [form, form.slice(0, -1)] : [form]));
}

/** Words in the order they were written, with no accents. Letters spaced out one by one count as a word too. */
function wordsIn(text: string): string[] {
  const words = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9@$!]+/)
    .filter((word) => word !== '');
  const spelled = words
    .map((word) => (word.length === 1 ? word : ' '))
    .join('')
    .split(' ')
    .filter((run) => run.length > 2);
  return [...words, ...spelled];
}

/** Whether a name or a line has a word Waybi doesn't allow, by itself or with the one after it. */
export function hasBlockedWord(text: string): boolean {
  const words = wordsIn(text);
  const isBlocked = (word: string) => BLOCKED_WORDS.has(markOf(word));
  return words.some(
    (word, index) =>
      formsOf(word).some(isBlocked) || (index + 1 < words.length && isBlocked(`${word} ${words[index + 1]}`)),
  );
}
