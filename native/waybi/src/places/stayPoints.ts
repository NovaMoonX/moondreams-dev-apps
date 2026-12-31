import { currentStay, type QuietSpan, type TimedSpot } from './suggestions';

// The phone's points place ideas read for the stay going on now (Dec 31: going back to the map was slow every time,
// since it read every point of the last 17 hours, up to 20,000 after long drives, while the map was being drawn).
// Only the newest are read, in pages that double, until the stay going on now starts inside them: a drive ends it
// within a few points, and a still phone keeps few points, so a page or two is the usual. Pure, so a check runs it.

/** The first page; it doubles while the stay could go back further, up to `MAX_POINTS`. */
export const FIRST_PAGE = 300;
export const MAX_POINTS = 20_000;

/** Newest first, as the phone's store gives its most recent points. */
export type ReadNewest = (limit: number) => readonly TimedSpot[];

/**
 * The points in [fromMs, toMs] that the stay going on at `toMs` can start from, oldest first: all of them when the
 * window holds fewer than a page, else enough newest pages that the stay starts after the oldest one read.
 */
export function stayPoints(
  readNewest: ReadNewest,
  fromMs: number,
  toMs: number,
  quiet: readonly QuietSpan[] = [],
): TimedSpot[] {
  for (let limit = FIRST_PAGE; ; limit *= 2) {
    const read = readNewest(limit);
    const inWindow = read
      .filter((p) => p.at >= fromMs && p.at <= toMs)
      .reverse();
    const reachedEnd =
      read.length < limit || (read.at(-1)?.at ?? Infinity) < fromMs;
    if (reachedEnd || limit >= MAX_POINTS) return inWindow;
    const stay = currentStay(inWindow, quiet);
    // The stay began after the oldest point read, so nothing older can change it.
    if (!stay || stay.since > (inWindow[0]?.at ?? -Infinity)) return inWindow;
  }
}
