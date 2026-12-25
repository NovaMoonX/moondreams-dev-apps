import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Browsers, phones and chat apps keep a picture by its address, so a picture swapped under the same one keeps showing
// the old one. Every address of a picture in public/ therefore ends in the picture's own hash (docs/conventions/brand.md
// "A new picture gets a new address"): the build adds it inside the site, and it is written out where another service reads it.

const PICTURE = String.raw`\.(?:svg|png|webp|avif|gif|jpe?g|ico)`;
const SITES = String.raw`https://(?:moondreams-dev-apps\.web\.app|apps\.moondreams\.dev)`;
/** The places that can name a picture for another service, which the site's build doesn't rewrite. */
const WRITTEN_OUT = ['index.html', 'cloudflare-worker.js', 'src', 'functions/src', 'workers', 'packages', 'native', 'public'];

export const hashOf = (picture: Uint8Array) => createHash('sha256').update(picture).digest('hex').slice(0, 8);

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );

/** Every picture under `public/` by its address on the site, with the hash of what it shows. */
export const readPictureVersions = (publicDir = 'public'): Record<string, string> =>
  Object.fromEntries(
    listFiles(publicDir)
      .filter((file) => new RegExp(`${PICTURE}$`).test(file))
      .map((file) => [`/${relative(publicDir, file).split(sep).join('/')}`, hashOf(readFileSync(file))]),
  );

/** A text's root-relative picture addresses in quotes (`href="/logos/x.png"`), each with its picture's version. An unknown picture throws, so a page never links a missing one. */
export const withPictureVersions = (text: string, versions: Record<string, string>) =>
  text.replace(new RegExp(`(["'])(/[\\w./-]+${PICTURE})\\1`, 'g'), (_match, quote: string, path: string) => {
    if (versions[path] === undefined) throw new Error(`${path} is not a picture in public/`);
    return `${quote}${path}?v=${versions[path]}${quote}`;
  });

export const appBannerPath = (id: string) => `/banners/by-app/banner-${id}.png`;

/** The full address another service is given for a picture. */
export const publicPictureAddress = (path: string, versions: Record<string, string>) =>
  `https://moondreams-dev-apps.web.app${path}?v=${versions[path]}`;

const fullAddress = () => new RegExp(`(${SITES}(/[\\w./-]+${PICTURE}))(\\?v=\\w*)?`, 'g');

/** A text's full addresses of the site's pictures, each with its picture's current version. */
export const withFullAddresses = (text: string, versions: Record<string, string>) =>
  text.replace(fullAddress(), (match, address: string, path: string) =>
    versions[path] === undefined ? match : `${address}?v=${versions[path]}`,
  );

/** Each full address in a text that doesn't lead to a picture as it is now. */
export const staleFullAddresses = (text: string, versions: Record<string, string>) =>
  Array.from(text.matchAll(fullAddress()), ([match, , path]) => ({ match, path })).filter(
    ({ match, path }) => versions[path] === undefined || !match.endsWith(`?v=${versions[path]}`),
  );

const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** Each picture address in code that nothing versions, so it would keep its old picture: a quoted picture file, or anything in the picture folders however it is put together, that is neither handed straight to `pictureAddress` nor a full address. */
export const bareSitePictures = (text: string) => {
  const code = withoutComments(text);
  const isVersioned = (before: string) => /pictureAddress\(\s*['"`]$/.test(before) || new RegExp(`${SITES}$`).test(before);
  const inFolders = Array.from(code.matchAll(/(?<![\w.])\/(?:logos|banners|by-app)\/|(?<=\.(?:app|dev))\/(?:logos|banners|by-app)\//g), ({ index }) => index);
  const quoted = Array.from(code.matchAll(new RegExp(`(?<=['"\`])/[\\w./-]+${PICTURE}(?=['"\`])`, 'g')), ({ index }) => index);
  return [...new Set([...inFolders, ...quoted])]
    .sort((one, other) => one - other)
    .filter((index) => !isVersioned(code.slice(Math.max(0, index - 80), index)))
    .map((index) => code.slice(index).match(/^[^'"`)\s]*/)?.[0] ?? '');
};

/** Each fixed picture address in the site's code that names no file in `public/`. */
export const missingSitePictures = (code: string, versions: Record<string, string>) =>
  Array.from(code.matchAll(new RegExp(`pictureAddress\\(\\s*(['"\`])(/[\\w./-]+${PICTURE})\\1`, 'g')), ([, , path]) => path).filter(
    (path) => versions[path] === undefined,
  );

const readTrackedFiles = (paths: string[]) =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...paths], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\n')
    .filter((file) => /\.(ts|tsx|js|mjs|cjs|json|html|css)$/.test(file) && existsSync(file));

export const listCodeWithFullAddresses = () => readTrackedFiles(WRITTEN_OUT);

/** Gives every full address in the repo its picture's current version, and names the files it changed. */
export const stampPictures = () => {
  const versions = readPictureVersions();
  return listCodeWithFullAddresses().filter((file) => {
    const text = readFileSync(file, 'utf8');
    const stamped = withFullAddresses(text, versions);
    if (stamped === text) return false;
    writeFileSync(file, stamped);
    return true;
  });
};
