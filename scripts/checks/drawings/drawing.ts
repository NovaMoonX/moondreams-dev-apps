import { Resvg } from '@resvg/resvg-js';

import {
  ART_PALETTE,
  artToSvg,
  type Art,
  type ArtNode,
  type ArtPalette,
  PIP,
  SKIN,
} from '../../../packages/shared/src/waybi/art/index.ts';
import { blend, contrast, difference } from './colour.ts';

// A drawing as the check sees it: one picture whose every paint is a label of its own, so the parts that touch can be
// read off the pixels, and what each label looks like in light and in dark.

export type Mode = 'light' | 'dark';
export type Paint = {
  name: string;
  light: string;
  dark: string;
  isText?: boolean;
  /** Pip's body or a skin tone, the same in both modes: compared only with what it meets. */
  isFixed?: boolean;
  /** For an outline, the fill it goes round. */
  outlines?: Paint;
};
export type Drawing = {
  name: string;
  /** The picture with a label colour for each paint, no text and no see-through shapes. */
  svg: string;
  width: number;
  labels: Map<string, Paint>;
};
export type Palettes = { light: ArtPalette; dark: ArtPalette };

const labelAt = (index: number) => {
  if (index > 49) throw new Error('a drawing with over 50 paints: space the labels closer together');
  return `#${(0x010203 + index * 0x050301).toString(16).padStart(6, '0').toUpperCase()}`;
};

/** Gives each paint that looks different from the others a label. */
function labeller() {
  const labels = new Map<string, Paint>();
  const byKey = new Map<string, string>();
  return {
    labels,
    label(paint: Paint) {
      const key = `${paint.name} ${paint.light} ${paint.dark} ${paint.outlines?.name ?? ''}`;
      const known = byKey.get(key);
      if (known) return known;
      const next = labelAt(byKey.size);
      byKey.set(key, next);
      labels.set(next, paint);
      return next;
    },
  };
}

/** About how wide a letter is, for the size it is set in. */
const LETTER = 0.5;

/** Pip's disc isn't his body: a pin beside it has to stand apart from it, so it is compared like any other colour. */
const BODY = new Set<string>(
  [...Object.values(PIP), ...Object.values(SKIN)].filter((hex) => hex !== PIP.backdrop).map((hex) => hex.toUpperCase()),
);

/** One of Waybi's shared drawings. Each role is a paint; words are a thin line of their colour, so what it sits on is read too. */
export function sharedDrawing(name: string, art: Art, palettes: Palettes = ART_PALETTE): Drawing {
  const { labels, label } = labeller();
  const inMode = (paint: string, mode: Mode) =>
    paint.startsWith('#') ? paint.toUpperCase() : palettes[mode][paint as keyof ArtPalette].toUpperCase();
  const ground = art.card === 'none' ? 'bg' : art.card;
  const toPaint = (paint: string, opacity = 1): Paint => {
    const shown = (mode: Mode) =>
      opacity < 1 ? blend(inMode(paint, mode), inMode(ground, mode), opacity) : inMode(paint, mode);
    return {
      name: opacity < 1 ? `${paint} at ${opacity}` : paint,
      light: shown('light'),
      dark: shown('dark'),
      isFixed: BODY.has(paint.toUpperCase()),
    };
  };
  const hasPaint = (paint: string | undefined): paint is string => paint !== undefined && paint !== 'none';
  const asPaint = (hex: string) => hex as `#${string}`;
  const labelled = (node: ArtNode, inGroup = 1): ArtNode => {
    const opacity = (node.opacity ?? 1) * inGroup;
    if (node.kind === 'group')
      return { ...node, opacity: undefined, children: node.children.map((child) => labelled(child, opacity)) };
    if (node.kind === 'text') {
      const fill = node.fill ?? 'ink';
      const length = node.text.length * node.fontSize * LETTER;
      return {
        kind: 'rect',
        x: node.x - (node.textAnchor === 'middle' ? length / 2 : node.textAnchor === 'end' ? length : 0),
        y: node.y - node.fontSize / 2,
        width: length,
        height: 2,
        fill: asPaint(label({ ...toPaint(fill, opacity), name: `the words "${node.text}"`, isText: true })),
        transform: node.transform,
      };
    }
    return {
      ...node,
      fill: hasPaint(node.fill) ? asPaint(label(toPaint(node.fill, opacity))) : node.fill,
      stroke: hasPaint(node.stroke)
        ? asPaint(
            label({
              ...toPaint(node.stroke, opacity),
              outlines: hasPaint(node.fill) && node.fill !== node.stroke ? toPaint(node.fill, opacity) : undefined,
            }),
          )
        : node.stroke,
      opacity: undefined,
    };
  };
  // A circle's picture fills its own box, so the page never shows behind it.
  const [first] = art.nodes;
  const isFilled =
    first?.kind === 'rect' &&
    first.x === 0 &&
    first.y === 0 &&
    first.width === art.width &&
    first.height === art.height &&
    (first.opacity ?? 1) === 1;
  return {
    name,
    svg: artToSvg(
      { ...art, nodes: art.nodes.map((node) => labelled(node)) },
      { size: art.width, background: isFilled ? undefined : label(toPaint(ground)) },
    ),
    width: art.width,
    labels,
  };
}

