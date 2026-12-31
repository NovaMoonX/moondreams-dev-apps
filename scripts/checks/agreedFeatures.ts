// Nothing the owner agreed to is left out of an update without anyone saying so (the owner, Dec 30: "we have 2
// occurrences of something that's planned being left behind"). The list is the "## Agreed features" table in
// docs/<app>/decisions.md, for any phone app that has one: how to write a row is pipeline.md "A feature the owner agrees
// to goes on the app's list". Runs on every PR (.github/workflows/waybi-pr-sections.yml), from the event and git only:
// 1. The list changed: every row links an issue or PR and has an update. No row disappears before it shipped, a row that
//    moves to a later update is named on a "**Moved:**" line, and a row marked shipped is linked in the PR that ships it.
// 2. An answer was recorded (a new line in the decisions log, or an open row in the feedback log): the list changes in
//    the same PR, or an "**Agreed features:**" line says why nothing goes on it.
// 3. A group PR (label merge-train) links every row planned for the next update: what it holds, or what it leaves out.
// 4. A version PR leaves no row still planned for that version or an older one.
// Input: PR_BODY, PR_URL, PR_LABELS (comma-separated), BASE_SHA and HEAD_SHA. --self-test runs the cases below.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

export const LIST_HEADING = '## Agreed features';
const HEADER = '| Agreed | What people get | Issue or PR | Update |';
const VERSION = /^\d+\.\d+\.\d+$/;
const SHIPPED = /^in (\d+\.\d+\.\d+)$/;
// Put off: why, and the day the owner said so or was told.
const LATER = /^later: .+\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}\b/;
const LINK = /\[#(\d+)\]\(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:pull|issues)\/\1\)/g;
const NOTHING_NEW = /\*\*Agreed features:?\*\*:?\s*\S/;

export type Row = { name: string; links: string[]; update: string };
export type Side = { decisions: string | null; feedback: string | null; version: string | null };

const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
const linksIn = (text: string) => [...text.matchAll(LINK)].map((match) => match[1]);
const linesOf = (text: string | null) => (text ?? '').replace(/\r\n/g, '\n').split('\n');

/** The rows of the list, or null when the app keeps none. */
export function readList(decisions: string | null): Row[] | null {
  const lines = linesOf(decisions);
  const start = lines.findIndex((line) => line.trim() === LIST_HEADING);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end))
    .filter((line) => line.trim().startsWith('|'))
    .slice(2)
    .map(cellsOf)
    .map(([, name = '', links = '', update = '']) => ({ name, links: linksIn(links), update }));
}

export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Lines the PR adds under the decisions log, and rows it adds to the feedback log that aren't finished or a rule. */
export function recordedAnswers(base: Side, head: Side): string[] {
  const log = (text: string | null) => {
    const lines = linesOf(text);
    const start = lines.findIndex((line) => line.trim() === '## Log');
    return start === -1 ? [] : lines.slice(start).filter((line) => line.startsWith('- '));
  };
  const open = (text: string | null) =>
    linesOf(text)
      .filter((line) => line.startsWith('|'))
      .map(cellsOf)
      .filter((cells) => /^(planned|in progress|looking into it)/i.test(cells[3] ?? ''))
      .map((cells) => cells[1]);
  const added = (read: (text: string | null) => string[], before: string | null, after: string | null) => {
    const known = new Set(read(before));
    return read(after).filter((line) => !known.has(line));
  };
  // Only a line about something new: a log line whose wording was edited keeps its bold opening.
  const title = (line: string) => line.match(/^- \*\*(.+?)\*\*/)?.[1] ?? line;
  const known = new Set(log(base.decisions).map(title));
  return [
    ...log(head.decisions).map(title).filter((line) => !known.has(line)),
    ...added(open, base.feedback, head.feedback),
  ];
}

const label = (row: Row) => `"${row.name}"${row.links.length ? ` (${row.links.map((n) => `#${n}`).join(', ')})` : ''}`;

