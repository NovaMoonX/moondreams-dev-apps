// The word on the badge that says what a circle sees of you right now, on the map's circle button and in its list of
// circles (owner, Dec 25: the dropdown "should have a badge to indicate the share level for the user"). It is what is
// true now, never only the level picked: a break, a change that hasn't been sent, a phone with no location and a Live
// that is slowed each say so, so nobody reads "Live" while their circle sees something else. Pure, with type imports
// only, so scripts/checkLevels.mjs runs it.
import type { Shows } from '../data/breakTimes';
import type { SharingLevel } from '../data/sharing';
import type { LivePause } from '../live/liveDot';

/** What the phone is missing (`requiredMissing` in src/lib/permissions.ts): without it no new spot is sent. */
type Missing = 'location' | 'phone-location' | 'precise' | 'always';

export type BadgeInputs = {
  /** What the circle sees by the person's own record there (`memberShows`). */
  shows: Shows;
  /** The level names people see everywhere else (LEVEL_CHOICES' chips), so the badge never has a second name for one. */
  words: Record<SharingLevel, string>;
  /** A change picked here is still waiting for a signal, so the circle has the old one. */
  notSent: boolean;
  missing: Missing | null;
  /** Why this phone's Live isn't at full pace, from the Live record the circle reads. */
  pause: LivePause | null;
};

/**
 * - `live`: the green dot, only for Live at its full pace.
 * - `attention`: the circle sees less, or something else, than the person may expect.
 * - `plain`: everything else.
 */
export type MyBadge = { word: string; tone: 'live' | 'plain' | 'attention' };

const attention = (word: string): MyBadge => ({ word, tone: 'attention' });

/** The badge for one circle. A waiting change comes first, since every other answer is about to change. */
export function myBadge({ shows, words, notSent, missing, pause }: BadgeInputs): MyBadge {
  if (notSent) return attention('Not sent yet');
  if (shows === 'onBreak') return { word: 'On a break', tone: 'plain' };
  // Hidden sends nothing, so a phone with no location changes nothing for this circle.
  if (shows === 'nothing') return { word: words.nothing, tone: 'plain' };
  if (missing === 'location' || missing === 'phone-location') return attention('Location off');
  if (missing !== null) return attention('Not updating');
  if (shows === 'live' || shows === 'goLive') {
    if (pause === 'battery' || pause === 'saver') return attention(`${words.stream} slowed`);
    if (pause === 'locationOff') return attention('Location off');
    if (pause === 'closed') return attention(`${words.stream} paused`);
    return { word: words.stream, tone: 'live' };
  }
  return { word: shows === 'spot' ? words.live : words.places, tone: 'plain' };
}
