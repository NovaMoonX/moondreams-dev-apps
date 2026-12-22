import { rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import { build } from 'vite';

// The side sheet drawn out from the screen's left edge (SideSheet with useEdgePull): it stays under the finger both ways, opens or goes back by how far and how fast it was let go, and never takes a drag that belongs to something else. Real touches in Playwright's Chromium on a phone-sized page.
interface Cdp {
  send: (method: string, params: object) => Promise<unknown>;
}
interface Page {
  goto: (url: string) => Promise<unknown>;
  waitForTimeout: (ms: number) => Promise<void>;
  evaluate: <T, A = undefined>(fn: (arg: A) => T, arg?: A) => Promise<T>;
  on: (event: 'pageerror', handler: (error: Error) => void) => void;
  goBack: () => Promise<unknown>;
  keyboard: { press: (key: string) => Promise<void> };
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

const harness = path.resolve('scripts/checks/sidePull');
const outDir = await mkdtemp(path.join(tmpdir(), 'side-pull-'));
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
      '@ui': path.join(src, 'ui'),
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

const open = async (options: object = {}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    ...options,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) =>
    failures.push(`page error: ${error.message}`),
  );
  await page.goto(origin);
  await page.waitForTimeout(500);
  return {
    context,
    page,
    cdp: await context.newCDPSession(page),
    finger: { at: 0 },
  };
};

interface Spot {
  x: number;
  y: number;
}
type Session = Awaited<ReturnType<typeof open>>;

const STEP_MS = 12;

/** Every touch carries the time it was meant for, so a busy machine never changes how fast the finger went. */
const touch = (
  { cdp, finger }: Session,
  type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
  points: Spot[] = [],
) => {
  finger.at = type === 'touchStart' ? Date.now() : finger.at + 1;
  return cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((point, id) => ({ ...point, id })),
    timestamp: finger.at / 1000,
  });
};

/** Keeps the finger down and still. */
const rest = async ({ page, finger }: Session, ms: number) => {
  await page.waitForTimeout(ms);
  finger.at += ms;
};

/** Moves the finger from one spot to another without lifting it; `ms` is how long it takes. */
const slideTo = async (session: Session, from: Spot, to: Spot, ms: number) => {
  const startedAt = session.finger.at;
  const step = async (): Promise<void> => {
    await rest(session, STEP_MS);
    const share = Math.min(1, (session.finger.at - startedAt) / ms);
    await touch(session, 'touchMove', [
      {
        x: from.x + (to.x - from.x) * share,
        y: from.y + (to.y - from.y) * share,
      },
    ]);
    if (share < 1) await step();
  };
  await step();
};

const pull = async (
  session: Session,
  from: Spot,
  dx: number,
  { dy = 0, ms = 200, restMs = 0 } = {},
) => {
  await touch(session, 'touchStart', [from]);
  await slideTo(session, from, { x: from.x + dx, y: from.y + dy }, ms);
  if (restMs > 0) await rest(session, restMs);
  await touch(session, 'touchEnd');
  await session.page.waitForTimeout(450);
};

const read = ({ page }: Session) =>
  page.evaluate(() => {
    const main = document.querySelector('main');
    const panel = document.querySelector<HTMLElement>('[aria-label="Apps"]');
    const { counts } = window as unknown as {
      counts: { taps: number; holds: number; renders: number };
    };
    return {
      isOpen: main?.dataset.open === 'true',
      view: main?.dataset.view ?? null,
      right: panel?.getBoundingClientRect().right ?? null,
      width: panel?.offsetWidth ?? null,
      isInert: panel?.inert ?? null,
      scrollY: window.scrollY,
      stripLeft: document.querySelector('[data-row="strip"]')?.scrollLeft ?? 0,
      isScrollLocked: document.documentElement.style.overflow === 'hidden',
      hasFocusInside: panel?.contains(document.activeElement) ?? false,
      ...counts,
    };
  });

const spot = async ({ page }: Session, row: string, x = 24): Promise<Spot> => {
  const y = await page.evaluate((name) => {
    const box = document
      .querySelector(`[data-row="${name}"]`)
      ?.getBoundingClientRect();
    return box ? box.top + box.height / 2 : 0;
  }, row);
  return { x, y };
};

