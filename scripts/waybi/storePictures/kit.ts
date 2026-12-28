import type { Art, ArtPalette } from '../../../packages/shared/src/waybi/art/index.ts';
import { ART_PALETTE, artToSvg, PIP, PIP_ART } from '../../../packages/shared/src/waybi/art/index.ts';
import letterWidths from './letterWidths.json' with { type: 'json' };
import type { Colours, Mode } from './sources.ts';

// The few pieces a phone screen is built from, written as SVG. Sizes are the app's own points.

/** Something drawn from its own top left corner, and how tall it is. */
export type Piece = { svg: string; height: number };
export type Face = keyof typeof letterWidths;
export type Type = { face: Face; size: number; line?: number };
export type Align = 'left' | 'center' | 'right';

const FACES: Record<Face, { family: string; weight: number; ascent: number; descent: number }> = {
  regular: { family: 'Nunito', weight: 400, ascent: 1.011, descent: 0.353 },
  bold: { family: 'Nunito', weight: 700, ascent: 1.011, descent: 0.353 },
  extrabold: { family: 'Nunito', weight: 800, ascent: 1.011, descent: 0.353 },
  title: { family: 'Fredoka', weight: 600, ascent: 0.974, descent: 0.236 },
};

const short = (value: number) => Number(value.toFixed(2));
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const at = (x: number, y: number, svg: string) => `<g transform="translate(${short(x)} ${short(y)})">${svg}</g>`;

export function textWidth(text: string, { face, size }: Type): number {
  const widths: Record<string, number> = letterWidths[face];
  return Array.from(text).reduce((sum, letter) => {
    if (widths[letter] === undefined) throw new Error(`letterWidths.json has no "${letter}" in ${face}`);
    return sum + (widths[letter] * size) / 1000;
  }, 0);
}

export const lineHeight = ({ face, size, line }: Type) => line ?? size * (FACES[face].ascent + FACES[face].descent);

const run = (text: string, { face, size }: Type, x: number, baseline: number, fill: string) =>
  `<text x="${short(x)}" y="${short(baseline)}" font-family="${FACES[face].family}" font-weight="${FACES[face].weight}" font-size="${size}" fill="${fill}" xml:space="preserve">${escape(text)}</text>`;

/** One line of words, `x` being its left edge, middle or right edge. */
export function line(text: string, type: Type, fill: string, x = 0, align: Align = 'left'): Piece {
  const { ascent, descent } = FACES[type.face];
  const height = lineHeight(type);
  const left = x - { left: 0, center: 0.5, right: 1 }[align] * textWidth(text, type);
  return {
    svg: run(text, type, left, (height - (ascent + descent) * type.size) / 2 + ascent * type.size, fill),
    height,
  };
}

type Word = { text: string; isBold: boolean; gapBefore: boolean };
const wordsOf = (text: string): Word[] =>
  text
    .split(/\*\*(.+?)\*\*/)
    .flatMap((part, index) =>
      Array.from(part.matchAll(/\s+|\S+/g), (match) => ({ text: match[0], isBold: index % 2 === 1 })),
    )
    .reduce<{ words: Word[]; gap: boolean }>(
      ({ words, gap }, token) =>
        token.text.trim() === ''
          ? { words, gap: true }
          : { words: [...words, { ...token, gapBefore: gap }], gap: false },
      { words: [], gap: false },
    ).words;

function breakLines(text: string, type: Type, bold: Type, width: number) {
  const measure = (word: Word) => textWidth(word.text, word.isBold ? bold : type);
  const space = textWidth(' ', type);
  // Words with no gap between them (a bold name and its full stop) stay together.
  const groups = wordsOf(text).reduce<Word[][]>(
    (all, word) =>
      all.length === 0 || word.gapBefore ? [...all, [word]] : [...all.slice(0, -1), [...all[all.length - 1], word]],
    [],
  );
  return groups.reduce<{ groups: Word[][]; width: number }[]>((lines, group) => {
    const wide = group.reduce((sum, word) => sum + measure(word), 0);
    const last = lines[lines.length - 1];
    return last && last.width + space + wide <= width
      ? [...lines.slice(0, -1), { groups: [...last.groups, group], width: last.width + space + wide }]
      : [...lines, { groups: [group], width: wide }];
  }, []);
}

