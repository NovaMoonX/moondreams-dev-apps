// Plain check, no packages installed: every .ts and .tsx file this branch adds or changes under native/ parses.
// It catches a broken edit (a line pasted inside a type, a lost brace) before a push starts every phone run; the
// whole typecheck still runs in CI. Uses the TypeScript that is installed globally or in native/waybi.
// Added Dec 28 after the third group's first push failed typecheck on a hook pasted inside a type in location-needed.tsx.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

let ts;
for (const from of [path.resolve('native/waybi'), execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()]) {
  try { ts = require(require.resolve('typescript', { paths: [from] })); break; } catch {}
}
if (!ts) { console.log('ts syntax: no TypeScript found (install it globally or in native/waybi).'); process.exit(1); }

const base = process.env.BASE || 'origin/main';
const files = execFileSync('git', ['diff', '--name-only', '--diff-filter=AM', `${base}...HEAD`, '--', 'native'], { encoding: 'utf8' })
  .split('\n').filter((f) => /\.tsx?$/.test(f) && fs.existsSync(f));
let bad = 0;
for (const f of files) {
  const out = ts.transpileModule(fs.readFileSync(f, 'utf8'), { reportDiagnostics: true, fileName: f, compilerOptions: { jsx: ts.JsxEmit.Preserve } });
  for (const d of out.diagnostics ?? []) {
    bad++;
    const at = d.file && d.start != null ? d.file.getLineAndCharacterOfPosition(d.start) : null;
    console.log(`${f}${at ? `(${at.line + 1},${at.character + 1})` : ''}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
  }
}
console.log(`ts syntax: ${files.length} changed files, ${bad} errors.`);
process.exit(bad ? 1 : 0);
