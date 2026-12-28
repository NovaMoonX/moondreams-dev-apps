// Whether **Report a problem** shows its words beside the map's circle button, or only its picture. Pure:
// `npm run reports:check` runs it.

/** The words stop growing here, so they fit beside a tab's title at the largest text. */
export const WORDS_MAX_SCALE = 1.1;

/** The button without its words (icon, gaps and padding), and the words at normal text, both rounded up. */
const FRAME = 46;
const WORDS = 116;
/** Add someone, with the gap on each side of it. */
const ADD_SOMEONE = 44 + 2 * 8;
/**
 * Room left over once everything fits. A circle button squeezed to make way leaves none, so a longer name always takes
 * the words away again instead of being cut off.
 */
const SPARE = 8;

export function fitsReportWords({ row, taken, fontScale }: { row: number; taken: number; fontScale: number }): boolean {
  const words = FRAME + WORDS * Math.min(fontScale, WORDS_MAX_SCALE);
  return row - taken - ADD_SOMEONE - words >= SPARE;
}
