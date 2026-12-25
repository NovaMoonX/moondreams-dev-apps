import { readFileSync } from 'node:fs';

// What the store pictures take from the app itself, so they can't say or look like something the app no longer does:
// its colours (native/waybi/global.css) and its words. A word the app has dropped stops the pictures from being made.

export type Mode = 'light' | 'dark';
export type Colours = (token: string) => string;

const css = readFileSync('native/waybi/global.css', 'utf8');
const tokensIn = (block: string) =>
  new Map(Array.from(block.matchAll(/--color-([\w-]+):\s*(#[0-9A-Fa-f]{6})/g), (match) => [match[1], match[2]]));
const always = tokensIn(css.slice(css.indexOf('@theme {'), css.indexOf('@layer theme')));
const inMode = (mode: Mode) => {
  const start = css.indexOf(`@variant ${mode} {`);
  if (start < 0) throw new Error(`native/waybi/global.css has no ${mode} colours`);
  return tokensIn(css.slice(start, css.indexOf('}', start)));
};
const byMode = { light: inMode('light'), dark: inMode('dark') };

/** The app's colours in one mode, by token name (`foreground`, `avatar-1`). */
export const coloursFor =
  (mode: Mode): Colours =>
  (token) => {
    const colour = byMode[mode].get(token) ?? always.get(token);
    if (!colour) throw new Error(`native/waybi/global.css has no --color-${token}`);
    return colour;
  };

const files = new Map<string, string>();
const plain = (source: string) =>
  source
    .replace(/&apos;/g, "'")
    .replace(/\\'/g, "'")
    .replace(/\s+/g, ' ')
    // How a tag's words are laid out over lines doesn't change what the app says.
    .replace(/\s*([<>])\s*/g, '$1');
const readPlain = (path: string) => {
  const known = files.get(path);
  if (known !== undefined) return known;
  const text = plain(readFileSync(path, 'utf8'));
  files.set(path, text);
  return text;
};

/** Words as they stand in one of the app's files; throws once that file no longer has them. */
export function fromApp(file: string, words: string): string {
  const path = file.startsWith('functions/') ? file : `native/waybi/src/${file}`;
  if (!readPlain(path).includes(plain(words)))
    throw new Error(
      `${path} no longer says "${words}". Give the store picture today's words (scripts/waybi/storePictures/screens.ts).`,
    );
  return words;
}

/**
 * A button's or label's whole words, between its tags. The count matters where a file says the same words twice: one of
 * two **Go to the map** buttons renamed is a changed screen, though the words are still in the file.
 */
export function labelFrom(file: string, words: string, times = 1): string {
  fromApp(file, `>${words}<`);
  const found = readPlain(`native/waybi/src/${file}`).split(`>${words}<`).length - 1;
  if (found !== times)
    throw new Error(
      `native/waybi/src/${file} says "${words}" ${found} times, not ${times}. Check the screen the store picture draws.`,
    );
  return words;
}

/** The tabs people see, in order: the ones the app doesn't hide (`href: null`). */
export const visibleTabs = (): string[] =>
  readPlain('native/waybi/src/app/(tabs)/_layout.tsx')
    .split('<Tabs.Screen')
    .slice(1)
    .filter((tab) => !tab.includes('href: null'))
    .flatMap((tab) => /title: '([^']+)'/.exec(tab)?.[1] ?? []);
