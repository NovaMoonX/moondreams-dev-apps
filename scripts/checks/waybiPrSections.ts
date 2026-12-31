// Two checks on a Waybi PR's body and labels (.github/workflows/waybi-pr-sections.yml):
// 1. A PR that changes Waybi for the people who use it (the app, its server functions, its web pages or their shared
//    copy) has a "## How this meets Waybi's principles" section with a line each for Intuitive, Transparent and
//    Trustworthy (docs/waybi/principles.md; the owner, Dec 23: every Waybi PR shows it was evaluated against them,
//    and later the same day: only PRs that affect the product for customers; Dec 25: Intuitive in place of Simple,
//    and a PR written before then may still say **Simple**), and a "**Checked against personas:**"
//    line walking it as each of Waybi's people (native/waybi/PRODUCT.md; the owner, Dec 23, every app). Tests,
//    fixtures, CI flows, scripts and docs don't count, so a PR that changes only those needs neither.
// 2. A PR labelled `feedback` (it answers something the owner reported) adds or changes its entry in
//    docs/waybi/feedback-log.md, so the log can't fall behind (the owner, Dec 23).
// 3. Any PR, in every app: each PR or issue its body names is a link, never a bare #1234 (the owner, Dec 23: "Link
//    each PR. Should always be linked in messages, PRs and issues"; CLAUDE.md "Anything that can be a link is one").
//    A `Resolves #N` line stays as it is, since GitHub closes the issue from it.
// 4. Any PR, in every phone app, that changes how a screen looks (a screen's code, the shared phone components, the
//    app's styles, theme or images) has a "## Design review" section: the commit it reviewed, a link to a light-mode
//    picture of each changed screen on a regular phone, the Fold 8 folded and the Fold 8 unfolded, and the verdict of
//    the whole-screen step in .claude/agents/design-reviewer.md. The review stands until a later push changes a screen
//    file again; a push that changes no screen keeps it. Written after Add a place (#1692) was reviewed from code
//    alone, with no pictures, and a top gap, an empty lower half and a stretched unfolded view went to the owner
//    (the owner, Dec 24: "it should have caught it").
// 5. Any PR that adds a phone screen says which of two or three drawn layouts it built and why, on a
//    "**Layouts considered:**" line (mobile-design.md "Draw two or three layouts before building a screen").
// 6. Any PR, in every app, that changes a data rule (database.rules.json, firestore.rules, storage.rules) or adds a
//    stored path in Waybi's data code has a "## Saved data" section saying, in plain words, what is saved, who can read
//    it, what deletes it and when at the latest, what happens if that deletion fails, that account deletion covers it,
//    and the FAQ entry it needs or why none (the owner, Dec 29: "That's the type of technical info which should be
//    raised in sessions, without me prompting it", and a FAQ entry "I shouldn't need to propose").
// 7. Any PR, in every app: each open item for the owner (`- [ ] … (who: owner)` or `(who: Nova)`) says which kind it is,
//    `why: people`, `why: no undo`, `why: his call` or `why: his step` (CLAUDE.md "Only four kinds of question reach
//    the owner"; the owner, Dec 29: "Why is this necessary? And why are you stopping to ask me?").
// 8. Any PR that changes the product for the people who use it has a "**Setting:**" line: whether people can turn the
//    feature off (or on), and why or why not. Above all when it uses someone's history or location (the owner, Dec 29:
//    "Giving this functionality a setting is a respect towards our principals. We should always consider if/when a
//    setting should be added.").
// Input: PR_BODY, PR_LABELS (comma-separated), CHANGED and ADDED (newline-separated paths) and HEAD_SHA. `tsx` with
// --self-test runs the cases below.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PRINCIPLES_HEADING = "## How this meets Waybi's principles";
export const PRINCIPLES = ['Intuitive', 'Transparent', 'Trustworthy'] as const;
/** Older names still accepted for a principle's line, so PRs opened before the rename don't start failing. */
const FORMER: Partial<Record<(typeof PRINCIPLES)[number], string>> = { Intuitive: 'Simple' };
export const FEEDBACK_LOG = 'docs/waybi/feedback-log.md';
export const PERSONAS_LINE = /\*\*Checked against personas:?\*\*:?\s*\S/;
export const SAVED_HEADING = '## Saved data';
export const SAVED_LINES = [
  "What's saved",
  'Who can read it',
  'What deletes it',
  'If deletion fails',
  'Account deletion',
  'FAQ',
] as const;
// A data rule in any app: who may read or write what.
const RULE_FILES = ['database.rules.json', 'firestore.rules', 'storage.rules'];
// Waybi's code that writes to the database: a new path here is new data saved about someone.
const WAYBI_DATA_CODE = [/^native\/waybi\/src\/data\//, /^native\/waybi\/modules\//, /^functions\/src\/apps\/waybi\//];
// An added line that names a database path: ref('waybi/…'), child(`…`), doc('…'), collection("…").
const NEW_PATH = /^\+(?!\+).*\b(?:ref|child|doc|collection|collectionGroup)\(\s*(?:\w+\s*,\s*)?[`'"]/m;
export const KINDS = ['people', 'no undo', 'his call', 'his step'] as const;
const OPEN_OWNER_ITEM = /^\s*[-*]\s+\[ \]\s+.*\(who:[^)]*\b(?:owner|nova)\b[^)]*\)/gim;

// What ships to the people who use Waybi: the app's code, art and native modules, its server functions, its web pages
// and the copy they share.
const PRODUCT_PATHS = [
  /^native\/waybi\/(src|assets|modules)\//,
  /^native\/waybi\/(app\.config\.js|global\.css|index\.js)$/,
  /^functions\/src\/apps\/waybi\//,
  /^src\/screens\/waybi\//,
  /^packages\/shared\/src\/waybi\//,
];

// Inside those folders, what people never get: tests, their fixtures and notes for whoever works on the code.
const NOT_PRODUCT = [
  /\.(test|spec)\.[cm]?[jt]sx?$/,
  /(^|\/)(__tests__|tests?|fixtures)\//,
  /\.md$/,
  // Development-only screens: release builds send them home, so nobody who uses Waybi ever sees one (Dec 28: a probe
  // on the dev keyboard screen in #1946 was asked for a principles section and personas).
  /^native\/waybi\/src\/app\/dev\//,
];

export function changesProduct(changed: string[]): boolean {
  return changed.some(
    (path) =>
      PRODUCT_PATHS.some((pattern) => pattern.test(path)) &&
      !NOT_PRODUCT.some((pattern) => pattern.test(path)),
  );
}

// What changes how a phone app's screens look. Development-only screens (src/app/dev) and tests don't.
const SCREEN_PATHS = [
  /^native\/[^/]+\/src\/.+\.tsx$/,
  /^native\/[^/]+\/src\/theme\//,
  /^native\/[^/]+\/global\.css$/,
  /^native\/[^/]+\/assets\/.+\.(png|jpe?g|webp|svg)$/,
  /^packages\/native-ui\/src\/.+\.tsx$/,
];
const NOT_SCREEN = [
  /\.(test|spec)\.[cm]?[jt]sx?$/,
  /(^|\/)(__tests__|tests?|fixtures)\//,
  /^native\/[^/]+\/src\/app\/dev\//,
];
// A layout line that only registers a development screen: `<Stack.Screen name='dev/visits' />`, nothing else on it.
const DEV_SCREEN_LINE = /^\s*<[A-Za-z]+(\.[A-Za-z]+)?\.Screen\s+name=(['"])dev\/[\w-]+\2\s*\/>\s*$/;
/**
 * Whether a `_layout.tsx` diff only adds or removes development screens (#1707, Dec 27): every changed line registers
 * a `dev/` screen and nothing else. Any other layout change (a header, a tab, an option, a guard) can change what
 * people see, so it still needs a design review.
 */
export function devOnlyLayoutDiff(diff: string): boolean {
  // Only lines inside hunks: the file header's "--- a/" and "+++ b/" come before the first "@@".
  const lines = diff.split('\n');
  const firstHunk = lines.findIndex((line) => line.startsWith('@@'));
  const changedLines = (firstHunk < 0 ? [] : lines.slice(firstHunk))
    .filter((line) => /^[+-]/.test(line))
    .map((line) => line.slice(1));
  return changedLines.length > 0 && changedLines.every((line) => DEV_SCREEN_LINE.test(line));
}
/** The screen files among `changed`. With `diffOf`, a `_layout.tsx` whose diff only registers dev screens isn't one. */
export function screenFiles(changed: string[], diffOf?: (path: string) => string | null): string[] {
  return changed.filter(
    (path) =>
      SCREEN_PATHS.some((pattern) => pattern.test(path)) &&
      !NOT_SCREEN.some((pattern) => pattern.test(path)) &&
      !(diffOf && /\/_layout\.tsx$/.test(path) && devOnlyLayoutDiff(diffOf(path) ?? '')),
  );
}
/** One file's diff between two commits, or null when git can't give it. */
export function gitDiff(from: string, to: string, path: string): string | null {
  try {
    return execFileSync('git', ['diff', '-U0', from, to, '--', path], { encoding: 'utf8' });
  } catch {
    return null;
  }
}
/**
 * A screen diff that only changes words: each changed line is the same once the text in quotes and between tags is set
 * aside. Such a PR needs no **Load time:** line, since words don't change how fast a screen shows.
 */
export function wordsOnlyDiff(diff: string): boolean {
  const norm = (line: string) =>
    line
      .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, 'Q')
      .replace(/>[^<>{}]*</g, '><')
      .replace(/^[^{}()<>=;:,[\]]+$/, 'T')
      .trim();
  const side = (mark: string) =>
    diff
      .split('\n')
      .filter((line) => line.startsWith(mark) && !line.startsWith(mark.repeat(3)))
      .map((line) => norm(line.slice(1)))
      .sort();
  const removed = side('-');
  const added = side('+');
  return added.length + removed.length > 0 && JSON.stringify(removed) === JSON.stringify(added);
}
// The **Load time:** line is asked of PRs opened from this moment: the ones already open for 0.1.9 (#2063, #1786,
// #2076) take their numbers from 0.1.9's own run (the coordinator, Dec 31).
export const LOAD_RULE_FROM = '2026-12-31T17:00:00Z';
// A new screen: a route file a phone app adds (not a layout or a development screen).
export function newScreens(added: string[]): string[] {
  return added.filter(
    (path) =>
      /^native\/[^/]+\/src\/app\/.+\.tsx$/.test(path) &&
      !/\/_layout\.tsx$/.test(path) &&
      !NOT_SCREEN.some((pattern) => pattern.test(path)),
  );
}
export const DESIGN_HEADING = '## Design review';
export const DESIGN_SIZES = ['Regular phone', 'Fold 8 folded', 'Fold 8 unfolded'] as const;
export const SETTING_LINE = /\*\*Setting:?\*\*:?\s*\S/;
export const LAYOUTS_LINE = /\*\*Layouts considered:?\*\*:?\s*\S/;
// How long the changed screens take to show, first open and going back, in ms, from the phone checks' comment (Nova,
// Dec 31: "Tab loads or screen loads should never be slow"; mobile-design.md "Screens show fast").
export const LOAD_LINE = /\*\*Load time:?\*\*:?[^\n]*\d+\s*ms[^\n]*\d+\s*ms/i;

/**
 * Files this PR itself changed after the reviewed commit: its own commits since then that aren't on main (base), plus
 * any file a merge of main changed beyond both sides (a conflict solved by hand). A clean merge of main brings in work
 * reviewed in its own PR, so it doesn't ask for a new review (Dec 28: every main merge asked #1802 for one).
 */
export function ownChangesSince(reviewed: string, head: string, base: string): string[] | null {
  const git = (args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
  const lines = (out: string) => out.split('\n').map((line) => line.trim()).filter(Boolean);
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', reviewed, head], { stdio: 'ignore' });
    const own = lines(git(['log', '--no-merges', '--format=', '--name-only', `${reviewed}..${head}`, `^${base}`]));
    const solved = lines(git(['log', '--merges', '--format=%H', `${reviewed}..${head}`])).flatMap((merge) =>
      lines(git(['diff-tree', '--cc', '--name-only', '--no-commit-id', '-r', merge])),
    );
    return [...new Set([...own, ...solved])];
  } catch {
    return null;
  }
}

/** Screen files changed between a reviewed commit and the head, or null when the commit can't be found. */
export function screensChangedSince(reviewed: string, head: string): string[] | null {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', reviewed, head], { stdio: 'ignore' });
    const out = execFileSync('git', ['diff', '--name-only', reviewed, head], { encoding: 'utf8' });
    return screenFiles(
      out.split('\n').map((line) => line.trim()).filter(Boolean),
      (path) => gitDiff(reviewed, head, path),
    );
  } catch {
    return null;
  }
}

/** What the design review section is missing, as lines for the job's output. */
export function designReviewProblems(
  body: string,
  sinceReview: (sha: string) => string[] | null,
  needsLoad = true,
): string[] {
  const text = section(body, DESIGN_HEADING);
  if (text === null)
    return [
      `This PR changes how a phone screen looks: add a "${DESIGN_HEADING}" section with the commit reviewed, a link to a light-mode picture of each changed screen on a ${DESIGN_SIZES.join(', ')}, and the verdict of the whole-screen step (.claude/agents/design-reviewer.md).`,
    ];
  const found: string[] = [];
  const sha = text.match(/Reviewed at:?\**:?\s*`?([0-9a-f]{7,40})`?/i)?.[1];
  if (!sha)
    found.push('The design review needs a "Reviewed at: <commit>" line naming the commit its pictures came from.');
  DESIGN_SIZES.forEach((size) => {
    const line = text.split('\n').find((l) => l.toLowerCase().includes(size.toLowerCase()));
    if (!line || !/https?:\/\/\S+/.test(line))
      found.push(`The design review needs a "${size}" line with a link to its picture.`);
  });
  if (!/\*\*Verdict:?\*\*:?\s*\S/.test(text))
    found.push('The design review needs a "**Verdict:**" line: what the whole-screen step found, and the better layout if there is one.');
  if (needsLoad && !LOAD_LINE.test(text))
    found.push(
      'The design review needs a "**Load time:**" line: how long each changed screen takes to show on first open and going back, in ms, from the phone checks\' comment.',
    );
  if (sha) {
    const since = sinceReview(sha);
    if (since === null)
      found.push(`The design review's commit ${sha} isn't in this PR's history: review the pictures of the current screens.`);
    else if (since.length > 0)
      found.push(
        `Screens changed after the design review (${since.slice(0, 5).join(', ')}${since.length > 5 ? ', …' : ''}): review new pictures and update "Reviewed at".`,
      );
  }
  return found;
}

/** The text of a `## ` section, up to the next `## ` heading, or null when it isn't there. */
function section(body: string, heading: string): string | null {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex(
    (line) => line.trim().toLowerCase() === heading.toLowerCase(),
  );
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
}

/** Each PR or issue number the body names without a link: not inside a Markdown link, a URL, code or a comment. */
export function bareReferences(body: string): string[] {
  const text = body
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\[[^\]\n]*\]\([^)\s]*\)/g, ' ')
    .replace(/<[^>\n]*>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*(?:resolves|resolved|closes|closed|fixes|fixed)\s+#\d+.*$/gim, ' ');
  return [...new Set(text.match(/(?<![\w/&#])#\d{3,}\b/g) ?? [])];
}

/** Whether the PR changes a data rule, or adds a stored path in Waybi's data code (read from the PR's own diff). */
export function savesData(changed: string[], diffOf?: (path: string) => string | null): boolean {
  if (changed.some((path) => RULE_FILES.includes(path))) return true;
  return changed.some(
    (path) =>
      WAYBI_DATA_CODE.some((pattern) => pattern.test(path)) &&
      !NOT_PRODUCT.some((pattern) => pattern.test(path)) &&
      diffOf !== undefined &&
      NEW_PATH.test(diffOf(path) ?? ''),
  );
}

/** What the saved data section is missing. */
export function savedDataProblems(body: string): string[] {
  const text = section(body, SAVED_HEADING);
  if (text === null)
    return [
      `This PR changes a data rule or adds a stored path: add a "${SAVED_HEADING}" section with a line each for ${SAVED_LINES.map((name) => `**${name}:**`).join(', ')} (CLAUDE.md "Saved data is explained up front").`,
    ];
  return SAVED_LINES.filter(
    (name) => !new RegExp(`\\*\\*${name.replace(/'/g, "['’]")}:?\\*\\*:?\\s*:?\\s*\\S`).test(text),
  ).map((name) => `The saved data section needs a "**${name}:**" line.`);
}

/** Open items for the owner that don't say which of the four kinds they are. */
export function unsortedOwnerItems(body: string): string[] {
  return (body.match(OPEN_OWNER_ITEM) ?? [])
    .filter((line) => !new RegExp(`\\bwhy:\\s*(?:${KINDS.join('|')})\\b`, 'i').test(line))
    .map((line) => line.trim().replace(/^[-*]\s+\[ \]\s+/, '').slice(0, 80));
}

/** What is missing, as lines for the job's output; empty when the PR passes. */
export function problems(
  body: string,
  labels: string[],
  changed: string[],
  added: string[] = [],
  sinceReview: (sha: string) => string[] | null = () => [],
  diffOf?: (path: string) => string | null,
  createdAt?: string,
): string[] {
  const found: string[] = [];
  const screens = screenFiles(changed, diffOf);
  const needsLoad =
    !(createdAt && createdAt < LOAD_RULE_FROM) && screens.some((path) => !(diffOf && wordsOnlyDiff(diffOf(path) ?? '')));
  if (screens.length > 0) found.push(...designReviewProblems(body, sinceReview, needsLoad));
  if (newScreens(added).length > 0 && !LAYOUTS_LINE.test(body))
    found.push(
      `This PR adds a screen (${newScreens(added).join(', ')}): add a "**Layouts considered:**" line saying which of the two or three drawn layouts it built and why (mobile-design.md).`,
    );
  if (changesProduct(changed)) {
    const text = section(body, PRINCIPLES_HEADING);
    if (text === null)
      found.push(
        `Add a "${PRINCIPLES_HEADING}" section (docs/waybi/principles.md).`,
      );
    else
      PRINCIPLES.forEach((name) => {
        // A line that names the principle in bold and says something after it: "- **Intuitive:** one tap fewer".
        const names = [name, FORMER[name]].filter(Boolean).join('|');
        const line = new RegExp(
          `\\*\\*(${names})\\*\\*:?\\s*:?\\s*\\S|\\*\\*(${names}):\\*\\*\\s*\\S`,
        );
        if (!line.test(text))
          found.push(
            `The principles section needs a line for **${name}** with what the change does for it.`,
          );
      });
    if (!SETTING_LINE.test(body))
      found.push(
        'Add a "**Setting:**" line: can people turn this off (or on), and why or why not? Weigh it most when the feature uses their history or location (CLAUDE.md "Each new feature asks whether it needs a setting").',
      );
    if (!PERSONAS_LINE.test(body))
      found.push(
        'Add a "**Checked against personas:**" line: each person in native/waybi/PRODUCT.md the change touches, and what changes for them.',
      );
  }
  const bare = bareReferences(body);
  if (bare.length > 0)
    found.push(
      `Link every PR and issue the body names, as [#1234](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1234): ${bare.join(', ')} ${bare.length === 1 ? 'is' : 'are'} not linked.`,
    );
  if (savesData(changed, diffOf)) found.push(...savedDataProblems(body));
  unsortedOwnerItems(body).forEach((item) =>
    found.push(
      `Owner item "${item}…" doesn't say which kind it is: add why: people, why: no undo, why: his call or why: his step inside its (who: …), or settle it yourself and write what you chose and why under **Decisions I made for you** (CLAUDE.md "Only four kinds of question reach the owner").`,
    ),
  );
  if (labels.includes('feedback') && !changed.includes(FEEDBACK_LOG))
    found.push(
      `This PR is labelled feedback: add or update its entry in ${FEEDBACK_LOG}.`,
    );
  return found;
}

if (process.argv.includes('--self-test')) {
  // A product change with no screen in it, for the principle and feedback cases.
  const app = ['native/waybi/src/data/places.ts'];
  const scr = ['native/waybi/src/app/(tabs)/map.tsx'];
  const good = `## Before\nx\n${PRINCIPLES_HEADING}\n- **Intuitive:** one tap fewer.\n- **Transparent:** No change, nothing new is shown.\n- **Trustworthy:** the rule still refuses others.\n**Checked against personas:** the watcher sees no change.\n**Setting:** none, since it only fixes the rule.\n## Checks\n`;
  assert.deepEqual(problems(good, [], app), []);
  assert.equal(problems('## Before\n', [], app).length, 3);
  assert.equal(problems(good.replace('**Setting:** none, since it only fixes the rule.\n', ''), [], app).length, 1);
  assert.equal(
    problems(
      good.replace(
        '**Checked against personas:** the watcher sees no change.\n',
        '',
      ),
      [],
      app,
    ).length,
    1,
  );
  assert.equal(
    problems(
      good.replace('- **Transparent:** No change, nothing new is shown.\n', ''),
      [],
      app,
    ).length,
    1,
  );
  assert.equal(
    problems(`${PRINCIPLES_HEADING}\n- **Intuitive:**\n`, [], app).length,
    5,
  );
  // A PR written before Dec 25 with **Simple** still passes; an empty **Simple** line still doesn't.
  assert.deepEqual(problems(good.replace('**Intuitive:**', '**Simple:**'), [], app), []);
  assert.equal(problems(`${PRINCIPLES_HEADING}\n- **Simple:**\n`, [], app).length, 5);
  assert.deepEqual(problems('', [], ['src/screens/runway/x.tsx']), []);
  assert.equal(
    problems('', [], ['functions/src/apps/waybi/invites.ts']).length,
    3,
  );
  assert.equal(problems(good, ['feedback'], app).length, 1);
  assert.deepEqual(problems(good, ['feedback'], [...app, FEEDBACK_LOG]), []);
  assert.deepEqual(problems('', ['feedback'], [FEEDBACK_LOG]), []);
  // Bare PR and issue numbers fail in any PR; links, code, comments and closing lines don't.
  assert.deepEqual(bareReferences('Built on #1663 and #1660.'), ['#1663', '#1660']);
  assert.deepEqual(
    bareReferences(
      'Resolves #1533\n[#1663](https://github.com/o/r/pull/1663), `#1700`, <!-- #1701 -->, https://github.com/o/r/pull/1702#issuecomment-1, <img src="x#1703">, ## Heading, #1 fix',
    ),
    [],
  );
  assert.equal(problems('See #1767.', [], ['src/screens/runway/x.tsx']).length, 1);
  // Only what people get needs the section: tests, fixtures, CI flows, scripts and docs don't (the owner, Dec 23).
  assert.deepEqual(
    problems(
      '',
      [],
      [
        'native/waybi/.maestro/screens/update-required.yaml',
        'native/waybi/scripts/checkWayForward.js',
        'native/waybi/PRODUCT.md',
        'native/waybi/modules/waybi-tracking/core/fixtures/01-start-first-fix.json',
        'functions/src/apps/waybi/__tests__/invites.test.ts',
        'native/waybi/src/data/shareTimes.test.ts',
        'docs/waybi/principles.md',
      ],
    ),
    [],
  );
  assert.equal(problems('', [], ['native/waybi/app.config.js']).length, 3);
  assert.equal(problems('', [], ['packages/shared/src/waybi/copy/levels.ts']).length, 3);
  // A phone screen's look needs a design review of pictures (Dec 24, after Add a place).
  const review = `${good}${DESIGN_HEADING}\nReviewed at: \`abc1234\`\n- Regular phone: https://example.com/a.png\n- Fold 8 folded: https://example.com/b.png\n- Fold 8 unfolded: https://example.com/c.png\n**Verdict:** the search sits first; nothing better.\n**Load time:** first open 620 ms, going back 210 ms.\n`;
  assert.deepEqual(problems(review, [], scr), []);
  assert.equal(problems(good, [], scr).length, 1);
  assert.equal(problems(review.replace('- Fold 8 unfolded: https://example.com/c.png\n', ''), [], scr).length, 1);
  assert.equal(problems(review.replace(/\*\*Verdict:\*\*.*\n/, ''), [], scr).length, 1);
  // A screen change shows how long the screen takes to show, first open and going back (Nova, Dec 31).
  assert.equal(problems(review.replace(/\*\*Load time:\*\*.*\n/, ''), [], scr).length, 1);
  assert.equal(problems(review.replace('going back 210 ms', 'going back fast'), [], scr).length, 1);
  // Not asked of a PR that only changes words on a screen, nor of one opened before the rule (0.1.9's, Dec 31).
  const noLoad = review.replace(/\*\*Load time:\*\*.*\n/, '');
  const words = () => "@@ -3 +3 @@\n-      <Text>Take a break</Text>\n+      <Text>Pause sharing</Text>\n@@ -9 +9 @@\n-  title: 'Old words',\n+  title: 'New words',\n";
  const logic = () => '@@ -3 +3 @@\n-  const x = useThing();\n+  const x = useOtherThing(id);\n';
  assert.equal(wordsOnlyDiff(words()), true);
  assert.equal(wordsOnlyDiff(logic()), false);
  assert.deepEqual(problems(noLoad, [], ['native/waybi/src/app/account.tsx'], [], () => [], words), []);
  assert.equal(problems(noLoad, [], ['native/waybi/src/app/account.tsx'], [], () => [], logic).length, 1);
  assert.deepEqual(problems(noLoad, [], ['native/waybi/src/app/account.tsx'], [], () => [], logic, '2026-12-30T10:00:00Z'), []);
  assert.equal(problems(review, [], scr, [], () => ['native/waybi/src/app/places/add.tsx']).length, 1);
  assert.equal(problems(review, [], scr, [], () => null).length, 1);
  // A push that changes no screen keeps the review; a development screen or a test needs none.
  assert.deepEqual(problems(review, [], scr, [], () => []), []);
  assert.equal(changesProduct(['native/waybi/src/app/dev/keyboard.tsx']), false);
  assert.equal(changesProduct(['native/waybi/src/app/dev/keyboard.tsx', 'native/waybi/src/data/places.ts']), true);
  assert.deepEqual(screenFiles(['native/waybi/src/app/dev/keyboard.tsx', 'native/waybi/src/data/places.ts', 'native/waybi/src/x.test.tsx']), []);
  assert.deepEqual(screenFiles(['packages/native-ui/src/Sheet.tsx']), ['packages/native-ui/src/Sheet.tsx']);
  // A layout change that only registers a development screen needs no design review (#1707, Dec 27); any other
  // layout change, or a mixed one, still does, since headers and tabs are what people see.
  const layout = 'native/waybi/src/app/_layout.tsx';
  const hdr = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n';
  const devAdd = `${hdr}@@ -133,0 +134 @@ function Routes() {\n+        <Stack.Screen name='dev/visits' />\n`;
  const devSwap = `${hdr}@@ -10 +10 @@\n-      <Stack.Screen name="dev/old-check" />\n+      <Tabs.Screen name='dev/new-check'/>\n`;
  const mixed = `${devAdd}@@ -20 +21 @@\n-      <Stack.Screen name='map' options={{ title: 'Map' }} />\n+      <Stack.Screen name='map' options={{ title: 'Your map' }} />\n`;
  const devWithOptions = `${hdr}@@ -1,0 +2 @@\n+        <Stack.Screen name='dev/visits' options={{ headerShown: true }} />\n`;
  const notDev = `${hdr}@@ -1,0 +2 @@\n+        <Stack.Screen name='visits' />\n`;
  const removedComment = `${hdr}@@ -5 +4,0 @@\n--- a header-looking line\n`;
  assert.equal(devOnlyLayoutDiff(devAdd), true);
  assert.equal(devOnlyLayoutDiff(devSwap), true);
  assert.equal(devOnlyLayoutDiff(mixed), false);
  assert.equal(devOnlyLayoutDiff(devWithOptions), false);
  assert.equal(devOnlyLayoutDiff(notDev), false);
  assert.equal(devOnlyLayoutDiff(removedComment), false);
  assert.equal(devOnlyLayoutDiff(''), false);
  assert.equal(devOnlyLayoutDiff(hdr), false);
  assert.deepEqual(screenFiles([layout], () => devAdd), []);
  assert.deepEqual(screenFiles([layout], () => mixed), [layout]);
  assert.deepEqual(screenFiles([layout], () => null), [layout]);
  assert.deepEqual(screenFiles([layout]), [layout]);
  assert.deepEqual(problems(good, [], [layout, 'native/waybi/src/app/dev/visits.tsx'], [], () => [], () => devAdd), []);
  assert.equal(problems(good, [], [layout], [], () => [], () => mixed).length, 1);
  // Another screen in the same PR still asks, even when the layout's own change is dev-only.
  assert.equal(problems(good, [], [layout, ...scr], [], () => [], (path) => (path === layout ? devAdd : null)).length, 1);
  // #1692 (Add a place, Dec 23) as it was opened: no design review and no layouts line, so it fails both.
  const pr1692 = ['native/waybi/src/app/(tabs)/places.tsx', 'native/waybi/src/app/places/add.tsx', 'native/waybi/src/app/places/[key].tsx', 'native/waybi/src/places/PlaceMap.tsx', 'native/waybi/src/data/places.ts', 'native/waybi/.maestro/screens/place-add.yaml'];
  const p1692 = problems(good, [], pr1692, ['native/waybi/src/app/places/add.tsx', 'native/waybi/src/app/places/[key].tsx', 'native/waybi/src/places/PlaceMap.tsx']);
  assert.equal(p1692.length, 2);
  assert.ok(p1692[0].includes(DESIGN_HEADING) && p1692[1].includes('Layouts considered'));
  assert.deepEqual(problems(`${review}**Layouts considered:** B, the list with the search first, since it puts typing first.\n`, [], pr1692, ['native/waybi/src/app/places/add.tsx']), []);
  // A design review stays valid across a clean merge of main, but not across the PR's own screen change after it, nor a
  // merge of main whose conflict in a screen was solved by hand.
  {
    const dir = mkdtempSync(join(tmpdir(), 'review-'));
    const sh = (cmd: string) => execFileSync('sh', ['-c', cmd], { cwd: dir, encoding: 'utf8' }).trim();
    const since = (from: string) => {
      const before = process.cwd();
      process.chdir(dir);
      try {
        return ownChangesSince(from, 'HEAD', 'main');
      } finally {
        process.chdir(before);
      }
    };
    sh('git init -q -b main && git config user.email t@t && git config user.name t && mkdir s && echo a > s/map.tsx && echo a > s/row.tsx && git add . && git commit -qm init');
    sh('git checkout -qb pr && echo pr >> s/map.tsx && git commit -qam pr');
    const reviewed = sh('git rev-parse HEAD');
    sh('git checkout -q main && echo main >> s/row.tsx && git commit -qam row && git checkout -q pr && git merge -q --no-edit main');
    const clean = sh('git rev-parse HEAD');
    assert.deepEqual(since(reviewed), []);
    sh('echo again >> s/map.tsx && git commit -qam again');
    assert.deepEqual(since(reviewed), ['s/map.tsx']);
    sh(`git reset -q --hard ${clean} && git checkout -q main && echo mainmap > s/map.tsx && git commit -qam map && git checkout -q pr`);
    sh('git merge -q --no-edit main || true; echo solved > s/map.tsx && git add s/map.tsx && git commit -qm solved');
    assert.deepEqual(since(reviewed), ['s/map.tsx']);
    rmSync(dir, { recursive: true, force: true });
  }
  {
    const saved = `${SAVED_HEADING}\n- **What's saved:** the time you start sharing again.\n- **Who can read it:** only the server.\n- **What deletes it:** \`expireRestarts\`, within a day.\n- **If deletion fails:** the next run takes it.\n- **Account deletion:** \`deleteDueAccounts\` removes it.\n- **FAQ:** none, since nobody sees it.\n`;
    assert.equal(problems('', [], ['database.rules.json']).length, 1);
    assert.deepEqual(problems(saved, [], ['database.rules.json']), []);
    assert.equal(problems(saved.replace(/- \*\*FAQ:\*\*.*\n/, ''), [], ['firestore.rules']).length, 1);
    const diff = () => "@@ -1 +1 @@\n+  await set(ref(db, `waybi/restarts/${uid}`), now);\n";
    assert.equal(savesData(['native/waybi/src/data/shares.ts'], diff), true);
    assert.equal(savesData(['native/waybi/src/data/shares.ts'], () => '@@ -1 +1 @@\n+const x = 1;\n'), false);
    assert.equal(savesData(['native/waybi/src/data/shares.test.ts'], diff), false);
    const item = (tail: string) => `## Items for Nova\n- [ ] Is this fine? (who: Nova${tail})\n`;
    assert.equal(problems(item(''), [], []).length, 1);
    assert.deepEqual(problems(item(', why: his call'), [], []), []);
    assert.deepEqual(problems('- [x] Is this fine? (who: Nova) Nova: "Yes"\n', [], []), []);
  }
  console.log('Waybi PR sections: 50 cases pass.');
} else {
  const labels = (process.env.PR_LABELS ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
  const changed = (process.env.CHANGED ?? '')
    .split('\n')
    .map((path) => path.trim())
    .filter(Boolean);
  const added = (process.env.ADDED ?? '')
    .split('\n')
    .map((path) => path.trim())
    .filter(Boolean);
  const head = process.env.HEAD_SHA ?? 'HEAD';
  const base = process.env.BASE_SHA;
  // The PR's own diff of a layout file, from where it left main (the three dots), to tell a dev-screen-only change.
  const diffOf = base
    ? (path: string) => {
        try {
          return execFileSync('git', ['diff', '-U0', `${base}...${head}`, '--', path], { encoding: 'utf8' });
        } catch {
          return null;
        }
      }
    : undefined;
  // Only this PR's own screens count: a screen that came in from main when the branch was brought up to date doesn't
  // need a new review of this PR.
  const own = new Set(screenFiles(changed, diffOf));
  const found = problems(
    process.env.PR_BODY ?? '',
    labels,
    changed,
    added,
    (sha) => {
      const since = screensChangedSince(sha, head);
      if (since === null) return null;
      // Only what the PR itself changed after the review: a clean merge of main doesn't count, a conflict solved by
      // hand in a screen does.
      const mine = base ? ownChangesSince(sha, head, base) : null;
      return since.filter((path) => own.has(path) && (mine === null || mine.includes(path)));
    },
    diffOf,
    process.env.PR_CREATED,
  );
  if (found.length > 0) {
    found.forEach((line) => console.log(`::error::${line}`));
    process.exit(1);
  }
  console.log(
    changesProduct(changed)
      ? 'Waybi principles section present.'
      : 'No change to Waybi for the people who use it: no principles section needed.',
  );
}
