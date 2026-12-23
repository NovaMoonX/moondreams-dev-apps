// Two checks on a Waybi PR's body and labels (.github/workflows/waybi-pr-sections.yml):
// 1. A PR that changes Waybi (the app, its server functions or its web pages) has a "## How this meets Waybi's
//    principles" section with a line each for Simple, Transparent and Trustworthy (docs/waybi/principles.md; the
//    owner, Dec 23: every Waybi PR shows it was evaluated against them), and a "**Checked against personas:**" line
//    walking it as each of Waybi's people (native/waybi/PRODUCT.md; the owner, Dec 23, every app).
// 2. A PR labelled `feedback` (it answers something the owner reported) adds or changes its entry in
//    docs/waybi/feedback-log.md, so the log can't fall behind (the owner, Dec 23).
// Input: PR_BODY, PR_LABELS (comma-separated) and CHANGED (newline-separated paths). `tsx` with --self-test runs the
// cases below.
import assert from 'node:assert/strict';

export const PRINCIPLES_HEADING = "## How this meets Waybi's principles";
export const PRINCIPLES = ['Simple', 'Transparent', 'Trustworthy'] as const;
export const FEEDBACK_LOG = 'docs/waybi/feedback-log.md';
export const PERSONAS_LINE = /\*\*Checked against personas:?\*\*:?\s*\S/;

const WAYBI_PATHS = [
  /^native\/waybi\//,
  /^functions\/src\/apps\/waybi\//,
  /^src\/screens\/waybi\//,
  /^packages\/shared\/src\/waybi\//,
];

export function touchesWaybi(changed: string[]): boolean {
  return changed.some((path) =>
    WAYBI_PATHS.some((pattern) => pattern.test(path)),
  );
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

/** What is missing, as lines for the job's output; empty when the PR passes. */
export function problems(
  body: string,
  labels: string[],
  changed: string[],
): string[] {
  const found: string[] = [];
  if (touchesWaybi(changed)) {
    const text = section(body, PRINCIPLES_HEADING);
    if (text === null)
      found.push(
        `Add a "${PRINCIPLES_HEADING}" section (docs/waybi/principles.md).`,
      );
    else
      PRINCIPLES.forEach((name) => {
        // A line that names the principle in bold and says something after it: "- **Simple:** one tap fewer".
        const line = new RegExp(
          `\\*\\*${name}\\*\\*:?\\s*:?\\s*\\S|\\*\\*${name}:\\*\\*\\s*\\S`,
        );
        if (!line.test(text))
          found.push(
            `The principles section needs a line for **${name}** with what the change does for it.`,
          );
      });
    if (!PERSONAS_LINE.test(body))
      found.push(
        'Add a "**Checked against personas:**" line: each person in native/waybi/PRODUCT.md the change touches, and what changes for them.',
      );
  }
  if (labels.includes('feedback') && !changed.includes(FEEDBACK_LOG))
    found.push(
      `This PR is labelled feedback: add or update its entry in ${FEEDBACK_LOG}.`,
    );
  return found;
}

if (process.argv.includes('--self-test')) {
  const app = ['native/waybi/src/app/(tabs)/map.tsx'];
  const good = `## Before\nx\n${PRINCIPLES_HEADING}\n- **Simple:** one tap fewer.\n- **Transparent:** No change, nothing new is shown.\n- **Trustworthy:** the rule still refuses others.\n**Checked against personas:** the watcher sees no change.\n## Checks\n`;
  assert.deepEqual(problems(good, [], app), []);
  assert.equal(problems('## Before\n', [], app).length, 2);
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
    problems(`${PRINCIPLES_HEADING}\n- **Simple:**\n`, [], app).length,
    4,
  );
  assert.deepEqual(problems('', [], ['src/screens/runway/x.tsx']), []);
  assert.equal(
    problems('', [], ['functions/src/apps/waybi/invites.ts']).length,
    2,
  );
  assert.equal(problems(good, ['feedback'], app).length, 1);
  assert.deepEqual(problems(good, ['feedback'], [...app, FEEDBACK_LOG]), []);
  assert.deepEqual(problems('', ['feedback'], [FEEDBACK_LOG]), []);
  console.log('Waybi PR sections: 10 cases pass.');
} else {
  const labels = (process.env.PR_LABELS ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
  const changed = (process.env.CHANGED ?? '')
    .split('\n')
    .map((path) => path.trim())
    .filter(Boolean);
  const found = problems(process.env.PR_BODY ?? '', labels, changed);
  if (found.length > 0) {
    found.forEach((line) => console.log(`::error::${line}`));
    process.exit(1);
  }
  console.log(
    touchesWaybi(changed)
      ? 'Waybi principles section present.'
      : 'Not a Waybi PR: no principles section needed.',
  );
}