/** What's wrong, as lines for the job's output; empty when the PR passes. `tip` is the target branch's own list now. */
export function problems(body: string, labels: string[], base: Side, head: Side, tip: Side = base): string[] {
  const rows = readList(head.decisions);
  const before = readList(base.decisions);
  if (rows === null) return before === null ? [] : [`The "${LIST_HEADING}" list is gone from the decisions file: put it back.`];
  const found: string[] = [];
  const named = new Set(linksIn(body));
  const inBody = (row: Row) => row.links.some((link) => named.has(link));
  const listChanged = JSON.stringify(rows) !== JSON.stringify(before);

  if (listChanged) {
    const table = linesOf(head.decisions).map((line) => line.trim().replace(/\s+/g, ' '));
    if (!table.includes(HEADER)) found.push(`The agreed list's columns are "${HEADER}".`);
    rows.forEach((row) => {
      if (row.links.length === 0)
        found.push(`${label(row)} is agreed but has no issue or PR: open an issue and link it on its row.`);
      if (!VERSION.test(row.update) && !SHIPPED.test(row.update) && !LATER.test(row.update))
        found.push(
          `${label(row)} has no update: write the version it's planned for (0.1.9), "in 0.1.8" once it shipped, or "later: why, and the day the owner said so or was told".`,
        );
    });
    const moved = linksIn(
      body.replace(/\r\n/g, '\n').split('\n').filter((line) => /\*\*Moved:?\*\*/.test(line)).join('\n'),
    );
    (before ?? []).forEach((old) => {
      const now = rows.find((row) => row.name === old.name) ??
        rows.find((row) => row.links.some((link) => old.links.includes(link)));
      if (!now) {
        if (!SHIPPED.test(old.update)) found.push(`${label(old)} was taken off the list before it shipped: put it back, or mark it "later: …".`);
        return;
      }
      const later = VERSION.test(old.update) &&
        (LATER.test(now.update) || (VERSION.test(now.update) && compareVersions(now.update, old.update) > 0));
      if (later && !now.links.some((link) => moved.includes(link)))
        found.push(`${label(now)} moved from ${old.update} to ${now.update}: say so on a "**Moved:**" line in the PR, with its link and why, so the owner is told.`);
    });
    if (before !== null)
      rows.forEach((row) => {
        const old = before.find((other) => other.name === row.name);
        if (SHIPPED.test(row.update) && old?.update !== row.update && !inBody(row))
          found.push(`${label(row)} is marked "${row.update}", but this PR doesn't link what ships it.`);
      });
  }

  const answers = recordedAnswers(base, head);
  if (answers.length > 0 && !listChanged && !NOTHING_NEW.test(body))
    found.push(
      `This PR records an answer ("${answers[0].slice(0, 80)}"${answers.length > 1 ? ` and ${answers.length - 1} more` : ''}) and leaves the agreed list as it was: add a row for each feature agreed, or an "**Agreed features:**" line saying why there is none.`,
    );

  // A row added on the target branch since this one left it counts too.
  const all = [
    ...rows,
    ...(readList(tip.decisions) ?? []).filter(
      (row) => ![...rows, ...(before ?? [])].some((other) => other.name === row.name),
    ),
  ];
  const planned = all.filter((row) => VERSION.test(row.update));
  const version = head.version;
  if (version && version !== base.version) {
    planned
      .filter((row) => compareVersions(row.update, version) <= 0)
      .forEach((row) =>
        found.push(
          `${label(row)} is planned for ${row.update} and isn't marked as in it: mark it "in ${version}" and link it here if it's in, or move it to a later update on the list.`,
        ),
      );
  } else if (version && labels.includes('merge-train')) {
    const coming = planned.filter((row) => compareVersions(row.update, version) > 0);
    const next = coming.map((row) => row.update).sort(compareVersions)[0];
    coming
      .filter((row) => row.update === next && !inBody(row))
      .forEach((row) =>
        found.push(
          `${label(row)} is planned for ${next}, and this group doesn't say where it is: put it in, or link it on a "**Not in this group:**" line saying which PR brings it.`,
        ),
      );
  }
  return found;
}

const VERSION_IN = /APP_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/;

