import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

// Every offer to update shows at the same moment, and one tap on either lands on the version the site serves, however many
// releases went out since, and is not offered again. Three real builds behind a real service worker; needs Playwright's Chromium.
interface Locator {
  isVisible: () => Promise<boolean>;
  click: () => Promise<void>;
}
interface Page {
  on: (event: 'pageerror', handler: (error: Error) => void) => void;
  goto: (url: string) => Promise<unknown>;
  screenshot: (options: { path: string }) => Promise<unknown>;
  waitForTimeout: (ms: number) => Promise<void>;
  waitForFunction: (
    fn: (arg: string) => unknown,
    arg: string,
    options: { timeout: number },
  ) => Promise<unknown>;
  evaluate: <T, A = undefined>(fn: (arg: A) => T | Promise<T>, arg?: A) => Promise<T>;
  locator: (selector: string) => Locator;
}
interface Context {
  newPage: () => Promise<Page>;
  addInitScript: (script: { content: string }) => Promise<void>;
  close: () => Promise<void>;
}

const require = createRequire(import.meta.url);
const { chromium } = require('playwright') as {
  chromium: {
    launch: () => Promise<{
      newContext: (options: object) => Promise<Context>;
      close: () => Promise<void>;
    }>;
  };
};

// Stand-in Firebase settings, so a session's own keys never decide whether the app boots; emulator mode keeps it off the real project.
const buildEnv = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('VITE_')),
  ),
  VITE_USE_FIREBASE_EMULATORS: 'true',
  VITE_FIREBASE_API_KEY: 'check-api-key',
  VITE_FIREBASE_AUTH_DOMAIN_CUSTOM: 'localhost',
  VITE_FIREBASE_PROJECT_ID: 'demo-app-update',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-app-update.appspot.com',
  VITE_FIREBASE_DATABASE_URL: 'http://localhost:9000?ns=demo-app-update',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '0',
  VITE_FIREBASE_APP_ID: '1:0:web:0',
};
const VERSIONS = ['1.0.0', '1.1.0', '1.2.0'] as const;
type Version = (typeof VERSIONS)[number];

