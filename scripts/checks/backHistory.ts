import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

import { build } from 'esbuild';

// A door in a sheet (`afterBackLayersClose`) lands where it points, inside the app, in a stand-in app on the real hook (not Runway or its URL library) after Back, a reload and an update's restart; it needs Playwright's Chromium, which cloud sessions have.
interface Page {
  goto: (url: string) => Promise<unknown>;
  reload: () => Promise<unknown>;
  goBack: () => Promise<unknown>;
  close: () => Promise<void>;
  keyboard: { press: (key: string) => Promise<void> };
  waitForTimeout: (ms: number) => Promise<void>;
  url: () => string;
  evaluate: <T>(fn: () => T) => Promise<T>;
  getByRole: (
    role: string,
    options: { name: string },
  ) => { click: () => Promise<void> };
  getByText: (
    text: string,
    options: { exact: boolean },
  ) => { click: () => Promise<void> };
  context: () => {
    newCDPSession: (page: Page) => Promise<{
      send: (method: string, params: object) => Promise<unknown>;
    }>;
  };
}

const require = createRequire(import.meta.url);
const { chromium } = require('playwright') as {
  chromium: {
    launch: () => Promise<{
      newPage: () => Promise<Page>;
      close: () => Promise<void>;
    }>;
  };
};

const bundle = await build({
  entryPoints: ['scripts/checks/backHistory/harness.tsx'],
  bundle: true,
  write: false,
  format: 'esm',
  jsx: 'automatic',
  tsconfig: 'tsconfig.app.json',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'error',
});
const script = bundle.outputFiles[0].text;
// The shared overlays (Dreamer UI's dialogs, the confirm provider, FormScreen) on the same hook, under /o/.
const overlaysBundle = await build({
  entryPoints: ['scripts/checks/backHistory/overlays.tsx'],
  bundle: true,
  write: false,
  format: 'esm',
  jsx: 'automatic',
  tsconfig: 'tsconfig.app.json',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'error',
});
const overlaysScript = overlaysBundle.outputFiles[0].text;
const pageFor = (src: string) =>
  `<!doctype html><html><body><div id="root"></div><script type="module" src="${src}"></script></body></html>`;