type Paragraph = { fill: string; boldFill?: string; width: number; align?: Align; balanced?: boolean };

/** Words wrapped to a width, with **names** in extra bold. `balanced` evens the lines out, as a headline is set. */
export function paragraph(
  text: string,
  type: Type,
  { fill, boldFill = fill, width, align = 'left', balanced }: Paragraph,
): Piece {
  const bold: Type = { ...type, face: type.face === 'title' ? 'title' : 'extrabold' };
  const full = breakLines(text, type, bold, width);
  const narrower = balanced
    ? Array.from({ length: Math.floor(width / 2) }, (_, step) => breakLines(text, type, bold, width - step * 2))
        .filter((lines) => lines.length === full.length)
        .pop()
    : undefined;
  const lines = narrower ?? full;
  const height = lineHeight(type);
  const { ascent, descent } = FACES[type.face];
  const space = textWidth(' ', type);
  const svg = lines.map((each, index) => {
    const start = { left: 0, center: (width - each.width) / 2, right: width - each.width }[align];
    const baseline = index * height + (height - (ascent + descent) * type.size) / 2 + ascent * type.size;
    // Neighbours in the same face are one run, so the renderer kerns them as one.
    const runs = each.groups
      .flatMap((group, at) =>
        group.map((word, inGroup) => ({ ...word, text: at > 0 && inGroup === 0 ? ` ${word.text}` : word.text })),
      )
      .reduce<{ text: string; isBold: boolean }[]>((all, word) => {
        const last = all[all.length - 1];
        return last && last.isBold === word.isBold
          ? [...all.slice(0, -1), { ...last, text: last.text + word.text }]
          : [...all, { text: word.text, isBold: word.isBold }];
      }, []);
    return runs.reduce(
      ({ svg: before, x }, { text: said, isBold }) => {
        const face = isBold ? bold : type;
        // The gap before a bold name is as wide as the plain words' own.
        const gap = said.startsWith(' ') ? space : 0;
        const words = said.trimStart();
        return {
          svg: before + run(words, face, x + gap, baseline, isBold ? boldFill : fill),
          x: x + gap + textWidth(words, face),
        };
      },
      { svg: '', x: start },
    ).svg;
  });
  return { svg: svg.join(''), height: lines.length * height };
}

type Box = {
  x?: number;
  y?: number;
  width: number;
  height: number;
  radius?: number;
  fill?: string;
  border?: string;
  borderWidth?: number;
};

/** A box as React Native draws one: its border sits inside its edges. */
export function box({ x = 0, y = 0, width, height, radius = 0, fill = 'none', border, borderWidth = 1 }: Box): string {
  const inset = border ? borderWidth / 2 : 0;
  const round = Math.max(0, Math.min(radius, height / 2, width / 2) - inset);
  return `<rect x="${short(x + inset)}" y="${short(y + inset)}" width="${short(width - inset * 2)}" height="${short(height - inset * 2)}" rx="${short(round)}" fill="${fill}"${border ? ` stroke="${border}" stroke-width="${borderWidth}"` : ''}/>`;
}

export const circle = (x: number, y: number, radius: number, fill: string, extra = '') =>
  `<circle cx="${short(x)}" cy="${short(y)}" r="${short(radius)}" fill="${fill}"${extra}/>`;

/** Pieces under each other with a gap between them. */
export function stack(pieces: (Piece | null)[], gap: number): Piece {
  const { svg, height } = pieces
    .filter((piece): piece is Piece => piece !== null)
    .reduce(
      (all, piece, index) => {
        const y = index === 0 ? 0 : all.height + gap;
        return { svg: all.svg + at(0, y, piece.svg), height: y + piece.height };
      },
      { svg: '', height: 0 },
    );
  return { svg, height };
}

export const padded = (piece: Piece, x: number, y = 0): Piece => ({
  svg: at(x, y, piece.svg),
  height: piece.height + y * 2,
});

