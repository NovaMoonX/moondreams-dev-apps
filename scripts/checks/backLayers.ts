import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Back closes the top layer in every app (docs/conventions/design-ux.md "Back closes the top layer").
// Four mistakes broke it before. The first three are read from the source here, for every file under src, new apps included;
// the fourth (an address write that pushes, or a replace that wipes the layer marks) only shows in a browser, so check:back-history drives it.
// 1. a dialog drawn with no history layer: a Dreamer UI Modal, Drawer, Panel or ActionModal (aliases included) with no `id` from
//    useSheetHistory, or a hand-made role="dialog" in a file with no layer hook, so Back leaves the page under it;
// 2. a close followed by an address push in the same tap, so the new address lands on the closing layer's entry and Back skips
//    the page (use afterBackLayersClose): a navigate or search-params write, or a parent's onOpen/onView door, which opens a
//    record's address; the push first and the close after is the same mistake, and loses the new page while its code loads; swapping one sheet for another by state is fine, as check:back-history shows;
// 3. a sheet that swaps its view by state with no back step in it or in the app's own parts it draws, so Back closes the whole sheet.
const ROOTS = ['src'];

// Each entry is one finding that is right where it is: the file, the rule, a word of the finding's line (the tag or the call) and why.
// An entry that matches nothing fails the check, so a fixed site can't stay excused.
const ALLOWED: {
  path: string;
  rule: 1 | 2 | 3;
  match: string;
  reason: string;
}[] = [
  {
    path: 'src/screens/Home.tsx',
    rule: 2,
    match: 'navigate',
    reason:
      'the info drawer calls this door inside afterBackLayersClose (AppInfoDrawer.tsx), so the drawer is gone before the push',
  },
  {
    path: 'src/apps/going-once/components/inbox/InboxTab.tsx',
    rule: 2,
    match: 'onOpenThing',
    reason:
      "clearing the hold closes nothing, and the thing opens by replacing the address (useGoingOnceUrlState's openThing)",
  },
  {
    path: 'src/apps/pinch/components/ideas/IdeasView.tsx',
    rule: 2,
    match: 'onOpenRecipe',
    reason:
      'the recipe opens by state in RecipesScreen (setOpenId), a sheet swap that needs no wait',
  },
  {
    path: 'src/apps/runway/components/ChangeRow.tsx',
    rule: 2,
    match: 'onOpenPurchase',
    reason:
      "the purchase opens by state in ItemSheet's place, and the change's sheet reopens on the way back (ItemSheet's reopenChangeId)",
  },
];

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listFiles(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });

const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const lineOf = (source: string, offset: number) =>
  source.slice(0, offset).split('\n').length;

/** The opening tag from `<` to its closing `>`, skipping any `>` inside braces. */
const readTag = (source: string, start: number) => {
  let depth = 0;
  for (let at = start + 1; at < source.length; at += 1) {
    const char = source[at];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === '>' && depth === 0) return source.slice(start, at + 1);
  }
  return source.slice(start);
};

const BACK_STEP =
  /useBackStep|<BackLink\b|<BackHeading\b|<SubviewHeader\b|<Subview\b/;
const SHEET =
  /<(Modal|Drawer|Panel|FormSheet|DetailSheet|SideSheet|FormScreen)\b/;
