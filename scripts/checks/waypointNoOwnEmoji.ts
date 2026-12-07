// Run with `npm run check:waypoint-no-own-emoji`: Waypoint draws no emoji of its own outside constants.ts (where the closed `easier-planning` branch reads them from).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = 'src/apps/waypoint';
const ALLOWED_FILES = new Set([join(ROOT, 'constants.ts')]);
// Typographic marks, not emoji: a tick, a cross, a copyright or trademark sign.
const TYPOGRAPHIC = new Set(['✓', '✔', '✕', '✖', '©', '®', '™']);
const EMOJI = /\p{Extended_Pictographic}|\p{Emoji_Presentation}/gu;

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });

const findings = listFiles(ROOT)
  .filter((path) => !ALLOWED_FILES.has(path))
  .flatMap((path) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .flatMap((line, index) => {
        const found = (line.match(EMOJI) ?? []).filter(
          (glyph) => !TYPOGRAPHIC.has(glyph),
        );
        return found.length > 0
          ? [`${relative('.', path)}:${index + 1}: ${found.join(' ')}`]
          : [];
      }),
  );

if (findings.length > 0) {
  console.error(
    `Waypoint's own emoji belong in constants.ts, drawn through WaypointMark or the marks in marks.ts:\n${findings.join('\n')}`,
  );
  process.exit(1);
}
console.log('waypoint-no-own-emoji: ok');
