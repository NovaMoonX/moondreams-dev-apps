// Colour sums for the drawings check: how different two colours look (OKLab distance) and how readable one is on the
// other (WCAG contrast).

type Triple = [number, number, number];

const toLinear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

function linearRgb(hex: string): Triple {
  const channel = (at: number) => toLinear(parseInt(hex.slice(at, at + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
}

const labCache = new Map<string, Triple>();

function oklabOfHex(hex: string): Triple {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** `#RRGGBB` or `oklch(L C H)` as OKLab. */
function oklab(colour: string): Triple {
  const known = labCache.get(colour);
  if (known) return known;
  const lch = colour.match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!lch && !/^#[0-9a-f]{6}$/i.test(colour)) throw new Error(`can't read the colour ${colour}`);
  const hue = lch ? (Number(lch[3]) * Math.PI) / 180 : 0;
  const lab: Triple = lch
    ? [Number(lch[1]), Number(lch[2]) * Math.cos(hue), Number(lch[2]) * Math.sin(hue)]
    : oklabOfHex(colour);
  labCache.set(colour, lab);
  return lab;
}

/** How far apart two colours look: 0 is the same colour, about 0.02 is hard to tell apart, black to white is 1. */
export function difference(a: string, b: string): number {
  const [first, second] = [oklab(a), oklab(b)];
  return Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]);
}

const luminance = (hex: string) => {
  const [r, g, b] = linearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** `over` drawn on `under` at `opacity`. */
export function blend(over: string, under: string, opacity: number): string {
  const channel = (at: number) =>
    Math.round(parseInt(over.slice(at, at + 2), 16) * opacity + parseInt(under.slice(at, at + 2), 16) * (1 - opacity))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`.toUpperCase();
}
