import { useEffect, useState, type ReactNode } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import FallbackImage from '@/components/FallbackImage';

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

// Whether each logo is a light mark that vanishes on white, settled once per address for the session.
const lightMarks = new Map<string, boolean>();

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
    image.crossOrigin = 'anonymous';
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

/** A company's logo on a white tile, or on a dark one when the mark itself is white; `fallback` when there is none or it fails to load. The image is never held back for the check. */
function BrandLogoTile({ src, className, fallback }: BrandLogoTileProps) {
  const [, setSettled] = useState(0);

  useEffect(() => {
    if (src === null || lightMarks.has(src)) return;
    let isCurrent = true;
    void probe(src).then((isLight) => {
      lightMarks.set(src, isLight);
      if (isCurrent) setSettled((count) => count + 1);
    });
    return () => {
      isCurrent = false;
    };
  }, [src]);

  if (src === null || !src.startsWith('https://')) return fallback;
  return (
    <FallbackImage
      src={src}
      alt=''
      aria-hidden='true'
      className={join(
        className,
        'object-contain',
        lightMarks.get(src) ? 'bg-neutral-900' : 'bg-white',
      )}
      fallback={fallback}
    />
  );
}

export default BrandLogoTile;
