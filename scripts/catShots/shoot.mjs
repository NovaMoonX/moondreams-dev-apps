// Throwaway: draws the 9 Lives cat screens from a "before" and an "after" checkout with made-up cats, compares them
// pixel by pixel, and prints the pictures into the log. Never merged.
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import { build } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const names = ['apps', 'components', 'contexts', 'hooks', 'lib', 'routes', 'screens', 'store', 'styles', 'ui', 'utils'];
const env = {
  VITE_FIREBASE_API_KEY: 'check-api-key',
  VITE_FIREBASE_AUTH_DOMAIN_CUSTOM: 'localhost',
  VITE_FIREBASE_PROJECT_ID: 'demo-cat-shots',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-cat-shots.appspot.com',
  VITE_FIREBASE_DATABASE_URL: 'http://localhost:9000?ns=demo-cat-shots',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '0',
  VITE_FIREBASE_APP_ID: '1:0:web:0',
};

async function site(repo) {
  const outDir = await mkdtemp(path.join(tmpdir(), 'cat-shots-'));
  const src = path.join(repo, 'src');
  await build({
    configFile: false,
    root: path.join(repo, 'scripts/catShots'),
    logLevel: 'error',
    plugins: [tailwindcss()],
    define: Object.fromEntries(Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)])),
    resolve: {
      alias: {
        '@shared': path.join(repo, 'packages/shared/src'),
        '@': src,
        ...Object.fromEntries(names.map((name) => [`@${name}`, path.join(src, name)])),
      },
    },
    worker: { format: 'es' },
    build: { outDir, emptyOutDir: true, target: 'esnext' },
  });
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://local');
    const file = await readFile(path.join(outDir, pathname === '/' ? 'index.html' : pathname)).catch(() => null);
    response.writeHead(file ? 200 : 404, { 'content-type': types[path.extname(pathname) || '.html'] ?? 'application/octet-stream' });
    response.end(file ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

const browser = await chromium.launch();
async function shoot(repo) {
  const origin = await site(repo);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    timezoneId: 'America/Los_Angeles',
    reducedMotion: 'reduce',
  });
  // Nothing leaves this machine: only the page's own files load.
  await context.route('**/*', (route) => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log(`page error: ${error.message}`));
  await page.clock.setFixedTime(new Date('2026-12-28T18:00:00Z'));
  await page.goto(origin);
  await page.locator('[data-shot="cats"] img').first().waitFor({ timeout: 20000 });
  const shots = {};
  const spoken = {};
  const take = async (name, target) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(700);
    shots[name] = (await target.screenshot({ animations: 'disabled' })).toString('base64');
    spoken[name] = await target.ariaSnapshot();
  };
  const cats = page.locator('[data-shot="cats"]');
  const tile = (name) => cats.locator('button', { hasText: name }).first();
  await take('cat-list', cats);
  await take('banners', page.locator('[data-shot="banners"]'));
  await take('picker', page.locator('[data-shot="picker"]'));
  await tile('Biscuit').click();
  await take('cat-page-photo', cats);
  await tile('Juniper').click();
  await take('cat-page-no-photo', cats);
  await cats.locator('button', { hasText: 'Edit' }).last().click();
  await page.waitForTimeout(800);
  await take('edit-no-photo', page.locator('dialog[open], [role="dialog"]').first());
  await context.close();
  return { shots, spoken };
}

const before = await shoot(process.argv[2]);
const after = await shoot(process.argv[3]);
const compare = await (await browser.newContext()).newPage();
for (const name of Object.keys(before.shots)) {
  const result = await compare.evaluate(
    async ([one, two]) => {
      const read = async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const pen = canvas.getContext('2d');
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, image.width, image.height);
      };
      const [a, b] = [await read(one), await read(two)];
      if (a.width !== b.width || a.height !== b.height) return `sizes differ: ${a.width}x${a.height} and ${b.width}x${b.height}`;
      let different = 0;
      for (let at = 0; at < a.data.length; at += 4) if ([0, 1, 2].some((part) => a.data[at + part] !== b.data[at + part])) different += 1;
      return `${different} of ${a.width * a.height} pixels differ`;
    },
    [before.shots[name], after.shots[name]],
  );
  console.log(`RESULT ${name}: ${result}`);
  for (const [when, set] of [['before', before], ['after', after]]) {
    console.log(`SPOKEN ${name}-${when}\n${set.spoken[name]}`);
    console.log(`BEGIN ${name}-mobile-${when}`);
    console.log(set.shots[name].match(/.{1,4000}/g).join('\n'));
    console.log(`END ${name}-mobile-${when}`);
  }
}
await browser.close();
process.exit(0);
