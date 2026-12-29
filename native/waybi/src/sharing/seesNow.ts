import type { MyBadge } from '../circles/myBadge';
import type { Shows } from '../data/breakTimes';

type Now = {
  /** The badge the map's circle button shows for this circle (src/circles/myBadge.ts). */
  badge: MyBadge;
  shows: Shows;
  /** When a running break ends, as a clock time; null for one with no end. */
  breakEnds: string | null;
  /** When a Go Live ends, as a clock time; null for someone at Live, which has no end. */
  liveEnds: string | null;
};

/**
 * What a circle sees of you now, for its row on Sharing: the badge's own word, with the end of a break or of a timed
 * Live where there's room to say it. A badge that says something is off keeps its word. Pure, with type imports only, so
 * `npm run levels:check` runs it.
 */
export function seesNow({ badge, shows, breakEnds, liveEnds }: Now): string {
  if (badge.tone === 'attention') return badge.word;
  if (shows === 'onBreak') return breakEnds === null ? "Break until you're back" : `Break until ${breakEnds}`;
  if (badge.tone === 'live' && liveEnds !== null) return `${badge.word} until ${liveEnds}`;
  return badge.word;
}

/** From this text size on, what follows the level has its own line. */
const LARGE_TEXT = 1.15;
/** Longer than "until 11:59 PM", it doesn't fit beside the level in a column of an unfolded phone. */
const LONGEST_BESIDE = 14;

/** Whether the fact after the level goes under it, so no dot is left hanging where the line would wrap. */
export const goesUnder = (rest: string, fontScale: number): boolean =>
  fontScale >= LARGE_TEXT || rest.length > LONGEST_BESIDE;

/** The fact as a line of its own. It can wrap, but never between a time and its AM or PM. */
export const asOwnLine = (words: string): string =>
  (words.charAt(0).toUpperCase() + words.slice(1)).replace(/ (?=[AP]M\b)/g, '\u00a0');

/**
 * What one person you share with sees of you now, and when the share ends. While all is well the two are one line
 * ("Live", "until 9 PM"). Beside a word that says something is off, "until 9 PM" would read as when that ends, so there
 * the end has its own words and its own line.
 */
export function shareSeesNow(badge: MyBadge, ends: string): { sees: string; rest: string; hasOwnLine: boolean } {
  const isOff = badge.tone === 'attention';
  return { sees: badge.word, rest: isOff ? `Share ends ${ends}` : `until ${ends}`, hasOwnLine: isOff };
}
