// Waybi's illustrations as plain data: one copy that the app's onboarding (react-native-svg) and the Waybi web
// page (the browser's own SVG) both draw, so the two can't drift apart (owner, Dec 21). A drawing names its colours
// by role (`primary`, `fig`), never by hex, so it follows light and dark on each platform; Pip's and the people's
// own colours are fixed hex, the same on both themes.

/** The colour roles a drawing can use. Each maps to one of the app's theme tokens and one of the page's. */
export const ART_ROLES = [
  'bg',
  'tint',
  'onTint',
  'surface',
  'sheet',
  'ink',
  'muted',
  'line',
  'primary',
  'onPrimary',
  'icon',
  'live',
  'liveRing',
  'stale',
  'fig',
  'figSoft',
  /** The drawings' two plums (pins, shirts, confetti, dots): apart from each other and from Pip's disc in both modes. */
  'first',
  'second',
  'onSecond',
  'road',
  'park',
  /** The thin outline round a label or a card, so it stands apart from a road the same colour as itself. */
  'edge',
  /** A row on a sheet. */
  'row',
] as const;

export type ArtRole = (typeof ART_ROLES)[number];

/** A role, a fixed hex colour (Pip, skin tones) or none. */
export type Paint = ArtRole | `#${string}` | 'none';

/** The type a label is set in: the app's body font at 800 (`label`) or its title font at 600 (`title`). */
export type ArtFont = 'label' | 'title';

type Common = {
  fill?: Paint;
  stroke?: Paint;
  strokeWidth?: number;
  strokeLinecap?: 'round' | 'butt' | 'square';
  strokeLinejoin?: 'round' | 'miter' | 'bevel';
  strokeDasharray?: string;
  opacity?: number;
  transform?: string;
};

export type ArtNode =
  | (Common & {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
    })
  | (Common & { kind: 'circle'; cx: number; cy: number; r: number })
  | (Common & {
      kind: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
    })
  | (Common & { kind: 'path'; d: string })
  | (Common & {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      font: ArtFont;
      fontSize: number;
      textAnchor?: 'start' | 'middle' | 'end';
    })
  | (Common & { kind: 'group'; children: ArtNode[] });

/** One illustration: its drawing box and its shapes, back to front. */
export type Art = {
  /** What it shows, for the people who change it; the art itself is decoration and hidden from screen readers. */
  about: string;
  width: number;
  height: number;
  /** The background its card sits on (the canvas's tinted card), or `none` for a drawing with its own ground. */
  card: ArtRole | 'none';
  nodes: ArtNode[];
};

/** Hex colours for every role, light and dark: the web page's palette, held equal to the app's theme tokens by `npm run check:waybi-art`. */
export type ArtPalette = Record<ArtRole, string>;