const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const longHex = (hex: string) =>
  (hex.length === 4 ? `#${Array.from(hex.slice(1), (digit) => digit + digit).join('')}` : hex).toUpperCase();
/** A mask's black and white aren't colours anyone sees. */
const withoutDefs = (svg: string) => svg.replace(/<defs>[\s\S]*?<\/defs>/g, '');

/** The light and dark files of one mark, on the light and dark grounds they are shown on; null when their shapes differ. */
export function filePair(
  name: string,
  files: { light: string; dark: string },
  grounds: { light: string; dark: string },
): Drawing | null {
  const [light, dark] = [withoutDefs(files.light), withoutDefs(files.dark)];
  if (light.replace(HEX, '').replace(/\s+/g, ' ') !== dark.replace(HEX, '').replace(/\s+/g, ' ')) return null;
  const darkColours = Array.from(dark.matchAll(HEX), (match) => longHex(match[0]));
  const { labels, label } = labeller();
  const counter = { at: 0 };
  const shapes = light.replace(HEX, (hex) => {
    const paint = { light: longHex(hex), dark: darkColours[counter.at] };
    counter.at += 1;
    return label({ name: `${paint.light} (${paint.dark} in dark)`, ...paint });
  });
  const box = shapes.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/);
  if (!box) throw new Error(`${name}: no viewBox`);
  const [, x, y, width, height] = box;
  const ground = label({ name: 'the page', ...grounds });
  return {
    name,
    svg: shapes.replace(
      /<svg[^>]*>/,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${ground}"/>`,
    ),
    width: Number(width),
    labels,
  };
}

const PIXELS = 1000;
/** Parts that meet along less than this share of the drawing's width only touch at a corner. */
const MEETS = 0.02;

