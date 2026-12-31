import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

// Development and test builds only: how long the Map tab takes to be usable (Nova, Dec 31: going back to the map is
// slow every time). Measured from the tap on the Map tab (or the tab's focus, when it came back another way) to the
// first frame MapLibre finishes drawing after it, with the map's renders counted in between. It shows on the map as a
// hidden probe line a flow reads (testID `map-timing`) and in the app's log:
//   [MapTiming] open 2140ms renders=9      the map's first start this run
//   [MapTiming] return 180ms renders=1 focus=40ms   back to the Map tab from another tab (focus: tap to the tab's focus)
// A release build measures nothing.

let tappedAt: number | null = null;

/** For the tab bar's listener: the tap on the Map tab that starts a return. */
export const markMapTabTap = (): void => {
  if (__DEV__) tappedAt = Date.now();
};

export type MapTiming = { line: string; onFrame: () => void };

/** The probe line, and the handler for MapLibre's finished frames. Counts the map screen's renders while it waits. */
export function useMapTiming(): MapTiming {
  const navigation = useNavigation();
  const waiting = useRef<{
    kind: 'open' | 'return';
    since: number;
    renders: number;
    focusMs?: number;
  } | null>(null);
  const [line, setLine] = useState('map timing none');
  // The open is timed from the map screen's first commit; every commit while waiting counts as a render.
  useEffect(() => {
    if (__DEV__)
      waiting.current = { kind: 'open', since: Date.now(), renders: 0 };
  }, []);
  useEffect(() => {
    if (waiting.current) waiting.current.renders += 1;
  });

  useEffect(() => {
    if (!__DEV__) return undefined;
    return navigation.addListener('focus', () => {
      // The first focus is the open, already being timed.
      if (waiting.current?.kind === 'open') return;
      const since =
        tappedAt !== null && Date.now() - tappedAt < 2000
          ? tappedAt
          : Date.now();
      waiting.current = {
        kind: 'return',
        since,
        renders: 0,
        focusMs: Date.now() - since,
      };
      setLine('map timing waiting');
    });
  }, [navigation]);

  const onFrame = useCallback(() => {
    const now = waiting.current;
    if (!__DEV__ || !now) return;
    waiting.current = null;
    tappedAt = null;
    const focus = now.focusMs === undefined ? '' : ` focus=${now.focusMs}ms`;
    const text = `map ${now.kind} ${Date.now() - now.since}ms renders=${now.renders}${focus}`;
    console.log(`[MapTiming] ${text.slice(4)}`);
    setLine(text);
  }, []);

  return { line, onFrame };
}
