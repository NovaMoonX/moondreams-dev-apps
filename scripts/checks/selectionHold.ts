import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// A list people can pick several rows from starts on press and hold as well as its Select chip
// (docs/conventions/design-ux.md "A list that asks the same question on every row can be answered in bulk").
// Every caller of useSelection must reach its `begin`, which starts the mode with the held row ticked.
const ROOT = 'src';

// A picker that is always picking has no mode to start: the file and why.
const ALLOWED: { path: string; reason: string }[] = [];

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });

const callsSelection = (source: string) =>
  /(?<!function )\buseSelection\(/.test(source);
const wiresHold = (source: string) =>
  /\.begin\b|\{[^}]*\bbegin\b[^}]*\}\s*=\s*selection\b/.test(source);

const selfTest = () => {
  const cases: [string, boolean][] = [
    ['const s = useSelection(); s.start();', false],
    ['const s = useSelection(); onHold={() => s.begin([id])}', true],
    ['const selection = useSelection(); const { begin } = selection;', true],
  ];
  const wrong = cases.filter(
    ([source, expected]) =>
      !callsSelection(source) || wiresHold(source) !== expected,
  );
  if (wrong.length > 0)
    throw new Error(`self-test failed: ${wrong.map(([s]) => s).join(' | ')}`);
};

selfTest();
const callers = listFiles(ROOT).filter((path) =>
  callsSelection(readFileSync(path, 'utf8')),
);
if (callers.length === 0)
  throw new Error(
    'No caller of useSelection was found, so this check reads nothing.',
  );
const missing = callers.filter(
  (path) =>
    !wiresHold(readFileSync(path, 'utf8')) &&
    !ALLOWED.some((entry) => entry.path === path),
);
const stale = ALLOWED.filter((entry) => !callers.includes(entry.path));

missing.forEach((path) =>
  console.error(
    `${path}: uses useSelection but never calls its begin(ids), so pressing and holding a row does nothing.`,
  ),
);
stale.forEach((entry) =>
  console.error(`${entry.path}: allowed here but no longer uses useSelection.`),
);
if (missing.length + stale.length > 0) process.exit(1);
console.log(`Press and hold starts selecting in all ${callers.length} lists.`);
