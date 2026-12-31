import type { ArtNode, ArtRole, Paint } from './types';

// Pieces the drawings share, as the canvas draws them.

/** Pip's own colours: the same on light and dark, so the owl is the one warm thing on a screen. */
export const PIP = {
  backdrop: '#B4A8CC',
  feather: '#8A5E40',
  wing: '#6E4A32',
  tuft: '#5E3F2C',
  face: '#EAD4B5',
  belly: '#F3E6D2',
  eye: '#F2B544',
  pupil: '#241D30',
  beak: '#E59A3C',
  chest: '#C89A6E',
  glint: '#FFFFFF',
} as const;

/** The people's skin tones, the same on light and dark. */
export const SKIN = {
  light: '#F3C9A8',
  medium: '#E2AE88',
  deep: '#B07A55',
} as const;

/** Pip in its 200 × 200 box, placed with a transform such as "translate(146 18) scale(0.25)". */
export const pip = (transform?: string) => owl(PIP, transform);

export type OwlColours = Record<keyof typeof PIP, `#${string}`>;

/** Pip's ears, as the canvas draws them. */
const EARS = ['M58 54 Q50 24 78 38 Z', 'M142 54 Q150 24 122 38 Z'] as const;

/** An owl's parts from back to front, for a drawing that puts something between them (a jersey under the face). */
export const owlLayers = (
  colours: OwlColours,
  ears: readonly [string, string] = EARS,
): Record<'ears' | 'body' | 'wings' | 'belly' | 'face', ArtNode[]> => ({
  ears: [
    {
      kind: 'path',
      d: ears[0],
      fill: colours.tuft,
      stroke: colours.tuft,
      strokeWidth: 6,
      strokeLinejoin: 'round',
    },
    {
      kind: 'path',
      d: ears[1],
      fill: colours.tuft,
      stroke: colours.tuft,
      strokeWidth: 6,
      strokeLinejoin: 'round',
    },
  ],
  body: [
    { kind: 'ellipse', cx: 100, cy: 112, rx: 62, ry: 70, fill: colours.feather },
  ],
  wings: [
    { kind: 'ellipse', cx: 48, cy: 128, rx: 14, ry: 32, fill: colours.wing },
    { kind: 'ellipse', cx: 152, cy: 128, rx: 14, ry: 32, fill: colours.wing },
  ],
  belly: [
    { kind: 'ellipse', cx: 100, cy: 142, rx: 38, ry: 34, fill: colours.belly },
    {
      kind: 'path',
      d: 'M86 134 q5 5 10 0 M104 134 q5 5 10 0 M95 148 q5 5 10 0',
      fill: 'none',
      stroke: colours.chest,
      strokeWidth: 3,
      strokeLinecap: 'round',
    },
  ],
  face: [
    { kind: 'circle', cx: 78, cy: 90, r: 27, fill: colours.face },
    { kind: 'circle', cx: 122, cy: 90, r: 27, fill: colours.face },
    { kind: 'circle', cx: 78, cy: 90, r: 17, fill: colours.eye },
    { kind: 'circle', cx: 122, cy: 90, r: 17, fill: colours.eye },
    { kind: 'circle', cx: 79, cy: 91, r: 10, fill: colours.pupil },
    { kind: 'circle', cx: 121, cy: 91, r: 10, fill: colours.pupil },
    { kind: 'circle', cx: 83, cy: 86, r: 3.5, fill: colours.glint },
    { kind: 'circle', cx: 125, cy: 86, r: 3.5, fill: colours.glint },
    {
      kind: 'path',
      d: 'M94 106 L106 106 L100 116 Z',
      fill: colours.beak,
      stroke: colours.beak,
      strokeWidth: 4,
      strokeLinejoin: 'round',
    },
    { kind: 'ellipse', cx: 86, cy: 181, rx: 8, ry: 5, fill: colours.beak },
    { kind: 'ellipse', cx: 114, cy: 181, rx: 8, ry: 5, fill: colours.beak },
  ],
});

