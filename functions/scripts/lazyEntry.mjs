import { readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync('src/index.ts', 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '');

const sideEffects = source.flatMap((line) => {
  const match = /^import '(\.\/[^']+\.js)';$/.exec(line);
  return match ? [match[1]] : [];
});

const exported = source.flatMap((line) => {
  const match = /^export \{ (\w+) \} from '(\.\/[^']+\.js)';$/.exec(line);
  return match ? [{ name: match[1], path: match[2] }] : [];
});

const unreadable = source.filter(
  (line) =>
    !/^import '\.\/[^']+\.js';$/.test(line) &&
    !/^export \{ \w+ \} from '\.\/[^']+\.js';$/.test(line),
);
if (unreadable.length > 0) {
  console.error(
    `functions/src/index.ts has lines the build can't turn into its lazy entry:\n${unreadable.join('\n')}\nKeep to \`import './x.js';\` and one \`export { name } from './path.js';\` per line.`,
  );
  process.exit(1);
}

const paths = [...new Set(exported.map(({ path }) => path))];
const slot = new Map(paths.map((path, index) => [path, `m${index}`]));

const output = `import { createRequire } from 'node:module';
${sideEffects.map((path) => `import '${path}';`).join('\n')}

const require = createRequire(import.meta.url);
const MODULE_OF = {
${exported.map(({ name, path }) => `  ${name}: '${path}',`).join('\n')}
};

const target = process.env.FUNCTION_TARGET;
const isDiscovery =
  process.env.FUNCTIONS_CONTROL_API === 'true' ||
  Boolean(process.env.FUNCTIONS_MANIFEST_OUTPUT_PATH);
const only =
  target && !isDiscovery && Object.hasOwn(MODULE_OF, target)
    ? MODULE_OF[target]
    : null;
const load = (path) => (only === null || only === path ? require(path) : {});

${paths.map((path) => `const ${slot.get(path)} = load('${path}');`).join('\n')}

${exported.map(({ name, path }) => `export const ${name} = ${slot.get(path)}.${name};`).join('\n')}
`;

writeFileSync('lib/index.js', output);
