// Whether **Report a problem** shows its words at the top of a tab, or only its picture. Pure: `npm run reports:check`
// runs it. On the map it is always round, in the column under your picture.

/** The words stop growing here, so they fit beside a tab's title at the largest text. */
export const WORDS_MAX_SCALE = 1.1;

/** The button without its words (icon, gaps and padding), and the words at normal text, both rounded up. */
const FRAME = 46;
const WORDS = 116;
/** Each round button beside it (your picture, and a tab's own such as Add a place), with the gap before it. */
const BESIDE = 44 + 8;
/** Between the title and the buttons. */
const GAP = 12;
/** Room left over once everything fits. */
const SPARE = 8;

type Fit = { row: number; taken: number; fontScale: number; beside: number };

export function fitsReportWords({ row, taken, fontScale, beside }: Fit): boolean {
  const words = FRAME + WORDS * Math.min(fontScale, WORDS_MAX_SCALE);
  return row - taken - GAP - beside * BESIDE - words >= SPARE;
}