const root = await mkdtemp(path.join(tmpdir(), 'app-update-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
const build = (version: Version) =>
  promisify(execFile)(
    'npx',
    ['vite', 'build', '--outDir', path.join(root, version), '--emptyOutDir', '--logLevel', 'error'],
    { env: { ...buildEnv, SITE_VERSION: version } },
  );
await Promise.all(VERSIONS.map(build));

const types: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

// One origin per walk, each with its own release line, so they run side by side.
const openSite = async () => {
  const site = {
    live: VERSIONS[0] as Version,
    held: null as string | null,
    isCutOff: false,
    arePicturesOut: false,
    release: () => undefined as void,
  };
  const gate = new Promise<void>((resolve) => {
    site.release = resolve;
  });
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://local').pathname;
    if (site.isCutOff && ['/sw.js', '/index.html'].includes(pathname)) return response.destroy();
    if (site.arePicturesOut && /\.(svg|png)$/.test(pathname)) return response.destroy();
    if (site.held && pathname.endsWith(site.held)) await gate;
    const dir = path.join(root, site.live);
    const send = (body: Buffer, type: string, status = 200) => {
      response.writeHead(status, {
        'content-type': type,
        'cache-control': pathname.startsWith('/assets/') ? 'max-age=3600' : 'no-cache',
      });
      response.end(body);
    };
    const file = await readFile(path.join(dir, pathname)).catch(() => null);
    if (file) return send(file, types[path.extname(pathname)] ?? 'application/octet-stream');
    if (pathname.startsWith('/assets/')) return send(Buffer.from('Not found'), 'text/plain', 404);
    return send(await readFile(path.join(dir, 'index.html')), 'text/html');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { site, origin: `http://127.0.0.1:${port}`, close: () => server.close() };
};

const browser = await chromium.launch();
const failures: string[] = [];
const report = (label: string, isRight: boolean, note: string) => {
  if (!isRight) failures.push(`${label}: ${note}`);
  console.log(`${isRight ? 'ok  ' : 'FAIL'} ${label}${isRight ? '' : ` (${note})`}`);
};

// The page itself waits up to 20 seconds for a slow download.
const LONG = { timeout: 30000 };
const strip = (page: Page) => page.locator('div[aria-live=polite].fixed.top-0.h-9 button');
const account = (page: Page) => page.locator('span > button');
// The strip is always mounted and slides, so what counts is whether it is on screen.
const readOffers = async (page: Page) => {
  const isStripUp = await page.evaluate(
    () => document.documentElement.dataset.siteBanner === 'true',
  );
  const isStripThere = await strip(page).isVisible();
  const isAccountThere = await account(page).isVisible();
  return { strip: isStripUp && isStripThere, account: isAccountThere };
};
// The first version on the page is the one running; the offer under it names the newer one.
const readRunningVersion = (page: Page) =>
  page.evaluate(() => /Version (\d+\.\d+\.\d+)/.exec(document.body.innerText)?.[1] ?? null);
const waitForVersion = (page: Page, version: Version) =>
  page.waitForFunction(
    (wanted) => /Version (\d+\.\d+\.\d+)/.exec(document.body?.innerText ?? '')?.[1] === wanted,
    version,
    LONG,
  );
const waitForButton = (page: Page, name: string) =>
  page.waitForFunction(
    (wanted) =>
      Array.from(document.querySelectorAll('button')).some(
        (button) => button.textContent?.trim() === wanted,
      ) && document.documentElement.dataset.siteBanner === 'true',
    name,
    LONG,
  );
const comeBack = (page: Page) =>
  page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
// Counted from the moment the page starts, since a listener added later can miss it. The browser holds a downloaded
// worker back while the old one still answers requests, which a busy machine can stretch past any wait: that is a new
// worker too, and the tap has to reach the newest version from there as well.
const waitForNewWorker = async (page: Page) => {
  const hasTakenOver = await page
    .waitForFunction(() => document.documentElement.dataset.tookOver === 'true', '', { timeout: 15000 })
    .then(
      () => true,
      () => false,
    );
  if (hasTakenOver) return;
  const isDownloaded = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.waiting?.state === 'installed';
  });
  if (!isDownloaded) throw new Error('No new worker finished downloading in 15 seconds');
  console.log('     (the new worker is downloaded and still waiting its turn)');
};

// Text, not a function: the runner wraps named functions in a helper the page doesn't have.
const STANDALONE = `{
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) =>
    query.includes('display-mode: standalone') ? real('all') : real(query);
  let isClaimed = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (isClaimed) document.documentElement.dataset.tookOver = 'true';
    isClaimed = true;
  });
}`;

// Where each walk is, so a walk that never ends says what it was waiting on (#1940's runs hung twice, once for three
// hours, in "two releases, then one tap in the account view", with no word of where).
const stepOf = new Map<string, string>();
const WALK_LIMIT_MS = 3 * 60 * 1000;
const withLimit = <T>(work: Promise<T>, ms: number, what: string) =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${what} took over ${Math.round(ms / 1000)} seconds`)), ms).unref()),
  ]);

const walk = async (
  label: string,
  steps: (
    page: Page,
    site: Awaited<ReturnType<typeof openSite>>['site'],
    at: (step: string) => void,
  ) => Promise<void>,
) => {
  const at = (step: string) => stepOf.set(label, step);
  at('opening the site');
  const { site, origin, close } = await openSite();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // As the installed app sees itself.
  await context.addInitScript({ content: STANDALONE });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(`${origin}/waypoint`);
    await waitForVersion(page, '1.0.0');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), '', LONG);
    at('the walk itself');
    await withLimit(steps(page, site, at), WALK_LIMIT_MS, `the step "${stepOf.get(label)}"`).catch((error: unknown) => {
      throw new Error(String(error).includes('took over') ? `stopped waiting at "${stepOf.get(label)}": ${String(error)}` : String(error));
    });
  } catch (error) {
    const text = await page.evaluate(() => document.body.innerText.slice(0, 160)).catch(() => '');
    const running = await readRunningVersion(page).catch(() => null);
    report(label, false, `on ${running}: ${String(error).split('\n')[0]} | ${text.replace(/\s+/g, ' ')} | ${errors.slice(0, 2).join('; ')}`);
  } finally {
    stepOf.delete(label);
    site.release();
    await withLimit(context.close(), 20000, 'closing the browser page').catch((error: unknown) => console.log(`     (${String(error)})`));
    close();
  }
};
// The whole check gets 10 minutes, then names every walk still going and the step it was on.
setTimeout(() => {
  const left = Array.from(stepOf, ([label, step]) => `${label}: waiting at "${step}"`);
  console.error(`app-update hadn't finished after 10 minutes.\n${left.join('\n') || 'No walk was still going: building or closing the browser.'}`);
  process.exit(1);
}, 10 * 60 * 1000).unref();

