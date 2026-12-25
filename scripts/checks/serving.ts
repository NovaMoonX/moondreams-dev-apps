import { readFileSync } from 'node:fs';
import { minimatch } from 'minimatch';

import { APP_REGISTRY, getAppPlatforms } from '../../src/lib/app/app.registry';
import { PRERENDERED_PAGES } from '../../src/prerender/pages';
import { appBannerPath, hashOf, publicPictureAddress, readPictureVersions, withPictureVersions } from '../appWiring/pictureAddress';

// A missing build file answered with the page (200, text/html) is stored by the edge and the browser under the
// file's name, and a screen can't load until that copy expires. This holds the hosting rewrite and the worker to a
// real 404 kept nowhere, hashed files kept for good, and the page and service worker re-checked on every load.
// With --live <origin> it asks the deployed site the same questions. Pages that must read without scripts
// (src/prerender/pages.ts) are served from their own prerendered file, and live, their HTML holds their words.
// A chat app asking for an app's page gets that app's own preview, with its banner at the current picture's address, and the tab and
// home-screen icons are at theirs.

const failures: string[] = [];
const expect = (isTrue: boolean, message: string) => {
  if (!isTrue) failures.push(message);
};

type Rewrite = { source?: string; regex?: string; destination?: string };
const hosting = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting as { rewrites?: Rewrite[] };
const isRewritten = (path: string) =>
  (hosting.rewrites ?? []).some(({ source, regex }) =>
    source ? minimatch(path, source, { dot: true }) : regex ? new RegExp(regex).test(path) : false,
  );
expect(!isRewritten('/assets/RunwayPage-abc123.js'), 'firebase.json sends a missing /assets/ file to the page');
expect(!isRewritten('/assets/index-abc123.css'), 'firebase.json sends a missing /assets/ stylesheet to the page');
expect(isRewritten('/runway'), 'firebase.json no longer sends app paths to the page');
expect(isRewritten('/runway/plan/abc'), 'firebase.json no longer sends deep app paths to the page');
PRERENDERED_PAGES.forEach(({ path, file }) => {
  const first = (hosting.rewrites ?? []).find(({ source, regex }) =>
    source ? minimatch(path, source, { dot: true }) : regex ? new RegExp(regex).test(path) : false,
  );
  expect(
    first?.destination === `/${file}`,
    `firebase.json serves ${first?.destination ?? 'nothing'} for ${path}, not its prerendered /${file}`,
  );
});

