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
  /** Why this phone's Live isn't at full pace, from the Live record the circle reads; undefined until it is read. */
  pause: LivePause | null | undefined;
  /** The phone has been out of touch for a while, so nothing it sends is arriving. */
  noSignal: boolean;
};

/**
 * - `live`: the green dot, only for Live at its full pace.
 * - `attention`: the circle sees less, or something else, than the person may expect.
 * - `break`: on a break, with its own icon.
 * - `plain`: everything else.
 */
export type MyBadge = { word: string; tone: 'live' | 'break' | 'plain' | 'attention' };

const attention = (word: string): MyBadge => ({ word, tone: 'attention' });

/**
 * The badge for one circle, or null while Live can't be told from slowed yet. A waiting change comes first, since every
 * other answer is about to change. No signal is said only for Live: the other levels never promise a spot this minute.
 */
export function myBadge({ shows, words, notSent, missing, pause, noSignal }: BadgeInputs): MyBadge | null {
  if (notSent) return attention('Not sent yet');
  if (shows === 'onBreak') return { word: 'On a break', tone: 'break' };
  // Hidden sends nothing, so a phone with no location changes nothing for this circle.
  if (shows === 'nothing') return { word: words.nothing, tone: 'plain' };
  if (missing === 'location' || missing === 'phone-location') return attention('Location off');
  if (missing !== null) return attention('Not updating');
  if (shows === 'live' || shows === 'goLive') {
    if (noSignal) return attention('No signal');
    if (pause === undefined) return null;
    if (pause === 'battery' || pause === 'saver') return attention(`${words.stream} slowed`);
    if (pause === 'locationOff') return attention('Location off');
    if (pause === 'closed') return attention(`${words.stream} paused`);
    return { word: words.stream, tone: 'live' };
  }
  return { word: shows === 'spot' ? words.live : words.places, tone: 'plain' };
}

/**
 * The badge for one person you share with for a while. Such a share is always Live (the rules let its viewer read the
 * Live record until it ends) and goes on through a break in a circle, so only the phone and its signal can change it.
 */
export const shareBadge = (phone: Omit<BadgeInputs, 'shows' | 'notSent'>): MyBadge | null =>
  myBadge({ ...phone, shows: 'live', notSent: false });
