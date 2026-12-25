import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { ART_PALETTE, ART_ROLES, ART_TOKENS, CIRCLE_PICTURES, type ArtNode, PIP } from '../../packages/shared/src/waybi/art/index.ts';
import { WAYBI_ART_FILES } from '../waybi/artFiles.ts';

// Waybi's illustrations have one home, packages/shared/src/waybi/art, which the app's intro and the Waybi web page
// both draw from, so they can't drift apart (owner, Dec 21). This fails when:
// - either side draws an illustration of its own (an SVG bigger than an icon, or react-native-svg's drawing pieces,
//   outside the two renderers),
// - a colour role's value differs from the app's theme token it stands for (light and dark),
// - an image file drawn from the art (the site logo, pip.svg) differs from the drawing,
// - the app icon script (drawIcons.py, which draws Pip for the PNG icons) uses colours other than Pip's,
// - a ready-made circle picture isn't a full square, or uses a colour that changes between light and dark,
// - the old per-scene files come back.
// It proves itself first on samples, so a pattern that matches nothing can't pass by reading nothing.

const ROOT = process.cwd();

/** The renderers: the only files allowed to draw shapes from the shared art. */
const RENDERERS = new Set(['native/waybi/src/art/WaybiArt.tsx', 'src/screens/waybi/WaybiArt.tsx']);
/** Where the two sides draw: the app's code, the shared phone components and the Waybi pages. */
const SIDES = ['native/waybi/src', 'packages/native-ui/src', 'src/screens/waybi', 'src/screens/home/StoreApps.tsx'];
/** An SVG wider or taller than this is an illustration, not an icon. */
const ICON_MAX = 64;
/** react-native-svg pieces only a drawing needs: an icon gets by with Svg, Path and Circle. */
const SCENE_PIECES = ['Rect', 'Ellipse', 'G', 'Text', 'Polygon', 'Line'];

