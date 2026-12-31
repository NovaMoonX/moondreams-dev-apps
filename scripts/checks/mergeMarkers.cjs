// Fails when a tracked file still holds a merge's conflict markers. A squash merge on Dec 28 (#2010) left them in
// .claude/rules/nine-lives.md, where every session reads them as rules, and no check noticed. Lines that only look like
// markers in the middle of text, or a Markdown rule of equals signs, don't count: a conflict needs its opening line, a
// "=======" line and its closing line, in that order.
// Run: node scripts/checks/mergeMarkers.cjs [--self-test]
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');

/** Line numbers (1-based) of each conflict's opening marker in `text`. */
function conflicts(text) {
  const lines = text.split('\n');
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^<{7}( |$)/.test(lines[i])) continue;
    const mid = lines.findIndex((l, j) => j > i && /^={7}$/.test(l));
    if (mid < 0) continue;
    const end = lines.findIndex((l, j) => j > mid && /^>{7}( |$)/.test(l));
    if (end >= 0) found.push(i + 1);
  }
  return found;
}

function selfTest() {
  const assert = require('node:assert');
  assert.deepEqual(conflicts('a\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> origin/main\nb'), [2]);
  assert.deepEqual(conflicts('Title\n=======\ntext'), []);
  assert.deepEqual(conflicts('<<<<<<< HEAD\nonly the start'), []);
  assert.deepEqual(conflicts('`<<<<<<< HEAD` in a sentence'), []);
  console.log('merge markers: 4 cases pass');
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  let listed = '';
  try {
    listed = execFileSync('git', ['grep', '-lE', '^<{7}( |$)'], { encoding: 'utf8' });
  } catch (error) {
    // git grep answers 1 when nothing matches; anything else is a real failure.
    if (error.status !== 1) throw error;
  }
  const files = listed.split('\n').filter(Boolean);
  const bad = files.flatMap((f) => conflicts(readFileSync(f, 'utf8')).map((n) => `${f}:${n}`));
  if (bad.length) {
    bad.forEach((b) => console.log(`::error::Leftover merge conflict markers at ${b}: keep the side that was meant and delete the markers.`));
    process.exit(1);
  }
  console.log('merge markers: none left in tracked files');
}
