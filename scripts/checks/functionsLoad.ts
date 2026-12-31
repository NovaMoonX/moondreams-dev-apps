import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
const { getApps } = await import('firebase-admin/app');
const shape = (value) => typeof value === 'function' ? JSON.stringify(value.__endpoint ?? null) : typeof value;
console.log(JSON.stringify({ apps: getApps().length, shapes: Object.fromEntries(Object.keys(m).sort().map((key) => [key, shape(m[key])])) }));
`;

type Shapes = Record<string, string>;
interface Loaded {
  apps: number;
  shapes: Shapes;
}

// These read a public page and never touch Firebase Admin.
const NO_ADMIN = ['fetchLinkMetadata', 'fetchPageContent'];

const load = async (env: Record<string, string>): Promise<Loaded> => {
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
  return JSON.parse(stdout.trim().split('\n').pop() ?? '{}') as Loaded;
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

const { shapes: full } = await load({});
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
    return { name, path, ...(await load({ FUNCTION_TARGET: name })) };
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

const withoutApp = alone.flatMap((result) =>
  result && result.apps === 0 ? [result.name] : [],
);
assert.deepEqual(
  withoutApp.filter((name) => !NO_ADMIN.includes(name)),
  [],
  'these functions load alone without setting up Firebase Admin, so their first request would fail: add the `getApps().length === 0` guard to their module, or to NO_ADMIN here if they never use Admin',
);

const everything = async (label: string, env: Record<string, string>) => {
  const { shapes } = await load(env);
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