const server = createServer((request, response) => {
  const url = request.url ?? '';
  const isScript = url === '/harness.js' || url === '/overlays.js';
  response.writeHead(200, {
    'content-type': isScript ? 'text/javascript' : 'text/html',
  });
  if (url === '/harness.js') response.end(script);
  else if (url === '/overlays.js') response.end(overlaysScript);
  else
    response.end(
      pageFor(url.startsWith('/o/') ? '/overlays.js' : '/harness.js'),
    );
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

type Step = (page: Page) => Promise<void>;
const tap =
  (name: string): Step =>
  async (page) => {
    await page.getByRole('button', { name }).click();
    await page.waitForTimeout(400);
  };
const tapItem =
  (name: string): Step =>
  async (page) => {
    await page.getByText(name, { exact: true }).click();
    await page.waitForTimeout(600);
  };
const back: Step = async (page) => {
  await page.goBack();
  await page.waitForTimeout(600);
};
const escape: Step = async (page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
};
// An update's restart reloads the page with entries a long session left: kept markers written by an earlier load on the app's own entries.
const restartAfterLongSession: Step = async (page) => {
  await page.evaluate(() => {
    const old = { keptFor: 'sheet', keptLoad: 'an-earlier-load' };
    window.history.replaceState({ ...window.history.state, ...old }, '');
    window.history.pushState({ ...window.history.state, ...old }, '');
  });
  await page.reload();
  await page.waitForTimeout(600);
};
const waitForOutsideAsk: Step = async (page) => {
  await page.waitForTimeout(1_500);
};
const reload: Step = async (page) => {
  await page.reload();
  await page.waitForTimeout(600);
};

const journeys: Record<string, Step[]> = {
  plain: [],
  'day, then Back': [tap('Open day'), back],
  'day, reload, Back': [tap('Open day'), reload, back],
  'sheet reopened': [tap('Close sheet'), tap('Open sheet')],
};
const beforeSheet: Record<string, Step[]> = {
  'restart after a long session': [restartAfterLongSession],
};

const browser = await chromium.launch();
const failures: string[] = [];
const run = async (
  name: string,
  before: Step[],
  steps: Step[],
  cpuRate: number,
) => {
  const page = await browser.newPage();
  (
    page as unknown as {
      on: (event: string, handler: (error: Error) => void) => void;
    }
  ).on('pageerror', (error) =>
    failures.push(`${name}: page error ${error.message}`),
  );
  if (cpuRate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }
  await page.goto(`${origin}/home`);
  await tap('Enter app')(page);
  await before.reduce(
    (done, step) => done.then(() => step(page)),
    Promise.resolve(),
  );
  await tap('Open sheet')(page);
  await steps.reduce(
    (done, step) => done.then(() => step(page)),
    Promise.resolve(),
  );
  await tap('Door')(page);
  await page.waitForTimeout(2000);
  const landed = new URL(page.url());
  const label = `${name}${cpuRate > 1 ? ` (CPU ×${cpuRate})` : ''}`;
  const isRight =
    landed.pathname === '/app' &&
    landed.searchParams.get('target') === '1' &&
    !landed.searchParams.has('sheet') &&
    !landed.searchParams.has('day');
  if (!isRight)
    failures.push(`${label}: landed on ${landed.pathname}${landed.search}`);
  console.log(
    `${isRight ? 'ok  ' : 'FAIL'} ${label} → ${landed.pathname}${landed.search}`,
  );
};

const cases = [
  ...Object.entries(journeys).map(([name, steps]) => ({
    name,
    before: [] as Step[],
    steps,
  })),
  ...Object.entries(beforeSheet).map(([name, before]) => ({
    name,
    before,
    steps: [] as Step[],
  })),
];
await [1, 6].reduce(
  (done, cpuRate) =>
    cases.reduce(
      (inner, { name, before, steps }) =>
        inner.then(() => run(name, before, steps, cpuRate)),
      done,
    ),
  Promise.resolve(),
);
// A closed add form leaves no entry behind: one Back from the tab leaves it.
const runAddForm = async (cpuRate: number) => {
  const page = await browser.newPage();
  if (cpuRate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }
  await page.goto(`${origin}/home`);
  await tap('Enter app')(page);
  await tap('Open add')(page);
  await tap('Close add')(page);
  await back(page);
  const landed = new URL(page.url());
  const label = `add form closed, then Back${cpuRate > 1 ? ` (CPU ×${cpuRate})` : ''}`;
  const isRight = landed.pathname === '/home';
  if (!isRight)
    failures.push(`${label}: stayed on ${landed.pathname}${landed.search}`);
  console.log(
    `${isRight ? 'ok  ' : 'FAIL'} ${label} → ${landed.pathname}${landed.search}`,
  );
};
await [1, 6].reduce(
  (done, cpuRate) => done.then(() => runAddForm(cpuRate)),
  Promise.resolve(),
);

// Asking about a page: the conversation opens over it with one entry of its own, and each way out lands where the person was.
interface Landing {
  path: string;
  hasAsk: boolean;
  hasView: boolean;
  text: string;
  scrollY: number;
}
const read = (page: Page) =>
  page.evaluate(() => ({
    path: window.location.pathname,
    hasAsk: new URLSearchParams(window.location.search).has('ask'),
    hasView: new URLSearchParams(window.location.search).has('view'),
    text: document.body.innerText,
    scrollY: window.scrollY,
  }));
const scrolled: Step = async (page) => {
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(200);
};
const askJourneys: {
  name: string;
  steps: Step[];
  isRight: (landing: Landing) => boolean;
}[] = [
  {
    name: 'ask from a scrolled page, Back',
    steps: [scrolled, tap('Ask page'), back],
    isRight: ({ path, hasAsk, text, scrollY }) =>
      path === '/helm' &&
      !hasAsk &&
      text.includes('Today page') &&
      !text.includes('Ask open') &&
      scrollY >= 590,
  },
  {
    name: 'ask from a sheet, Back lands on the sheet',
    steps: [tap('Open record sheet'), tap('Ask this one'), back],
    isRight: ({ path, hasAsk, text }) =>
      path === '/helm' &&
      !hasAsk &&
      text.includes('Sheet of one record') &&
      !text.includes('Ask open'),
  },
  {
    name: 'ask from a sheet, Escape closes only the ask',
    steps: [tap('Open record sheet'), tap('Ask this one'), escape],
    isRight: ({ path, hasAsk, text }) =>
      path === '/helm' &&
      !hasAsk &&
      text.includes('Sheet of one record') &&
      !text.includes('Ask open'),
  },
  {
    name: 'ask from a sheet, Back twice closes the sheet',
    steps: [tap('Open record sheet'), tap('Ask this one'), back, back],
    isRight: ({ path, hasAsk, text }) =>
      path === '/helm' && !hasAsk && !text.includes('Sheet of one record'),
  },
  {
    name: 'ask, a reply link to a record, Back to the first page',
    steps: [tap('Ask page'), tap('Follow link'), back],
    isRight: ({ path, hasAsk, hasView, text }) =>
      path === '/helm' &&
      !hasAsk &&
      !hasView &&
      text.includes('Today page') &&
      !text.includes('Ask open'),
  },
  {
    name: 'sheet, ask, a reply link to a record, Back to the page',
    steps: [
      tap('Open record sheet'),
      tap('Ask this one'),
      tap('Follow link'),
      back,
    ],
    isRight: ({ path, hasAsk, hasView, text }) =>
      path === '/helm' &&
      !hasAsk &&
      !hasView &&
      text.includes('Today page') &&
      !text.includes('Sheet of one record'),
  },
  {
    name: 'reload with ask open, Back to the page',
    steps: [tap('Ask page'), reload, back],
    isRight: ({ path, hasAsk, text }) =>
      path === '/helm' &&
      !hasAsk &&
      text.includes('Today page') &&
      !text.includes('Ask open'),
  },
  {
    name: 'ask closed by its control leaves no entry',
    steps: [tap('Ask page'), tap('Close ask'), back],
    isRight: ({ path }) => path === '/home',
  },
];
const runAsk = async (
  { name, steps, isRight }: (typeof askJourneys)[number],
  cpuRate: number,
) => {
  const page = await browser.newPage();
  if (cpuRate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }
  await page.goto(`${origin}/home`);
  await tap('Enter ask page')(page);
  await steps.reduce(
    (done, step) => done.then(() => step(page)),
    Promise.resolve(),
  );
  const landing = await read(page);
  const label = `${name}${cpuRate > 1 ? ` (CPU ×${cpuRate})` : ''}`;
  const result = isRight(landing);
  if (!result)
    failures.push(`${label}: ${JSON.stringify({ ...landing, text: '' })}`);
  console.log(
    `${result ? 'ok  ' : 'FAIL'} ${label} → ${landing.path}${result ? '' : ` ${landing.text.replace(/\s+/g, ' ')}`}`,
  );
};
await [1, 6].reduce(
  (done, cpuRate) =>
    askJourneys.reduce(
      (inner, journey) => inner.then(() => runAsk(journey, cpuRate)),
      done,
    ),
  Promise.resolve(),
);

// A step mark counts only in the load that wrote it: after a reload (or a phone restoring the page) Back must not pop onto the old page.
const runStepMark = async () => {
  const page = await browser.newPage();
  await page.goto(`${origin}/home`);
  const isStep = () =>
    page.evaluate(() =>
      (
        window as unknown as { isHistoryStep: (flag: string) => boolean }
      ).isHistoryStep('tabStep'),
    );
  await page.evaluate(() =>
    (
      window as unknown as { markHistoryStep: (flag: string) => void }
    ).markHistoryStep('tabStep'),
  );
  const isSameLoad = await isStep();
  await page.reload();
  const isAfterReload = await isStep();
  await page.evaluate(() => {
    const oldMark = { tabStep: true };
    window.history.replaceState({ ...window.history.state, ...oldMark }, '');
  });
  const isOldTrue = await isStep();
  const isRight = isSameLoad && !isAfterReload && !isOldTrue;
  const label = 'step mark: same load, after a reload, an old `true` mark';
  if (!isRight)
    failures.push(
      `${label}: ${isSameLoad}, ${isAfterReload}, ${isOldTrue} (want true, false, false)`,
    );
  console.log(
    `${isRight ? 'ok  ' : 'FAIL'} ${label} → ${isSameLoad}, ${isAfterReload}, ${isOldTrue}`,
  );
};
await runStepMark();

// A page opened in place and left for a tab reopens on Back on its own entry, never a second one: the next Back closes it, the one after leaves the app.
const runLeaveToReopen = async (cpuRate: number, isReloaded = false) => {
  const page = await browser.newPage();
  if (cpuRate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }
  await page.goto(`${origin}/home`);
  await tap('Enter app')(page);
  await tap('Open page')(page);
  await tap('Leave for tab')(page);
  if (isReloaded) await page.reload();
  const where = () => {
    const url = new URL(page.url());
    return `${url.pathname}${url.search}`;
  };
  await back(page);
  const first = where();
  await back(page);
  const second = where();
  await back(page);
  const third = where();
  const label = `leave a page for a tab${isReloaded ? ', reload' : ''}, Back ×3${cpuRate > 1 ? ` (CPU ×${cpuRate})` : ''}`;
  const isRight =
    first === '/app?day=1' && second === '/app' && third === '/home';
  if (!isRight) failures.push(`${label}: ${first}, ${second}, ${third}`);
  console.log(
    `${isRight ? 'ok  ' : 'FAIL'} ${label} → ${first}, ${second}, ${third}`,
  );
  await page.close();
};
await [1, 6].reduce(
  (done, cpuRate) => done.then(() => runLeaveToReopen(cpuRate)),
  Promise.resolve(),
);
await runLeaveToReopen(1, true);

// A door to a record on another tab opens it on that tab, and Back closes it, then leaves the tab, then the app.
const runRecordOnTab = async (cpuRate: number) => {
  const page = await browser.newPage();
  if (cpuRate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }
  await page.goto(`${origin}/home`);
  await tap('Enter app')(page);
  await tap('Open record on tab')(page);
  await page.waitForTimeout(100);
  const isOpen = await page.evaluate(() =>
    document.body.textContent?.includes('Record open'),
  );
  const where = () => {
    const url = new URL(page.url());
    return `${url.pathname}${url.search}`;
  };
  await back(page);
  const first = where();
  await back(page);
  const second = where();
  await back(page);
  const third = where();
  const label = `door to a record on another tab, Back ×3${cpuRate > 1 ? ` (CPU ×${cpuRate})` : ''}`;
  const isRight =
    isOpen === true &&
    first === '/app?tab=spend' &&
    second === '/app' &&
    third === '/home';
  if (!isRight)
    failures.push(`${label}: open ${isOpen}, ${first}, ${second}, ${third}`);
  console.log(
    `${isRight ? 'ok  ' : 'FAIL'} ${label} → open ${isOpen}, ${first}, ${second}, ${third}`,
  );
  await page.close();
};
await [1, 6].reduce(
  (done, cpuRate) => done.then(() => runRecordOnTab(cpuRate)),
  Promise.resolve(),
);
// The shared overlays: Back answers a confirm as Cancel, steps a guarded sheet through its question, closes the wide-screen form, and a closed confirm or sheet leaves no entry behind a door.
interface OverlayLanding {
  path: string;
  text: string;
  /** Labels of the triggers whose popover or menu is open. */
  expanded: string[];
}
const overlayJourneys: {
  name: string;
  steps: Step[];
  isRight: (landing: OverlayLanding) => boolean;
}[] = [
  {
    name: 'confirm over a page, Back cancels it',
    steps: [tap('Ask confirm'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Answer cancelled') &&
      !text.includes('Sure?'),
  },
  {
    name: 'confirm over a page, Back twice leaves the page',
    steps: [tap('Ask confirm'), back, back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'confirm answered, Back leaves the page',
    steps: [tap('Ask confirm'), tap('Yes'), back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'guarded sheet, Back asks first',
    steps: [tap('Open guarded sheet'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Typed work') &&
      text.includes('Discard what you typed?'),
  },
  {
    name: 'guarded sheet, Back to the question, Back keeps editing',
    steps: [tap('Open guarded sheet'), back, back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Typed work') &&
      !text.includes('Discard what you typed?'),
  },
  {
    name: 'guarded sheet, kept, Back asks again',
    steps: [tap('Open guarded sheet'), back, back, back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Typed work') &&
      text.includes('Discard what you typed?'),
  },
  {
    name: 'guarded sheet discarded, Back leaves the page',
    steps: [tap('Open guarded sheet'), back, tap('Discard'), back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'guarded sheet, an outside question over its own, then Escape asks again',
    steps: [
      tap('Open guarded sheet'),
      tap('Notification soon'),
      escape,
      waitForOutsideAsk,
      tap('Stay'),
      escape,
    ],
    isRight: ({ text }) =>
      text.includes('Typed work') &&
      text.includes('Discard what you typed?') &&
      !text.includes('Open the news?'),
  },
  {
    name: 'wide-screen form, Back closes it',
    steps: [tap('Open form screen'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      !text.includes('Form body') &&
      text.includes('Overlay page'),
  },
  {
    name: 'wide-screen form, Back twice leaves the page',
    steps: [tap('Open form screen'), back, back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'confirm then a door, Back returns to the page',
    steps: [tap('Confirm then leave'), tap('Go now'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Overlay page') &&
      !text.includes('Head out?'),
  },
  {
    name: 'sheet swapped for another in one tap, Back returns to the page',
    steps: [tap('Open sheet that swaps'), tap('Swap sheets'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Overlay page') &&
      !text.includes('Second body'),
  },
  {
    name: 'sheet swapped for another, Back twice leaves the page',
    steps: [tap('Open sheet that swaps'), tap('Swap sheets'), back, back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'guarded sheet, Escape asks first',
    steps: [tap('Open guarded sheet'), escape],
    isRight: ({ text }) =>
      text.includes('Keep editing') && text.includes('Typed work'),
  },
  {
    name: 'two asks in a row, Back cancels the second',
    steps: [tap('Ask twice'), tap('Next'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Answer chained no') &&
      !text.includes('Second ask?'),
  },
  {
    name: 'two asks in a row, then Back leaves the page',
    steps: [tap('Ask twice'), tap('Next'), back, back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'a pick from a browse sheet replaces the address, Back returns to the page',
    steps: [tap('Open browse'), tap('Pick a place'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' && !text.includes('Browse sheet'),
  },
  {
    name: 'a pick from a browse sheet lands on the place',
    steps: [tap('Open browse'), tap('Pick a place')],
    isRight: ({ path, text }) =>
      path === '/o/place' && text.includes('Place page'),
  },
  {
    name: 'menu, Back closes only the menu',
    steps: [tap('Open menu'), back],
    isRight: ({ path, expanded }) =>
      path === '/o/overlays' && !expanded.includes('Open menu'),
  },
  {
    name: 'menu, Back twice leaves the page',
    steps: [tap('Open menu'), back, back],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'menu pick that leaves, Back returns to the page',
    steps: [tap('Open menu'), tapItem('Menu go elsewhere'), back],
    isRight: ({ path, expanded }) =>
      path === '/o/overlays' && !expanded.includes('Open menu'),
  },
  {
    name: 'menu pick that opens a sheet, Back closes the sheet',
    steps: [tap('Open menu'), tapItem('Menu open sheet'), back],
    isRight: ({ path, text, expanded }) =>
      path === '/o/overlays' &&
      !text.includes('Second body') &&
      !expanded.includes('Open menu'),
  },
  {
    name: 'menu pick runs inside the tap',
    steps: [tap('Open menu'), tapItem('Menu check tap')],
    isRight: ({ text }) => text.includes('Answer tap kept'),
  },
  {
    name: 'menu in a sheet, Back closes only the menu',
    steps: [tap('Open the menu sheet'), tap('Open sheet menu'), back],
    isRight: ({ path, text, expanded }) =>
      path === '/o/overlays' &&
      text.includes('Menu sheet') &&
      !expanded.includes('Open sheet menu'),
  },
  {
    name: 'menu in a sheet, Back twice closes the sheet',
    steps: [tap('Open the menu sheet'), tap('Open sheet menu'), back, back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' && !text.includes('Menu sheet'),
  },
  {
    name: 'menu pick in a sheet, Back closes the sheet',
    steps: [
      tap('Open the menu sheet'),
      tap('Open sheet menu'),
      tapItem('Sheet menu pick'),
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/overlays' && !text.includes('Menu sheet'),
  },
  {
    name: 'popover, Back closes only the popover',
    steps: [tap('Open popover'), back],
    isRight: ({ path, expanded }) =>
      path === '/o/overlays' && !expanded.includes('Open popover'),
  },
  {
    name: 'question form, Back steps back one question',
    steps: [tap('Open questions'), tap('Pick a'), tap('Pick b'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' &&
      text.includes('Question b?') &&
      !text.includes('Question c?'),
  },
  {
    name: 'question form, Back three times closes it',
    steps: [
      tap('Open questions'),
      tap('Pick a'),
      tap('Pick b'),
      back,
      back,
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/overlays' && !text.includes('Questions sheet'),
  },
  {
    name: 'question form, Escape steps back one question',
    steps: [tap('Open questions'), tap('Pick a'), escape],
    isRight: ({ text }) =>
      text.includes('Question a?') && text.includes('Questions sheet'),
  },
  {
    name: 'question form, a row reopened, Back returns to the open question',
    steps: [
      tap('Open questions'),
      tap('Pick a'),
      tap('Pick b'),
      tap('Row a'),
      back,
    ],
    isRight: ({ text }) =>
      text.includes('Question c?') && !text.includes('Question a?'),
  },
  {
    name: 'question form answered, Back closes it',
    steps: [
      tap('Open questions'),
      tap('Pick a'),
      tap('Pick b'),
      tap('Pick c'),
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/overlays' && !text.includes('Questions sheet'),
  },
  {
    name: 'question form answered, Back twice leaves the page',
    steps: [
      tap('Open questions'),
      tap('Pick a'),
      tap('Pick b'),
      tap('Pick c'),
      back,
      back,
    ],
    isRight: ({ path }) => path === '/o/home',
  },
  {
    name: 'sheet door, Back returns to the page with the sheet closed',
    steps: [tap('Open sheet with door'), tap('Go elsewhere'), back],
    isRight: ({ path, text }) =>
      path === '/o/overlays' && !text.includes('Sheet with door'),
  },
  {
    name: 'sheet door on a kept page, Back reopens the sheet',
    steps: [
      tap('Open the kept page'),
      tap('Open kept sheet'),
      tap('Leave the kept page'),
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/kept' && text.includes('Kept sheet'),
  },
  {
    name: 'sheet reopened on a kept page, Back closes it',
    steps: [
      tap('Open the kept page'),
      tap('Open kept sheet'),
      tap('Leave the kept page'),
      back,
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/kept' && !text.includes('Kept sheet'),
  },
  {
    name: 'saved steps left by a menu, coming back opens the step left',
    steps: [
      back,
      tap('Start the steps'),
      tap('Next step'),
      tap('Next step'),
      tap('Open the menu'),
      tap('Leave the steps'),
      tap('Return to the steps'),
    ],
    isRight: ({ path, text }) =>
      path === '/o/steps' && text.includes('Saved step 3'),
  },
  {
    name: 'saved steps left by a menu, Back returns to the step left',
    steps: [
      back,
      tap('Start the steps'),
      tap('Next step'),
      tap('Next step'),
      tap('Open the menu'),
      tap('Leave the steps'),
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/steps' && text.includes('Saved step 3'),
  },
  {
    name: 'saved steps, Back still steps one back',
    steps: [
      back,
      tap('Start the steps'),
      tap('Next step'),
      tap('Next step'),
      back,
    ],
    isRight: ({ path, text }) =>
      path === '/o/steps' && text.includes('Saved step 2'),
  },
];
const runOverlay = async (
  { name, steps, isRight }: (typeof overlayJourneys)[number],
  cpuRate: number,
) => {
  const page = await browser.newPage();
  (
    page as unknown as {
      on: (event: string, handler: (error: Error) => void) => void;
    }
  ).on('pageerror', (error) =>
    failures.push(`${name}: page error ${error.message}`),
  );
  if (cpuRate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }
  await page.goto(`${origin}/o/home`);
  await tap('Enter overlays')(page);
  await steps.reduce(
    (done, step) => done.then(() => step(page)),
    Promise.resolve(),
  );
  const landing = await page.evaluate(() => ({
    path: window.location.pathname,
    text: document.body.innerText,
    expanded: Array.from(
      document.querySelectorAll('[aria-expanded="true"]'),
    ).map((node) => (node.textContent ?? '').trim()),
  }));
  const label = `${name}${cpuRate > 1 ? ` (CPU ×${cpuRate})` : ''}`;
  const result = isRight(landing);
  if (!result)
    failures.push(
      `${label}: ${landing.path} ${landing.text.replace(/\s+/g, ' ').slice(0, 120)}`,
    );
  console.log(
    `${result ? 'ok  ' : 'FAIL'} ${label} → ${landing.path}${result ? '' : ` ${landing.text.replace(/\s+/g, ' ')}`}`,
  );
  await page.close();
};
await [1, 6].reduce(
  (done, cpuRate) =>
    overlayJourneys.reduce(
      (inner, journey) => inner.then(() => runOverlay(journey, cpuRate)),
      done,
    ),
  Promise.resolve(),
);
await browser.close();
server.close();
assert.deepEqual(
  failures,
  [],
  `A door left the app, missed its target or lost the page:\n${failures.join('\n')}`,
);
console.log(
  'back-history: every door landed on its target, and a closed form left no entry',
);