type Script = (url: URL, init?: RequestInit) => Response;
const respond = (body: string, type: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': type, 'cache-control': 'max-age=3600' } });

const LINK_PREVIEW_AGENT = 'Moondreams preview check (reads pages like WhatsApp)';
const metaPattern = (property: string) => new RegExp(`(<meta\\s+property="${property}"\\s+content=")([^"]*)(")`);
const readMeta = (html: string, property: string) => html.match(metaPattern(property))?.[2] ?? null;
const pictureVersions = readPictureVersions();
const bannerAddress = (id: string) => publicPictureAddress(appBannerPath(id), pictureVersions);
const PREVIEWED_APPS = APP_REGISTRY.filter((app) => app.productPage || getAppPlatforms(app).includes('web'));
const previewProblems = (html: string, app: { id: string; path: string }) => {
  const address = bannerAddress(app.id);
  return ['og:image', 'twitter:image']
    .filter((property) => readMeta(html, property) !== address)
    .map((property) => `${app.path} previews with ${property} ${readMeta(html, property)}, not ${address}`);
};

type Handler = { element: (element: { setAttribute: (name: string, value: string) => void }) => void };
type Rule = { selector: string; handler: Handler };
// Stands in for Cloudflare's HTMLRewriter, for the one kind of selector the worker uses, on the page's real head.
class FakeRewriter {
  rules: Rule[] = [];
  on(selector: string, handler: Handler) {
    this.rules = [...this.rules, { selector, handler }];
    return this;
  }
  transform() {
    const page = readFileSync('index.html', 'utf8');
    const html = this.rules.reduce((text, { selector, handler }) => {
      const property = selector.match(/^meta\[property="([^"]+)"\]$/)?.[1];
      if (!property || !metaPattern(property).test(text)) {
        failures.push(`worker: ${selector} matches nothing in index.html, so previews never get it`);
        return text;
      }
      return text.replace(metaPattern(property), (tag, before: string, _old: string, after: string) => {
        const written: Record<string, string> = {};
        handler.element({ setAttribute: (name, value) => Object.assign(written, { [name]: value }) });
        return written.content === undefined ? tag : `${before}${written.content}${after}`;
      });
    }, page);
    return respond(html, 'text/html');
  }
}

const checkWorker = async () => {
  const state: { script: Script } = { script: () => respond('', 'text/plain') };
  Object.assign(globalThis, {
    HTMLRewriter: FakeRewriter,
    fetch: async (request: Request, init?: RequestInit) => state.script(new URL(request.url), init),
  });
  const workerPath = '../../cloudflare-worker.js';
  const worker = (await import(workerPath)).default as {
    fetch: (request: Request) => Promise<Response>;
  };
  const run = async (path: string, script: Script, agent = 'Chrome') => {
    state.script = script;
    return worker.fetch(new Request(`https://apps.example${path}`, { headers: { 'user-agent': agent } }));
  };

  const file = await run('/assets/a-1.js', () => respond('js', 'text/javascript'));
  expect(file.status === 200, 'worker: a build file is not served');
  expect(/immutable/.test(file.headers.get('cache-control') ?? ''), 'worker: a build file is not kept as immutable');

  const stored = await run('/assets/a-2.js', (_url, init) =>
    init?.cache === 'no-store' ? respond('js', 'text/javascript') : respond('<html>', 'text/html'),
  );
  expect(stored.status === 200, 'worker: a page the edge stored under a file name is not fetched past');

  const missing = await run('/assets/gone-3.js', () => respond('<html>', 'text/html'));
  expect(missing.status === 404, 'worker: a missing build file is not a 404');
  expect(missing.headers.get('cache-control') === 'no-store', 'worker: a missing build file may be cached');

  const revalidated = await run('/assets/a-4.js', () => new Response(null, { status: 304 }));
  expect(revalidated.status === 304, 'worker: a revalidated build file (304) is not passed through');

  const serverError = await run('/assets/a-5.js', () => respond('down', 'text/plain', 503));
  expect(serverError.status === 503, 'worker: a server error on a build file is hidden');

  const page = await run('/runway', () => respond('<html>', 'text/html'));
  expect(page.headers.get('cache-control') === 'no-cache', 'worker: the page may be kept without re-checking');

  const serviceWorker = await run('/sw.js', () => respond('sw', 'text/javascript'));
  expect(serviceWorker.headers.get('cache-control') === 'no-cache', 'worker: sw.js may be kept without re-checking');

  const previews = await Promise.all(
    PREVIEWED_APPS.map(async (app) => {
      const preview = await run(app.path, () => respond('<html>', 'text/html'), LINK_PREVIEW_AGENT);
      return previewProblems(await preview.text(), app);
    }),
  );
  failures.push(...previews.flat().map((problem) => `worker: ${problem}`));
};

const fetchForPreview = (address: string) =>
  fetch(address, { headers: { 'user-agent': LINK_PREVIEW_AGENT } }).catch((error: Error) => `${address} couldn't be read: ${error.message}`);

const readLivePreview = async (origin: string, app: { id: string; path: string }) => {
  const page = await fetchForPreview(`${origin}${app.path}`);
  if (typeof page === 'string') return [page];
  if (!page.ok) return [`${app.path} answered ${page.status} to a chat app, so its preview couldn't be read`];
  return previewProblems(await page.text(), app);
};

const readLivePicture = async (address: string) => {
  const picture = await fetchForPreview(address);
  if (typeof picture === 'string') return [picture];
  if (!picture.ok) return [`${address} answered ${picture.status}`];
  const isCurrent = address.endsWith(`?v=${hashOf(new Uint8Array(await picture.arrayBuffer()))}`);
  return isCurrent ? [] : [`${address} isn't the current picture`];
};

// Read from Hosting, past any change Cloudflare makes to a picture on its way.
const HOSTING = 'https://moondreams-dev-apps.web.app';
// The tab and home-screen icons: the build versions them, so the live page and manifest hold the source's own, versioned.
const readLiveIcons = async (origin: string, page: string, source: string) => {
  const wanted = Array.from(
    withPictureVersions(readFileSync(source, 'utf8'), pictureVersions).matchAll(/["'](\/[\w./-]+\?v=\w+)["']/g),
    (match) => match[1],
  );
  const served = await fetchForPreview(`${origin}${page}`);
  if (typeof served === 'string') return [served];
  const text = await served.text();
  const missing = wanted.filter((path) => !text.includes(path)).map((path) => `${page} doesn't name ${path}`);
  const pictures = await Promise.all(wanted.map((path) => readLivePicture(`${HOSTING}${path}`)));
  return [...missing, ...pictures.flat()];
};

// A worker deployed seconds ago reaches every Cloudflare location within about a minute.
const PREVIEW_TRIES = 7;
const readLivePreviews = async (origin: string, triesLeft = PREVIEW_TRIES): Promise<string[]> => {
  const found = await Promise.all(
    [
      ...PREVIEWED_APPS.flatMap((app) => [readLivePreview(origin, app), readLivePicture(bannerAddress(app.id))]),
      readLiveIcons(origin, '/', 'index.html'),
      readLiveIcons(origin, '/manifest-main.json', 'public/manifest-main.json'),
    ],
  );
  const problems = found.flat();
  if (problems.length === 0 || triesLeft <= 1) return problems;
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  return readLivePreviews(origin, triesLeft - 1);
};

const checkLive = async (origin: string) => {
  const missing = await fetch(`${origin}/assets/serving-check-missing-${Date.now()}.js`);
  expect(missing.status === 404, `live: a missing build file answers ${missing.status}, not 404`);
  expect(
    !(missing.headers.get('content-type') ?? '').includes('text/html'),
    'live: a missing build file is answered with the page',
  );
  expect(
    /no-store/.test(missing.headers.get('cache-control') ?? ''),
    `live: a missing build file is cached (${missing.headers.get('cache-control')})`,
  );

  const page = await fetch(`${origin}/runway`);
  expect(
    /no-cache/.test(page.headers.get('cache-control') ?? ''),
    `live: the page is kept without re-checking (${page.headers.get('cache-control')})`,
  );
  const sw = await fetch(`${origin}/sw.js`);
  expect(
    /no-cache/.test(sw.headers.get('cache-control') ?? ''),
    `live: sw.js is kept without re-checking (${sw.headers.get('cache-control')})`,
  );

  const version = await fetch(`${origin}/version.json`);
  const body = (await version.json().catch(() => null)) as { version?: unknown } | null;
  expect(typeof body?.version === 'string', 'live: version.json names no version, so no page can tell it is out of date');
  expect(
    /no-cache/.test(version.headers.get('cache-control') ?? ''),
    `live: version.json is kept without re-checking (${version.headers.get('cache-control')})`,
  );

  await Promise.all(
    PRERENDERED_PAGES.map(async ({ path, mustSay }) => {
      const response = await fetch(`${origin}${path}`);
      const words = (await response.text())
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#x27;|&apos;/g, "'")
        .replace(/\s+/g, ' ');
      mustSay
        .filter((phrase) => !words.includes(phrase))
        .forEach((phrase) => failures.push(`live: ${path} without scripts doesn't say "${phrase}"`));
    }),
  );

  failures.push(...(await readLivePreviews(origin)).map((problem) => `live: ${problem}`));

  const entry = (await page.text()).match(/\/assets\/index-[\w-]+\.js/)?.[0];
  expect(Boolean(entry), 'live: the page names no entry file');
  if (entry) {
    const file = await fetch(`${origin}${entry}`);
    expect(file.status === 200, `live: the entry file answers ${file.status}`);
    expect(/javascript/.test(file.headers.get('content-type') ?? ''), 'live: the entry file is not JavaScript');
  }
};

const liveIndex = process.argv.indexOf('--live');
await (liveIndex >= 0 ? checkLive(process.argv[liveIndex + 1]) : checkWorker());

if (failures.length > 0) {
  console.error([...new Set(failures)].map((failure) => `✗ ${failure}`).join('\n'));
  process.exit(1);
}
console.log(liveIndex >= 0 ? 'Live serving OK.' : 'Serving rules OK: missing files are 404s kept nowhere, and each app previews with its current banner.');