function selfTest() {
  const link = (n: number, kind = 'pull') => `[#${n}](https://github.com/o/r/${kind}/${n})`;
  const list = (...rows: string[]) =>
    `# x\n\n${LIST_HEADING}\n\n${HEADER}\n|---|---|---|---|\n${rows.join('\n')}\n\n## Log\n\n### Dec 23\n\n- **Old:** x\n`;
  const side = (decisions: string | null, version = '0.1.7', feedback: string | null = null): Side => ({ decisions, feedback, version });
  const signs = (update: string) => `| Dec 23 | Signs for walking, cycling and driving on the map | ${link(1786)} | ${update} |`;
  const icon = (links: string, update: string) => `| Dec 25 | Choose a place's icon | ${links} | ${update} |`;
  const seven = side(list(signs('0.1.8')));

  // The first miss: #1786 was planned and #2022's group and 0.1.8 went by without it. Its real "What's in it" named others.
  const group = `## What's in it\n9. **Live every second while moving.** Replaces ${link(1792)}; leaves out ${link(1785)}'s guessing ahead.\n`;
  const missed = problems(group, ['merge-train'], seven, seven);
  assert.equal(missed.length, 1);
  assert.match(missed[0], /#1786.*planned for 0\.1\.8/);
  assert.equal(problems(group, [], seven, side(list(signs('0.1.8')), '0.1.8')).length, 1);
  assert.deepEqual(problems(`${group}**Not in this group:** ${link(1786)}, in its own PR.`, ['merge-train'], seven, seven), []);
  assert.deepEqual(problems(group, [], seven, seven), []);
  // The second miss: a place's icon, agreed Dec 25, had no issue or PR until #2063, and no row anywhere.
  const noIssue = problems('', [], side(list()), side(list(icon('', '0.1.7'))));
  assert.equal(noIssue.length, 1);
  assert.match(noIssue[0], /no issue or PR/);
  assert.match(problems('', [], side(list()), side(list(icon(link(2063), ''))))[0], /has no update/);
  const feedback = '| When (ET) | What he said | What changed | Status | Help |\n|---|---|---|---|---|\n';
  const said = `${feedback}| 9:56 AM | Icons should fill in by themselves and be easy to change | A row with Change | In progress | No |\n`;
  assert.match(problems('', ['feedback'], side(list(), '0.1.4', feedback), side(list(), '0.1.4', said))[0], /records an answer/);
  assert.deepEqual(problems('**Agreed features:** none, a wording fix.', [], side(list(), '0.1.4', feedback), side(list(), '0.1.4', said)), []);
  assert.deepEqual(problems('', [], side(list(), '0.1.4', feedback), side(list(icon(link(2063), '0.1.9')), '0.1.4', said)), []);
  assert.deepEqual(problems('', [], side(list(), '0.1.4', feedback), side(list(), '0.1.4', said.replace('In progress', 'Rule'))), []);
  // A new decision needs the list too; a reworded one doesn't.
  const logged = `${list()}- **A bell on a person's page:** y\n`;
  assert.equal(problems('', [], side(list()), side(logged)).length, 1);
  assert.deepEqual(problems('', [], side(list()), side(list().replace('** x', '** x, reworded'))), []);
  // Moving is allowed, once it's said; so is putting it off, with a day.
  const moved = side(list(signs('0.1.9')));
  assert.match(problems('', [], seven, moved)[0], /moved from 0\.1\.8 to 0\.1\.9/);
  assert.deepEqual(problems(`**Moved:** ${link(1786)}, its phone run failed.`, [], seven, moved), []);
  assert.deepEqual(problems('', [], moved, seven), []);
  assert.equal(problems(`**Moved:** ${link(1786)}`, [], seven, side(list(signs('later: not now')))).length, 1);
  assert.deepEqual(problems(`**Moved:** ${link(1786)}`, [], seven, side(list(signs('later: after the beta, the owner, Dec 30')))), []);
  // Shipped: marked in its version and linked. A row can't disappear before that.
  const shipped = side(list(signs('in 0.1.8')), '0.1.8');
  assert.deepEqual(problems(`- ${link(1786)}`, [], seven, shipped), []);
  assert.equal(problems('', [], seven, shipped).length, 1);
  assert.equal(problems('', [], seven, side(list())).length, 1);
  assert.deepEqual(problems('', [], shipped, side(list(), '0.1.8')), []);
  assert.equal(problems('', [], seven, side('# x\n')).length, 1);
  // A renamed row is the same row; 0.1.10 comes after 0.1.9; an app with no list is left alone.
  assert.deepEqual(problems('', [], seven, side(list(signs('0.1.8').replace('Signs', 'Small signs')))), []);
  assert.ok(compareVersions('0.1.10', '0.1.9') > 0);
  assert.deepEqual(problems('', ['merge-train'], side(null), side(null, '0.1.8')), []);
  // A row added on main after the branch left it still holds the version PR.
  assert.equal(problems('', [], side(list()), side(list(), '0.1.8'), seven).length, 1);
  console.log('Agreed features: every case passes, both real misses fail.');
}

function run() {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  const show = (commit: string, path: string) => {
    if (!git('ls-tree', '--name-only', commit, '--', path).trim()) return null;
    return git('show', `${commit}:${path}`);
  };
  const [tip, head] = [process.env.BASE_SHA ?? 'origin/main', process.env.HEAD_SHA ?? 'HEAD'];
  const base = git('merge-base', tip, head).trim();
  const apps = new Set(
    [base, head].flatMap((commit) =>
      git('ls-tree', '--name-only', commit, 'docs/').split('\n').map((path) => path.replace('docs/', '')).filter(Boolean),
    ),
  );
  // A row that links this very PR counts as linked, though a body doesn't link itself.
  const url = process.env.PR_URL ?? '';
  const body = `${process.env.PR_BODY ?? ''}\n[#${url.split('/').pop()}](${url})`;
  const labels = (process.env.PR_LABELS ?? '').split(',').map((name) => name.trim());
  const found = [...apps].flatMap((app) => {
    const side = (commit: string): Side => ({
      decisions: show(commit, `docs/${app}/decisions.md`),
      feedback: show(commit, `docs/${app}/feedback-log.md`),
      version: show(commit, `native/${app}/src/constants/version.ts`)?.match(VERSION_IN)?.[1] ?? null,
    });
    return problems(body, labels, side(base), side(head), side(tip)).map((line) => `${app}: ${line}`);
  });
  found.forEach((line) => console.log(`::error::${line} (docs/conventions/pipeline.md "A feature the owner agrees to goes on the app's list")`));
  if (found.length > 0) process.exit(1);
  console.log('Agreed features: nothing left behind.');
}

if (process.argv.includes('--self-test')) selfTest();
else run();
