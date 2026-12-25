import './stubs/serverSnapshot.ts';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';
import { createServer } from 'vite';

import * as WORDS from '../../src/apps/runway/constants.ts';
import { maskFigures } from '../../src/apps/runway/utils/maskText.ts';

const path = (file: string) =>
  fileURLToPath(new URL(`../../${file}`, import.meta.url));
// The one neutral row a view may gain; ids are made up anew on each draw.
const NEEDS_LOOK_ROW =
  /<button[^>]*>(?:(?!<\/button>)[\s\S])*?Something needs a look(?:(?!<\/button>)[\s\S])*?<\/button>/;
const strip = (html: string) =>
  html.replace(
    /(id|for|aria-labelledby|aria-describedby|aria-controls)="[^"]*"/g,
    '',
  );

const GAP = String.raw`[\s\u00a0\u2060]*`;
const STATE = '(?:short|over|behind|late|left)';
const SHOWS_STATE = new RegExp(
  String.raw`••••${GAP}${STATE}\b|\b${STATE}${GAP}(?:·${GAP})?••••`,
  'i',
);
// Each function is tried with a figure in every place, and with a count or a date ahead of one.
const ARGS = [
  ['$12.00', '$5.00', '$8.00', '$3.00'],
  ['Rent', '$12.00', 'Dec 20th', '$5.00'],
  ['Dec 20th', '$12.00', '$5.00', 'Rent'],
  [1, 'Dec 20th', '$12.00', '$5.00'],
  [2, '$12.00', 'Dec 20th', '$5.00'],
];

// Here "left" is money leaving an account, or a day's own sentence, not what remains.
const NOT_A_STATE = [
  'constants.PAIR_WORDS.leftOn',
  'constants.PAIR_WORDS.leftFrom',
  'constants.FORM_FLOW_WORDS.differenceWithLines',
];

const read = (copy: (...args: unknown[]) => unknown, args: unknown[]) => {
  try {
    const text = copy(...args.slice(0, copy.length));
    return typeof text === 'string' ? maskFigures(text) : null;
  } catch {
    // Arguments of the wrong kind for this one; another set reads it.
    return null;
  }
};

const findShown = (value: unknown, path: string): string[] => {
  if (typeof value === 'function') {
    const copy = value as (...args: unknown[]) => unknown;
    const shown = ARGS.map((args) => read(copy, args)).find(
      (text) => text !== null && SHOWS_STATE.test(text),
    );
    return shown ? [`${path}: ${JSON.stringify(shown)}`] : [];
  }
  if (typeof value === 'string')
    return SHOWS_STATE.test(maskFigures(value)) ? [`${path}: ${value}`] : [];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, entry]) =>
    findShown(entry, `${path}.${key}`),
  );
};

assert.deepEqual(
  findShown(WORDS, 'constants').filter(
    (line) => !NOT_A_STATE.some((path) => line.startsWith(`${path}:`)),
  ),
  [],
  'a hidden figure says nothing about being short, over, behind, late or left',
);

assert.equal(maskFigures('$40 \u2060short · Nov 1st'), '•••• · Nov 1st');
assert.equal(
  maskFigures('$40\u00a0left and $5\u2060\u2060 short'),
  '•••• and ••••',
);

