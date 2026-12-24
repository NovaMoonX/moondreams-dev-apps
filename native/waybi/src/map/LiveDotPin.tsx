import { ViewAnnotation } from '@maplibre/maplibre-react-native';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { GLIDE_FRAME_MS, glideAt, glideFrame, shouldGlide } from '@/live/liveDot';

const FRAME_MS = Platform.OS === 'ios' ? GLIDE_FRAME_MS.ios : GLIDE_FRAME_MS.android;

/**
 * Every pin sits in the same fixed square, set in plain numbers rather than classes. Android draws a pin into the map
 * as a picture of its box, taken when the box is first laid out; a Live pin's ring and halo (60pt across, PersonRow's
 * `mapRing`) were sometimes cut off at a square edge when that picture was taken before the ring's padding applied.
 * A box that never changes size can't be caught mid-layout. `npm run pin-box:check` keeps it larger than the biggest
 * pin.
 */
export const PIN_BOX_PT = 64;
const PIN_BOX = { width: PIN_BOX_PT, height: PIN_BOX_PT, alignItems: 'center', justifyContent: 'center' } as const;

type Props = {
  id: string;
  lngLat: [number, number];
  /**
   * Changes whenever the pin's picture changes (theme, ring, badge, initial: `pinLook`). Android draws each pin into the
   * map as a picture taken again only when its size changes, and the fixed box never does, so the pin is made again for
   * each new look; the glide carries on.
   */
  lookKey: string;
  onPress: () => void;
  children: ReactElement;
};

/**
 * A person's pin that glides to each new spot instead of jumping, drawn again on the screen's frames while it moves.
 * Only this pin redraws while it glides; a long jump (a first spot, a phone that was off) is drawn at once.
 */
export function LiveDotPin({ id, lngLat, lookKey, onPress, children }: Props) {
  const [lon, lat] = lngLat;
  const [shown, setShown] = useState<[number, number]>(lngLat);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });

  useEffect(() => {
    const from = shownRef.current;
    const to: [number, number] = [lon, lat];
    if (!shouldGlide(from, to)) {
      const jump = setTimeout(() => setShown(to), 0);
      return () => clearTimeout(jump);
    }
    const startedAt = Date.now();
    const run: { frame: number; drawnAtMs: number | null } = { frame: 0, drawnAtMs: null };
    const tick = () => {
      const elapsedMs = Date.now() - startedAt;
      const step = glideFrame(elapsedMs, run.drawnAtMs, FRAME_MS);
      if (step.draw) {
        run.drawnAtMs = elapsedMs;
        setShown(glideAt(from, to, step.t));
      }
      if (!step.done) run.frame = requestAnimationFrame(tick);
    };
    run.frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(run.frame);
  }, [lon, lat]);

  return (
    <ViewAnnotation key={lookKey} id={id} lngLat={shown} onPress={onPress}>
      <View collapsable={false} style={PIN_BOX}>
        {children}
      </View>
    </ViewAnnotation>
  );
}
