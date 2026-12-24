import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { useWaitingSince } from '@/data/pendingChoices';
import type { SharingLevel } from '@/data/sharing';

/** What the circle still has while a change waits, as the end of "Until you're back online, Family still …". */
export const STILL_SEES: Record<SharingLevel, string> = {
  stream: 'sees you move, live',
  live: 'sees your dot on the map',
  places: 'hears when you come and go',
  nothing: "doesn't see you",
};

/** The line under a waiting change: it says plainly that the circle keeps the old level until it's sent. */
export const notSentLine = (name: string, still: SharingLevel) =>
  `Not sent yet. Until you're back online, ${name || 'this circle'} still ${STILL_SEES[still]}.`;

/** A change that lands this soon never shows the line, so a good signal sees no flicker. */
const SHOW_AFTER_MS = 2000;

/**
 * Under a circle's choice while it hasn't reached the server (#1832): the phone shows the new choice at once, so this
 * says plainly that the circle still has the old one (owner's pick, Dec 24, 12:46 PM: line B). It goes once there's
 * a signal, even if Waybi was closed meanwhile.
 */
export function NotSentYet({ uid, cid, name, still }: { uid: string; cid: string; name: string; still: SharingLevel }) {
  const since = useWaitingSince(uid, cid);
  const [shownFor, setShownFor] = useState<number | null>(null);
  useEffect(() => {
    if (since === null) return;
    const timer = setTimeout(() => setShownFor(since), Math.max(0, since + SHOW_AFTER_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [since]);
  if (since === null || shownFor !== since) return null;
  return (
    <Text testID='not-sent-yet' className='font-sans-bold text-sm text-foreground'>
      {notSentLine(name, still)}
    </Text>
  );
}
