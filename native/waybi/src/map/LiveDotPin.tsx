import { ViewAnnotation, type ViewAnnotationRef } from '@maplibre/maplibre-react-native';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { GLIDE_FRAME_MS, glideAt, glideFrame, glideMsFor, shouldGlide } from '@/live/liveDot';
import { PinRefreshProvider, usePinRemake } from '@/map/pinRefresh';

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
  /** When the spot was taken (its own `atMs`): the glide to it fills the time since the spot before (`glideMsFor`). */
  atMs?: number | null;
  onPress: () => void;
  children: ReactElement;
};

/**
 * A person's pin that glides to each new spot instead of jumping, drawn again on the screen's frames while it moves.
 * Only this pin redraws while it glides; a long jump (a first spot, a phone that was off) is drawn at once.
 */
export function LiveDotPin({ id, lngLat, lookKey, atMs = null, onPress, children }: Props) {
  const [lon, lat] = lngLat;
  const [shown, setShown] = useState<[number, number]>(lngLat);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });
  // The time of the spot being glided to, and of the one before it, for how long the glide lasts.
  const atRef = useRef<{ now: number | null; before: number | null }>({ now: atMs, before: null });
  useEffect(() => {
    if (atMs !== atRef.current.now) atRef.current = { now: atMs, before: atRef.current.now };
  }, [atMs]);

  useEffect(() => {
    const from = shownRef.current;
    const to: [number, number] = [lon, lat];
    if (!shouldGlide(from, to)) {
      const jump = setTimeout(() => setShown(to), 0);
      return () => clearTimeout(jump);
    }
    const { now, before } = atRef.current;
    const durationMs = glideMsFor(now !== null && before !== null ? now - before : null);
    const startedAt = Date.now();
    const run: { frame: number; drawnAtMs: number | null } = { frame: 0, drawnAtMs: null };
    const tick = () => {
      const elapsedMs = Date.now() - startedAt;
      const step = glideFrame(elapsedMs, run.drawnAtMs, FRAME_MS, durationMs);
      if (step.draw) {
        run.drawnAtMs = elapsedMs;
        setShown(glideAt(from, to, step.t));
      }
      if (!step.done) run.frame = requestAnimationFrame(tick);
    };
    run.frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(run.frame);
  }, [lon, lat]);

  // The same refresh as every other pin (src/map/pinRefresh.tsx), so a picture inside it can ask to be drawn again.
  const annotation = useRef<ViewAnnotationRef | null>(null);
  const { round, onLoaded } = usePinRemake(lookKey);
  return (
    <ViewAnnotation ref={annotation} key={`${lookKey}:${round}`} id={id} lngLat={shown} onPress={onPress}>
      <PinRefreshProvider annotation={annotation} onLoaded={onLoaded}>
        {children}
      </PinRefreshProvider>
    </ViewAnnotation>
  );
}
