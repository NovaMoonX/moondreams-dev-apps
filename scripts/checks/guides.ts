// A guide says how one part works, and stays true (docs/conventions/guides.md; the owner, Dec 31: "everything should be
// outlined, kept up to date"). Runs on every PR (.github/workflows/waybi-pr-sections.yml), from the event and git only:
// 1. A PR that changes code a guide links in its "## The code" section also changes the guide, or says why the guide is
//    still right on a "**Guides:**" line that names it. Tests, pictures, docs, comments, imports, formatting and files
//    that only moved don't count.
// 2. Every guide is on the list (docs/README.md), marked **Checked** when it has "The code"; a new one has that section
//    and no guide loses it; every link on the list and in "The code" goes to something that is there.
// Input: PR_BODY, BASE_SHA and HEAD_SHA. --self-test runs the cases below.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

export const LIST = 'docs/README.md';
export const CODE_HEADING = '## The code';
const RULE = 'docs/conventions/guides.md';
const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
const CHECKED = /\*\*Checked\*\*/;
const GUIDES_LINE = /^\s*(?:[-*]\s+)?\*\*Guides?:?\*\*:?\s*(.*)$/i;
const NOT_BEHAVIOUR = [
  /\.(md|txt|png|jpe?g|webp|gif|svg|ico)$/i,
  /\.(test|spec|check)\.[cm]?[jt]sx?$/,
  /(^|\/)(__tests__|tests?|fixtures|androidTest|[a-z]+Test)\//,
];

/** What a commit holds: every file's path, and a reader for one file. */
export type Tree = { paths: Set<string>; read: (path: string) => string | null };
export type Change = { status: 'A' | 'D' | 'M' | 'R'; path: string; from?: string };

const linesOf = (text: string) => text.replace(/\r\n/g, '\n').split('\n');

/** The repo paths `text`, a page at `page`, links. Web addresses and links within the page are left out. */
export function linkedPaths(page: string, text: string): string[] {
  return [...text.matchAll(LINK)]
    .map((match) => match[1].split('#')[0])
    .filter((target) => target && !/^[a-z]+:/i.test(target))
    .map((target) => posix.normalize(posix.join(posix.dirname(page), decodeURI(target))).replace(/\/$/, ''));
}