/** Every two paints that meet, how much of the drawing's width they meet along, and the paints seen at all. */
export function meetings(drawing: Drawing): { met: Map<string, number>; seen: Set<string> } {
  const image = new Resvg(drawing.svg.replace('<svg ', '<svg shape-rendering="crispEdges" '), {
    fitTo: { mode: 'width', value: PIXELS },
    shapeRendering: 1,
    font: { loadSystemFonts: false },
  }).render();
  const { pixels, width, height } = image;
  const known = new Map(Array.from(drawing.labels.keys(), (hex) => [parseInt(hex.slice(1), 16), hex]));
  const at = (x: number, y: number) => {
    const offset = (y * width + x) * 4;
    return (pixels[offset] << 16) | (pixels[offset + 1] << 8) | pixels[offset + 2];
  };
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const count = (a: number, b: number) => {
    const [first, second] = [known.get(a), known.get(b)];
    if (first) seen.add(first);
    if (a === b || !first || !second) return;
    const key = [first, second].sort().join(' ');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  Array.from({ length: height - 1 }, (_, y) => y).forEach((y) =>
    Array.from({ length: width - 1 }, (_, x) => x).forEach((x) => {
      const here = at(x, y);
      count(here, at(x + 1, y));
      count(here, at(x, y + 1));
    }),
  );
  return { met: new Map(Array.from(counts, ([key, length]) => [key, length / PIXELS])), seen };
}

/** Two parts that meet look different from this up (the park on the land in light is 0.030). */
const SEEN = 0.025;
/** Two parts this far apart in light read as different colours anywhere in the drawing, not only side by side. */
const CLEAR = 0.1;
/** What dark keeps of light's difference, and the most it is asked for: past that, both read as clearly different. */
const KEPT = 0.6;
const ENOUGH = 0.09;
/** Words on what is behind them (WCAG AA). */
const WORDS = 4.5;

const darkNeeds = (inLight: number) => Math.max(SEEN, Math.min(inLight * KEPT, ENOUGH));
const shown = (value: number) => value.toFixed(3);

/** What is wrong between two colours that meet, or that only sit in the same drawing; null when they stay apart. */
export function pairProblem(a: Paint, b: Paint, isTouching: boolean): string | null {
  const [inLight, inDark] = [difference(a.light, b.light), difference(a.dark, b.dark)];
  const pair = `${a.name} and ${b.name}`;
  if (isTouching && inLight < SEEN)
    return `light: ${pair} meet and look the same (${shown(inLight)}, needs ${SEEN}); change one, or put an outline between them`;
  if (!isTouching && inLight < CLEAR) return null;
  const needed = darkNeeds(inLight);
  return inDark >= needed
    ? null
    : `dark: ${pair} ${isTouching ? 'meet and ' : ''}look alike (${shown(inDark)}, needs ${shown(needed)}; ${shown(inLight)} in light)`;
}

/** Words too faint on the paint behind them. */
function wordsProblem(words: Paint, behind: Paint): string | null {
  const faint = (['light', 'dark'] as const).filter((mode) => contrast(words[mode], behind[mode]) < WORDS);
  return faint.length === 0
    ? null
    : `${faint.join(' and ')}: ${words.name} on ${behind.name} ${faint.length > 1 ? 'have contrasts' : 'has a contrast'} of ${faint.map((mode) => contrast(words[mode], behind[mode]).toFixed(1)).join(' and ')} (words need ${WORDS})`;
}

/**
 * Two paints that meet. An outline is there to keep a fill apart from what is behind it, so it may match one of them
 * when those two are far enough apart without it (a dot's white ring on a white road).
 */
function meetingProblem(a: Paint, b: Paint): string | null {
  if (a.isText || b.isText) return a.isText && b.isText ? null : a.isText ? wordsProblem(a, b) : wordsProblem(b, a);
  const [outline, behind] = a.outlines ? [a, b] : [b, a];
  const fill = outline.outlines;
  if (!fill) return pairProblem(a, b, true);
  // Against its own fill an outline always has to show: it may be all that marks the shape off.
  if (fill.name === behind.name) return pairProblem(outline, behind, true);
  if (pairProblem(fill, behind, true) === null) return null;
  return pairProblem(outline, behind, true) ?? pairProblem(outline, fill, true);
}

/** The same role over itself, once see-through: the floor under a circle drawn in the floor's colour. */
const isSameRole = (a: Paint, b: Paint) => a.name.split(' at ')[0] === b.name.split(' at ')[0];

/** Everything wrong in a drawing: parts that meet, and colours that differ in light but not in dark. */
export function drawingProblems(drawing: Drawing): string[] {
  const { met, seen } = meetings(drawing);
  const paints = Array.from(drawing.labels);
  if (met.size === 0) return [`${drawing.name}: the check saw no two colours meet, so it read nothing`];
  const unseen = paints.filter(([hex]) => !seen.has(hex)).map(([, paint]) => paint.name);
  if (unseen.length > 0)
    return [
      `${drawing.name}: ${unseen.join(', ')} never shows, so the check can't compare it; take it out if something covers it, and give a mark's see-through part its own solid colour`,
    ];
  return paints.flatMap(([first, a], index) =>
    paints.slice(index + 1).flatMap(([second, b]) => {
      if (isSameRole(a, b)) return [];
      const length = met.get([first, second].sort().join(' ')) ?? 0;
      const isWord = a.isText === true || b.isText === true;
      const isAccent = a.outlines !== undefined || b.outlines !== undefined || a.isFixed === true || b.isFixed === true;
      const problem =
        length >= (isWord ? Number.MIN_VALUE : MEETS)
          ? meetingProblem(a, b)
          : isWord || isAccent
            ? null
            : pairProblem(a, b, false);
      return problem ? [`${drawing.name}, ${problem}`] : [];
    }),
  );
}

/** What has to stand clear of what in a map scene, by role: a park that runs under a road shows on both sides of it. */
const KEEP_CLEAR = [
  { a: 'park', b: 'road', why: 'keep the park to one side of the road, set back from it' },
  { a: 'edge', b: 'road', why: 'move the label off the road' },
];

/** Parts of a map scene that sit where they wouldn't in a real one (owner, Dec 25: a park on both sides of a street). */
export function sceneProblems(drawing: Drawing): string[] {
  const { met } = meetings(drawing);
  const names = Array.from(met.keys(), (key) => key.split(' ').map((hex) => drawing.labels.get(hex)?.name));
  return KEEP_CLEAR.filter(({ a, b }) => names.some((pair) => pair.includes(a) && pair.includes(b))).map(
    ({ a, b, why }) => `${drawing.name}: ${a} meets ${b}; ${why}`,
  );
}
