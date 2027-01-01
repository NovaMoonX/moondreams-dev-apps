import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Resvg } from '@resvg/resvg-js';

import {
  ART_PALETTE,
  type Art,
  type ArtPalette,
  type ArtRole,
  artToSvg,
  CIRCLE_PICTURES,
  PIP_ART,
  WAYBI_ART,
} from '../../packages/shared/src/waybi/art/index.ts';
import { APP_REGISTRY } from '../../src/lib/app/app.registry.ts';
import { STORE_MAPS } from '../waybi/storePictures/maps.ts';
import { illustrationBoxes } from './drawings/boxes.ts';
import { drawingProblems, filePair, pairProblem, sceneProblems, sharedDrawing } from './drawings/drawing.ts';

// Every drawing with a light and a dark version, in every app, keeps its meaning in both (owner, Dec 25, Waybi's page
// in dark: two of the owl's three pins were the same colour and the map's roads were gone; "ensure this doesn't happen
// again for any app"). For each drawing it reads which parts meet, off the drawing itself, and fails when:
// - two parts that meet look the same, in light or in dark (a white label on a white road, a road as dark as the land),
// - two colours that are clearly different in light look alike in dark,
// - words are too faint on what is behind them, in either,
// - in a map scene, a park or a label runs over a road (a park showing on both sides of a street).
// It covers Waybi's shared art and the maps in its store pictures, every mark in public/ whose light and dark files are the same shapes (it names the ones
// it can't compare), and drawings made in code, which are listed below; words are read in the shared art only. It proves itself first on the drawings that got through.
//
// Run: npm run check:drawings. For pictures of every one of Waybi's drawings in light and dark to look at:
// npm run check:drawings -- --sheet <folder>

const DARK_PAGE = '#121212';

type CodeDrawing =
  { file: string; why: string } | { file: string; css: string; dark: string; meets: [string, string][] };

/** Drawings made in code, whose colours are in a stylesheet: which of them meet. Or why there is nothing to compare. */
const CODE_DRAWINGS: CodeDrawing[] = [
  {
    file: 'src/apps/pinch/components/cooking/PepperFace.tsx',
    css: 'src/apps/pinch/pinch.css',
    dark: 'html.pinch-theme.dark',
    meets: [
      ['--pepper-disc', '--pepper-warm'],
      ['--pepper-disc', '--pepper-stem'],
      ['--pepper-warm', '--pepper-warm-hi'],
      ['--pepper-warm', '--pepper-stem'],
      ['--pepper-warm', '--pepper-pupil'],
      ['--pepper-pupil', '--pepper-eye'],
    ],
  },
  { file: 'src/components/AssistantOrb.tsx', why: 'one accent colour, lit from inside with white' },
  { file: 'src/components/BrandMarks.tsx', why: "other companies' logos, in the colours they set" },
  { file: 'src/components/PhotoMosaic.tsx', why: 'the seams between photos' },
  { file: 'src/components/ProgressRing.tsx', why: "a ring in the theme's own border and accent colours" },
  { file: 'src/apps/a-list/components/calendar/PosterSplit.tsx', why: 'the seams between posters' },
  { file: 'src/screens/waybi/WaybiArt.tsx', why: "draws Waybi's shared art, checked above" },
  { file: 'native/waybi/src/art/WaybiArt.tsx', why: "draws Waybi's shared art, checked above" },
];
const CODE_FOLDERS = ['src', 'native', 'packages'];

const filesUnder = (path: string): string[] =>
  !existsSync(path)
    ? []
    : statSync(path).isFile()
      ? [path]
      : readdirSync(path).flatMap((name) => (name === 'node_modules' ? [] : filesUnder(join(path, name))));

