// A Button's label is one string, never words mixed with {values} (Look now's answer screen, Dec 23: "Yes, for
// {LOOK_TIMES.LOOK_MIN} min" became three children, the Button drew none of them as text, and the app showed "Text
// strings must be rendered within a <Text> component" over an empty button). Write such a label as a template string.
// Reads every .tsx file in src/ with TypeScript's own parser. Run: npm run -s button-labels:check
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const ts = createRequire(import.meta.url)('typescript');
const root = new URL('../src/', import.meta.url).pathname;
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (path.endsWith('.tsx')) files.push(path);
  }
};
walk(root);

let failed = 0;
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === 'Button') {
      const kids = node.children.filter((kid) => !(ts.isJsxText(kid) && kid.containsOnlyTriviaWhiteSpaces));
      const words = kids.some((kid) => ts.isJsxText(kid));
      const values = kids.some((kid) => ts.isJsxExpression(kid));
      if (words && values) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        console.log(`FAIL ${file.slice(root.length)}:${line + 1}: Button label mixes words and {values}`);
        failed += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
if (failed) process.exit(1);
console.log(`ok   ${files.length} files: every Button label is one string`);
