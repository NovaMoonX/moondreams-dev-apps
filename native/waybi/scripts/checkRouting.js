// Holds Waybi's start screen to what a person should see: a phone that hasn't been through the intro opens on
// Pip's welcome, one that has opens on sign-in, and someone signed in opens on home. It also reads the root layout,
// because Expo Router picks the shortest route name when a guard names no redirect (a fresh install opened on
// sign-in): every guard names one, the layout routes through startRoute, and every screen file is declared.
// It also walks the layout's guards through each sign-in and sign-out (JOURNEYS): after signing out and back in by
// phone, iOS showed a blank white screen until a cold start (#1653, the Mac's check on Dec 21 and Dec 22). The stack
// must land on a screen that draws something, never on one that only renders <Redirect>: that is two stack changes
// in a row, and iOS drops the second while the first is still animating.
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

const { startRoute: startRouteFor } = loadTs(path.join(ROOT, 'src/onboarding/startRoute.ts'));
// Most cases are about someone who agreed to the rules long ago; the others say so.
const startRoute = (state) => startRouteFor({ agreed: true, ...state });

const CASES = [
  { name: 'a fresh install (nothing saved, signed out)', signedIn: false, introSeen: false, expected: 'welcome' },
  { name: 'signed out after the intro', signedIn: false, introSeen: true, expected: 'sign-in' },
  { name: 'signed in, intro seen', signedIn: true, introSeen: true, expected: '(tabs)' },
  { name: 'signed in, the rules not agreed to', signedIn: true, agreed: false, introSeen: true, expected: 'rules' },
  { name: 'signed in before the intro existed', signedIn: true, introSeen: false, expected: '(tabs)' },
];

// Each way the signed-in state flips with a stack on screen, and where the stack must land.
const JOURNEYS = [
  {
    name: 'signed out, then back in by phone',
    before: { signedIn: false, introSeen: true },
    stack: ['sign-in', 'sign-in-phone'],
    after: { signedIn: true, introSeen: true },
    expected: '(tabs)',
  },
  {
    name: 'signed in with Google or Apple from sign-in',
    before: { signedIn: false, introSeen: true },
    stack: ['sign-in'],
    after: { signedIn: true, introSeen: true },
    expected: '(tabs)',
  },
  {
    name: 'signed in while the welcome is still up (Android checked the number by itself)',
    before: { signedIn: false, introSeen: false },
    stack: ['welcome'],
    after: { signedIn: true, introSeen: false },
    expected: '(tabs)',
  },
  {
    name: 'signed in for the first time, with the rules to agree to',
    before: { signedIn: false, introSeen: true },
    stack: ['sign-in'],
    after: { signedIn: true, agreed: false, introSeen: true },
    expected: 'rules',
  },
  {
    name: 'agreed to the rules',
    before: { signedIn: true, agreed: false, introSeen: true },
    stack: ['rules'],
    after: { signedIn: true, introSeen: true },
    expected: '(tabs)',
  },
  {
    name: 'signed out from the rules',
    before: { signedIn: true, agreed: false, introSeen: true },
    stack: ['rules'],
    after: { signedIn: false, introSeen: true },
    expected: 'sign-in',
  },
  {
    name: 'Delete account opened from the rules',
    before: { signedIn: true, agreed: false, introSeen: true },
    stack: ['rules', 'delete-account'],
    after: { signedIn: true, agreed: false, introSeen: true },
    expected: 'delete-account',
  },
  {
    name: 'the rules agreed to on another phone while Delete account is open',
    before: { signedIn: true, agreed: false, introSeen: true },
    stack: ['rules', 'delete-account'],
    after: { signedIn: true, introSeen: true },
    expected: 'delete-account',
  },
  {
    name: 'an account deleted before the rules were agreed to',
    before: { signedIn: true, agreed: false, introSeen: true },
    stack: ['rules', 'delete-account'],
    after: { signedIn: false, introSeen: true },
    expected: 'sign-in',
  },
  {
    name: 'a link into the app before the rules are agreed to',
    before: { signedIn: true, introSeen: true },
    stack: ['onboarding/join'],
    after: { signedIn: true, agreed: false, introSeen: true },
    expected: 'rules',
  },
  {
    name: 'signed out from Your account',
    before: { signedIn: true, introSeen: true },
    stack: ['(tabs)', 'account'],
    after: { signedIn: false, introSeen: true },
    expected: 'sign-in',
  },
  {
    name: 'signed out while adding a phone number (the account was removed elsewhere)',
    before: { signedIn: true, introSeen: true },
    stack: ['(tabs)', 'account', 'add-phone'],
    after: { signedIn: false, introSeen: true },
    expected: 'sign-in',
  },
];