// Waybi's shared drawings, each on every page it can sit on.
const PAGES = ['bg', 'surface', 'sheet'] as const satisfies readonly ArtRole[];
const rolePaint = (role: ArtRole) => ({ name: role, light: ART_PALETTE.light[role], dark: ART_PALETTE.dark[role] });
const sharedArt: [string, Art][] = [
  ...Object.entries(WAYBI_ART),
  ...Object.entries(CIRCLE_PICTURES).map(([id, art]): [string, Art] => [`circle picture ${id}`, art]),
  ['pip', PIP_ART],
  // The maps in the store pictures, which show the app in light and in dark.
  ...Object.entries(STORE_MAPS),
];
const sharedProblems = sharedArt.flatMap(([id, art]) => {
  const card = art.card;
  const drawing = sharedDrawing(`Waybi's ${id}`, art);
  return [
    ...drawingProblems(drawing),
    ...sceneProblems(drawing),
    ...(card === 'none'
      ? []
      : PAGES.flatMap((page) => {
          const problem = pairProblem(rolePaint(card), rolePaint(page), true);
          return problem ? [`Waybi's ${id}, its card on the page: ${problem}`] : [];
        })),
  ];
});

// Marks and logos in public/ with a dark file.
const lightFileOf = (dark: string) =>
  [dark.replace('-dark', ''), dark.replace('dark', 'light')].find((path) => path !== dark && existsSync(path));
const markPairs = filesUnder('public')
  .filter((path) => /(^|[-/])dark([-.]|$)[^/]*svg$/.test(path))
  .map((dark) => ({ light: lightFileOf(dark), dark }));
const markResults = markPairs.map(({ light, dark }) => {
  if (!light) return { name: dark, isBranded: false, drawing: null };
  const brand = APP_REGISTRY.find((app) => light.includes(`/by-app/${app.id}/`))?.brand;
  const drawing = filePair(
    `${light} and its dark file`,
    { light: readFileSync(light, 'utf8'), dark: readFileSync(dark, 'utf8') },
    { light: brand?.paper ?? '#FFFFFF', dark: brand?.night?.paper ?? DARK_PAGE },
  );
  return { name: light, isBranded: brand !== undefined, drawing };
});
const markProblems = markResults.flatMap(({ name, isBranded, drawing }) =>
  drawing
    ? drawingProblems(drawing)
    : isBranded
      ? [`${name} and its dark file are not the same shapes, so they can't be compared; draw one from the other`]
      : [],
);

// Drawings made in code.
const readBlock = (css: string, selector: string) =>
  Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    .filter((match) => match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim() === selector)
    .flatMap((match) => Array.from(match[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)))
    .reduce((tokens, match) => tokens.set(match[1], match[2].trim()), new Map<string, string>());
const codeProblems = CODE_DRAWINGS.flatMap((entry) => {
  if (!existsSync(entry.file)) return [`${entry.file} is listed in CODE_DRAWINGS but isn't there; take it off`];
  if ('why' in entry) return [];
  const css = readFileSync(entry.css, 'utf8');
  const [light, dark] = [readBlock(css, entry.dark.replace('.dark', '')), readBlock(css, entry.dark)];
  return entry.meets.flatMap(([a, b]) => {
    const paint = (token: string) => {
      const [inLight, inDark] = [light.get(token), dark.get(token)];
      if (!inLight || !inDark)
        throw new Error(
          `${entry.css} has no ${token} in its ${inLight ? `dark colours (${entry.dark})` : 'light colours'}`,
        );
      return { name: token, light: inLight, dark: inDark };
    };
    const problem = pairProblem(paint(a), paint(b), true);
    return problem ? [`${entry.file}, ${problem}`] : [];
  });
});
const listed = new Set(CODE_DRAWINGS.map((entry) => entry.file));
const codeFiles = CODE_FOLDERS.flatMap(filesUnder).filter((path) => /\.tsx?$/.test(path));
const unlistedProblems = codeFiles
  .filter((path) => !listed.has(path) && illustrationBoxes(readFileSync(path, 'utf8')).length > 0)
  .map(
    (path) =>
      `${path} draws a picture; add it to CODE_DRAWINGS in scripts/checks/drawings.ts with the colours that meet in it, or why there is nothing to compare in light and dark`,
  );

