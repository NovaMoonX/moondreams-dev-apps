import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import * as copy from '../../packages/shared/src/waybi/copy/index.ts';
import { WAYBI_COPY_FILES } from '../waybi/copyFiles.ts';

// Waybi's shared words have one home, packages/shared/src/waybi/copy, which the app, the web page and the store
// listings read (owner, Dec 22: "ensure no drifting ... not just of the intro text, but of any of our assets, key
// copy"). This fails when:
// - a sentence of the shared copy is written out again anywhere in the code instead of imported,
// - a store field is over its limit, or the tagline over 36 characters,
// - docs/waybi/store-listing.md (the text pasted into the stores and the Drive "listing fields" docs) differs from
//   what the shared copy builds.
// It proves itself first on samples, so a pattern that matches nothing can't pass by reading nothing.

const ROOT = process.cwd();
const SOURCE = 'packages/shared/src/waybi/copy';
/** Where a copy could be written out: the app, the shared phone components, the site and the scripts. */
const PLACES = [
  'index.html',
  'native/waybi/android',
  'native/waybi/ios',
  'public/manifest.json',

  'native/waybi/src',
  'native/waybi/app.config.js',
  'packages/native-ui/src',
  'packages/shared/src',
  'src',
  'scripts',
  'functions/src',
];
const SKIP = new Set([SOURCE, 'scripts/checks/waybiCopy.ts']);
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|json|py|html|xml|plist|strings)$/;
/** Shorter pieces (a chip's name, "Waybi") are too common to tell a copy from a coincidence. */
const MIN = 24;

/** Every string in the shared copy, walking nested objects and lists. */
export function sharedStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [];
  if (Array.isArray(value)) return value.flatMap(sharedStrings);
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(sharedStrings);
  return [];
}

/** Text as a reader sees it: no **bold** marks, straight quotes, one space. */
export function plain(text: string): string {
  return text
    .replace(/\{['"` ]\s*['"`]\}/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/&apos;|&#39;|[‘’]|\\'/g, "'")
    .replace(/&quot;|&#34;|[“”]|\\"/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The sentences of the shared copy long enough to tell a copy from a coincidence. */
export function sentences(texts: string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const line of plain(text).split(/(?<=[.!?:])\s+|\s*•\s*|\n/)) {
      const sentence = line.trim();
      if (sentence.length >= MIN && !/^https?:/.test(sentence)) found.add(sentence);
    }
  }
  return [...found];
}

/**
 * Short pieces that still count: the exact links and address, which a copy would break when they change. (A level's
 * one-word name such as Hidden isn't checked: the word turns up in other sentences.)
 */
export function exactPieces(): string[] {
  return [...Object.values(copy.WAYBI_URLS), copy.WAYBI_SUPPORT_EMAIL].map(plain);
}

/** The shared sentences a file's text writes out again. */
export function copiesIn(source: string, shared: string[]): string[] {
  const text = plain(source);
  return shared.filter((sentence) => text.includes(sentence));
}

function walk(path: string): string[] {
  const full = join(ROOT, path);
  if (!existsSync(full)) return [];
  if (statSync(full).isFile()) return [path];
  return readdirSync(full).flatMap((name) =>
    name === 'node_modules' || name.startsWith('.') ? [] : walk(join(path, name)),
  );
}

function selfTest(shared: string[]): string[] {
  const problems: string[] = [];
  const sample = `const t = '${copy.WAYBI_SUBHEADLINE.replace(/'/g, "\\'")}';`;
  if (copiesIn(sample, shared).length === 0) problems.push('self-test: a copied subheadline was not found');
  if (copiesIn("import { WAYBI_SUBHEADLINE } from '@shared/waybi/copy';", shared).length > 0)
    problems.push('self-test: an import was taken for a copy');
  if (copiesIn("const t = 'Each circle sees as much as you choose: your dot on the map, a notification when you arrive or leave, or a pause while you take a break.';", shared).length === 0)
    problems.push('self-test: a copied sentence on its own was not found');
  if (copiesIn('<p>Only the people you add to a circle can see where you are.</p>', shared).length === 0)
    problems.push('self-test: a copied privacy promise in markup was not found');
  if (copiesIn('<p>Hidden: you still see where your family or friends are, and they don&apos;t see where you are.</p>', shared).length === 0)
    problems.push('self-test: a store line written with an entity was not found');
  if (copiesIn("<a href='https://apps.moondreams.dev/waybi/privacy'>", shared).length === 0)
    problems.push('self-test: a written-out page link was not found');
  return problems;
}

function main() {
  const shared = [...new Set([...sentences(sharedStrings(copy)), ...exactPieces()])];
  const problems = selfTest(shared);

  const files = PLACES.flatMap(walk).filter(
    (file) => CODE.test(file) && ![...SKIP].some((skip) => file === skip || file.startsWith(`${skip}/`)),
  );
  for (const file of files) {
    for (const sentence of copiesIn(readFileSync(join(ROOT, file), 'utf8'), shared)) {
      problems.push(`${file} writes out shared copy instead of importing it from ${SOURCE}: "${sentence}"`);
    }
  }

  const listing = copy.WAYBI_STORE_LISTING;
  const limits = copy.WAYBI_STORE_LIMITS;
  const fields: [string, string, number][] = [
    ['name', listing.name, limits.name],
    ['Play short description', listing.playShortDescription, limits.playShortDescription],
    ['full description', listing.fullDescription, limits.fullDescription],
    ['App Store subtitle', listing.appStoreSubtitle, limits.appStoreSubtitle],
    ['App Store promotional text', listing.appStorePromotionalText, limits.appStorePromotionalText],
    ['App Store keywords', listing.appStoreKeywords, limits.appStoreKeywords],
    ['tagline', copy.WAYBI_TAGLINE, 36],
  ];
  for (const [name, text, limit] of fields) {
    if (text.length > limit) problems.push(`The ${name} is ${text.length} characters, over its ${limit}.`);
  }

  for (const file of WAYBI_COPY_FILES) {
    const full = join(ROOT, file.path);
    if (!existsSync(full) || readFileSync(full, 'utf8') !== file.text) {
      problems.push(`${file.path} is out of date: run npm run make:waybi-copy`);
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(`::error::${problem}`);
    process.exit(1);
  }
  console.log(
    `Waybi copy OK: ${files.length} files hold none of the ${shared.length} shared sentences, the store fields fit, ${WAYBI_COPY_FILES.length} file up to date (${relative(ROOT, join(ROOT, WAYBI_COPY_FILES[0].path))}).`,
  );
}

main();
