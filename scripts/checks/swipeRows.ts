import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import { build } from 'vite';

// The shared sideways rows (SnapCarousel, PhotoStrip) move one slide on a finger swipe that starts on a picture filling the slide, on a tall picture scrolling inside it and after that picture was scrolled, and a tap on a strip's photo opens it full screen. Real touches in Playwright's Chromium on a phone-sized page.
interface Cdp {
  send: (method: string, params: object) => Promise<unknown>;
}
interface Page {
  goto: (url: string) => Promise<unknown>;
  waitForTimeout: (ms: number) => Promise<void>;
  evaluate: <T, A = undefined>(fn: (arg: A) => T, arg?: A) => Promise<T>;
  on: (event: 'pageerror', handler: (error: Error) => void) => void;
  getByRole: (
    role: string,
    options: { name: string },
  ) => {
    first: () => { click: () => Promise<void> };
    click: () => Promise<void>;
  };
  keyboard: { press: (key: string) => Promise<void> };
  touchscreen: { tap: (x: number, y: number) => Promise<void> };
}
interface Context {
  newPage: () => Promise<Page>;
  newCDPSession: (page: Page) => Promise<Cdp>;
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

const harness = path.resolve('scripts/checks/swipeRows');
const outDir = await mkdtemp(path.join(tmpdir(), 'swipe-rows-'));
process.on('exit', () => rmSync(outDir, { recursive: true, force: true }));
const src = path.resolve('src');
await build({
  configFile: false,
  root: harness,
  logLevel: 'error',
  plugins: [tailwindcss()],
  resolve: {
    alias: {
      '@': src,
      '@apps': path.join(src, 'apps'),
      '@components': path.join(src, 'components'),
      '@hooks': path.join(src, 'hooks'),
      '@lib': path.join(src, 'lib'),
    },
  },
  build: { outDir, emptyOutDir: true },
});

const server = createServer(async (request, response) => {
  const file = request.url?.startsWith('/assets/')
    ? path.join(outDir, request.url)
    : path.join(outDir, 'index.html');
  const type = file.endsWith('.js')
    ? 'text/javascript'
    : file.endsWith('.css')
      ? 'text/css'
      : 'text/html';
  try {
    response.writeHead(200, { 'content-type': type });
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

const browser = await chromium.launch();
const failures: string[] = [];

const open = async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) =>
    failures.push(`page error: ${error.message}`),
  );
  await page.goto(origin);
  await page.waitForTimeout(500);
  return { context, page, cdp: await context.newCDPSession(page) };
};

const middleOf = (page: Page, row: string) =>
  page.evaluate((name) => {
    const box = document
      .querySelector(`[data-row="${name}"]`)
      ?.getBoundingClientRect();
    return box
      ? {
          x: box.left + box.width / 2,
          y: box.top + Math.min(box.height / 2, 150),
        }
      : null;
  }, row);

const drag = async (
  cdp: Cdp,
  page: Page,
  from: { x: number; y: number },
  dx: number,
  dy: number,
) => {
  const steps = 12;
  const at = (step: number) => ({
    x: from.x + (dx * step) / steps,
    y: from.y + (dy * step) / steps,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [at(0)],
  });
  for (const step of Array.from({ length: steps }, (_, index) => index + 1)) {
    await page.waitForTimeout(16);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [at(step)],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await page.waitForTimeout(700);
};

const positionOf = (page: Page, row: string) =>
  page.evaluate(
    (name) =>
      document.querySelector(`[data-row="${name}"] [aria-live]`)?.textContent ??
      null,
    row,
  );
const stripScroll = (page: Page) =>
  page.evaluate(
    () => document.querySelector('[data-row="strip"] ul')?.scrollLeft ?? 0,
  );
const innerScrollTop = (page: Page) =>
  page.evaluate(() => {
    const scrollers = document.querySelectorAll<HTMLElement>(
      '[data-row="tall"] [data-scroller]',
    );
    return Math.max(...Array.from(scrollers, (element) => element.scrollTop));
  });
const viewerCount = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector('[role="dialog"] .tabular-nums')?.textContent ??
      null,
  );
const expect = (label: string, actual: unknown, wanted: unknown) => {
  if (actual !== wanted)
    failures.push(`${label}: got ${String(actual)}, wanted ${String(wanted)}`);
};

{
  const { context, page, cdp } = await open();
  const filled = await middleOf(page, 'filled');
  assert(filled);
  await drag(cdp, page, filled, -220, 0);
  expect(
    'swipe on a picture filling its slide',
    await positionOf(page, 'filled'),
    '2 of 3',
  );

  const tall = await middleOf(page, 'tall');
  assert(tall);
  await drag(cdp, page, tall, -220, 0);
  expect(
    'swipe on a tall picture scrolling in its slide',
    await positionOf(page, 'tall'),
    '2 of 3',
  );
  await drag(cdp, page, tall, 0, -200);
  expect(
    'an up swipe scrolls the tall picture, not the row',
    await positionOf(page, 'tall'),
    '2 of 3',
  );
  if ((await innerScrollTop(page)) <= 0)
    failures.push('an up swipe on a tall picture did not scroll it');
  await drag(cdp, page, tall, -220, 0);
  expect(
    'swipe on a tall picture after scrolling it',
    await positionOf(page, 'tall'),
    '3 of 3',
  );

  const strip = await middleOf(page, 'strip');
  assert(strip);
  await drag(cdp, page, strip, -220, 0);
  if ((await stripScroll(page)) < 200)
    failures.push('swipe on a photo strip did not move it');
  await page
    .getByRole('button', { name: 'Desk, photo 2 of 3, open' })
    .first()
    .click();
  await page.waitForTimeout(500);
  const isViewerOpen = await page.evaluate(
    () => document.querySelector('[role="dialog"]') !== null,
  );
  if (!isViewerOpen)
    failures.push('a tap on a strip photo did not open it full screen');
  const centre = { x: 195, y: 422 };
  expect(
    'full screen opens on the photo tapped',
    await viewerCount(page),
    '2 / 3',
  );
  await drag(cdp, page, centre, -220, 0);
  expect('swipe in full screen', await viewerCount(page), '3 / 3');
  await drag(cdp, page, centre, 220, 0);
  expect('swipe back in full screen', await viewerCount(page), '2 / 3');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  await page.evaluate(() =>
    document.querySelector('[data-row="filled"]')?.scrollIntoView(),
  );
  const filledAgain = await middleOf(page, 'filled');
  assert(filledAgain);
  await page.touchscreen.tap(filledAgain.x, filledAgain.y);
  await page.waitForTimeout(500);
  expect(
    'a carousel picture opens full screen on its own slide',
    await viewerCount(page),
    '2 / 3',
  );
  await drag(cdp, page, centre, -220, 0);
  expect(
    "swipe in the carousel's full screen",
    await viewerCount(page),
    '3 / 3',
  );
  await page.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(700);
  expect(
    'closing full screen leaves the row on the picture it showed',
    await positionOf(page, 'filled'),
    '3 of 3',
  );
  await context.close();
}

// The check must be able to see the failure it guards: a scroller that contains overscroll on both axes keeps the swipe.
{
  const { context, page, cdp } = await open();
  await page.evaluate(() => {
    document
      .querySelectorAll<HTMLElement>('[data-row="tall"] [data-scroller]')
      .forEach((element) =>
        element.style.setProperty('overscroll-behavior', 'contain'),
      );
  });
  const tall = await middleOf(page, 'tall');
  assert(tall);
  await drag(cdp, page, tall, -220, 0);
  if ((await positionOf(page, 'tall')) !== '1 of 3')
    failures.push(
      'self-test: a swipe passed through overscroll-behavior: contain, so this check cannot see the bug it guards',
    );
  await context.close();
}

await browser.close();
server.close();
if (failures.length > 0) {
  console.error(failures.map((line) => `✗ ${line}`).join('\n'));
  process.exit(1);
}
console.log(
  '✓ swipe rows: filled, tall and scrolled slides swipe; strip and carousel open full screen and swipe there',
);