/** A guide's text split at its last section, "The code"; `code` is null when it has none. */
export function splitGuide(text: string): { words: string; code: string | null } {
  const lines = linesOf(text);
  const start = lines.findIndex((line) => line.trim() === CODE_HEADING);
  if (start === -1) return { words: text, code: null };
  const next = lines.slice(start + 1).findIndex((line) => /^##?\s/.test(line));
  const end = next === -1 ? lines.length : start + 1 + next;
  return {
    words: [...lines.slice(0, start), ...lines.slice(end)].join('\n'),
    code: lines.slice(start + 1, end).join('\n'),
  };
}

const exists = (tree: Tree, path: string) =>
  tree.paths.has(path) || [...tree.paths].some((file) => file.startsWith(`${path}/`));
const covers = (covered: string, file: string) => file === covered || file.startsWith(`${covered}/`);

/** Every guide in a commit: a page with "The code", in a how-it-works folder, or under docs/ titled "How … work(s)". */
export function findGuides(tree: Tree): Map<string, { words: string; code: string[] | null }> {
  const pages = [...tree.paths].filter(
    (path) =>
      path !== LIST &&
      ((/^docs\/.+\.md$/.test(path) && !/^docs\/(conventions|decisions)\//.test(path)) ||
        (/\/how-it-works\/[^/]+\.md$/.test(path) && !path.endsWith('/README.md'))),
  );
  return new Map(
    pages.flatMap((path) => {
      const text = tree.read(path) ?? '';
      const { words, code } = splitGuide(text);
      const isGuide = code !== null || path.includes('/how-it-works/') || /^# How .+ works?\s*$/m.test(linesOf(text)[0]);
      return isGuide ? [[path, { words, code: code === null ? null : linkedPaths(path, code) }] as const] : [];
    }),
  );
}

/** A file with what can't change behaviour taken out: comments on their own lines, imports, and spacing. */
export function behaviourOf(path: string, text: string): string {
  const hashComments = /\.(ya?ml|sh|py|toml|rb)$/.test(path);
  return text
    .replace(/^[ \t]*\{?\/\*[\s\S]*?\*\/\}?[ \t]*$/gm, '')
    .replace(hashComments ? /^\s*#(?!!).*$/gm : /^\s*\/\/.*$/gm, '')
    .replace(/^import\s+(?:[^;'"]*?\sfrom\s+)?['"][^'"]+['"];?[ \t]*$/gm, '')
    .replace(/^import\s+[\w.*]+(?:\s+as\s+\w+)?[ \t]*$/gm, '')
    .replace(/\s+/g, '')
    .replace(/,([)\]}])/g, '$1');
}

/** Whether a change could make a guide wrong. */
export function changesBehaviour(change: Change, base: Tree, head: Tree): boolean {
  if (NOT_BEHAVIOUR.some((pattern) => pattern.test(change.path))) return false;
  if (change.status === 'A' || change.status === 'D') return true;
  const before = base.read(change.from ?? change.path) ?? '';
  return behaviourOf(change.path, before) !== behaviourOf(change.path, head.read(change.path) ?? '');
}

/** Whether the PR's body says why this guide is still right: a Guides line that names it, with a reason. */
export function saysStillRight(body: string, guide: string): boolean {
  const name = posix.basename(guide);
  return linesOf(body.replace(/<!--[\s\S]*?-->/g, ''))
    .map((line) => line.match(GUIDES_LINE)?.[1] ?? '')
    .filter((line) => line.includes(guide) || new RegExp(`(^|[\\s\`(/])${name.replace(/\./g, '\\.')}\\b`).test(line))
    .some((line) => {
      const reason = line.replace(LINK, ' ').replace(/`[^`]*`|\S+\.md\b/g, ' ').replace(/\b(is|are|still|right|unchanged|no change|none|n\/a|because)\b/gi, ' ');
      return (reason.match(/[a-z]{2,}/gi) ?? []).length >= 3;
    });
}

/** What's wrong, as lines for the job's output; empty when the PR passes. */
export function problems(body: string, changes: Change[], base: Tree, head: Tree): string[] {
  const before = findGuides(base);
  const after = findGuides(head);
  const found: string[] = [];
  const list = head.read(LIST);
  if (list === null) return before.size > 0 && base.paths.has(LIST) ? [`The list of guides, ${LIST}, is gone: put it back.`] : [];

  linkedPaths(LIST, list)
    .filter((path) => !exists(head, path))
    .forEach((path) => found.push(`${LIST} links ${path}, which isn't there: fix or remove its line.`));
  const listed = new Map(linesOf(list).flatMap((line) => linkedPaths(LIST, line).map((path) => [path, CHECKED.test(line)] as const)));

  after.forEach(({ code }, guide) => {
    if (!listed.has(guide)) found.push(`${guide} isn't on the list of guides: add a line to ${LIST} with the question it answers.`);
    else if (listed.get(guide) !== (code !== null))
      found.push(`${guide} ${code ? 'has "The code", so mark its line in ' + LIST + ' **Checked**' : `is marked **Checked** in ${LIST} but has no "${CODE_HEADING}" section`}.`);
    if (code === null && (before.get(guide)?.code || !before.has(guide)))
      found.push(`${guide} has no "${CODE_HEADING}" section: end it with one, linking the files and folders that decide how it works.`);
    if (code?.length === 0) found.push(`${guide} links nothing under "${CODE_HEADING}": link the files and folders that decide how it works.`);
    code
      ?.filter((path) => !exists(head, path))
      .forEach((path) => found.push(`${guide} links ${path} under "${CODE_HEADING}", which isn't there any more: point it at where that code is now.`));
  });

  const changed = changes.filter((change) => changesBehaviour(change, base, head));
  new Set([...before.keys(), ...after.keys()]).forEach((guide) => {
    // Both sides' links count, so a PR can't drop a file from the section and change it at once.
    const code = [...(before.get(guide)?.code ?? []), ...(after.get(guide)?.code ?? [])];
    const files = changed
      .filter(({ path, from }) => code.some((covered) => covers(covered, path) || (from && covers(covered, from))))
      .map(({ path }) => path);
    if (files.length === 0) return;
    const [old, now] = [before.get(guide)?.words, after.get(guide)?.words].map((words) => words?.replace(/\s+/g, ''));
    const isUpdated = now !== undefined && now !== old;
    if (isUpdated || saysStillRight(body, guide)) return;
    found.push(
      `This PR changes code that ${guide} explains (${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}). Update the guide, or say in the PR's description why it's still right: "**Guides:** \`${guide}\` is still right: …".`,
    );
  });
  return found;
}

function selfTest() {
  const tree = (files: Record<string, string>): Tree => ({ paths: new Set(Object.keys(files)), read: (path) => files[path] ?? null });
  const guide = (words = 'Reports are kept 30 days.', code = '- [`reports/`](../../functions/reports/): saves one\n- [the job](../../functions/jobs.ts#L3): cleans up') =>
    `# How problem reports work\n\n${words}\n\n${CODE_HEADING}\n\n${code}\n`;
  const list = '# How things work\n\n- [How problem reports work](waybi/problem-reports.md): what happens? **Checked**\n';
  const files: Record<string, string> = {
    [LIST]: list,
    'docs/waybi/problem-reports.md': guide(),
    'docs/waybi/permissions.md': '# Permissions\n',
    'functions/reports/save.ts': "import { a } from './a';\n\n// Kept for a month.\nexport const DAYS = 30;\n",
    'functions/reports/save.test.ts': 'test();\n',
    'functions/jobs.ts': 'run();\n',
    'functions/other.ts': 'other();\n',
  };
  const base = tree(files);
  const SAVE = 'functions/reports/save.ts';
  const PAGE = 'docs/waybi/problem-reports.md';
  const run = (edits: Record<string, string | null>, body = '', moved: Change[] = []) => {
    const next = Object.fromEntries(Object.entries({ ...files, ...edits }).filter((entry): entry is [string, string] => entry[1] !== null));
    const changes = Object.entries(edits)
      .filter(([path]) => !moved.some((move) => move.path === path || move.from === path))
      .map(([path, text]): Change => ({ path, status: text === null ? 'D' : path in files ? 'M' : 'A' }));
    return problems(body, [...changes, ...moved], base, tree(next));
  };
  const edited = (from: string, to: string) => ({ [SAVE]: files[SAVE].replace(from, to) });

  // It fails when it should: one number, a new file in a covered folder, a deleted one, a linked file with an anchor.
  assert.match(run(edited('30', '60'))[0], /changes code that docs\/waybi\/problem-reports\.md explains \(functions\/reports\/save\.ts\)/);
  assert.equal(run({ 'functions/reports/new.ts': 'x();\n' }).length, 1);
  assert.equal(run({ 'functions/reports/save.ts': null }).length, 1);
  assert.equal(run({ 'functions/jobs.ts': 'runTwice();\n' }).length, 1);
  // Updating the guide settles it; editing only its spacing or its links doesn't.
  assert.deepEqual(run({ ...edited('30', '60'), [PAGE]: guide('Reports are kept 60 days.') }), []);
  assert.equal(run({ ...edited('30', '60'), [PAGE]: guide('Reports are  kept 30 days.') }).length, 1);
  assert.equal(run({ ...edited('30', '60'), [PAGE]: guide(undefined, '- [the job](../../functions/jobs.ts): cleans up') }).length, 1);
  // So does a line that names the guide and gives a reason. No name, no reason, or a hidden line doesn't.
  assert.deepEqual(run(edited('30', '60'), `**Guides:** [Reports](docs/waybi/problem-reports.md) is still right: the limit only names a constant.`), []);
  assert.deepEqual(run(edited('30', '60'), '- **Guides:** `problem-reports.md` still right, the number moved to its own file.'), []);
  assert.equal(run(edited('30', '60'), '**Guides:** still right, the number only moved to its own file.').length, 1);
  assert.equal(run(edited('30', '60'), '**Guides:** `docs/waybi/problem-reports.md` is still right.').length, 1);
  assert.equal(run(edited('30', '60'), '**Guides:** other-problem-reports.md: the number moved to its own file.').length, 1);
  assert.equal(run(edited('30', '60'), '<!-- **Guides:** `problem-reports.md`: the number moved to its own file. -->').length, 1);
  // Trivial changes pass: a comment, an import, formatting, a test, a file no guide covers.
  assert.deepEqual(run(edited('Kept for a month', 'About a month')), []);
  assert.deepEqual(run(edited("'./a'", "'./b/a'")), []);
  assert.deepEqual(run(edited('export const DAYS = 30', 'export const DAYS =\n  30')), []);
  assert.deepEqual(run({ 'functions/reports/save.test.ts': 'tests();\n', 'functions/other.ts': 'more();\n' }), []);
  assert.deepEqual(run({ 'native/x/index.html': 'a' }), []);
  assert.equal(behaviourOf('a.ts', "import {\n  a,\n  b,\n} from 'x';\nf(a,\n  b,\n);\n"), 'f(a,b);');
  assert.equal(behaviourOf('a.kt', 'import a.b.C\n/* why\n more */\nval url = "https://x"\n'), 'valurl="https://x"');
  assert.equal(behaviourOf('a.yml', '# why\nx: 1 # kept\n'), 'x:1#kept');
  // A file that only moved needs its link fixed, not the guide rewritten.
  const move: Change[] = [{ status: 'R', from: 'functions/jobs.ts', path: 'functions/daily/jobs.ts' }];
  const moved = { 'functions/jobs.ts': null, 'functions/daily/jobs.ts': files['functions/jobs.ts'] };
  assert.match(run(moved, '', move)[0], /isn't there any more/);
  assert.deepEqual(run({ ...moved, [PAGE]: guide(undefined, '- [r](../../functions/reports/): saves\n- [j](../../functions/daily/jobs.ts): cleans up') }, '', move), []);
  assert.equal(run({ ...moved, 'functions/daily/jobs.ts': 'runTwice();\n', [PAGE]: guide(undefined, '- [j](../../functions/daily/jobs.ts): x') }, '', move).length, 1);
  // The list: every guide on it, marked for what it is, and no dead links. A new guide has "The code"; none loses it.
  assert.match(run({ [LIST]: '# How things work\n' })[0], /isn't on the list/);
  assert.match(run({ [LIST]: list.replace(' **Checked**', '') })[0], /mark its line/);
  assert.match(run({ [LIST]: `${list}- [x](gone.md): x\n` })[0], /links docs\/gone\.md, which isn't there/);
  assert.match(run({ [LIST]: null })[0], /is gone/);
  assert.equal(run({ 'docs/waybi/sharing.md': '# How sharing works\n\nx\n' }).length, 2);
  assert.equal(run({ 'src/apps/pinch/how-it-works/care.md': '# Care\n' }).length, 2);
  assert.ok(run({ [PAGE]: '# How problem reports work\n\nx\n' }).some((line) => /has no "## The code"/.test(line)));
  assert.equal(run({ [PAGE]: null, [LIST]: '# How things work\n' }).length, 0);
  // Dropping the guide in the PR that changes its code doesn't get around it.
  assert.equal(run({ ...edited('30', '60'), [PAGE]: null, [LIST]: '# How things work\n' }).length, 1);
  // A page that isn't a guide is left alone, and so is an older guide with no "The code" yet, once it's on the list.
  assert.deepEqual(run({ 'docs/waybi/permissions.md': '# Permissions\n\nmore\n' }), []);
  const older = { [LIST]: `${list}- [Voice](voice.md): how?\n`, 'docs/voice.md': '# How voice works\n' };
  assert.deepEqual(problems('', [], tree({ ...files, ...older }), tree({ ...files, ...older })), []);
  console.log('Guides: every case passes.');
}

function run() {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const [tip, head] = [process.env.BASE_SHA ?? 'origin/main', process.env.HEAD_SHA ?? 'HEAD'];
  const base = git('merge-base', tip, head).trim();
  const treeAt = (commit: string): Tree => {
    const paths = new Set(git('ls-tree', '-r', '-z', '--name-only', commit).split('\0').filter(Boolean));
    return { paths, read: (path) => (paths.has(path) ? git('show', `${commit}:${path}`) : null) };
  };
  const fields = git('diff', '--name-status', '-M', '-z', base, head).split('\0').filter(Boolean);
  const readChanges = (rest: string[]): Change[] => {
    const changes: Change[] = [];
    for (let at = 0; at < rest.length; ) {
      const status = rest[at][0];
      const isMove = status === 'R' || status === 'C';
      changes.push(
        isMove
          ? { status: status === 'R' ? 'R' : 'A', from: status === 'R' ? rest[at + 1] : undefined, path: rest[at + 2] }
          : { status: status === 'A' || status === 'D' ? status : 'M', path: rest[at + 1] },
      );
      at += isMove ? 3 : 2;
    }
    return changes;
  };
  const found = problems(process.env.PR_BODY ?? '', readChanges(fields), treeAt(base), treeAt(head));
  found.forEach((line) => console.log(`::error::${line} (${RULE})`));
  if (found.length > 0) process.exit(1);
  console.log('Guides: each one is listed, and none is behind its code.');
}

if (process.argv.includes('--self-test')) selfTest();
else run();