/** An owl of Pip's shape in its 200 × 200 box, in the colours given: Pip's own, or a friend's. */
export function owl(colours: OwlColours, transform?: string, ears: readonly [string, string] = EARS): ArtNode {
  const { ears: tufts, body, wings, belly, face } = owlLayers(colours, ears);
  return { kind: 'group', transform, children: [...tufts, ...body, ...wings, ...belly, ...face] };
}

/** A standing person with their feet at (x, y): two legs, a rounded body, head and hair. */
export function person({
  x,
  y,
  scale = 1,
  body,
  skin,
  fig,
}: {
  x: number;
  y: number;
  scale?: number;
  body: ArtRole;
  skin: Paint;
  fig: ArtRole;
}): ArtNode {
  return {
    kind: 'group',
    transform: `translate(${x} ${y}) scale(${scale})`,
    children: [
      {
        kind: 'rect',
        x: -10,
        y: -42,
        width: 9,
        height: 42,
        rx: 4.5,
        fill: fig,
      },
      { kind: 'rect', x: 1, y: -42, width: 9, height: 42, rx: 4.5, fill: fig },
      {
        kind: 'rect',
        x: -16,
        y: -86,
        width: 32,
        height: 50,
        rx: 15,
        fill: body,
      },
      { kind: 'circle', cx: 0, cy: -101, r: 13, fill: skin },
      {
        kind: 'path',
        d: 'M-13.5 -102 A13.5 13.5 0 0 1 13.5 -102 Q6 -109 -2 -107 Q-9 -106 -13.5 -102 Z',
        fill: fig,
      },
    ],
  };
}

/** A map pin with its point at (x, y). */
export function pin({
  x,
  y,
  scale = 1,
  fill,
  hole,
}: {
  x: number;
  y: number;
  scale?: number;
  fill: ArtRole;
  hole: ArtRole;
}): ArtNode {
  return {
    kind: 'group',
    transform: `translate(${x} ${y}) scale(${scale})`,
    children: [
      {
        kind: 'path',
        d: 'M0 0 C-9 -12 -15 -20 -15 -28 A15 15 0 0 1 15 -28 C15 -20 9 -12 0 0 Z',
        fill,
      },
      { kind: 'circle', cx: 0, cy: -28, r: 6, fill: hole },
    ],
  };
}

/** A small pin with a named pill above it, as on the places page. */
export function placePin({
  x,
  y,
  label,
  pillX,
  pillWidth,
  labelX,
}: {
  x: number;
  y: number;
  label: string;
  pillX: number;
  pillWidth: number;
  labelX: number;
}): ArtNode {
  return {
    kind: 'group',
    transform: `translate(${x} ${y})`,
    children: [
      {
        kind: 'path',
        d: 'M0 0 C-8 -10 -12 -17 -12 -23 A12 12 0 0 1 12 -23 C12 -17 8 -10 0 0 Z',
        fill: 'first',
      },
      { kind: 'circle', cx: 0, cy: -23, r: 4.5, fill: 'sheet' },
      {
        kind: 'rect',
        x: pillX,
        y: -58,
        width: pillWidth,
        height: 24,
        rx: 12,
        fill: 'sheet',
        stroke: 'edge',
        strokeWidth: 1.5,
      },
      {
        kind: 'text',
        x: labelX,
        y: -41.5,
        textAnchor: 'middle',
        font: 'label',
        fontSize: 12,
        fill: 'ink',
        text: label,
      },
    ],
  };
}

/** A line icon from a 24 × 24 box, centred on x and y at `size`, as the app draws its icons. */
export function lineIcon({
  x,
  y,
  size,
  lines,
  stroke,
}: {
  x: number;
  y: number;
  size: number;
  lines: readonly string[];
  stroke: ArtRole;
}): ArtNode {
  const scale = size / 24;
  return {
    kind: 'group',
    transform: `translate(${x - size / 2} ${y - size / 2}) scale(${scale})`,
    children: lines.map((d) => ({
      kind: 'path',
      d,
      stroke,
      strokeWidth: 2.2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      fill: 'none',
    })),
  };
}

/** A circle as a path, for an icon's round parts. */
export const ring = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
