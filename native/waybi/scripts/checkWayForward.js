// Every blocking screen has a way forward: a screen shown in place of the app (the update screen, and any other gate
// the root layout returns early) must give its Screen a footer with a Button or Pressable that has an onPress, and
// that button must never sit behind a condition (owner, Dec 21: the update screen showed no button, because its
// button waited on a store link nothing wrote). Run by `npm run check:way-forward` and the Mobile checks workflow;
// it first proves itself on the snippets below.
const { existsSync, readFileSync } = require('fs');
const { join } = require('path');
const ts = require('typescript');

const ROOT = join(__dirname, '..');
const LAYOUT = 'src/app/_layout.tsx';
// Route screens that block the app until the person acts (a refusal screen, a required step). The root layout's early
// returns are found by themselves; list a blocking route here when it is added.
const BLOCKING_ROUTES = ['src/app/rules.tsx'];

const parse = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

const tagName = (node) => node.tagName.getText();
const jsxOpenings = (root) => {
  const found = [];
  walk(root, (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) found.push(node);
  });
  return found;
};
const attribute = (opening, name) =>
  opening.attributes.properties.find((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === name);

const isConditional = (node) =>
  ts.isConditionalExpression(node) ||
  (ts.isBinaryExpression(node) &&
    [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
      node.operatorToken.kind,
    ));

const behindCondition = (node, stop) =>
  Boolean(node) && node !== stop && (isConditional(node) || behindCondition(node.parent, stop));

/** Problems with one blocking screen's source: none when every Screen it draws has an unconditional way forward. */
function problemsIn(file, text) {
  const source = parse(file, text);
  const screens = jsxOpenings(source).filter((node) => tagName(node) === 'Screen');
  if (screens.length === 0) return [`${file}: draws no Screen, so it has no footer for its way forward`];
  return screens.flatMap((screen) => {
    const footer = attribute(screen, 'footer');
    const value = footer?.initializer && ts.isJsxExpression(footer.initializer) ? footer.initializer.expression : null;
    if (!value) return [`${file}: its Screen has no footer, so the person has no way forward`];
    const actions = jsxOpenings(value).filter((node) => {
      if (!['Button', 'Pressable'].includes(tagName(node))) return false;
      const onPress = attribute(node, 'onPress')?.initializer;
      const handler = onPress && ts.isJsxExpression(onPress) ? onPress.expression : null;
      if (!handler || isConditional(handler) || attribute(node, 'disabled')) return false;
      return !behindCondition(node.parent, footer);
    });
    return actions.length > 0
      ? []
      : [`${file}: its footer has no Button or Pressable with an onPress that always shows`];
  });
}

/** The components the root layout's Routes returns in place of the app, as source files. */
function earlyReturns() {
  const source = parse(LAYOUT, readFileSync(join(ROOT, LAYOUT), 'utf8'));
  const imports = Object.fromEntries(
    source.statements
      .filter(ts.isImportDeclaration)
      .flatMap((decl) =>
        (decl.importClause?.namedBindings && ts.isNamedImports(decl.importClause.namedBindings)
          ? decl.importClause.namedBindings.elements
          : []
        ).map((element) => [element.name.getText(), decl.moduleSpecifier.text]),
      ),
  );
  const routes = source.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && statement.name?.getText() === 'Routes',
  );
  if (!routes) throw new Error(`${LAYOUT} has no Routes function; update scripts/checkWayForward.js`);
  const returned = [];
  walk(routes.body, (node) => {
    if (!ts.isReturnStatement(node) || !node.expression) return;
    const expression = ts.isParenthesizedExpression(node.expression) ? node.expression.expression : node.expression;
    if (expression.kind === ts.SyntaxKind.NullKeyword) return;
    if (!ts.isJsxElement(expression) && !ts.isJsxSelfClosingElement(expression) && !ts.isJsxFragment(expression)) {
      throw new Error(`${LAYOUT}: Routes returns something other than JSX or null; update scripts/checkWayForward.js`);
    }
    // The app's own components in a return are what it shows; the Stack's screens come from the routes.
    jsxOpenings(expression)
      .map(tagName)
      .filter((name) => imports[name]?.startsWith('@/'))
      .forEach((name) => returned.push(name));
  });
  if (returned.length === 0) {
    throw new Error(`${LAYOUT}: Routes shows no screen in place of the app, so the update screen went unchecked`);
  }
  return [...new Set(returned)].map((name) => sourceOf(name, imports[name]));
}

