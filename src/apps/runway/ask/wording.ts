import { hasOnlyKnownNumbers } from '@/lib/onDeviceText/numbers';

import type { AskAnswer, AskTopic } from './types';

const MAX_CHARS = 240;
const MAX_SENTENCES = 2;

// What an answer says about how things stand; a rewording may neither drop nor add one.
const STATES: readonly RegExp[] = [
  /\bshort\b/i,
  /\bover\b|\bover-assigned\b/i,
  /\boverdue\b|past due/i,
  /\blate\b/i,
  /\bbehind\b/i,
  /\bmore than\b/i,
  /\b(not|no|nothing|none|never|cannot)\b|n['’]t\b/i,
];

export const buildAnswerPrompt = (
  topic: Pick<AskTopic, 'question'>,
  answer: AskAnswer,
  question: string | null,
) => ({
  system:
    'Reword the answer so it reads naturally as a reply to the question. Use at most two short sentences. Keep every amount, date and name exactly. Add no advice and no new facts.',
  prompt: `Question: ${question ?? topic.question}\nAnswer: ${answer.text}\nFigures: ${answer.figures.join('; ')}\nReworded answer:`,
});

const countSentences = (text: string) =>
  text.split(/[.!?]+(?:\s+|$)/).filter((part) => part.trim() !== '').length;

// A date is written with no-break spaces, which a model writes back as plain ones.
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

const names = (text: string, name: string) =>
  text.toLowerCase().includes(name.toLowerCase());

const escapePattern = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The names and figures of a line in the order they are read. */
const readOrder = (text: string, words: readonly string[]) => {
  if (words.length === 0) return [];
  const pattern = new RegExp(
    [...words]
      .sort((a, b) => b.length - a.length)
      .map((word) => escapePattern(plain(word).toLowerCase()))
      .join('|'),
    'g',
  );
  return plain(text).toLowerCase().match(pattern) ?? [];
};

/** Whether a rewording moved a figure to another name, or one figure to another's place. */
const isSwapped = (
  text: string,
  answer: AskAnswer,
  itemNames: readonly string[],
) => {
  const named = itemNames.filter((name) => names(answer.text, name));
  const words =
    named.length > 1 ? [...named, ...answer.figures] : [...answer.figures];
  return (
    readOrder(text, words).join('\n') !==
    readOrder(answer.text, words).join('\n')
  );
};

/** The model's wording when it says nothing the prepared answer does not, else the prepared sentence. */
export function acceptAnswer(
  modelText: string | null,
  answer: AskAnswer,
  itemNames: readonly string[],
): { text: string; isModel: boolean; reason: string | null } {
  const text = (modelText ?? '').trim();
  const getReason = () => {
    if (text === '') return 'empty';
    if (answer.caveat && !plain(text).includes(plain(answer.caveat)))
      return 'a caveat was left out';
    if (text.length > MAX_CHARS) return 'too long';
    if (countSentences(text) > MAX_SENTENCES) return 'too many sentences';
    if (!hasOnlyKnownNumbers(text, [answer.text, ...answer.figures]))
      return 'a figure that is not in the answer';
    if (answer.figures.some((figure) => !plain(text).includes(plain(figure))))
      return 'a figure was left out';
    if (
      itemNames.some((name) => names(text, name) !== names(answer.text, name))
    )
      return 'names do not match';
    if (isSwapped(text, answer, itemNames))
      return 'amounts or names changed places';
    if (STATES.some((state) => state.test(text) !== state.test(answer.text)))
      return 'changes how things stand';
    return null;
  };
  const reason = getReason();
  return reason === null
    ? { text, isModel: true, reason }
    : { text: answer.text, isModel: false, reason };
}