const DIALOG_TAGS = ['Modal', 'Drawer', 'Panel', 'ActionModal'];
const LAYER_HOOK =
  /useSheetHistory\(|usePageHistory\(|useBackStep\(|useSubviewHistory\(/;

/** The names this file draws Dreamer UI's dialogs under, aliases included. */
const dialogNames = (source: string) => {
  const imported = Array.from(
    source.matchAll(
      /import\s*\{([^}]*)\}\s*from\s*'@moondreamsdev\/dreamer-ui\/components'/g,
    ),
  ).flatMap(([, names]) => names.split(','));
  const fromDreamer = imported.flatMap((entry) => {
    const [name, alias] = entry.trim().split(/\s+as\s+/);
    return DIALOG_TAGS.includes(name) ? [alias ?? name] : [];
  });
  const wrapper = Array.from(
    source.matchAll(/import\s+(\w+)\s+from\s*'@\/components\/Drawer'/g),
  ).map(([, name]) => name);
  const result = [...fromDreamer, ...wrapper];
  return result;
};
const VIEW_SWAP = /\bset(View|Step|Mode|Screen)\(\s*['"]/;

const resolveImport = (from: string, spec: string): string | null => {
  const base = spec.startsWith('@/')
    ? join('src', spec.slice(2))
    : spec.startsWith('@apps/')
      ? join('src/apps', spec.slice(6))
      : spec.startsWith('.')
        ? join(dirname(from), spec)
        : null;
  if (base === null) return null;
  const candidates = [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx')];
  return candidates.find((path) => existsSync(path)) ?? null;
};

/** Whether one of the app's own parts this file draws holds a back step or is a dialog with its own layer (a swap between two sheets). A shared wrapper (FormSheet, DetailSheet) never counts: it steps back only where its caller gives it a view. */
const isDelegated = (path: string, source: string) =>
  Array.from(source.matchAll(/from\s+'([^']+)'/g)).some(([, spec]) => {
    const target = resolveImport(path, spec);
    if (target === null || !target.startsWith('src/apps/')) return false;
    const imported = stripComments(readFileSync(target, 'utf8'));
    return (
      BACK_STEP.test(imported) ||
      /useSheetHistory\(/.test(imported) ||
      SHEET.test(imported)
    );
  });

const findOffenders = (path: string): string[] => {
  const source = stripComments(readFileSync(path, 'utf8'));
  const found: string[] = [];

  const names = dialogNames(source);
  if (names.length > 0) {
    const tags = new RegExp(`<(${names.join('|')})\\b`, 'g');
    Array.from(source.matchAll(tags)).forEach((match) => {
      const tag = readTag(source, match.index ?? 0);
      if (/\bid=|\{\.\.\./.test(tag)) return;
      found.push(
        `${path}:${lineOf(source, match.index ?? 0)} [1] <${match[1]}> has no history layer: give it id and onClose from useSheetHistory`,
      );
    });
  }
  Array.from(
    source.matchAll(/\srole=(?:'dialog'|"dialog"|\{'dialog'\})/g),
  ).forEach((match) => {
    if (LAYER_HOOK.test(source)) return;
    found.push(
      `${path}:${lineOf(source, match.index ?? 0)} [1] role="dialog" with no history layer: give it usePageHistory or useSheetHistory`,
    );
  });

  Array.from(
    source.matchAll(
      /\b(?:on[A-Z]\w*Close|onClose|onDone|close[A-Z]?\w*|handleClose|set[A-Z]?\w*Open|set(?!Error|Note|Message|Status)[A-Z]\w*)\??\.?\((?:false|null)?\);?\s*(?:(?:void|await)\s+)?(?:\w+(?:\?\.|\.))?(navigate|setSearchParams|pushState|go|onOpen\w*|onView\w*|onNavigate\w*|onGo[A-Z]\w*|onLeave\w*)\??\.?\(/g,
    ),
  ).forEach((match) => {
    const before = source.slice(
      Math.max(0, (match.index ?? 0) - 160),
      match.index,
    );
    if (before.includes('afterBackLayersClose(')) return;
    found.push(
      `${path}:${lineOf(source, match.index ?? 0)} [2] closes, then calls ${match[1]}: wrap both in afterBackLayersClose so the new screen lands above the page`,
    );
  });

  Array.from(
    source.matchAll(
      /\b(navigate|goTo|setSearchParams|pushState)\((?:[^;{}]|\{[^{}]*\}|\{[^{}]*\{[^{}]*\}[^{}]*\})*\);\s*(?:void\s+)?(on[A-Z]\w*Close|onClose|onDone|close[A-Z]?\w*|handleClose|set[A-Z]?\w*Open)\??\.?\((?:false|null)?\)/g,
    ),
  ).forEach((match) => {
    found.push(
      `${path}:${lineOf(source, match.index ?? 0)} [2] calls ${match[1]}, then closes: pass the navigation to afterBackLayersClose, which closes the sheet first, or the close steps back over a page still loading`,
    );
  });

  if (
    SHEET.test(source) &&
    VIEW_SWAP.test(source) &&
    !BACK_STEP.test(source) &&
    !isDelegated(path, source)
  ) {
    found.push(
      `${path} [3] swaps its view by state with no back step: give the swapped-in view useBackStep, BackLink or BackHeading`,
    );
  }

  return found;
};

const used = new Set<(typeof ALLOWED)[number]>();
const isAllowed = (line: string) => {
  const entry = ALLOWED.find(
    (other) =>
      line.startsWith(`${other.path}`) &&
      line.includes(`[${other.rule}]`) &&
      line.includes(other.match),
  );
  if (entry) used.add(entry);
  return entry !== undefined;
};
const offenders = ROOTS.flatMap(listFiles)
  .flatMap(findOffenders)
  .filter((line) => !isAllowed(line));
const staleAllowed = ALLOWED.filter((entry) => !used.has(entry)).map(
  (entry) => `${entry.path} [${entry.rule}] ${entry.match}`,
);

if (offenders.length > 0 || staleAllowed.length > 0) {
  console.error(offenders.join('\n'));
  if (staleAllowed.length > 0)
    console.error(
      `Allowed findings that no longer happen (take them out of ALLOWED): ${staleAllowed.join(', ')}`,
    );
  console.error(
    '\nBack must close the top layer. See docs/conventions/design-ux.md "Back closes the top layer".',
  );
  process.exit(1);
}
console.log(
  'back-layers: every dialog has a history layer, doors wait for it, and swapped views step back',
);