function sourceOf(name, from) {
  const base = join('src', from.slice(2));
  const file = [`${base}.tsx`, `${base}/index.tsx`, `${base}.ts`, `${base}/index.ts`].find((candidate) =>
    existsSync(join(ROOT, candidate)),
  );
  if (!file) throw new Error(`${LAYOUT} returns <${name}> from ${from}, which isn't a file here; check it by hand`);
  return file;
}

const GOOD = `export const A = () => <Screen footer={<Button onPress={go}>Update</Button>}><Text>Hi</Text></Screen>;`;
const MUST_FAIL = {
  'a button behind a condition (the update screen, Dec 21)':
    'export const A = ({ url }) =>\n' +
    '  <Screen footer={url ? <Button onPress={() => open(url)}>Update</Button> : undefined}><Text>Hi</Text></Screen>;',
  'a button behind &&':
    'export const A = ({ url }) =>\n  <Screen footer={<>{url && <Button onPress={go}>Update</Button>}</>}><Text>Hi</Text></Screen>;',
  'no footer': `export const A = () => <Screen><Text>Update in your app store.</Text></Screen>;`,
  'a button that does nothing': `export const A = () => <Screen footer={<Button>Update</Button>}><Text>Hi</Text></Screen>;`,
  'no Screen at all': `export const A = () => <View><Text>Hi</Text></View>;`,
  'a handler behind a condition': `export const A = ({ url }) => <Screen footer={<Button onPress={url ? go : undefined}>Update</Button>} />;`,
  'a disabled button': `export const A = () => <Screen footer={<Button disabled onPress={go}>Update</Button>} />;`,
};

function main() {
  const selfTest = [
    ...Object.entries(MUST_FAIL)
      .filter(([name, code]) => problemsIn(name, code).length === 0)
      .map(([name]) => `not caught: ${name}`),
    ...problemsIn('a screen with a button', GOOD).map((problem) => `a good screen fails: ${problem}`),
  ];
  if (selfTest.length > 0) {
    console.error(`checkWayForward is wrong:\n  ${selfTest.join('\n  ')}`);
    process.exit(1);
  }
  const files = [...new Set([...earlyReturns(), ...BLOCKING_ROUTES])];
  const problems = files.flatMap((file) => problemsIn(file, readFileSync(join(ROOT, file), 'utf8')));
  if (problems.length > 0) {
    console.error(`A blocking screen has no way forward:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  // Every update prompt the release publishes writes both store links, so installs prompted before the app had its
  // own links (0.1.4 and older) still get a working Update Waybi (owner, Dec 25: "Keep these screens actionable").
  const release = join(ROOT, '..', '..', 'scripts', 'native', 'release');
  const publish = readFileSync(join(release, 'publishGate.ts'), 'utf8');
  const links = readFileSync(join(release, 'app.ts'), 'utf8');
  if (!publish.includes('...storeLinks(app)') || !/androidStoreUrl: `https:\/\/play\.google\.com\//.test(links) || !/iosStoreUrl: '/.test(links)) {
    console.error('The update prompt no longer publishes both store links (scripts/native/release/publishGate.ts, app.ts storeLinks).');
    process.exit(1);
  }
  console.log(
    `Blocking screens OK: ${files.join(', ')} each show a way forward (${Object.keys(MUST_FAIL).length} dead ends caught), and every update prompt publishes both store links.`,
  );
}

main();