const expectSettledOn = async (label: string, page: Page, version: Version) => {
  await waitForVersion(page, version);
  // Long enough for a repeat offer to show: the page's own check, and any worker still on its way.
  await page.waitForTimeout(6000);
  const offers = await readOffers(page);
  const running = await readRunningVersion(page);
  report(
    label,
    running === version && !offers.strip && !offers.account,
    JSON.stringify({ running, offers }),
  );
};

const shots = process.env.SHOTS_DIR;

// A pull to refresh and a crash's Restart are not offers: with the newest version out of reach they reload what they have.
const checkPlainReload = async () => {
  const seen = { reloads: 0 };
  Object.assign(globalThis, {
    window: { location: { reload: () => (seen.reloads += 1) }, setTimeout, sessionStorage: undefined },
    document: { addEventListener: () => undefined },
    fetch: () => Promise.reject(new TypeError('Failed to fetch')),
  });
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const { noteNewBuild, reloadPage, updateToLatest } = await import('../../src/lib/app/appUpdate');
  const { holdUnsavedWork } = await import('../../src/lib/app/unsavedWork');
  await noteNewBuild();
  const problem = await updateToLatest();
  const afterOffer = seen.reloads;
  await reloadPage();
  report(
    'the newest version out of reach: an offer stays put, a plain restart still reloads',
    problem === 'unreachable' && afterOffer === 0 && seen.reloads === 1,
    JSON.stringify({ problem, afterOffer, reloads: seen.reloads }),
  );
  const refresh = reloadPage();
  const release = holdUnsavedWork();
  await refresh;
  release();
  report('something typed while a refresh waits: nothing reloads over it', seen.reloads === 1, `reloads ${seen.reloads}`);
};

// Chrome downloads an installed site's icons again only when their addresses change, so the build has to version them all.
const checkIconAddresses = async () => {
  const texts = await Promise.all(
    ['index.html', 'manifest-main.json'].map((file) => readFile(path.join(root, VERSIONS[0], file), 'utf8')),
  );
  const icons = Array.from(texts.join('\n').matchAll(/"(\/[\w./-]+\.(?:svg|png))(\?v=\w{8})?"/g));
  const plain = icons.filter(([, , version]) => version === undefined).map(([, icon]) => icon);
  report('the tab and home-screen icons carry versions', icons.length >= 7 && plain.length === 0, JSON.stringify({ found: icons.length, plain }));
};

const tapAfterTwoReleases = (place: 'strip' | 'account view') => {
  const label = `two releases, then one tap in the ${place}: lands on the newest and is not offered again`;
  return walk(label, async (page, site, at) => {
    // A check already under way when the release lands can miss it, as in life; the next one finds it.
    const takeover = waitForNewWorker(page);
    site.live = '1.1.0';
    at('coming back to the page twice');
    await comeBack(page);
    await page.waitForTimeout(1500);
    await comeBack(page);
    at('the new worker taking over');
    await takeover;
    at('the Update button');
    await waitForButton(page, 'Update');
    site.live = '1.2.0';
    at(`the tap in the ${place}`);
    await (place === 'strip' ? strip(page) : account(page)).click();
    at('settling on 1.2.0');
    await expectSettledOn(label, page, '1.2.0');
  });
};