/** The layout's screens, each with the guards around it from the outside in: `{ name, guards: [{ guard, redirect }] }`. */
function readGuardTree(source) {
  const screens = [];
  const open = [];
  const tokens = /<Stack\.Protected\b([^>]*)>|<\/Stack\.Protected>|<Stack\.Screen\s+name=['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(tokens)) {
    if (match[0].startsWith('</')) open.pop();
    else if (match[2] !== undefined) screens.push({ name: match[2], guards: [...open] });
    else {
      const attrs = match[1];
      const guard = /guard=\{([^}]*)\}/.exec(attrs);
      const redirect = /redirectTo=(?:\{([^}]*)\}|['"]([^'"]+)['"])/.exec(attrs);
      open.push({
        guard: guard ? guard[1] : 'true',
        redirect: redirect ? { expression: redirect[1], literal: redirect[2] } : undefined,
      });
    }
  }
  return screens;
}

// The layout's own expressions, run with what Routes() has in scope for that state.
function evaluate(expression, state) {
  const { signedIn, introSeen, agreed = true } = state;
  const start = startRoute(state);
  return new Function('signedIn', 'agreed', 'introSeen', 'start', `return (${expression});`)(signedIn, agreed, introSeen, start);
}

// Where Expo Router sends a stack when the guards change under it (StackRouter's getStateForDeclaredRoutes): screens
// no longer declared leave, and a removed focused screen is replaced by the redirect of its outermost failing guard.
function land(tree, stack, state) {
  const isOpen = (name) => {
    const screen = tree.find((s) => s.name === name);
    return screen !== undefined && screen.guards.every((g) => evaluate(g.guard, state));
  };
  const replacementFor = (name) => {
    const failing = tree.find((s) => s.name === name)?.guards.find((g) => !evaluate(g.guard, state));
    if (!failing?.redirect) return undefined;
    return failing.redirect.literal ?? evaluate(failing.redirect.expression, state);
  };
  const routes = stack.filter(isOpen);
  const focused = stack.at(-1);
  const replacement = replacementFor(focused);
  if (
    replacement &&
    isOpen(replacement) &&
    (routes.length === 0 || (!isOpen(focused) && routes.at(-1) !== replacement))
  )
    routes.push(replacement);
  else if (routes.length === 0) {
    const fallback = tree.find((s) => isOpen(s.name));
    if (fallback) routes.push(fallback.name);
  }
  return routes.at(-1);
}

// A screen whose component only renders <Redirect> has nothing to draw while the next stack change runs.
function onlyRedirects(name) {
  const file = path.join(APP, `${name}.tsx`);
  return fs.existsSync(file) && /return\s*\(?\s*<Redirect\b/.test(fs.readFileSync(file, 'utf8'));
}

function screenFiles(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    // A route group with its own layout, like (tabs), is one screen of the root stack: its layout holds its screens.
    if (entry.isDirectory() && /^\(.+\)$/.test(entry.name) && fs.existsSync(path.join(dir, entry.name, '_layout.tsx')))
      return [`${prefix}${entry.name}`];
    if (entry.isDirectory()) return screenFiles(path.join(dir, entry.name), `${prefix}${entry.name}/`);
    if (!/\.tsx$/.test(entry.name) || entry.name.startsWith('_') || entry.name.startsWith('+')) return [];
    return [`${prefix}${entry.name.replace(/\.tsx$/, '')}`];
  });
}

const layout = fs.readFileSync(path.join(APP, '_layout.tsx'), 'utf8');
const declared = [...layout.matchAll(/<Stack\.Screen\s+name=['"]([^'"]+)['"]/g)].map((match) => match[1]);
const guards = [...layout.matchAll(/<Stack\.Protected\b[^>]*>/g)].map((match) => match[0]);