// Lucide's icons (ISC) and the app's own, on their 24-point boxes.
const ICONS = {
  back: 'm15 18-6-6 6-6',
  next: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  up: 'm18 15-6-6-6 6',
  plus: 'M5 12h14M12 5v14',
  ticket:
    'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2M13 17v2M13 11v2',
  openMap:
    'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15',
  info: 'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M12 16v-4M12 8h.01',
  bug: 'M12 20v-9M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4zM14.12 3.88 16 2M21 21a4 4 0 0 0-3.81-4M21 5a4 4 0 0 1-3.55 3.97M22 13h-4M3 21a4 4 0 0 1 3.81-4M3 5a4 4 0 0 0 3.55 3.97M6 13H2M8 2l1.88 1.88M9 7.13V6a3 3 0 1 1 6 0v1.13',
  bell: 'M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
  addPerson: 'M14 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0M3 20c1-4 4-6 7-6s6 2 7 6M19 8v6M16 11h6',
  center: 'M18 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0M12 2v3M12 19v3M2 12h3M19 12h3',
  mapTab: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  placesTab: 'M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM14.5 10a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0',
  sharingTab:
    'M12.5 8a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0M2.5 19c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5M19.5 9a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0M17 14c2.3 0 4 1.3 4.5 4',
} as const;

/** An icon with its box centred on a point. */
export const icon = (name: keyof typeof ICONS, x: number, y: number, size: number, colour: string, weight = 2) =>
  `<path transform="translate(${short(x - size / 2)} ${short(y - size / 2)}) scale(${short(size / 24)})" d="${ICONS[name]}" fill="none" stroke="${colour}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"/>`;

type Variant = 'primary' | 'secondary' | 'tertiary' | 'outline';

/** The shared Button (packages/native-ui/src/Button.tsx). */
export function button(
  label: string,
  {
    variant = 'primary',
    width,
    height = 52,
    size = 16,
    mark,
    colours,
  }: { variant?: Variant; width: number; height?: number; size?: number; mark?: keyof typeof ICONS; colours: Colours },
): Piece {
  const looks = {
    primary: { fill: colours('primary'), ink: colours('primary-foreground'), face: 'extrabold' },
    secondary: { fill: colours('secondary'), ink: colours('secondary-foreground'), face: 'extrabold' },
    tertiary: { fill: 'none', ink: colours('foreground'), face: 'bold' },
    outline: { fill: 'none', ink: colours('foreground'), face: 'extrabold' },
  } as const;
  const look = looks[variant];
  const type: Type = { face: look.face, size };
  const markRoom = mark ? 26 : 0;
  const words = line(label, type, look.ink, width / 2 + markRoom / 2, 'center');
  const back = box({
    width,
    height,
    radius: height,
    fill: look.fill,
    ...(variant === 'outline' ? { border: colours('border'), borderWidth: 1.5 } : {}),
  });
  const drawnMark = mark
    ? icon(mark, (width - textWidth(label, type)) / 2 - markRoom / 2 + 9, height / 2, 18, look.ink)
    : '';
  return { svg: back + drawnMark + at(0, (height - words.height) / 2, words.svg), height };
}

/** One of Waybi's shared drawings at a width, with its corners rounded when it has a card. */
export function drawing(art: Art, width: number, mode: Mode, radius = 0): Piece {
  const palette: ArtPalette = ART_PALETTE[mode];
  const height = (width * art.height) / art.width;
  const drawn = artToSvg(art, {
    size: art.width,
    palette,
    background: art.card === 'none' ? undefined : palette[art.card],
  })
    .replace(/<svg [^>]*>/, '')
    .replace(/<\/svg>\s*$/, '');
  const id = `clip-${Math.round(width)}-${Math.round(height)}-${radius}`;
  const scaled = `<g transform="scale(${width / art.width})">${drawn}</g>`;
  return {
    svg:
      radius === 0
        ? scaled
        : `<clipPath id="${id}"><rect width="${short(width)}" height="${short(height)}" rx="${radius}"/></clipPath><g clip-path="url(#${id})">${scaled}</g>`,
    height,
  };
}

/** Pip on the dusk disc, centred on a point. */
export const pipDisc = (x: number, y: number, radius: number, pipSize: number, extra = '') =>
  circle(x, y, radius, PIP.backdrop, extra) +
  at(x - pipSize / 2, y - pipSize / 2, drawing(PIP_ART, pipSize, 'light').svg);
