import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { useWaitingSince } from '@/data/pendingChoices';

/** A change that lands this soon never shows the line, so a good signal sees no flicker. */
const SHOW_AFTER_MS = 2000;

/**
 * Under a circle's choice while it hasn't reached the server (#1832): the phone shows the new choice at once, so this
 * says plainly that the circle doesn't have it yet. It goes once there's a signal, even if Waybi was closed meanwhile.
 */
export function NotSentYet({ uid, cid }: { uid: string; cid: string }) {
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
      {"Not sent yet. Waybi sends it when you're back online."}
    </Text>
  );
}
