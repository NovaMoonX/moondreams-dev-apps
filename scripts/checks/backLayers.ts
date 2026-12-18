import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Back closes the top layer in every app (docs/conventions/design-ux.md "Back closes the top layer").
// Three mistakes broke it before, and each is read from the source here, for every app, new ones included:
// 1. a Dreamer UI Modal or Drawer drawn with no history layer (no `id` from useSheetHistory), so Back leaves the page under it;
// 2. a close followed by a navigation or another opener, so the new screen lands on the closing layer's entry (use afterBackLayersClose);
// 3. a sheet that swaps its view by state with no back step anywhere in it or the parts it draws, so Back closes the whole sheet.
const ROOTS = ['src/apps', 'src/components', 'src/ui', 'src/screens'];

// Each entry is a file and the rule it may break, with why it is right there.
const ALLOWED: Record<string, { rule: 1 | 2 | 3; reason: string }> = {
  'src/apps/pinch/components/calendar/DayDrawer.tsx': {
    rule: 2,
    reason:
      "cooking hands the drawer's entry to the cook screen, so Back lands on the page (TECHNICAL.md); reopening the drawer is an open product question",
  },
  'src/apps/pinch/components/recipes/RecipeDrawer.tsx': {
    rule: 2,
    reason:
      'the same hand-over as DayDrawer: Back from the cook screen lands on the page',
  },
  'src/apps/runway/components/AccountSheet.tsx': {
    rule: 2,
    reason:
      'a payday door replaces the address with the day on purpose; whether Back should reopen the account is an open product question',
  },
  'src/apps/runway/components/ChangeRow.tsx': {
    rule: 2,
    reason:
      'the purchase opens in place of the change list, the same open question as AccountSheet',
  },
  'src/apps/nine-lives/components/ExpenseFormModal.tsx': {
    rule: 3,
    reason:
      'its mode is a simple or itemized toggle inside one form, not a view',
  },
  'src/apps/pinch/components/shopping/ShoppingAddSheet.tsx': {
    rule: 3,
    reason: 'its mode is a one-or-many toggle inside one form, not a view',
  },
};

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listFiles(path);
    return /\.tsx$/.test(name) ? [path] : [];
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
const SHEET = /<(Modal|Drawer|FormSheet|DetailSheet|SideSheet|FormScreen)\b/;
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

/** Whether a part this file draws (a local import) holds a back step or a dialog of its own. */
const isDelegated = (path: string, source: string) =>
  Array.from(source.matchAll(/from\s+'([^']+)'/g)).some(([, spec]) => {
    const target = resolveImport(path, spec);
    if (target === null || target.endsWith('useBackHistory.ts')) return false;
    const imported = readFileSync(target, 'utf8');
    return BACK_STEP.test(imported) || /useSheetHistory\(/.test(imported);
  });

const findOffenders = (path: string): string[] => {
  const source = stripComments(readFileSync(path, 'utf8'));
  const found: string[] = [];

  Array.from(source.matchAll(/<(Modal|Drawer)\b/g)).forEach((match) => {
    const tag = readTag(source, match.index ?? 0);
    if (/\bid=|\{\.\.\./.test(tag)) return;
    found.push(
      `${path}:${lineOf(source, match.index ?? 0)} [1] <${match[1]}> has no history layer: give it id and onClose from useSheetHistory`,
    );
  });

  Array.from(
    source.matchAll(
      /\b(?:onClose|close|closeSheet|handleClose)\(\);\s*\n\s*(navigate|setSearchParams|open[A-Z]\w*|onOpen\w*|onView\w*)\(/g,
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

  const allowed = ALLOWED[path];
  return found.filter(
    (line) => !allowed || !line.includes(`[${allowed.rule}]`),
  );
};

const offenders = ROOTS.flatMap(listFiles).flatMap(findOffenders);
const staleAllowed = Object.keys(ALLOWED).filter((path) => !existsSync(path));

if (offenders.length > 0 || staleAllowed.length > 0) {
  console.error(offenders.join('\n'));
  if (staleAllowed.length > 0)
    console.error(
      `Allowed files that no longer exist: ${staleAllowed.join(', ')}`,
    );
  console.error(
    '\nBack must close the top layer. See docs/conventions/design-ux.md "Back closes the top layer".',
  );
  process.exit(1);
}
console.log(
  'back-layers: every dialog has a history layer, doors wait for it, and swapped views step back',
);
