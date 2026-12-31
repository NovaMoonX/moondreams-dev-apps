import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';

// No two texts touch, at any text size (Dec 30: at the largest size the place size heading ran into its value, "How
// big is this place?Block, 500 ft", in a row with no gap). This fails on a row (a View with flex-row) that holds two
// or more Text pieces side by side and no gap class, so the space between them never depends on what's left over.
// It proves itself first on samples, so a pattern that matches nothing can't pass by reading nothing.

/** Rows in a .tsx source that hold two or more Text pieces and no gap, by line. */
export function gaplessTextRows(path: string, source: string): number[] {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const isText = (node: ts.Node) =>
    (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'Text') ||
    (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === 'Text');
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'View') {
      const attribute = node.openingElement.attributes.properties.find(
        (item) => ts.isJsxAttribute(item) && item.name.getText() === 'className',
      );
      const className = attribute && ts.isJsxAttribute(attribute) && attribute.initializer ? attribute.initializer.getText() : '';
      if (/\bflex-row\b/.test(className) && !/\bgap(-x)?-/.test(className) && node.children.filter(isText).length >= 2)
        lines.push(file.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

// No button splits a word at the largest text size (Dec 30: three break buttons, each an equal share of a row, split
// "Till morning" into "Till mo / rning" on the OnePlus 12 size). This fails on a row (a View with flex-row and no
// flex-wrap) whose buttons are squeezed to equal shares (a Button with both flex-1 and min-w-0), however many there
// are: a share can be narrower than the longest word. Wrap the row (flex-wrap) and let each button grow instead.
/** Rows in a .tsx source whose buttons are squeezed to equal shares with no wrapping, by line. */
export function squeezedButtonRows(path: string, source: string): number[] {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const classOf = (attributes: ts.JsxAttributes) => {
    const attribute = attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === 'className');
    return attribute && ts.isJsxAttribute(attribute) && attribute.initializer ? attribute.initializer.getText() : '';
  };
  const squeezed = (node: ts.Node): boolean => {
    let found = false;
    const look = (child: ts.Node) => {
      if (found) return;
      const opening = ts.isJsxElement(child) ? child.openingElement : ts.isJsxSelfClosingElement(child) ? child : null;
      if (opening && opening.tagName.getText() === 'View') return; // a row of its own is judged on its own
      if (opening && opening.tagName.getText() === 'Button') {
        const className = classOf(opening.attributes);
        if (/\bflex-1\b/.test(className) && /\bmin-w-0\b/.test(className)) found = true;
      }
      ts.forEachChild(child, look);
    };
    ts.forEachChild(node, look);
    return found;
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'View') {
      const className = classOf(node.openingElement.attributes);
      if (/\bflex-row\b/.test(className) && !/\bflex-wrap\b/.test(className) && node.children.some(squeezed))
        lines.push(file.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

const touching = `<View className='flex-row items-baseline'><Text>How big is this place?</Text><Text>Block</Text></View>`;
const spaced = `<View className='flex-row flex-wrap gap-x-3'><Text>How big is this place?</Text><Text>Block</Text></View>`;
const shares = `<View className='flex-row gap-2'>{BREAKS.map((item) => (<Button key={item.choice} className='min-w-0 flex-1 px-1'>{item.label}</Button>))}</View>`;
const wrapping = `<View className='flex-row flex-wrap gap-2'>{BREAKS.map((item) => (<Button key={item.choice} className='grow px-3'>{item.label}</Button>))}</View>`;
const selfTest = [
  ...(gaplessTextRows('a.tsx', touching).length === 1 ? [] : ['misses two texts in a row with no gap']),
  ...(gaplessTextRows('b.tsx', spaced).length === 0 ? [] : ['flags a row that has a gap']),
  ...(squeezedButtonRows('c.tsx', shares).length === 1 ? [] : ['misses buttons squeezed to equal shares']),
  ...(squeezedButtonRows('d.tsx', wrapping).length === 0 ? [] : ['flags a row of buttons that wraps']),
];

const files: string[] = [];
const walk = (dir: string) =>
  readdirSync(dir).forEach((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (path.endsWith('.tsx')) files.push(path);
  });
walk('native/waybi/src');

const problems = [
  ...selfTest.map((problem) => `Self-test: the check ${problem}`),
  ...(files.length === 0 ? ['Read no .tsx files under native/waybi/src'] : []),
  ...files.flatMap((path) =>
    gaplessTextRows(path, readFileSync(path, 'utf8')).map(
      (line) => `${path}:${line}: two texts side by side with no gap; add a gap-x class (and flex-wrap if they may not fit)`,
    ),
  ),
  ...files.flatMap((path) =>
    squeezedButtonRows(path, readFileSync(path, 'utf8')).map(
      (line) => `${path}:${line}: buttons squeezed to equal shares can split a word at the largest text; wrap the row (flex-wrap) and let each button grow`,
    ),
  ),
];
if (problems.length > 0) {
  console.error(`Waybi row gaps check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Waybi row gaps OK: ${files.length} files, no two texts side by side without a gap, no buttons squeezed to equal shares.`);
