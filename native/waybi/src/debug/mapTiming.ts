import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

// Development and test builds only: how long the Map tab takes to be usable (Nova, Dec 31: going back to the map is
// slow every time). Measured from the tap on the Map tab (or the tab's focus, when it came back another way) to the
// first frame MapLibre finishes drawing after it, with the map's renders counted in between. It shows on the map as a
// hidden probe line a flow reads (testID `map-timing`) and in the app's log:
//   [MapTiming] open 2140ms renders=9      the map's first start this run
//   [MapTiming] return 180ms renders=1 focus=40ms first=90ms   back to the Map tab from another tab (focus: tap to the
//   tab's focus; first: tap to the first frame drawn at all, before every tile and name is in)
// While another tab is in front, the map must draw nothing: `hidden frames` on the probe counts frames drawn then.
// A release build measures nothing.

let tappedAt: number | null = null;

/** For the tab bar's listener: the tap on the Map tab that starts a return. */
export const markMapTabTap = (): void => {
  if (__DEV__) tappedAt = Date.now();
};

export type MapTiming = { line: string; onFrame: () => void; onAnyFrame: () => void; hiddenFrames: number };

/** The probe line, and the handler for MapLibre's finished frames. Counts the map screen's renders while it waits. */
export function useMapTiming(): MapTiming {
  const navigation = useNavigation();
  const waiting = useRef<{
    kind: 'open' | 'return';
    since: number;
    renders: number;
    focusMs?: number;
    firstMs?: number;
  } | null>(null);
  const hidden = useRef(false);
  const [hiddenFrames, setHiddenFrames] = useState(0);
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
    const off = navigation.addListener('blur', () => {
      hidden.current = true;
    });
    const on = navigation.addListener('focus', () => {
      hidden.current = false;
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
      // A map kept on screen needs no new frame to show: when none comes within half a second of the focus, the
      // return was done at the focus (logged with `kept`).
      const pending = waiting.current;
      setTimeout(() => {
        if (waiting.current !== pending || !pending) return;
        waiting.current = null;
        tappedAt = null;
        const text = `map return ${pending.focusMs}ms renders=${pending.renders} focus=${pending.focusMs}ms kept`;
        console.log(`[MapTiming] ${text.slice(4)}`);
        setLine(text);
      }, 500);
    });
    return () => {
      off();
      on();
    };
  }, [navigation]);

  // Every frame MapLibre draws, finished or not: the first one after a tap, and any drawn while the map is hidden.
  const onAnyFrame = useCallback(() => {
    if (!__DEV__) return;
    if (hidden.current) {
      setHiddenFrames((count) => count + 1);
      return;
    }
    const now = waiting.current;
    if (now && now.firstMs === undefined) now.firstMs = Date.now() - now.since;
  }, []);

  const onFrame = useCallback(() => {
    const now = waiting.current;
    if (!__DEV__ || !now) return;
    waiting.current = null;
    tappedAt = null;
    const focus =
      (now.focusMs === undefined ? '' : ` focus=${now.focusMs}ms`) +
      (now.firstMs === undefined ? '' : ` first=${now.firstMs}ms`);
    const text = `map ${now.kind} ${Date.now() - now.since}ms renders=${now.renders}${focus}`;
    console.log(`[MapTiming] ${text.slice(4)}`);
    setLine(text);
  }, []);

  return { line, onFrame, onAnyFrame, hiddenFrames };
}