// The check on itself: what got through on Dec 25, cut down, must fail, and the same drawings put right must pass.
const before: { light: ArtPalette; dark: ArtPalette } = {
  light: ART_PALETTE.light,
  dark: { ...ART_PALETTE.dark, first: '#C8BCE0', second: '#B4A8CC', road: '#2E2739', row: '#211C2B' },
};
const box = { about: 'A sample.', width: 200, height: 100 };
const road = {
  kind: 'path',
  d: 'M0 50 L200 50',
  stroke: 'road',
  strokeWidth: 16,
  fill: 'none',
} as const satisfies Art['nodes'][number];
const label = { kind: 'rect', x: 60, y: 36, width: 80, height: 28, rx: 14, fill: 'sheet' } as const;
const samples: Record<
  | 'pins'
  | 'road'
  | 'row'
  | 'bareLabel'
  | 'outlinedLabel'
  | 'faintWords'
  | 'groupedRoad'
  | 'lostOutline'
  | 'splitPark'
  | 'clearPark',
  Art
> = {
  pins: {
    ...box,
    card: 'none',
    nodes: [
      { kind: 'circle', cx: 50, cy: 50, r: 20, fill: 'first' },
      { kind: 'circle', cx: 150, cy: 50, r: 20, fill: 'second' },
    ],
  },
  road: { ...box, card: 'tint', nodes: [road] },
  row: { ...box, card: 'sheet', nodes: [{ ...label, fill: 'row' }] },
  bareLabel: { ...box, card: 'tint', nodes: [road, label] },
  outlinedLabel: { ...box, card: 'tint', nodes: [road, { ...label, stroke: 'edge', strokeWidth: 1.5 }] },
  groupedRoad: { ...box, card: 'tint', nodes: [{ kind: 'group', opacity: 0.9, children: [road] }] },
  splitPark: { ...box, card: 'tint', nodes: [{ ...label, fill: 'park' }, road] },
  clearPark: { ...box, card: 'tint', nodes: [{ ...label, y: 64, fill: 'park' }, road] },
  lostOutline: { ...box, card: 'sheet', nodes: [{ ...label, stroke: 'row', strokeWidth: 1.5 }] },
  faintWords: {
    ...box,
    card: 'none',
    nodes: [
      { kind: 'circle', cx: 50, cy: 50, r: 20, fill: 'icon' },
      { kind: 'text', x: 50, y: 54, textAnchor: 'middle', font: 'label', fontSize: 12, fill: 'onPrimary', text: 'S' },
    ],
  },
};
const mark = (a: string, b: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path fill="${a}" d="M10 10H60V110H10Z"/><rect x="60" y="10" width="50" height="100" fill="${b}"/></svg>`;
const markSample = (dark: string) =>
  filePair('a mark', { light: mark('#2E3236', '#F2A900'), dark }, { light: '#FAFAF7', dark: '#121416' });
const sampleProblems = (id: keyof typeof samples, palettes = ART_PALETTE) =>
  drawingProblems(sharedDrawing(id, samples[id], palettes));
const finds = (problems: string[], ...words: string[]) =>
  problems.length === 1 && words.every((word) => problems[0].includes(word));
const lostMark = markSample(mark('#E9ECEE', '#E4E7E9'));
const keptMark = markSample(mark('#E9ECEE', '#F2B92E'));
const selfTest = [
  finds(sampleProblems('pins', before), 'dark: ', 'first', 'second') ? null : 'passes two pins that match in dark',
  finds(sampleProblems('road', before), 'dark: ', 'road', 'tint') ? null : "passes a road that can't be seen in dark",
  finds(sampleProblems('row', before), 'dark: ', 'row', 'sheet') ? null : 'passes rows lost in their sheet in dark',
  finds(sampleProblems('bareLabel'), 'light: ', 'road', 'sheet') ? null : 'passes a white label on a white road',
  finds(sampleProblems('groupedRoad', before), 'dark: ', 'road', 'tint')
    ? null
    : 'passes a lost road in a see-through group',
  finds(sampleProblems('lostOutline', before), 'dark: ', 'row', 'sheet')
    ? null
    : "passes an outline that can't be seen",
  finds(sceneProblems(sharedDrawing('splitPark', samples.splitPark)), 'park meets road')
    ? null
    : 'passes a park on both sides of a road',
  sceneProblems(sharedDrawing('clearPark', samples.clearPark)).length === 0 ? null : 'fails a park beside a road',
  finds(sampleProblems('faintWords'), 'the words "S"') ? null : 'passes words too faint to read',
  (['pins', 'road', 'row', 'outlinedLabel'] as const).every((id) => sampleProblems(id).length === 0)
    ? null
    : 'fails the samples put right',
  lostMark && finds(drawingProblems(lostMark), 'dark: ') ? null : 'passes a mark whose two colours match in dark',
  keptMark && drawingProblems(keptMark).length === 0 ? null : 'fails a mark that keeps its colours apart',
  markSample('<svg viewBox="0 0 120 120"><circle fill="#FFFFFF" r="4"/></svg>') === null
    ? null
    : 'compares two files with different shapes',
].filter((problem): problem is string => problem !== null);

const sheetFolder = process.argv.includes('--sheet') ? process.argv[process.argv.indexOf('--sheet') + 1] : null;
if (sheetFolder) {
  mkdirSync(sheetFolder, { recursive: true });
  const [cell, columns] = [{ width: 380, height: 300 }, 3];
  (['light', 'dark'] as const).forEach((mode) => {
    const palette = ART_PALETTE[mode];
    const cells = sharedArt.map(([id, art], index) => {
      const drawn = artToSvg(art, {
        size: art.width,
        palette,
        background: art.card === 'none' ? undefined : palette[art.card],
      }).replace('<svg ', `<svg x="${(cell.width - art.width) / 2}" y="${(cell.height - 20 - art.height) / 2}" `);
      const x = (index % columns) * cell.width;
      const y = Math.floor(index / columns) * cell.height;
      return `<g transform="translate(${x} ${y})">${drawn}<text x="12" y="${cell.height - 8}" font-family="sans-serif" font-size="12" fill="${palette.muted}">${id}</text></g>`;
    });
    const [width, height] = [cell.width * columns, cell.height * Math.ceil(sharedArt.length / columns)];
    const path = join(sheetFolder, `waybi-${mode}.png`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${palette.bg}"/>${cells.join('')}</svg>`;
    writeFileSync(path, new Resvg(svg, { fitTo: { mode: 'width', value: width * 1.5 } }).render().asPng());
    console.log(`Wrote ${path}`);
  });
}

const problems = [
  ...selfTest.map((problem) => `Self-test: the check ${problem}`),
  ...(markPairs.length === 0 ? ['Found no mark with a dark file under public/; the files moved'] : []),
  ...(codeFiles.length === 0 ? ['Read no code; the folders in CODE_FOLDERS moved'] : []),
  ...sharedProblems,
  ...markProblems,
  ...codeProblems,
  ...unlistedProblems,
];
if (problems.length > 0) {
  console.error(`Drawings check failed (light and dark):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const compared = markResults.filter(({ drawing }) => drawing !== null).length;
const notCompared = markResults.filter(({ drawing }) => drawing === null).map(({ name }) => name);
console.log(
  `Drawings OK in light and dark: ${sharedArt.length} of Waybi's, ${compared} marks with a dark file, ${CODE_DRAWINGS.length} drawn in code.${notCompared.length > 0 ? ` Not compared, look at both by eye: ${notCompared.join(', ')}.` : ''}`,
);
