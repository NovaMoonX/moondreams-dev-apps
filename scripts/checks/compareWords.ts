import { readdirSync, readFileSync } from 'node:fs';

const FOLDER = new URL('../../src/lib/compare/', import.meta.url);
const APP_WORDS = /stay|trip|night|member|waypoint|airbnb/i;

const files = readdirSync(FOLDER, { recursive: true })
  .map(String)
  .filter((name) => /\.tsx?$/.test(name));

if (files.length === 0) {
  console.error('compareWords: no files found under src/lib/compare/');
  process.exit(1);
}

const hits = files.flatMap((name) =>
  readFileSync(new URL(name, FOLDER), 'utf8')
    .split('\n')
    .flatMap((line, index) =>
      APP_WORDS.test(line)
        ? [`src/lib/compare/${name}:${index + 1}: ${line.trim()}`]
        : [],
    ),
);

if (hits.length > 0) {
  console.error(
    "compareWords: the shared compare module carries no one app's words:",
  );
  hits.forEach((hit) => console.error(`  ${hit}`));
  process.exit(1);
}

console.log(`compareWords: ${files.length} files carry no one app's words`);
