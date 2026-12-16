import { useEffect, useRef, useState, type ReactNode } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import FallbackImage from '@/components/FallbackImage';
import { isDrawableLogoSrc } from '@/utils/brandLogoUtils';

interface BrandLogoTileProps {
  src: string | null;
  /** The tile's size, radius and border; its ground is the tile's own. */
  className: string;
  /** Drawn when there is no logo or it fails to load. */
  fallback: ReactNode;
}

const PROBE_SIZE = 32;
const LIGHT_MARK_LUMINANCE = 0.92;
const MIN_TRANSPARENT_SHARE = 0.25;

const KEY_EDGE = 32;

// Whether each logo is a light mark that vanishes on white, settled once per logo for the session.
const lightMarks = new Map<string, boolean>();
// Tiles showing the same logo share one read.
const probes = new Map<string, Promise<boolean>>();

// An inline image is long, so it is keyed by its length and both ends.
const toProbeKey = (src: string) =>
  src.startsWith('data:')
    ? `${src.length}:${src.slice(0, KEY_EDGE)}:${src.slice(-KEY_EDGE)}`
    : src;

// logo.dev is asked for the light-theme mark, so its logos are never read back.
const isProbeable = (src: string) => {
  if (src.startsWith('data:')) return true;
  try {
    return new URL(src).hostname !== 'img.logo.dev';
  } catch {
    return false;
  }
};

const isLightMark = (pixels: Uint8ClampedArray) => {
  const total = pixels.length / 4;
  const stats = Array.from({ length: total }, (_, index) => index * 4).reduce(
    (acc, at) =>
      pixels[at + 3] > 127
        ? {
            ...acc,
            opaque: acc.opaque + 1,
            luminance:
              acc.luminance +
              (0.2126 * pixels[at] +
                0.7152 * pixels[at + 1] +
                0.0722 * pixels[at + 2]) /
                255,
          }
        : acc,
    { opaque: 0, luminance: 0 },
  );
  return (
    stats.opaque > 0 &&
    (total - stats.opaque) / total >= MIN_TRANSPARENT_SHARE &&
    stats.luminance / stats.opaque > LIGHT_MARK_LUMINANCE
  );
};

/** Reads the logo in a second, cross-origin request; a logo the browser will not let us read stays on white. */
const probe = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    if (!src.startsWith('data:')) image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => resolve(false);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = PROBE_SIZE;
        canvas.height = PROBE_SIZE;
        const context = canvas.getContext('2d');
        if (context === null) return resolve(false);
        context.drawImage(image, 0, 0, PROBE_SIZE, PROBE_SIZE);
        resolve(
          isLightMark(context.getImageData(0, 0, PROBE_SIZE, PROBE_SIZE).data),
        );
      } catch {
        resolve(false);
      }
    };
    image.src = src;
  });

/** A company's logo on a white tile, or on a dark one when the mark itself is white; `fallback` when there is none or it fails to load. The image is never held back for the check, which starts once it has shown. */
function BrandLogoTile({ src, className, fallback }: BrandLogoTileProps) {
  const [, setSettled] = useState(0);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  if (src === null || !isDrawableLogoSrc(src)) return fallback;
  const key = toProbeKey(src);

  const handleLoad = () => {
    if (lightMarks.has(key) || !isProbeable(src)) return;
    const pending = probes.get(key) ?? probe(src);
    probes.set(key, pending);
    void pending.then((isLight) => {
      lightMarks.set(key, isLight);
      probes.delete(key);
      if (isMounted.current) setSettled((count) => count + 1);
    });
  };

  return (
    <FallbackImage
      src={src}
      alt=''
      aria-hidden='true'
      onLoad={handleLoad}
      className={join(
        className,
        'object-contain',
        lightMarks.get(key) ? 'bg-neutral-900' : 'bg-white',
      )}
      fallback={fallback}
    />
  );
}

export default BrandLogoTile;
