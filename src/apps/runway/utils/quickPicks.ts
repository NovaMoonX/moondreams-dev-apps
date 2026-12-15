import { createOptionMatcher } from '@/utils/optionMatchUtils';

interface QuickPick {
  name: string;
  emoji: string;
  aliases: readonly string[];
}

const JOINS = /\s*(?:&|\+|,|\/|\band\b|\bplus\b)\s*/i;
const LINK_WORDS = new Set(['for', 'at', 'on', 'in', 'to', 'from', 'with']);

const toWords = (text: string) => text.split(' ').filter(Boolean);

// The pick is what the part is about: its last words ("Geico car insurance") or its first before a link word ("Rent for the new place"), never a word that only describes something else ("Wedding gift").
const isAbout = (partWords: string[], pickWords: string[]) => {
  if (pickWords.length === 0 || pickWords.length > partWords.length)
    return false;
  const isAt = (start: number) =>
    pickWords.every((word, index) => partWords[start + index] === word);
  const next = partWords[pickWords.length];

  return (
    isAt(partWords.length - pickWords.length) ||
    (isAt(0) && next !== undefined && LINK_WORDS.has(next))
  );
};

/** The first `count` quick picks the person doesn't already have among `existingNames`, the rest of the list filling any spot a known one leaves. */
export const getOpenQuickPicks = <T extends QuickPick>(
  picks: readonly T[],
  existingNames: readonly string[],
  fillerWords: readonly string[],
  count: number,
): T[] => {
  const matcher = createOptionMatcher<T>({
    names: (pick) => [pick.name, ...pick.aliases],
    ignoreWords: new Set(fillerWords),
    foldPlurals: true,
  });
  const had = new Set(
    existingNames
      .flatMap((name) => [name, ...name.split(JOINS)])
      .filter((part) => part.trim() !== '')
      .flatMap((part) => {
        const partWords = toWords(matcher.comparable(part));
        const matched = matcher.match(part, picks);
        return [
          ...(matched ? [matched] : []),
          ...picks.filter((pick) =>
            [pick.name, ...pick.aliases].some((pickName) =>
              isAbout(partWords, toWords(matcher.comparable(pickName))),
            ),
          ),
        ];
      }),
  );

  return picks.filter((pick) => !had.has(pick)).slice(0, count);
};
