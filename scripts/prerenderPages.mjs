// Renders the site's public pages that must read without scripts (src/prerender/waybiPages.tsx) into dist/, after
// `vite build`. Each file is dist/index.html with the page's own title and description and the page's HTML inside
// #root, plus the page's stylesheet, so a reader without scripts sees the same page. firebase.json serves each file
// for its path; the app then starts as usual and draws the same page. Fails when a page is missing any of its words.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, loadConfigFromFile } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const out = path.join(root, 'node_modules/.cache/prerender');
const alias = Object.fromEntries(
  ['apps', 'components', 'contexts', 'hooks', 'lib', 'routes', 'screens', 'store', 'styles', 'ui', 'utils'].map(
    (name) => [`@${name}`, path.join(root, 'src', name)],
  ),
);

rmSync(out, { recursive: true, force: true });
const site = await loadConfigFromFile({ command: 'build', mode: 'production' }, path.join(root, 'vite.config.ts'));
const pictures = site.config.plugins.flat().find((plugin) => plugin?.name === 'picture-addresses');
await build({
  configFile: false,
  define: pictures.config().define,
  root,
  logLevel: 'warn',
  resolve: { alias: { ...alias, '@shared': path.join(root, 'packages/shared/src'), '@': path.join(root, 'src') } },
  ssr: { noExternal: ['@moondreamsdev/dreamer-ui'] },
  build: { ssr: 'src/prerender/waybiPages.tsx', outDir: out, emptyOutDir: true, copyPublicDir: false },
});
const { PAGES, render } = await import(pathToFileURL(path.join(out, 'waybiPages.js')).href);

const shell = readFileSync(path.join(dist, 'index.html'), 'utf8');
const stylesheets = readdirSync(path.join(dist, 'assets')).filter((file) => file.endsWith('.css'));
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const textOf = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'");

const failures = [];
for (const page of PAGES) {
  const body = render(page);
  // The stylesheet the app loads with these pages (it carries their own class names).
  const ownStyles = stylesheets.filter((file) =>
    readFileSync(path.join(dist, 'assets', file), 'utf8').includes('.waybi-page'),
  );
  if (ownStyles.length === 0) failures.push(`${page.path}: no stylesheet in dist/assets carries .waybi-page`);
  const url = `https://apps.moondreams.dev${page.path}`;
  let html = shell
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(page.title)}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${escape(page.description)}$2`)
    .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/, `$1${url}$2`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${escape(page.title)}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${escape(page.description)}$2`)
    .replace(
      '</head>',
      `${ownStyles.map((file) => `    <link rel="stylesheet" href="/assets/${file}" />`).join('\n')}\n  </head>`,
    )
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  const words = textOf(html).replace(/\s+/g, ' ');
  page.mustSay
    .filter((phrase) => !words.includes(phrase))
    .forEach((phrase) => failures.push(`${page.path}: the HTML doesn't say "${phrase}"`));
  if (html === shell || !html.includes(`<title>${escape(page.title)}</title>`))
    failures.push(`${page.path}: the page's title or body didn't go into index.html`);
  mkdirSync(path.dirname(path.join(dist, page.file)), { recursive: true });
  writeFileSync(path.join(dist, page.file), html);
}
if (failures.length > 0) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'));
  process.exit(1);
}
console.log(`Prerendered ${PAGES.map((page) => page.path).join(', ')}`);
