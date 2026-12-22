// Renders every onboarding scene (src/**/scenes/*Scene.tsx) to PNG, in light and dark, as it sits on a phone screen,
// so a drawing is looked at before it merges (docs/conventions/mobile-design.md "A drawing is built like a body").
//
//   npm run -s scenes:render                    -> scene-renders/<Scene>-<light|dark>.png at 3x a 390pt phone
//   npm run -s scenes:render -- --out <dir> --width 375 --scale 2
//
// The scenes run as they are: react-native-svg, react-native's View and uniwind's useCSSVariable are swapped for small
// stand-ins that write plain SVG, and the colours come from global.css, so the picture uses the app's own tokens.
import { Resvg } from '@resvg/resvg-js';
import { build } from 'esbuild';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .flatMap((arg, index, all) => (arg.startsWith('--') ? [[arg.slice(2), all[index + 1]]] : [])),
);
const OUT = resolve(APP, args.out ?? 'scene-renders');
const PHONE_WIDTH = Number(args.width ?? 390);
const SCALE = Number(args.scale ?? 3);
// The intro's Screen sets px-6 (src/app/welcome.tsx).
const MARGIN = 24;

function readThemes() {
  const css = readFileSync(join(APP, 'global.css'), 'utf8');
  const vars = (block) =>
    Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
  const block = (pattern) => css.match(pattern)?.[1] ?? '';
  const shared = vars(block(/@theme\s*{([^}]*)}/));
  return {
    light: { ...shared, ...vars(block(/@variant light\s*{([^}]*)}/)) },
    dark: { ...shared, ...vars(block(/@variant dark\s*{([^}]*)}/)) },
  };
}

function findScenes(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : findScenes(path);
    // figures.ts beside the scenes holds their arms as numbers, checked below.
    return /\/scenes\/(\w+Scene\.tsx|figures\.ts)$/.test(path) ? [path] : [];
  });
}

const SHIMS = {
  'scene-context': `
    import { createContext } from 'react';
    export const ViewContext = createContext({ className: '', style: undefined });
  `,
  'react-native': `
    import { createElement as h } from 'react';
    import { ViewContext } from 'scene-context';
    export function View({ className = '', style, children }) {
      return h(ViewContext.Provider, { value: { className, style } }, children);
    }
  `,
  uniwind: `
    export function useCSSVariable(names) {
      const colors = globalThis.__waybiScene.colors;
      return Array.isArray(names) ? names.map((name) => colors[name]) : colors[names];
    }
  `,
  'react-native-svg': `
    import { createElement as h, useContext } from 'react';
    import { ViewContext } from 'scene-context';
    const tag = (name) => (props) => h(name, props);
    export const G = tag('g');
    export const Path = tag('path');
    export const Circle = tag('circle');
    export const Ellipse = tag('ellipse');
    export const Rect = tag('rect');
    export const Line = tag('line');
    export const Polygon = tag('polygon');
    export const Polyline = tag('polyline');
    export const Defs = tag('defs');
    export const ClipPath = tag('clipPath');
    // Expo's font names (Nunito_800ExtraBold) become a family and a weight the renderer can match.
    export function Text({ fontFamily, ...props }) {
      const match = /^([A-Za-z]+)_(\\d{3})/.exec(fontFamily ?? '');
      const font = match ? { fontFamily: match[1], fontWeight: match[2] } : { fontFamily };
      return h('text', { ...props, ...font });
    }
    // Lays the drawing out as its View would on the phone: its width, aspect ratio, fill and rounded corners.
    export default function Svg({ viewBox, children }) {
      const { className, style } = useContext(ViewContext);
      const scene = globalThis.__waybiScene;
      const maxWidth = Number(/max-w-\\[(\\d+)px\\]/.exec(className)?.[1] ?? Infinity);
      const ratio = style?.aspectRatio ?? (className.includes('aspect-square') ? 1 : null);
      const [, , boxWidth, boxHeight] = viewBox.split(/\\s+/).map(Number);
      const width = Math.min(scene.contentWidth, maxWidth);
      const height = width / (ratio ?? boxWidth / boxHeight);
      const x = scene.margin + (scene.contentWidth - width) / 2;
      const y = scene.margin;
      const radius = Number(/rounded-\\[(\\d+)px\\]/.exec(className)?.[1] ?? 0);
      const fill = /(?:^|\\s)bg-([a-z-]+)/.exec(className)?.[1];
      scene.frame = { width, height };
      return h(
        'g',
        null,
        h('defs', null, h('clipPath', { id: 'scene-box' }, h('rect', { x, y, width, height, rx: radius }))),
        h(
          'g',
          { clipPath: 'url(#scene-box)' },
          fill ? h('rect', { x, y, width, height, fill: scene.colors['--color-' + fill] }) : null,
          h('svg', { x, y, width, height, viewBox }, children),
        ),
      );
    }
  `,
};

