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
