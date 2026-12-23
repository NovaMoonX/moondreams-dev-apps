// Two checks on a Waybi PR's body and labels (.github/workflows/waybi-pr-sections.yml):
// 1. A PR that changes Waybi for the people who use it (the app, its server functions, its web pages or their shared
//    copy) has a "## How this meets Waybi's principles" section with a line each for Simple, Transparent and
//    Trustworthy (docs/waybi/principles.md; the owner, Dec 23: every Waybi PR shows it was evaluated against them,
//    and later the same day: only PRs that affect the product for customers), and a "**Checked against personas:**"
//    line walking it as each of Waybi's people (native/waybi/PRODUCT.md; the owner, Dec 23, every app). Tests,
//    fixtures, CI flows, scripts and docs don't count, so a PR that changes only those needs neither.
// 2. A PR labelled `feedback` (it answers something the owner reported) adds or changes its entry in
//    docs/waybi/feedback-log.md, so the log can't fall behind (the owner, Dec 23).
// 3. Any PR, in every app: each PR or issue its body names is a link, never a bare #1234 (the owner, Dec 23: "Link
//    each PR. Should always be linked in messages, PRs and issues"; CLAUDE.md "Anything that can be a link is one").
//    A `Resolves #N` line stays as it is, since GitHub closes the issue from it.
// Input: PR_BODY, PR_LABELS (comma-separated) and CHANGED (newline-separated paths). `tsx` with --self-test runs the
// cases below.
import assert from 'node:assert/strict';

export const PRINCIPLES_HEADING = "## How this meets Waybi's principles";
export const PRINCIPLES = ['Simple', 'Transparent', 'Trustworthy'] as const;
export const FEEDBACK_LOG = 'docs/waybi/feedback-log.md';
export const PERSONAS_LINE = /\*\*Checked against personas:?\*\*:?\s*\S/;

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
];

export function changesProduct(changed: string[]): boolean {
  return changed.some(
    (path) =>
      PRODUCT_PATHS.some((pattern) => pattern.test(path)) &&
      !NOT_PRODUCT.some((pattern) => pattern.test(path)),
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

/** What is missing, as lines for the job's output; empty when the PR passes. */
export function problems(
  body: string,
  labels: string[],
  changed: string[],
): string[] {
  const found: string[] = [];
  if (changesProduct(changed)) {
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
  const bare = bareReferences(body);
  if (bare.length > 0)
    found.push(
      `Link every PR and issue the body names, as [#1234](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1234): ${bare.join(', ')} ${bare.length === 1 ? 'is' : 'are'} not linked.`,
    );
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
  assert.equal(problems('', [], ['native/waybi/app.config.js']).length, 2);
  assert.equal(problems('', [], ['packages/shared/src/waybi/copy/levels.ts']).length, 2);
  console.log('Waybi PR sections: 17 cases pass.');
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
    changesProduct(changed)
      ? 'Waybi principles section present.'
      : 'No change to Waybi for the people who use it: no principles section needed.',
  );
}
