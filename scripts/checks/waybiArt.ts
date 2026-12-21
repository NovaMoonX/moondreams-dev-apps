import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  ART_PALETTE,
  ART_ROLES,
  ART_TOKENS,
} from '../../packages/shared/src/waybi/art/index.ts';
import { WAYBI_ART_FILES } from '../waybi/artFiles.ts';

// Waybi's illustrations have one home, packages/shared/src/waybi/art, which the app's intro and the Waybi web page
// both draw from, so they can't drift apart (owner, Dec 21). This fails when:
// - either side draws an illustration of its own (an SVG bigger than an icon outside the two renderers),
// - a colour role's value differs from the app's theme token it stands for (light and dark),
// - an image file drawn from the art (the site logo, pip.svg) differs from the drawing,
// - the old per-scene files come back.
// It proves itself first on samples, so a pattern that matches nothing can't pass by reading nothing.

const ROOT = process.cwd();
const problems: string[] = [];

/** The renderers: the only files allowed to draw shapes from the shared art. */
const RENDERERS = new Set([
  'native/waybi/src/art/WaybiArt.tsx',
  'src/screens/waybi/WaybiArt.tsx',
]);
/** Where the two sides draw: the app's code and the Waybi pages. */
const SIDES = [
  'native/waybi/src',
  'src/screens/waybi',
  'src/screens/home/StoreApps.tsx',
];
/** An SVG wider or taller than this is an illustration, not an icon. */
const ICON_MAX = 64;

/** The SVG boxes in a file whose viewBox is bigger than an icon's. */
export function illustrationBoxes(source: string): string[] {
  return Array.from(
    source.matchAll(
      /viewBox=\{?['"`]\s*-?[\d.]+\s+-?[\d.]+\s+([\d.]+)\s+([\d.]+)\s*['"`]\}?/g,
    ),
  )
    .filter(
      (match) => Number(match[1]) > ICON_MAX || Number(match[2]) > ICON_MAX,
    )
    .map((match) => match[0]);
}

/** react-native-svg pieces only a drawing needs (an icon gets by with Svg, Path and Circle). */
export function importsScenePieces(source: string): string[] {
  const named =
    source.match(
      /import\s+(?:Svg\s*,\s*)?\{([^}]*)\}\s+from\s+'react-native-svg'/,
    )?.[1] ?? '';
  return named
    .split(',')
    .map((name) => name.trim().split(/\s+as\s+/)[0])
    .filter((name) =>
      ['Rect', 'Ellipse', 'G', 'Text', 'Polygon', 'Line'].includes(name),
    );
}

/** Inline drawing shapes (React DOM or react-native-svg) in a file. */
export function drawsShapes(source: string): boolean {
  return (
    /<(rect|ellipse|Rect|Ellipse)\b/.test(source) && /<(svg|Svg)\b/.test(source)
  );
}

const sample = {
  scene:
    "<Svg width='100%' height='100%' viewBox='0 0 342 250'><Rect x={1} /></Svg>",
  icon: "<Svg width={22} height={22} viewBox='0 0 24 24'><Path d='M0 0' /></Svg>",
  web: '<svg viewBox="0 0 300 300"><ellipse cx="1" /></svg>',
};
const selfTest = [
  illustrationBoxes(sample.scene).length === 1
    ? null
    : 'does not see a 342 × 250 react-native-svg scene',
  illustrationBoxes(sample.icon).length === 0
    ? null
    : 'takes a 24 × 24 icon for an illustration',
  illustrationBoxes(sample.web).length === 1
    ? null
    : 'does not see a 300 × 300 web SVG',
  drawsShapes(sample.scene) &&
  drawsShapes(sample.web) &&
  !drawsShapes(sample.icon)
    ? null
    : 'reads shapes wrongly',
  importsScenePieces(
    "import { Circle, Ellipse, Rect } from 'react-native-svg';",
  ).join() === 'Ellipse,Rect'
    ? null
    : 'misses a scene file that draws inside a shared card',
  importsScenePieces("import Svg, { Circle, Path } from 'react-native-svg';")
    .length === 0
    ? null
    : 'takes an icon file for a scene',
].filter((problem): problem is string => problem !== null);
problems.push(...selfTest.map((problem) => `Self-test: the check ${problem}`));

function filesUnder(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((name) =>
    name === 'node_modules' ? [] : filesUnder(join(path, name)),
  );
}

let read = 0;
for (const side of SIDES) {
  for (const file of filesUnder(join(ROOT, side)).filter((path) =>
    /\.(tsx|ts|svg)$/.test(path),
  )) {
    const path = relative(ROOT, file);
    if (RENDERERS.has(path)) continue;
    read += 1;
    const source = readFileSync(file, 'utf8');
    for (const box of illustrationBoxes(source)) {
      problems.push(
        `${path} draws its own illustration (${box}); draw it in packages/shared/src/waybi/art and show it with WaybiArt`,
      );
    }
    const pieces = importsScenePieces(source);
    if (pieces.length > 0) {
      problems.push(
        `${path} imports ${pieces.join(', ')} from react-native-svg to draw; draw it in packages/shared/src/waybi/art and show it with WaybiArt`,
      );
    }
    if (path.startsWith('src/screens/waybi') && drawsShapes(source)) {
      problems.push(
        `${path} draws shapes; the Waybi pages show pictures only through WaybiArt`,
      );
    }
  }
}
if (read === 0)
  problems.push('Read no files on either side; the paths in SIDES moved');
if (existsSync(join(ROOT, 'native/waybi/src/onboarding/scenes'))) {
  problems.push(
    'native/waybi/src/onboarding/scenes is back; a scene is a drawing in packages/shared/src/waybi/art',
  );
}

// The palette against the app's tokens.
const css = readFileSync(join(ROOT, 'native/waybi/global.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const block = (variant: 'light' | 'dark') =>
  css.match(new RegExp(`@variant ${variant}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
const shared = new Map(
  Array.from(css.matchAll(/(--color-[\w-]+)\s*:\s*([^;]+);/g), (match) => [
    match[1],
    match[2].trim(),
  ]),
);
for (const variant of ['light', 'dark'] as const) {
  const tokens = new Map(
    Array.from(
      block(variant).matchAll(/(--color-[\w-]+)\s*:\s*([^;]+);/g),
      (match) => [match[1], match[2].trim()],
    ),
  );
  if (tokens.size === 0)
    problems.push(
      `native/waybi/global.css has no @variant ${variant} block the check can read`,
    );
  for (const role of ART_ROLES) {
    const token = ART_TOKENS[role];
    const value = tokens.get(token) ?? shared.get(token);
    if (value === undefined)
      problems.push(
        `${variant}: the art role ${role} reads ${token}, which native/waybi/global.css doesn't set`,
      );
    else if (value.toUpperCase() !== ART_PALETTE[variant][role].toUpperCase()) {
      problems.push(
        `${variant}: the art role ${role} is ${ART_PALETTE[variant][role]} but the app's ${token} is ${value}`,
      );
    }
  }
}

for (const file of WAYBI_ART_FILES) {
  const now = existsSync(join(ROOT, file.path))
    ? readFileSync(join(ROOT, file.path), 'utf8')
    : null;
  if (now !== file.svg)
    problems.push(
      `${file.path} differs from the shared drawing; run npm run make:waybi-art`,
    );
}

if (problems.length > 0) {
  console.error(`Waybi art check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `Waybi art OK: ${read} files draw only through WaybiArt, ${ART_ROLES.length} colours match the app, ${WAYBI_ART_FILES.length} files up to date.`,
);
