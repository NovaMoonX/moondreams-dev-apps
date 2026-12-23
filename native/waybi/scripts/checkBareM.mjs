// Fails when src/ puts a bare "m" after a number ("20 m", `${n}m`, or {n} m in JSX text): the owner read "Within 20 m"
// as minutes or miles (Dec 22). Distances go through formatDistance or formatAccuracy and minutes through formatMinutes
// (src/lib/units.ts), the one place allowed to write meters. Run: npm run -s units:check
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { bareMHits } from './bareM.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'src');
const ALLOWED = new Set(['src/lib/units.ts']);
// Hits already on main in a file another lane owns, until it moves them onto formatAccuracy. More than these fails.
const KNOWN = { 'src/app/tracking.tsx': 2 };

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });

const findings = files(SRC)
  .map((path) => relative(ROOT, path))
  .filter((path) => !ALLOWED.has(path))
  .flatMap((path) => {
    const text = readFileSync(join(ROOT, path), 'utf8');
    const hits = bareMHits(text).map(
      (hit) => `${path}:${text.slice(0, hit.index).split('\n').length}: ${hit.text.slice(0, 80)}`,
    );
    return hits.length > (KNOWN[path] ?? 0) ? hits : [];
  });

if (findings.length > 0) {
  console.error(
    'A bare "m" after a number reads as minutes or miles. Use formatDistance, formatAccuracy or formatMinutes:',
  );
  findings.forEach((finding) => console.error(`  ${finding}`));
  process.exit(1);
}
console.log('No bare "m" after a number in src/');
