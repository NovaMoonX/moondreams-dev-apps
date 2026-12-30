import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { useWaitingSince } from '@/data/pendingChoices';
import { onBreak } from '@/data/breakTimes';
import type { SharingLevel } from '@/data/sharing';

/** What the circle still has while a change waits, as the end of "Until you're back online, Family still …". */
export const STILL_SEES: Record<SharingLevel | 'break', string> = {
  stream: 'sees you move, live',
  live: 'sees your dot on the map',
  places: 'hears when you come and go',
  nothing: "doesn't see you",
  // A break running on the server, which the circle sees as **Taking a break** whatever the level.
  break: "sees that you're taking a break",
};

/** What the circle has now, by the server's record: a running break wins over the level. */
export const stillSees = (me: { level: SharingLevel; breakUntil?: number | null }, nowMs: number): SharingLevel | 'break' =>
  onBreak(me.breakUntil ?? null, nowMs) ? 'break' : me.level;

/** The line under a waiting change: it says plainly that the circle keeps the old level until it's sent. */
export const notSentLine = (name: string, still: SharingLevel | 'break') =>
  `Not sent yet. Until you're back online, ${name || 'this circle'} still ${STILL_SEES[still]}.`;

/** A change that lands this soon never shows the line, so a good signal sees no flicker. */
const SHOW_AFTER_MS = 2000;

/**
 * Under a circle's choice while it hasn't reached the server (#1832): the phone shows the new choice at once, so this
 * says plainly that the circle still has the old one (owner's pick, Dec 24, 12:46 PM: line B). It goes once there's
 * a signal, even if Waybi was closed meanwhile.
 */
/** Whether a change for this circle has waited long enough to say so (SHOW_AFTER_MS), so a good signal sees nothing. */
export function useNotSentShown(uid: string, cid: string): boolean {
  const since = useWaitingSince(uid, cid);
  const [shownFor, setShownFor] = useState<number | null>(null);
  useEffect(() => {
    if (since === null) return;
    const timer = setTimeout(() => setShownFor(since), Math.max(0, since + SHOW_AFTER_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [since]);
  const shown = since !== null && shownFor === since;
  // Throwaway probe (#2022, Dec 30): when the line shows and goes, for the send-after-signal probe's times.
  useEffect(() => {
    if (__DEV__) console.info(`[Probe] not-sent line ${shown ? 'shown' : 'gone'} ${cid} at ${new Date().toISOString()}`);
  }, [shown, cid]);
  return shown;
}

export function NotSentYet({ uid, cid, name, still }: { uid: string; cid: string; name: string; still: SharingLevel | 'break' }) {
  if (!useNotSentShown(uid, cid)) return null;
  return (
    <Text testID='not-sent-yet' className='font-sans-bold text-sm text-foreground'>
      {notSentLine(name, still)}
    </Text>
  );
}