async function bundleScenes(files) {
  const entry = files
    .map((file, index) => `import * as m${index} from './${relative(APP, file)}';`)
    .concat(`export const modules = [${files.map((_, index) => `m${index}`).join(', ')}];`)
    .join('\n');
  const outfile = join(APP, 'node_modules/.cache/scene-render/scenes.mjs');
  await build({
    stdin: { contents: entry, resolveDir: APP, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    outfile,
    external: ['react', 'react-dom'],
    logLevel: 'error',
    plugins: [
      {
        name: 'scene-shims',
        setup(context) {
          context.onResolve({ filter: /^(react-native|react-native-svg|uniwind|scene-context)$/ }, ({ path }) => ({
            path,
            namespace: 'shim',
          }));
          context.onLoad({ filter: /.*/, namespace: 'shim' }, ({ path }) => ({
            contents: SHIMS[path],
            loader: 'js',
            resolveDir: APP,
          }));
          context.onResolve({ filter: /^@\// }, ({ path, kind }) =>
            context.resolve(`./src/${path.slice(2)}`, { resolveDir: APP, kind }),
          );
        },
      },
    ],
    resolveExtensions: ['.tsx', '.ts', '.js'],
  });
  return (await import(`${pathToFileURL(outfile).href}?${Date.now()}`)).modules;
}

function fontFiles() {
  const roots = ['@expo-google-fonts/nunito', '@expo-google-fonts/fredoka'].map((name) => join(APP, 'node_modules', name));
  return roots.flatMap((root) =>
    readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) =>
        readdirSync(join(root, entry.name))
          .filter((file) => file.endsWith('.ttf'))
          .map((file) => join(root, entry.name, file)),
      ),
  );
}

const files = findScenes(join(APP, 'src')).sort();
const modules = await bundleScenes(files);
const { createElement } = await import(pathToFileURL(join(APP, 'node_modules/react/index.js')).href);
const { renderToStaticMarkup } = await import(pathToFileURL(join(APP, 'node_modules/react-dom/server.node.js')).href);
const themes = readThemes();
const fonts = fontFiles();
mkdirSync(OUT, { recursive: true });

const scenes = modules.flatMap((module) =>
  Object.entries(module).filter(([name, value]) => /^[A-Z]\w*Scene$/.test(name) && typeof value === 'function'),
);
const written = scenes.flatMap(([name, Scene]) =>
  Object.entries(themes).map(([theme, colors]) => {
    globalThis.__waybiScene = { colors, margin: MARGIN, contentWidth: PHONE_WIDTH - MARGIN * 2, frame: null };
    // Rendered inside an <svg> so React treats the drawing's elements as SVG; the wrapper is dropped.
    const body = renderToStaticMarkup(createElement('svg', null, createElement(Scene))).slice(5, -6);
    const height = Math.ceil(globalThis.__waybiScene.frame.height + MARGIN * 2);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${PHONE_WIDTH}" height="${height}" viewBox="0 0 ${PHONE_WIDTH} ${height}">` +
      `<rect width="100%" height="100%" fill="${colors['--color-background']}"/>${body}</svg>`;
    const png = new Resvg(svg, {
      fitTo: { mode: 'width', value: PHONE_WIDTH * SCALE },
      font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Nunito' },
    })
      .render()
      .asPng();
    const path = join(OUT, `${name}-${theme}.png`);
    writeFileSync(path, png);
    return path;
  }),
);

// Figure proportions (owner, Dec 22: "Arm length is unnaturally long, hand small and too close to option"): every arm
// in figures.ts is about the torso's length, its hand about half the head's width, and a pointing finger stops at
// least 8pt short of what it points at. Fails the render, so CI's scene step catches it.
const armFailures = modules
  .filter((module) => Array.isArray(module.SCENE_ARMS) && typeof module.armProblems === 'function')
  .flatMap((module) => module.SCENE_ARMS.flatMap((arm) => module.armProblems(arm).map((problem) => `${arm.scene}: ${problem}`)));
if (armFailures.length > 0) {
  console.error('Figure proportions are off:');
  console.error(armFailures.map((failure) => `  ${failure}`).join('\n'));
  process.exitCode = 1;
}
console.log(`Rendered ${scenes.length} scenes in light and dark at ${SCALE}x a ${PHONE_WIDTH}pt phone:`);
console.log(written.map((path) => `  ${path}`).join('\n'));