// While hidden, a short item is drawn exactly as a healthy one; only the one row per view differs.
const server = await createServer({
  configFile: false,
  logLevel: 'silent',
  appType: 'custom',
  // Placeholders: the store's imports set Firebase up, and nothing here reaches it.
  envDir: false,
  define: Object.fromEntries(
    ['API_KEY', 'PROJECT_ID', 'APP_ID', 'STORAGE_BUCKET', 'DATABASE_URL'].map(
      (key) => [
        `import.meta.env.VITE_FIREBASE_${key}`,
        JSON.stringify(
          key === 'DATABASE_URL' ? 'https://demo.firebaseio.com' : 'demo',
        ),
      ],
    ),
  ),
  server: { middlewareMode: true, hmr: false, watch: null },
  ssr: { noExternal: ['@moondreamsdev/dreamer-ui'] },
  resolve: {
    alias: [
      {
        find: '@apps/runway/useDeferredLookahead',
        replacement: path('scripts/checks/stubs/deferredLookahead.ts'),
      },
      ...['FormSheet', 'DetailSheet', 'Drawer'].map((name) => ({
        find: `@/components/${name}`,
        replacement: path('scripts/checks/stubs/openSheet.tsx'),
      })),
      {
        find: '@/components/LazyMount',
        replacement: path('scripts/checks/stubs/lazyMount.tsx'),
      },
      { find: /^@apps\/(.*)/, replacement: `${path('src/apps')}/$1` },
      {
        find: /^@(components|contexts|hooks|lib|routes|screens|store|styles|ui|utils)\/(.*)/,
        replacement: `${path('src')}/$1/$2`,
      },
      {
        find: /^@shared\/(.*)/,
        replacement: `${path('packages/shared/src')}/$1`,
      },
      { find: /^@\/(.*)/, replacement: `${path('src')}/$1` },
    ],
  },
});
// Enough of a browser for the modules that look for one as they load; nothing is painted.
const element = (): object => ({
  style: {},
  classList: {
    add: () => {},
    remove: () => {},
    toggle: () => {},
    contains: () => false,
  },
  dataset: {},
  setAttribute: () => {},
  getAttribute: () => null,
  hasAttribute: () => false,
  appendChild: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  querySelector: () => null,
  querySelectorAll: () => [],
});
const stored = new Map<string, string>();
const globals = {
  window: globalThis,
  self: globalThis,
  document: {
    ...element(),
    visibilityState: 'visible',
    documentElement: element(),
    head: element(),
    body: element(),
    createElement: element,
    getElementById: () => null,
  },
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  },
  location: new URL('http://localhost/runway'),
  history: { state: null, replaceState: () => {}, pushState: () => {} },
  matchMedia: () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
  addEventListener: () => {},
  removeEventListener: () => {},
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
};
Object.entries(globals).forEach(([key, value]) =>
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  }),
);
try {
  const views = (await server.ssrLoadModule(
    path('scripts/checks/runwayHiddenViews.tsx'),
  )) as typeof import('./runwayHiddenViews.tsx');
  mock.timers.enable({ apis: ['Date'], now: views.NOW });
  // The views whose one row must appear, which also shows the item really is short in each case.
  const WARNED = {
    bill: ['By priority', 'Bills'],
    envelope: ['By priority', 'Envelopes'],
    goal: ['By priority', 'Goals'],
    horizon: ['By priority', 'Horizon'],
  };
  const differing = [false, true].flatMap((isLate) => {
    const healthy = views.drawHidden(null, isLate);
    return (isLate ? (['bill'] as const) : views.SHORT_KINDS).flatMap(
      (kind) => {
        const drawn = views.drawHidden(kind, isLate);
        const name = `${isLate ? 'late ' : ''}${kind} short`;
        return Object.keys(healthy).flatMap((view) => {
          const found = drawn[view].split(NEEDS_LOOK_ROW);
          const rows = found.length - 1;
          const isItem = view.endsWith(' sheet') || view.endsWith(' row');
          if (rows > (isItem ? 0 : 1))
            return [`${name}, ${view}: ${rows} rows`];
          if (rows === 0 && WARNED[kind].includes(view))
            return [`${name}, ${view}: no row to say so`];
          const before = strip(healthy[view].split(NEEDS_LOOK_ROW).join(''));
          const after = strip(found.join(''));
          if (before === after) return [];
          const at = [...before].findIndex((char, i) => char !== after[i]);
          return [
            `${name}, ${view}: ${before.slice(at - 80, at + 80)} => ${after.slice(at - 80, at + 80)}`,
          ];
        });
      },
    );
  });
  mock.timers.reset();
  assert.deepEqual(differing, []);
} finally {
  await server.close();
}

console.log('runway hidden words: ok');
