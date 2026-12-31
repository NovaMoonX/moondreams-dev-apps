import { useEffect, useRef, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { usePinRedraw } from '@/map/pinRefresh';
import { holdFor, markHeight } from '@/map/speedMark';

/** The text on show, changed at most every few seconds however often a new one comes. */
function useHeld(text: string): string {
  const [shown, setShown] = useState(text);
  const shownAt = useRef(0);
  useEffect(() => {
    if (text === shown) return;
    const timer = setTimeout(
      () => {
        shownAt.current = Date.now();
        setShown(text);
      },
      holdFor(shownAt.current, Date.now()),
    );
    return () => clearTimeout(timer);
  }, [text, shown]);
  return shown;
}

/** How fast someone moves, in a small white mark under their picture on the map (src/map/speedMark.ts). */
export function SpeedMark({ text }: { text: string }) {
  const { fontScale } = useWindowDimensions();
  const shown = useHeld(text);
  const redraw = usePinRedraw();
  // Android keeps a picture of the pin, so a new number asks for a new picture; the pin itself stays the same one.
  useEffect(() => {
    redraw();
  }, [redraw, shown]);
  return (
    <View
      testID='map-speed'
      className='bg-popover border-border items-center justify-center rounded-full border px-2'
      // As wide as two digits need from the start, so the pin keeps its size as the number changes.
      style={{ height: markHeight(fontScale), minWidth: 64 }}
    >
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} className='font-sans-extrabold text-foreground text-[13px] leading-[17px]'>
        {shown}
      </Text>
    </View>
  );
}
