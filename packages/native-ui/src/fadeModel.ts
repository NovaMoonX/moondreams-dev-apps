// The rules behind the soft fade at the bottom of a scroll area (docs/conventions/mobile-design.md): when it shows, and
// the colors it's made of. No imports, so checks run it (Waybi's `npm run bars:check`).

/** The least left to scroll before it counts as more: a point or two of rounding isn't something to scroll to. */
const LEAST_MORE = 4;

/** What a scroll area reports about itself. `viewport` and `content` are 0 until they're measured. */
export type ScrollReading = { offset: number; viewport: number; content: number };

/** True while something is below the bottom edge. `spare` is the empty room at the end, which nobody needs to reach. */
export const isMoreBelow = ({ offset, viewport, content }: ScrollReading, spare = 0): boolean =>
  viewport > 0 && content > 0 && content - offset - viewport > Math.max(spare, LEAST_MORE);

/** How strong the fade is on the way down: soft at first, and solid by the last few points. */
const STEPS = [
  { at: 0, alpha: 0 },
  { at: 60, alpha: 0.72 },
  { at: 100, alpha: 1 },
];

/**
 * The fade as a background image, from the surface's own color at no strength to all of it. It never starts from plain
 * `transparent`, which is see-through black and turns a light screen gray on the way. Null for a color it can't read.
 */
export function fadeImage(surface: string): string | null {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(surface.trim());
  const hex = short
    ? `#${short
        .slice(1)
        .map((digit) => digit + digit)
        .join('')}`
    : surface.trim();
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const stops = STEPS.map(
    ({ at, alpha }) =>
      `${hex}${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, '0')} ${at}%`,
  );
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}

type MoreBelow = {
  get: () => boolean;
  subscribe: (heard: () => void) => () => void;
  read: (change: Partial<ScrollReading>) => void;
  setSpare: (spare: number) => void;
};

/** Follows one scroll area and tells its fade only when the answer changes, so scrolling redraws nothing. */
export function moreBelowStore(): MoreBelow {
  let reading: ScrollReading = { offset: 0, viewport: 0, content: 0 };
  let spare = 0;
  let isMore = false;
  const listeners = new Set<() => void>();
  const settle = () => {
    const next = isMoreBelow(reading, spare);
    if (next === isMore) return;
    isMore = next;
    listeners.forEach((heard) => heard());
  };
  return {
    get: () => isMore,
    subscribe: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    read: (change) => {
      reading = { ...reading, ...change };
      settle();
    },
    setSpare: (room) => {
      spare = room;
      settle();
    },
  };
}
