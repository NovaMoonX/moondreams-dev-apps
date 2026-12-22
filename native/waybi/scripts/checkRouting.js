// Holds Waybi's start screen to what a person should see: a phone that hasn't been through the intro opens on
// Pip's welcome, one that has opens on sign-in, and someone signed in opens on home. It also reads the root layout,
// because Expo Router picks the shortest route name when a guard names no redirect (a fresh install opened on
// sign-in): every guard names one, the layout routes through startRoute, and every screen file is declared.
// Run by `npm run routing:check` and the Mobile checks workflow.
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'src/app');

function loadTs(file) {
  const source = fs.readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loaded = new Module(file);
  loaded._compile(outputText, file);
  return loaded.exports;
}

const { startRoute } = loadTs(path.join(ROOT, 'src/onboarding/startRoute.ts'));

const CASES = [
  { name: 'a fresh install (nothing saved, signed out)', signedIn: false, introSeen: false, expected: 'welcome' },
  { name: 'signed out after the intro', signedIn: false, introSeen: true, expected: 'sign-in' },
  { name: 'signed in, intro seen', signedIn: true, introSeen: true, expected: '(tabs)' },
  { name: 'signed in before the intro existed', signedIn: true, introSeen: false, expected: '(tabs)' },
];

function screenFiles(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return screenFiles(path.join(dir, entry.name), `${prefix}${entry.name}/`);
    if (!/\.tsx$/.test(entry.name) || entry.name.startsWith('_') || entry.name.startsWith('+')) return [];
    return [`${prefix}${entry.name.replace(/\.tsx$/, '')}`];
  });
}

const layout = fs.readFileSync(path.join(APP, '_layout.tsx'), 'utf8');
const declared = [...layout.matchAll(/<Stack\.Screen\s+name=['"]([^'"]+)['"]/g)].map((match) => match[1]);
const guards = [...layout.matchAll(/<Stack\.Protected\b[^>]*>/g)].map((match) => match[0]);

// A screen inside a route group, like (tabs)/map, is covered by the group's own declaration (<Stack.Screen
// name='(tabs)' />): the group's layout holds its screens, and the guard around the group keeps them from people who
// are signed out. A group that isn't declared leaves its screens unguarded, so they still count as missing.
function isDeclared(name) {
  if (declared.includes(name)) return true;
  const parts = name.split('/');
  return parts.some((part, index) => /^\(.+\)$/.test(part) && declared.includes(parts.slice(0, index + 1).join('/')));
}

const problems = [
  ...CASES.filter((c) => startRoute(c) !== c.expected).map(
    (c) => `${c.name} opens on "${startRoute(c)}", not "${c.expected}"`,
  ),
  ...CASES.map((c) => c.expected)
    .filter((name, index, all) => all.indexOf(name) === index && !declared.includes(name))
    .map((name) => `startRoute can return "${name}", which _layout.tsx doesn't declare`),
  ...(layout.includes('startRoute(') ? [] : ['_layout.tsx does not decide the start screen with startRoute']),
  ...(guards.length === 0 ? ['_layout.tsx has no Stack.Protected guards'] : []),
  ...guards
    .filter((guard) => !/redirectTo=/.test(guard))
    .map((guard) => `${guard} names no redirectTo, so Expo Router picks the fallback by route name length`),
  ...screenFiles(APP)
    .filter((name) => !isDeclared(name))
    .map((name) => `src/app/${name}.tsx isn't declared in _layout.tsx, so no guard keeps it from people who are signed out`),
];

if (problems.length > 0) {
  console.error(`Waybi routing is wrong:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Waybi routing OK: ${CASES.length} start cases, ${guards.length} guards with a redirect, ${declared.length} screens declared.`,
);