const click = ({ page }: Session, selector: string) =>
  page.evaluate((target) => {
    document.querySelector<HTMLElement>(target)?.click();
  }, selector);

const expect = (label: string, actual: unknown, wanted: unknown) => {
  if (actual !== wanted)
    failures.push(`${label}: got ${String(actual)}, wanted ${String(wanted)}`);
};
const expectNear = (label: string, actual: number | null, wanted: number) => {
  if (actual === null || Math.abs(actual - wanted) > 2)
    failures.push(`${label}: got ${String(actual)}, wanted about ${wanted}`);
};

const scenarios: Record<string, () => Promise<void>> = {
  'follows the finger': async () => {
    const session = await open();
    const from = await spot(session, 'button');
    await touch(session, 'touchStart', [from]);
    const before = (await read(session)).renders;
    // The first 16px tell a pull from a tap; from there the panel's edge stays that far behind the finger.
    const hold = from.x + 16;
    for (const x of [90, 160, 230, 120, 200]) {
      await touch(session, 'touchMove', [{ x, y: from.y + 30 }]);
      await rest(session, 20);
      expectNear(
        `panel edge with the finger at ${x}`,
        (await read(session)).right,
        x - hold,
      );
    }
    const pulled = await read(session);
    expect(
      'renders of the page while the finger moves',
      pulled.renders - before,
      0,
    );
    expect('nothing opens until the finger lifts', pulled.isOpen, false);
    expect('a sheet still being pulled is inert', pulled.isInert, true);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    const opened = await read(session);
    expect('let go past the middle opens', opened.isOpen, true);
    expectNear('open panel edge', opened.right, opened.width ?? -1);
    expect('an open sheet is not inert', opened.isInert, false);
    expect('an open sheet takes focus', opened.hasFocusInside, true);
    expect('an open sheet locks the page', opened.isScrollLocked, true);
    expect('a pull never taps what it started on', opened.taps, 0);

    await touch(session, 'touchStart', [{ x: 250, y: 500 }]);
    await touch(session, 'touchMove', [{ x: 190, y: 500 }]);
    await session.page.waitForTimeout(20);
    const dragged = await read(session);
    expectNear(
      'an open sheet pushed 60px',
      dragged.right,
      (dragged.width ?? 0) - 44,
    );
    await slideTo(session, { x: 190, y: 500 }, { x: 60, y: 500 }, 100);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    const closed = await read(session);
    expect('pushed away closes', closed.isOpen, false);
    expect('a closed sheet is gone', closed.right, null);
    expect('a closed sheet frees the page', closed.isScrollLocked, false);
    await session.context.close();
  },
  'lets go by distance and speed': async () => {
    const session = await open();
    const from = await spot(session, 'button');
    await pull(session, from, 80, { ms: 300, restMs: 150 });
    const short = await read(session);
    expect('a short, slow pull goes back', short.isOpen, false);
    expect('and leaves nothing behind', short.right, null);
    await pull(session, from, 100, { ms: 100 });
    expect('a short flick opens', (await read(session)).isOpen, true);
    expect(
      'a pull rings no button',
      await session.page.evaluate(
        () =>
          document.activeElement?.getAttribute('role') === 'dialog' &&
          getComputedStyle(document.activeElement).outlineStyle,
      ),
      'none',
    );
    await session.page.goBack();
    await session.page.waitForTimeout(450);
    expect(
      'Back closes a pulled-out sheet',
      (await read(session)).isOpen,
      false,
    );
    await pull(session, from, 260, { ms: 240, restMs: 150 });
    expect('opens again after Back', (await read(session)).isOpen, true);
    await session.page.keyboard.press('Escape');
    await session.page.waitForTimeout(450);
    expect('Escape closes it', (await read(session)).isOpen, false);

    await touch(session, 'touchStart', [from]);
    await slideTo(session, from, { x: 280, y: from.y }, 200);
    await slideTo(session, { x: 280, y: from.y }, { x: 180, y: from.y }, 48);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    expect(
      'flicked back away stays closed',
      (await read(session)).isOpen,
      false,
    );

    await touch(session, 'touchStart', [from]);
    await slideTo(session, from, { x: 290, y: from.y }, 90);
    await slideTo(session, { x: 290, y: from.y }, { x: 210, y: from.y }, 40);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    expect(
      'pulled out fast and straight back stays closed',
      (await read(session)).isOpen,
      false,
    );

    await touch(session, 'touchStart', [from]);
    await rest(session, 60);
    await touch(session, 'touchMove', [{ x: 130, y: from.y }]);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    expect(
      'a flick the page hears of only once opens',
      (await read(session)).isOpen,
      true,
    );
    await session.page.keyboard.press('Escape');
    await session.page.waitForTimeout(450);

    await click(session, '[data-menu]');
    await session.page.waitForTimeout(450);
    const tapped = await read(session);
    expect('the menu button still opens it', tapped.isOpen, true);
    expectNear('fully, from the button', tapped.right, tapped.width ?? -1);
    await click(session, '[data-inside]');
    await session.page.waitForTimeout(500);
    expect('a row inside closes it', (await read(session)).right, null);
    await session.page.waitForTimeout(700);
    expect(
      'and its page opens, however late its code lands',
      await session.page.evaluate(() => window.location.pathname),
      '/slow',
    );
    await session.context.close();
  },
  'starts only from the edge': async () => {
    const session = await open();
    const inside = await spot(session, 'button', 60);
    await pull(session, inside, 280);
    expect('a swipe from inside the page', (await read(session)).isOpen, false);

    const edge = await spot(session, 'hold');
    await pull(session, edge, 10, { dy: -260 });
    const scrolled = await read(session);
    expect('a scroll along the edge', scrolled.isOpen, false);
    if (scrolled.scrollY < 100)
      failures.push('a scroll along the edge did not scroll the page');
    await session.page.evaluate(() => window.scrollTo(0, 0));
    await pull(session, edge, 150, { dy: 150 });
    expect('a slanted drag', (await read(session)).isOpen, false);
    await session.page.evaluate(() => window.scrollTo(0, 0));

    const button = await spot(session, 'button');
    await touch(session, 'touchStart', [button]);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(100);
    expect('a tap at the edge still taps', (await read(session)).taps, 1);

    await touch(session, 'touchStart', [edge]);
    await rest(session, 800);
    await slideTo(session, edge, { x: 300, y: edge.y }, 150);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    const held = await read(session);
    expect('a press and hold at the edge fires', held.holds, 1);
    expect('and the drag after it opens nothing', held.isOpen, false);
    await pull(session, edge, 260);
    await session.page.waitForTimeout(500);
    const pulled = await read(session);
    expect('a pull over something holdable opens', pulled.isOpen, true);
    expect('and fires no hold', pulled.holds, 1);
    await session.context.close();
  },
  'leaves other drags alone': async () => {
    const session = await open();
    await session.page.evaluate(() => {
      const strip = document.querySelector('[data-row="strip"]');
      if (strip) strip.scrollLeft = 300;
    });
    await pull(session, await spot(session, 'strip'), 200);
    const strip = await read(session);
    expect('a sideways row scrolled along', strip.isOpen, false);
    if (strip.stripLeft >= 300)
      failures.push('a sideways row scrolled along did not take its own drag');
    await session.page.evaluate(() => {
      const row = document.querySelector('[data-row="strip"]');
      if (row) row.scrollLeft = 0;
    });
    for (const row of ['slider', 'field', 'own']) {
      await pull(session, await spot(session, row), 260);
      expect(`a drag on ${row}`, (await read(session)).isOpen, false);
    }
    // Emulated or not, a browser can hand the field a touch that landed in the margin beside it.
    await session.page.evaluate(() => {
      const row = document.querySelector<HTMLElement>('[data-row="field"]');
      if (row) row.style.paddingLeft = '16px';
      row?.addEventListener(
        'touchstart',
        (event) =>
          row.setAttribute('data-hit', (event.target as Element).tagName),
        { capture: true },
      );
    });
    await pull(session, await spot(session, 'field', 12), 260);
    expect(
      'a pull beside a field lands on the field',
      await session.page.evaluate(() =>
        document.querySelector('[data-row="field"]')?.getAttribute('data-hit'),
      ),
      'INPUT',
    );
    expect('and still opens', (await read(session)).isOpen, true);
    await session.page.keyboard.press('Escape');
    await session.page.waitForTimeout(450);

    const middle = await spot(session, 'views', 120);
    await pull(session, middle, 220);
    const swiped = await read(session);
    expect('a swipe between views, from the page', swiped.view, 'first');
    expect('opens no menu', swiped.isOpen, false);
    await pull(session, { ...middle, x: 300 }, -220);
    expect('and swipes back', (await read(session)).view, 'second');
    await pull(session, { ...middle, x: 24 }, 260);
    const pulled = await read(session);
    expect(
      'a pull from the edge over views opens the menu',
      pulled.isOpen,
      true,
    );
    expect('and leaves the view where it was', pulled.view, 'second');
    await session.context.close();
  },
  'keeps out of the way of what is open': async () => {
    const session = await open();
    const from = await spot(session, 'button');
    await click(session, '[data-subview]');
    await session.page.waitForTimeout(400);
    await pull(session, from, 280);
    expect('over a page-sized screen', (await read(session)).right, null);
    await session.page.keyboard.press('Escape');
    await session.page.waitForTimeout(400);

    await click(session, '[data-account]');
    await pull(session, from, 280);
    expect('over an open menu', (await read(session)).right, null);
    await click(session, '[data-account]');

    await touch(session, 'touchStart', [from]);
    await slideTo(session, from, { x: 260, y: from.y }, 150);
    await touch(session, 'touchStart', [
      { x: 260, y: from.y },
      { x: 300, y: 600 },
    ]);
    await session.page.waitForTimeout(450);
    expect('a second finger puts it back', (await read(session)).right, null);
    await touch(session, 'touchEnd');

    await touch(session, 'touchStart', [from]);
    await slideTo(session, from, { x: 260, y: from.y }, 150);
    await touch(session, 'touchCancel');
    await session.page.waitForTimeout(450);
    expect(
      'a touch the phone takes puts it back',
      (await read(session)).right,
      null,
    );

    const row = await spot(session, 'fleeting');
    await touch(session, 'touchStart', [row]);
    await slideTo(session, row, { x: 120, y: row.y }, 100);
    await session.page.evaluate(() =>
      window.dispatchEvent(new Event('drop-row')),
    );
    await slideTo(session, { x: 120, y: row.y }, { x: 280, y: row.y }, 150);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(450);
    expect(
      'a pull outlives the row it started on',
      (await read(session)).isOpen,
      true,
    );
    await session.context.close();

    // A loading screen can give way to its page between the finger landing and its first move.
    const early = await open();
    const landing = await spot(early, 'fleeting');
    await touch(early, 'touchStart', [landing]);
    await early.page.evaluate(() =>
      window.dispatchEvent(new Event('drop-row')),
    );
    await slideTo(early, landing, { x: 280, y: landing.y }, 200);
    await touch(early, 'touchEnd');
    await early.page.waitForTimeout(450);
    expect(
      'a pull whose row left before it moved opens',
      (await read(early)).isOpen,
      true,
    );
    await early.context.close();
  },
  'less motion': async () => {
    const session = await open({ reducedMotion: 'reduce' });
    const from = await spot(session, 'button');
    await touch(session, 'touchStart', [from]);
    await slideTo(session, from, { x: 220, y: from.y }, 200);
    await touch(session, 'touchEnd');
    await session.page.waitForTimeout(60);
    const landed = await read(session);
    expect('opens with less motion', landed.isOpen, true);
    expectNear(
      'with no slide left to wait for',
      landed.right,
      landed.width ?? -1,
    );
    await session.context.close();
  },
  // The check must be able to see the failure it guards: with touch moves swallowed before they arrive, nothing can follow the finger.
  'self-test': async () => {
    const session = await open();
    await session.page.evaluate(() =>
      window.addEventListener(
        'touchmove',
        (event) => event.stopImmediatePropagation(),
        true,
      ),
    );
    await pull(session, await spot(session, 'button'), 280);
    if ((await read(session)).isOpen)
      failures.push(
        'self-test: the sheet opened without following the finger, so this check cannot see the bug it guards',
      );
    await session.context.close();
  },
};

await Promise.all(
  Object.entries(scenarios).map(([name, run]) =>
    run().catch((error: unknown) => failures.push(`${name}: ${String(error)}`)),
  ),
);

await browser.close();
server.close();
if (failures.length > 0) {
  console.error(failures.map((line) => `✗ ${line}`).join('\n'));
  process.exit(1);
}
console.log(
  '✓ side pull: the sheet follows the finger from the edge, opens and closes by distance and speed, and leaves every other drag alone',
);