// Every file of the release but one downloads; that one hangs, as on a poor connection.
const findHeldFile = async () => {
  const names = await readdir(path.join(root, '1.1.0', 'assets'));
  return names.find((name) => /^Helm-.*\.js$/.test(name)) ?? null;
};
const held = await findHeldFile();

try {
  await checkPlainReload();
  await checkIconAddresses();
  await Promise.all([
    walk('an app logo at its versioned address opens with no connection, from the installed files', async (page, site) => {
      const label = 'an app logo at its versioned address opens with no connection, from the installed files';
      const address = await page.evaluate(
        () =>
          Array.from(document.querySelectorAll('link[rel="icon"]'), (icon) => icon.getAttribute('href') ?? '').find(
            (href) => href.startsWith('/logos/by-app/'),
          ) ?? null,
      );
      site.arePicturesOut = true;
      const type = await page.evaluate(
        (path) => fetch(path ?? '').then((answer) => answer.headers.get('content-type'), () => 'failed'),
        address,
      );
      report(label, /\?v=\w{8}$/.test(address ?? '') && type === 'image/svg+xml', JSON.stringify({ address, type }));
    }),
    walk('a release: both offers show together, before it has downloaded', async (page, site) => {
      site.held = held;
      site.live = '1.1.0';
      await comeBack(page);
      const deadline = Date.now() + 15000;
      const seen: string[] = [];
      while (Date.now() < deadline && seen.at(-1) !== 'true,true') {
        const { strip: isStrip, account: isAccount } = await readOffers(page);
        seen.push(`${isStrip},${isAccount}`);
        await page.waitForTimeout(50);
      }
      if (shots) {
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(shots, 'both-offers.png') });
      }
      report(
        'a release: both offers show together, before it has downloaded',
        seen.at(-1) === 'true,true',
        `strip,account ended ${seen.at(-1)}`,
      );
    }),
    tapAfterTwoReleases('strip'),
    tapAfterTwoReleases('account view'),
    walk('a release still downloading: one tap lands on it, and the late worker offers nothing', async (page, site) => {
      site.held = held;
      site.live = '1.1.0';
      await comeBack(page);
      await waitForButton(page, 'Update');
      await strip(page).click();
      if (shots) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(shots, 'updating.png') });
      }
      await waitForVersion(page, '1.1.0');
      const takeover = waitForNewWorker(page);
      site.release();
      await takeover;
      await expectSettledOn(
        'a release still downloading: one tap lands on it, and the late worker offers nothing',
        page,
        '1.1.0',
      );
    }),
    walk('the newest version out of reach: both offers say so, and the next tap lands on it', async (page, site) => {
      const label = 'the newest version out of reach: both offers say so, and the next tap lands on it';
      site.held = held;
      site.live = '1.1.0';
      await comeBack(page);
      await waitForButton(page, 'Update');
      site.isCutOff = true;
      await strip(page).click();
      await waitForButton(page, 'Try again');
      if (shots) await page.screenshot({ path: path.join(shots, 'out-of-reach.png') });
      const isExplained = await page.evaluate(() =>
        document.body.innerText.includes('Couldn’t update yet. Check your connection'),
      );
      if (!isExplained) return report(label, false, 'the account offer gave no reason');
      site.isCutOff = false;
      site.release();
      await strip(page).click();
      await expectSettledOn(label, page, '1.1.0');
    }),
  ]);
  if (!held) failures.push('The build has no Helm file to hold back, so the slow download was never slow');
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`An offer to update misbehaved:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('app-update: every offer shows together, and one tap reaches the newest version');
process.exit(0);