const tree = readGuardTree(layout);
const journeyProblems = JOURNEYS.flatMap((j) => {
  const lands = land(tree, j.stack, j.after);
  if (lands === undefined) return [`${j.name}: the stack is left empty (a blank screen)`];
  if (lands !== j.expected) return [`${j.name}: lands on "${lands}", not "${j.expected}"`];
  if (onlyRedirects(lands))
    return [
      `${j.name}: lands on "${lands}", which only renders <Redirect>, so iOS shows a blank screen; point the guard's redirect at the screen it redirects to`,
    ];
  return [];
});

// Someone with no circle is offered Start or join when they land on Home. Home is the tabs' first tab once the tabs open
// first, so afterSignIn.ts must count that path as Home, or the step never runs (the Mac's check of #1746, Dec 22).
const tabsLayout = fs.readFileSync(path.join(APP, '(tabs)/_layout.tsx'), 'utf8');
const firstTab = tabsLayout.match(/<Tabs\.Screen\s+name='([^']+)'/)?.[1];
const homePaths = (
  fs.readFileSync(path.join(ROOT, 'src/onboarding/afterSignIn.ts'), 'utf8').match(/HOME_PATHS = \[([^\]]*)\]/)?.[1] ??
  ''
)
  .split(',')
  .map((p) => p.trim().replace(/^'|'$/g, ''));
const homeProblems =
  firstTab && homePaths.includes(`/${firstTab}`)
    ? []
    : [
        `afterSignIn.ts's HOME_PATHS (${homePaths.join(', ') || 'missing'}) doesn't include "/${firstTab}", where a signed-in person lands, so no one is offered Start or join`,
      ];

const problems = [
  ...journeyProblems,
  ...homeProblems,
  ...CASES.filter((c) => startRoute(c) !== c.expected).map(
    (c) => `${c.name} opens on "${startRoute(c)}", not "${c.expected}"`,
  ),
  ...CASES.map((c) => c.expected)
    .filter((name, index, all) => all.indexOf(name) === index && !declared.includes(name))
    .map((name) => `startRoute can return "${name}", which _layout.tsx doesn't declare`),
  // The start screen draws something too: a cold start on one that only redirects is the same blank screen (#1653).
  ...CASES.map((c) => c.expected)
    .filter((name, index, all) => all.indexOf(name) === index && onlyRedirects(name))
    .map((name) => `startRoute can open on "${name}", which only renders <Redirect>, so the screen is blank`),
  ...(layout.includes('startRoute(') ? [] : ['_layout.tsx does not decide the start screen with startRoute']),
  ...(guards.length === 0 ? ['_layout.tsx has no Stack.Protected guards'] : []),
  ...guards
    .filter((guard) => !/redirectTo=/.test(guard))
    .map((guard) => `${guard} names no redirectTo, so Expo Router picks the fallback by route name length`),
  ...screenFiles(APP)
    .filter((name) => !declared.includes(name))
    .map(
      (name) =>
        `src/app/${name}.tsx isn't declared in _layout.tsx, so no guard keeps it from people who are signed out`,
    ),
];

// A phone flow that opens a screen by link times out late, and unclearly, once that screen is gone.
const routePattern = (name) =>
  name
    .split('/')
    .filter((part) => !/^\(.*\)$/.test(part) && part !== 'index')
    .map((part) => (/^\[.*\]$/.test(part) ? '[^/]+' : part.replace(/[.+]/g, '\\$&')))
    .join('/');
// An invite link isn't a screen: +native-intent.tsx turns it into the join screen.
const linkable = [
  /^join\/[^/]+$/,
  ...[...screenFiles(APP), ...screenFiles(path.join(APP, '(tabs)'))].map(
    (name) => new RegExp(`^${routePattern(name)}$`),
  ),
];
const flowFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return flowFiles(file);
    return /\.ya?ml$/.test(entry.name) ? [file] : [];
  });
for (const file of flowFiles(path.join(ROOT, '.maestro'))) {
  for (const [, link] of fs
    .readFileSync(file, 'utf8')
    .matchAll(/^\s*(?:- openLink|link):\s*['"]?waybi:\/\/([^'"\s?]*)/gm)) {
    if (!linkable.some((route) => route.test(link))) {
      problems.push(`${path.relative(ROOT, file)} opens waybi://${link}, which is no screen in src/app`);
    }
  }
}

if (problems.length > 0) {
  console.error(`Waybi routing is wrong:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Waybi routing OK: ${CASES.length} start cases, ${JOURNEYS.length} sign-in and sign-out journeys, ${guards.length} guards with a redirect, ${declared.length} screens declared.`,
);
