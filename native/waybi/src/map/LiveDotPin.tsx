import { ViewAnnotation } from '@maplibre/maplibre-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { glideAt, shouldGlide } from '@/live/liveDot';

/** How long a dot takes to glide to its next spot, and how many steps it is drawn in on the way. */
const GLIDE_MS = 800;
const GLIDE_STEPS = 8;

type Props = { id: string; lngLat: [number, number]; onPress: () => void; children: ReactNode };

/**
 * A person's pin that glides to each new spot instead of jumping, in a few steps so the map isn't redrawn every frame.
 * Only this pin redraws while it glides; a long jump (a first spot, a phone that was off) is drawn at once.
 */
export function LiveDotPin({ id, lngLat, onPress, children }: Props) {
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
    const timer = setInterval(() => {
      const t = (Date.now() - startedAt) / GLIDE_MS;
      setShown(glideAt(from, to, t));
      if (t >= 1) clearInterval(timer);
    }, GLIDE_MS / GLIDE_STEPS);
    return () => clearInterval(timer);
  }, [lon, lat]);

  return (
    <ViewAnnotation id={id} lngLat={shown} onPress={onPress}>
      {children}
    </ViewAnnotation>
  );
}
