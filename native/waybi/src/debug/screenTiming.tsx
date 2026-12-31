import { useFocusEffect } from 'expo-router';
import { Text } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';

// Development and test builds only: how long a screen takes to show what it's for (Nova, Dec 31: "Tab loads or screen
// loads should never be slow"). Timed from the screen's focus, its first open or a return to it, to the first render
// where `ready` is true, with that screen's renders counted in between. Like the Map tab's line (#2078), it shows as a
// hidden probe line a flow reads (testID `<name>-timing`) and in the app's log:
//   [ScreenTiming] history open 320ms renders=4
//   [ScreenTiming] history return 40ms renders=1
// A release build measures nothing.

export type ScreenTiming = { line: string; testID: string };

export function useScreenTiming(name: string, ready: boolean): ScreenTiming {
  const waiting = useRef<{ kind: 'open' | 'return'; since: number; renders: number } | null>(null);
  const opened = useRef(false);
  const [line, setLine] = useState(`${name} timing none`);

  useFocusEffect(
    useCallback(() => {
      if (!__DEV__) return;
      waiting.current = { kind: opened.current ? 'return' : 'open', since: Date.now(), renders: 0 };
      opened.current = true;
      setLine(`${name} timing waiting`);
    }, [name]),
  );

  // Runs after every render on purpose, to count them; it sets the line once, when ready, and then stops waiting.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const now = waiting.current;
    if (!__DEV__ || !now) return;
    now.renders += 1;
    if (!ready) return;
    waiting.current = null;
    const text = `${name} ${now.kind} ${Date.now() - now.since}ms renders=${now.renders}`;
    console.log(`[ScreenTiming] ${text}`);
    setLine(text);
  });

  return { line, testID: `${name}-timing` };
}

/** The probe line itself: tiny and almost clear, read by a flow, never seen. Nothing in a release build. */
export function TimingProbe({ timing }: { timing: ScreenTiming }) {
  if (!__DEV__) return null;
  return (
    <Text testID={timing.testID} style={PROBE}>
      {timing.line}
    </Text>
  );
}

const PROBE = { position: 'absolute', left: 0, top: 0, fontSize: 2, lineHeight: 3, opacity: 0.02 } as const;
