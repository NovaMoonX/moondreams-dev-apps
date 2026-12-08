import { createOptionMatcher } from '@/utils/optionMatchUtils';

export interface PastedLine {
  title: string;
  /** Already on the list, or earlier in the same paste. */
  isDuplicate: boolean;
}

const LEADING_MARK =
  /^\s*(?:[-*•·–—+>]\s*)?(?:\[[ xX\u2713\u2714]?\]\s*|[\u2610-\u2612\u2705\u2713\u2714]\s*)?(?:\d{1,3}[.)]\s+)?/u;

const titleMatcher = createOptionMatcher<string>({ foldPlurals: true });

/** The most lines one paste adds, so a long list stays one quick write. */
export const PASTE_LINE_LIMIT = 100;

export interface PastedList {
  lines: PastedLine[];
  /** Lines past the limit, left out. */
  leftOutCount: number;
}

/** The to-dos in pasted text, one per line, with bullets, numbers and boxes dropped, empty lines skipped and at most the limit kept. */
export function splitPastedList(
  text: string,
  existingTitles: readonly string[],
): PastedList {
  const titles = text
    .split(/\r?\n/)
    .map((line) => line.replace(LEADING_MARK, '').trim())
    .filter((title) => title !== '');
  const lines = titles
    .slice(0, PASTE_LINE_LIMIT)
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
  return { lines, leftOutCount: Math.max(0, titles.length - PASTE_LINE_LIMIT) };
}

/** Pasted text that holds more than one to-do, or `null` for a single line. */
export function readPastedList(
  text: string,
  existingTitles: readonly string[],
): PastedList | null {
  const list = splitPastedList(text, existingTitles);
  return list.lines.length > 1 ? list : null;
}
