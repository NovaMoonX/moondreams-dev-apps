import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const LIB = `${process.cwd()}/functions/lib/index.js`;
const PARALLEL = 4;

assert.ok(
  existsSync(LIB),
  'functions/lib/index.js is missing: run `npm --prefix functions run build` first.',
);

const expected = readFileSync('functions/src/index.ts', 'utf8')
  .split('\n')
  .flatMap((line) => {
    const match = /^export \{ (\w+) \} from '\.\/([^']+)\.js';$/.exec(line);
    return match ? [{ name: match[1], path: match[2] }] : [];
  });
assert.ok(expected.length > 100, 'Could not read functions/src/index.ts');

const PROBE = `
const m = await import(process.env.LIB);
const shape = (value) => typeof value === 'function' ? JSON.stringify(value.__endpoint ?? null) : typeof value;
console.log(JSON.stringify(Object.fromEntries(Object.keys(m).sort().map((key) => [key, shape(m[key])]))));
`;

type Shapes = Record<string, string>;

const importsOf = (file: string) =>
  [
    ...readFileSync(file, 'utf8').matchAll(
      /(?:from|import\()\s*'(\.[^']+)\.js'/g,
    ),
  ].map((match) => resolve(dirname(file), `${match[1]}.ts`));

const closureOf = (entry: string) => {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    importsOf(file).forEach(visit);
  };
  visit(entry);
  return [...seen].map((file) => readFileSync(file, 'utf8'));
};

const load = async (env: Record<string, string>): Promise<Shapes> => {
  const base: NodeJS.ProcessEnv = {
    ...process.env,
    LIB,
    GCLOUD_PROJECT: 'demo-functions-load',
  };
  delete base.FUNCTION_TARGET;
  delete base.FUNCTIONS_CONTROL_API;
  delete base.FUNCTIONS_MANIFEST_OUTPUT_PATH;
  const { stdout } = await run(
    process.execPath,
    ['--input-type=module', '-e', PROBE],
    { cwd: 'functions', env: { ...base, ...env }, maxBuffer: 16 * 1024 * 1024 },
  );
  return JSON.parse(stdout.trim().split('\n').pop() ?? '{}');
};

const inBatches = async <T, R>(items: T[], work: (item: T) => Promise<R>) => {
  const results: R[] = [];
  const queue = [...items.entries()];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      results[next[0]] = await work(next[1]);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return results;
};

const names = expected.map(({ name }) => name);
assert.equal(
  new Set(names).size,
  names.length,
  'index.ts exports a name twice',
);

const full = await load({});
assert.deepEqual(
  Object.keys(full).sort(),
  [...names].sort(),
  'a full load must export exactly the names functions/src/index.ts lists',
);
const unusable = names.filter(
  (name) => full[name] === 'undefined' || !full[name].startsWith('{'),
);
assert.deepEqual(
  unusable,
  [],
  `these exports are not functions with an __endpoint under a full load: ${unusable.join(', ')}`,
);

const failures: string[] = [];
const alone = await inBatches(expected, async ({ name, path }) => {
  try {
    return { name, path, shapes: await load({ FUNCTION_TARGET: name }) };
  } catch (error) {
    failures.push(
      `${name} did not load alone: ${error instanceof Error ? error.message.split('\n').slice(0, 6).join(' | ') : String(error)}`,
    );
    return null;
  }
});
assert.deepEqual(failures, [], failures.join('\n'));

alone.forEach((result) => {
  if (!result) return;
  const { name, path, shapes } = result;
  assert.equal(
    shapes[name],
    full[name],
    `${name} loaded alone has a different __endpoint than under a full load`,
  );
  const stray = expected.filter(
    (other) => other.path !== path && shapes[other.name] !== 'undefined',
  );
  assert.deepEqual(
    stray.map((other) => other.name),
    [],
    `${name} loaded alone still loaded other modules: its target is being ignored`,
  );
});

const needsOwnInit = [...new Set(expected.map(({ path }) => path))].filter(
  (path) => {
    const sources = closureOf(resolve('functions/src', `${path}.ts`));
    return (
      sources.some((source) =>
        /from 'firebase-admin\/(firestore|database|storage|messaging|auth|app-check)'/.test(
          source,
        ),
      ) && !sources.some((source) => /initializeApp\(\)/.test(source))
    );
  },
);
assert.deepEqual(
  needsOwnInit,
  [],
  `these modules use firebase-admin but nothing they import calls initializeApp, so they only work while another function's module has: ${needsOwnInit.join(', ')}`,
);

const everything = async (label: string, env: Record<string, string>) => {
  const shapes = await load(env);
  assert.deepEqual(
    shapes,
    full,
    `${label} must load every function as a full load does`,
  );
};
await everything('an unknown target', { FUNCTION_TARGET: 'noSuchFunction' });
await everything('an empty target', { FUNCTION_TARGET: '' });
await everything('discovery (FUNCTIONS_CONTROL_API)', {
  FUNCTION_TARGET: names[0],
  FUNCTIONS_CONTROL_API: 'true',
});
await everything('discovery (manifest output)', {
  FUNCTION_TARGET: names[0],
  FUNCTIONS_MANIFEST_OUTPUT_PATH: '/tmp/functions.yaml',
});

console.log(
  `functions-load: ${names.length} functions load alone with their own __endpoint; unknown target and discovery load all`,
);