/** The SVG boxes in a file whose viewBox is bigger than an icon's, or is worked out rather than written. */
export function illustrationBoxes(source: string): string[] {
  const written = Array.from(
    source.matchAll(/viewBox=\{?['"`]\s*-?[\d.]+\s+-?[\d.]+\s+([\d.]+)\s+([\d.]+)\s*['"`]\}?/g),
  )
    .filter((match) => Number(match[1]) > ICON_MAX || Number(match[2]) > ICON_MAX)
    .map((match) => match[0]);
  const computed = Array.from(
    source.matchAll(/viewBox=\{(?!['"`]\s*-?[\d.]+\s+-?[\d.]+\s+[\d.]+\s+[\d.]+\s*['"`]\})[^}]*\}/g),
    (match) => match[0],
  );
  return [...written, ...computed];
}

/** react-native-svg drawing pieces a file uses, by named import or as `Svg.Rect` from a namespace import. */
export function importsScenePieces(source: string): string[] {
  const named = Array.from(
    source.matchAll(/import\s+(?:\w+\s*,\s*)?\{([^}]*)\}\s+from\s+['"]react-native-svg['"]/g),
  ).flatMap((match) => match[1].split(',').map((name) => name.trim().split(/\s+as\s+/)[0]));
  const namespaces = Array.from(
    source.matchAll(/import\s+\*\s+as\s+(\w+)\s+from\s+['"]react-native-svg['"]/g),
    (match) => match[1],
  );
  const dotted = namespaces.flatMap((space) =>
    Array.from(source.matchAll(new RegExp(`<${space}\\.(\\w+)`, 'g')), (match) => match[1]),
  );
  return Array.from(new Set([...named, ...dotted].filter((name) => SCENE_PIECES.includes(name))));
}

/** Inline drawing shapes (React DOM or react-native-svg) in a file. */
export function drawsShapes(source: string): boolean {
  return /<(rect|ellipse|Rect|Ellipse)\b/.test(source) && /<(svg|Svg)\b/.test(source);
}

const sample = {
  scene: "<Svg width='100%' height='100%' viewBox='0 0 342 250'><Rect x={1} /></Svg>",
  icon: "<Svg width={22} height={22} viewBox='0 0 24 24'><Path d='M0 0' /></Svg>",
  web: '<svg viewBox="0 0 300 300"><ellipse cx="1" /></svg>',
  computed: '<Svg viewBox={`0 0 342 ${height}`} />',
};
const selfTest = [
  illustrationBoxes(sample.scene).length === 1 ? null : 'does not see a 342 × 250 react-native-svg scene',
  illustrationBoxes(sample.icon).length === 0 ? null : 'takes a 24 × 24 icon for an illustration',
  illustrationBoxes(sample.web).length === 1 ? null : 'does not see a 300 × 300 web SVG',
  illustrationBoxes(sample.computed).length === 1 ? null : 'does not see a viewBox that is worked out',
  drawsShapes(sample.scene) && drawsShapes(sample.web) && !drawsShapes(sample.icon) ? null : 'reads shapes wrongly',
  importsScenePieces("import { Circle, Ellipse, Rect } from 'react-native-svg';").join() === 'Ellipse,Rect'
    ? null
    : 'misses a scene file that draws inside a shared card',
  importsScenePieces("import Svg, { Path } from 'react-native-svg';\nimport { G } from 'react-native-svg';").join() ===
  'G'
    ? null
    : 'reads only the first import of react-native-svg',
  importsScenePieces("import * as S from 'react-native-svg';\n<S.Rect />").join() === 'Rect' ? null : 'misses S.Rect',
  importsScenePieces("import Svg, { Circle, Path } from 'react-native-svg';").length === 0
    ? null
    : 'takes an icon file for a scene',
].filter((problem): problem is string => problem !== null);

const filesUnder = (path: string): string[] =>
  !existsSync(path)
    ? []
    : statSync(path).isFile()
      ? [path]
      : readdirSync(path).flatMap((name) => (name === 'node_modules' ? [] : filesUnder(join(path, name))));

const sideFiles = SIDES.flatMap((side) => filesUnder(join(ROOT, side)))
  .filter((file) => /\.(tsx|ts)$/.test(file))
  .map((file) => ({ path: relative(ROOT, file), source: readFileSync(file, 'utf8') }))
  .filter(({ path }) => !RENDERERS.has(path));

const drawingProblems = sideFiles.flatMap(({ path, source }) => {
  const pieces = importsScenePieces(source);
  return [
    ...illustrationBoxes(source).map(
      (box) =>
        `${path} draws its own illustration (${box}); draw it in packages/shared/src/waybi/art and show it with WaybiArt`,
    ),
    pieces.length > 0
      ? `${path} imports ${pieces.join(', ')} from react-native-svg to draw; draw it in packages/shared/src/waybi/art and show it with WaybiArt`
      : null,
    path.startsWith('src/screens/waybi') && drawsShapes(source)
      ? `${path} draws shapes; the Waybi pages show pictures only through WaybiArt`
      : null,
  ].filter((problem): problem is string => problem !== null);
});

// The palette against the app's tokens.
const css = readFileSync(join(ROOT, 'native/waybi/global.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const readTokens = (text: string) =>
  new Map(Array.from(text.matchAll(/(--color-[\w-]+)\s*:\s*([^;]+);/g), (match) => [match[1], match[2].trim()]));
const themeTokens = readTokens(css.match(/@theme\s*\{([^}]*)\}/)?.[1] ?? '');
const paletteProblems = (['light', 'dark'] as const).flatMap((variant) => {
  const tokens = readTokens(css.match(new RegExp(`@variant ${variant}\\s*\\{([^}]*)\\}`))?.[1] ?? '');
  if (tokens.size === 0) return [`native/waybi/global.css has no @variant ${variant} block the check can read`];
  return ART_ROLES.flatMap((role) => {
    const token = ART_TOKENS[role];
    const value = tokens.get(token) ?? themeTokens.get(token);
    if (value === undefined)
      return [`${variant}: the art role ${role} reads ${token}, which native/waybi/global.css doesn't set`];
    return value.toUpperCase() === ART_PALETTE[variant][role].toUpperCase()
      ? []
      : [`${variant}: the art role ${role} is ${ART_PALETTE[variant][role]} but the app's ${token} is ${value}`];
  });
});

const fileProblems = WAYBI_ART_FILES.filter(
  (file) => !existsSync(join(ROOT, file.path)) || readFileSync(join(ROOT, file.path), 'utf8') !== file.svg,
).map((file) => `${file.path} differs from the shared drawing; run npm run make:waybi-art`);

// The PNG icons are drawn by a Python script of their own; its colours must be Pip's, no more and no fewer.
const iconScript = readFileSync(join(ROOT, 'native/waybi/scripts/drawIcons.py'), 'utf8');
const iconColours = new Set(Array.from(iconScript.matchAll(/#[0-9A-Fa-f]{6}\b/g), (match) => match[0].toUpperCase()));
const pipColours = new Set(Object.values(PIP).map((colour) => colour.toUpperCase()));
const iconProblems = [
  ...[...iconColours]
    .filter((colour) => !pipColours.has(colour))
    .map((colour) => `drawIcons.py draws with ${colour}, which isn't one of Pip's colours`),
  ...[...pipColours]
    .filter((colour) => !iconColours.has(colour))
    .map((colour) => `drawIcons.py never uses Pip's ${colour}; the icons and the drawings have drifted`),
];

// A circle's ready-made picture looks the same in light and dark, as a photo does, and fills the disc that cuts it.
const paintsOf = (node: ArtNode): string[] => [
  ...[node.fill, node.stroke].filter((paint): paint is NonNullable<typeof paint> => paint !== undefined),
  ...(node.kind === 'group' ? node.children.flatMap(paintsOf) : []),
];
const pictureProblems = Object.entries(CIRCLE_PICTURES).flatMap(([id, art]) => {
  const nodes: readonly ArtNode[] = art.nodes;
  const [ground] = nodes;
  const fills =
    art.width === 100 && art.height === 100 && ground?.kind === 'rect' && ground.x === 0 && ground.y === 0 && ground.width === 100 && ground.height === 100;
  const roles = nodes.flatMap(paintsOf).filter((paint) => paint !== 'none' && !/^#[0-9A-F]{6}$/i.test(paint));
  return [
    ...(fills ? [] : [`the circle picture ${id} doesn't fill its 100 × 100 square`]),
    ...(roles.length === 0 ? [] : [`the circle picture ${id} uses ${roles.join(', ')}, which changes between light and dark`]),
    ...(/^[a-z]{1,16}$/.test(id) ? [] : [`the circle picture ${id} has a name the database rules refuse`]),
  ];
});

const problems = [
  ...selfTest.map((problem) => `Self-test: the check ${problem}`),
  ...(sideFiles.length === 0 ? ['Read no files on either side; the paths in SIDES moved'] : []),
  ...drawingProblems,
  ...(existsSync(join(ROOT, 'native/waybi/src/onboarding/scenes'))
    ? ['native/waybi/src/onboarding/scenes is back; a scene is a drawing in packages/shared/src/waybi/art']
    : []),
  ...paletteProblems,
  ...pictureProblems,
  ...fileProblems,
  ...iconProblems,
];

if (problems.length > 0) {
  console.error(`Waybi art check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `Waybi art OK: ${sideFiles.length} files draw only through WaybiArt, ${ART_ROLES.length} colours match the app, ${WAYBI_ART_FILES.length} files up to date, the icon script uses Pip's colours.`,
);
