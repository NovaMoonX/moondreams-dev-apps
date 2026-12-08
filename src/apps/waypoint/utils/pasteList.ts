import { createOptionMatcher } from '@/utils/optionMatchUtils';

export interface PastedLine {
  title: string;
  /** Already on the list, or earlier in the same paste. */
  isDuplicate: boolean;
}

const LEADING_MARK =
  /^\s*(?:[-*•·–—+>]\s*)?(?:\[[ xX\u2713\u2714]?\]\s*|[\u2610-\u2612\u2705\u2713\u2714]\s*)?(?:\d{1,3}[.)]\s+)?/u;

const titleMatcher = createOptionMatcher<string>({ foldPlurals: true });

/** The to-dos in pasted text, one per line, with bullets, numbers and boxes dropped and empty lines skipped. */
export function splitPastedList(
  text: string,
  existingTitles: readonly string[],
): PastedLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(LEADING_MARK, '').trim())
    .filter((title) => title !== '')
    .reduce<{ lines: PastedLine[]; known: string[] }>(
      ({ lines, known }, title) => ({
        lines: [
          ...lines,
          { title, isDuplicate: titleMatcher.match(title, known) !== null },
        ],
        known: [...known, title],
      }),
      { lines: [], known: [...existingTitles] },
    ).lines;
}

/** Pasted text that holds more than one to-do, or `null` for a single line. */
export function readPastedList(
  text: string,
  existingTitles: readonly string[],
): PastedLine[] | null {
  const lines = splitPastedList(text, existingTitles);
  return lines.length > 1 ? lines : null;
}
