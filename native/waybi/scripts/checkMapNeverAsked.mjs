// Waybi never asks the map engine which names or shapes it has drawn. On Dec 28 that call closed Waybi by itself on the
// unfolded Fold 8 (#1959's phone checks: a crash in libmaplibre's queryRenderedFeatures, on its drawing thread). Names
// come from the map's data instead (#1874). Two ways in, both refused here:
// 1. the map's own query calls, by any name they have in JavaScript;
// 2. `onPress` on a map source, since the library then makes the same call on every tap of the map. Put `onPress` on a
//    ViewAnnotation, or on the Map itself.
// Run by `npm run map-asks:check` and the Mobile checks workflow.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const QUERY = /\b(queryRenderedFeatures\w*|querySourceFeatures\w*)\b/;
const SOURCE_TAG = /<(GeoJSONSource|VectorSource)\b/g;

/** The code with its comments blanked out, line numbers kept. A `//` inside a quoted address stays. */
function withoutComments(code) {
  return code.replace(/(["'`])(?:\\[\s\S]|(?!\1)[^\\\n])*\1|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (found) =>
    found.startsWith('/') ? found.replace(/[^\n]/g, ' ') : found,
  );
}

/** An opening tag from `start`, to the `>` that ends it, past any `{…}` holding one of its own. */
function openingTag(code, start) {
  let depth = 0;
  for (let at = start; at < code.length; at += 1) {
    if (code[at] === '{') depth += 1;
    else if (code[at] === '}') depth -= 1;
    else if (code[at] === '>' && depth === 0) return code.slice(start, at + 1);
  }
  return code.slice(start);
}

/** What a file asks of the drawn map, as `line: why`. */
export function drawnMapAsks(source) {
  const code = withoutComments(source);
  const lineAt = (index) => code.slice(0, index).split('\n').length;
  const found = [];
  code.split('\n').forEach((line, index) => {
    const call = QUERY.exec(line);
    if (call) found.push(`${index + 1}: ${call[1]}`);
  });
  for (const tag of code.matchAll(SOURCE_TAG)) {
    if (/\bonPress\b/.test(openingTag(code, tag.index))) found.push(`${lineAt(tag.index)}: onPress on ${tag[1]}`);
  }
  return found;
}

// The check itself catches both ways in, and nothing else.
assert.deepEqual(drawnMapAsks('const a = 1;\nawait map.queryRenderedFeatures(box);'), ['2: queryRenderedFeatures']);
assert.deepEqual(drawnMapAsks("const ask = map['queryRenderedFeatures'];"), ['1: queryRenderedFeatures']);
assert.deepEqual(drawnMapAsks('<GeoJSONSource\n  data={list.filter((x) => x > 1)}\n  onPress={open}\n>'), [
  '1: onPress on GeoJSONSource',
]);
assert.deepEqual(drawnMapAsks('// queryRenderedFeatures once crashed\n/* querySourceFeatures */'), []);
assert.deepEqual(drawnMapAsks("const url = 'https://tiles.example'; map.queryRenderedFeatures();"), [
  '1: queryRenderedFeatures',
]);
assert.deepEqual(drawnMapAsks('<GeoJSONSource data={rings}><ViewAnnotation onPress={open} /></GeoJSONSource>'), []);

function* codeFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* codeFiles(at);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) yield at;
  }
}

let files = 0;
const problems = [];
for (const dir of ['native/waybi/src', 'packages/native-ui/src', 'packages/shared/src']) {
  for (const file of codeFiles(path.join(REPO, dir))) {
    files += 1;
    for (const ask of drawnMapAsks(fs.readFileSync(file, 'utf8'))) problems.push(`${path.relative(REPO, file)}:${ask}`);
  }
}
assert.ok(files > 100, `Only ${files} files were read, so this check isn't looking where the app's code is.`);
if (problems.length > 0) {
  console.error('Waybi asks the map engine what it has drawn, which can close the app (#1959, Dec 28).');
  console.error('Read names from the map data instead (src/map/whereLine.ts), and put onPress on a ViewAnnotation or the Map.');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`Waybi never asks the map what it has drawn (${files} files read).`);
