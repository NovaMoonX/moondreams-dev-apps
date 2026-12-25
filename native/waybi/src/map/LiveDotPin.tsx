import { ViewAnnotation } from '@maplibre/maplibre-react-native';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { GLIDE_FRAME_MS, glideAt, glideFor, glideFrame, shouldGlide } from '@/live/liveDot';

const FRAME_MS = Platform.OS === 'ios' ? GLIDE_FRAME_MS.ios : GLIDE_FRAME_MS.android;

type Props = {
  id: string;
  lngLat: [number, number];
  /**
   * Changes whenever the pin's picture changes at the same size (theme, freshness, badge, initial: `pinLook`). Android draws
   * each pin into the map as a picture taken again only when its size changes, so the pin is made again for each new
   * look; the glide carries on.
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
  // When the last new spot arrived, so a glide can last until the next one (glideFor).
  const lastArrivedAt = useRef<number | null>(null);
  useEffect(() => {
    shownRef.current = shown;
  });

  useEffect(() => {
    const from = shownRef.current;
    const to: [number, number] = [lon, lat];
    if (!shouldGlide(from, to)) {
      lastArrivedAt.current = null;
      const jump = setTimeout(() => setShown(to), 0);
      return () => clearTimeout(jump);
    }
    const startedAt = Date.now();
    const glide = glideFor(lastArrivedAt.current === null ? null : startedAt - lastArrivedAt.current);
    lastArrivedAt.current = startedAt;
    const run: { frame: number; drawnAtMs: number | null } = { frame: 0, drawnAtMs: null };
    const tick = () => {
      const elapsedMs = Date.now() - startedAt;
      const step = glideFrame(elapsedMs, run.drawnAtMs, FRAME_MS, glide.ms);
      if (step.draw) {
        run.drawnAtMs = elapsedMs;
        setShown(glideAt(from, to, step.t, glide.following));
      }
      if (!step.done) run.frame = requestAnimationFrame(tick);
    };
    run.frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(run.frame);
  }, [lon, lat]);

  return (
    <ViewAnnotation key={lookKey} id={id} lngLat={shown} onPress={onPress}>
      {children}
    </ViewAnnotation>
  );
}
