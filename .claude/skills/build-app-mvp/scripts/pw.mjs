// shared helpers for throwaway validation scripts
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
export const BASE = process.env.PW_BASE ?? 'http://127.0.0.1:5173';
// The sandbox can't reach outside services, so a screen fed by them would look complete without them: answer with fixtures.
const FIXTURE_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6c177"/><stop offset=".6" stop-color="#e07a5f"/><stop offset="1" stop-color="#2a9d8f"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/></svg>`;
export async function fillOutsideData(ctx) {
  // App Check's debug-token exchange goes to Google, which the sandbox can't reach; without a token every enforced callable answers 401. The emulator accepts any well-formed token.
  await ctx.route(/firebaseappcheck\.googleapis\.com/, (route) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const token = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ sub: 'local', provider: 'debug', iat: now, exp: now + 3600 })}.sig`;
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ token, ttl: '3600s' }) });
  });
  await ctx.route(/picsum\.photos|images\.unsplash\.com/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: FIXTURE_IMAGE }));
  await ctx.route(/api\.open-meteo\.com\/v1\/forecast/, (route) => {
    const url = new URL(route.request().url());
    const start = new Date(`${url.searchParams.get('start_date')}T00:00:00Z`);
    const end = new Date(`${url.searchParams.get('end_date')}T00:00:00Z`);
    const days = Array.from({ length: Math.max(0, Math.round((end - start) / 86_400_000) + 1) }, (_, i) => new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10));
    const hours = days.flatMap((day) => Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`));
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        timezone: url.searchParams.get('timezone'),
        daily: { time: days, weather_code: days.map((_, i) => [1, 61, 3, 0][i % 4]), temperature_2m_max: days.map((_, i) => 58 + i), temperature_2m_min: days.map((_, i) => 44 + i), precipitation_probability_max: days.map((_, i) => [10, 70, 30, 0][i % 4]) },
        hourly: { time: hours, weather_code: hours.map(() => 2), temperature_2m: hours.map(() => 52), precipitation_probability: hours.map(() => 20) },
      }),
    });
  });
}
export async function open({ mobile = true, showToasts = false, colorScheme = 'light', viewport = null, deviceScaleFactor = 1 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ timezoneId: 'America/Los_Angeles', colorScheme, deviceScaleFactor, viewport: viewport ?? (mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }) });
  await ctx.addInitScript((keepToasts) => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.firebase-emulator-warning{display:none!important}' + (keepToasts ? '' : ' [role="region"].fixed.pointer-events-none{display:none!important}'); document.head.appendChild(st); }); }, showToasts);
  await fillOutsideData(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('DEBUG')) console.log('CONSOLE', m.text().slice(0, 300)); });
  return { browser, page };
}
// A browser whose sign-in outlives it: sign in on the dev server, then serve the production build (`npx vite build --outDir <dir>`,
// `npx vite preview --outDir <dir> --port 5173`) on the same origin and open again; the service worker is blocked so the new build is the one served.
export async function openPersistent(dir, { viewport = { width: 390, height: 844 } } = {}) {
  const ctx = await chromium.launchPersistentContext(dir, { viewport, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  await fillOutsideData(ctx);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  return { ctx, page };
}
// The responsive check: clicks `selector` at a `rate`× CPU throttle and returns the ms until the next frame (paint) and until
// the page has been quiet for 300 ms (settled). Time each tap a few times after a first visit, on the production build.
export async function timeTap(page, selector, { rate = 4 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const result = await page.evaluate(async (selector) => {
    const target = document.querySelector(selector);
    if (!target) return null;
    const start = performance.now();
    target.click();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const paint = performance.now() - start;
    const settled = await new Promise((resolve) => {
      let last = performance.now();
      const observer = new MutationObserver(() => { last = performance.now(); });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      const check = () => { if (performance.now() - last > 300) { observer.disconnect(); resolve(last - start); } else setTimeout(check, 50); };
      setTimeout(check, 50);
    });
    return { paint: Math.round(paint), settled: Math.round(settled) };
  }, selector);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await cdp.detach();
  return result;
}
export async function signIn(page, label = 'Alex') {
  await page.goto(BASE + '/');
  await page.getByRole('button', { name: /Dev/ }).first().click();
  await page.getByText(label, { exact: false }).last().click();
  await page.waitForTimeout(2500);
}
// An Android keyboard shrinks the viewport when a field takes focus (`interactive-widget=resizes-content`), flipping every height rule; call after tapping the field.
export async function raiseKeyboard(page, height = 460) {
  const { width, height: before } = page.viewportSize();
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(600);
  return before;
}
export async function lowerKeyboard(page, height) {
  const { width } = page.viewportSize();
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(600);
}
// Everything drawn outside the box that should hold it: in each open dialog, a visible element whose rect runs past the
// dialog's card (or the screen) with no scroller between them clipping it. An empty list means nothing spills.
export async function findSpills(page) {
  return page.evaluate(() => {
    const clips = (el) => getComputedStyle(el).overflowY !== 'visible' || getComputedStyle(el).overflowX !== 'visible';
    const isClipped = (el, stop) => Boolean(el) && el !== stop && (clips(el) || isClipped(el.parentElement, stop));
    const boxes = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().height > 0);
    return boxes.flatMap((dialog) => {
      const card = [dialog, ...dialog.querySelectorAll('*')].find((el) => getComputedStyle(el).maxHeight !== 'none') ?? dialog;
      const edge = card.getBoundingClientRect();
      const limit = { top: Math.max(edge.top, 0), bottom: Math.min(edge.bottom, window.innerHeight) };
      return [...card.querySelectorAll('*')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (r.height === 0 || r.width === 0 || getComputedStyle(el).visibility === 'hidden') return [];
        if (getComputedStyle(el).position === 'fixed') return [];
        const isPast = r.bottom > limit.bottom + 1 || r.top < limit.top - 1;
        if (!isPast) return [];
        return isClipped(el.parentElement, card.parentElement) ? [] : [`${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 40)}" ${Math.round(r.top)}–${Math.round(r.bottom)} past ${Math.round(limit.top)}–${Math.round(limit.bottom)}`];
      });
    });
  });
}
// Words that run sideways past the card, tile, pill or button drawn around them (or past the screen), anywhere on the page:
// each line of text against its nearest ancestor with a border, a fill or a clipped edge. Skipped as deliberate: an ellipsis, a line clamp,
// a scroller (`overflow-auto|scroll`, `overflow-x-*`), a box marked `data-clips-text`, and a carousel's next slide (a block
// at least half as wide as the clipped box, wholly outside it); a smaller piece pushed wholly outside is listed.
// It also lists a round mark (an avatar, an icon disc) that its row squeezed narrower than it is tall, and a corner icon drawn over a tile's words.
// It scrolls the page through first, since a long list builds its rows only near the screen.
// `findSpills` is the vertical check for dialogs. Run at 320, 360 and 390px; an empty list means every line fits
// (a blank or locked-out page is an entry of its own; a page still loading is not, so wait for it).
// `textScale` draws the words larger while it measures: a real phone's text runs wider than this browser's, so 1.15 is the default.
export async function findTextOverflow(page, { textScale = 1.15 } = {}) {
  await page.evaluate(async () => {
    const isTall = (el) => el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY);
    const scrollers = [document.scrollingElement, ...[...document.querySelectorAll('body *')].filter(isTall)];
    await scrollers.reduce(async (before, el) => {
      await before;
      const start = el.scrollTop;
      const stride = Math.max(1, el.clientHeight * 0.8);
      const steps = Math.min(40, Math.ceil(el.scrollHeight / stride));
      await Array.from({ length: steps }, (_, i) => i + 1).reduce(async (last, i) => {
        await last;
        el.scrollTop = i * stride;
        await new Promise((done) => setTimeout(done, 60));
      }, Promise.resolve());
      el.scrollTop = start;
    }, Promise.resolve());
    await new Promise((done) => setTimeout(done, 800));
  });
  return page.evaluate((textScale) => {
    const shown = document.body.innerText.trim();
    if (shown.length < 20 || /you do not have access to this area/i.test(shown)) return [`nothing measured: the page shows "${shown.slice(0, 60)}"`];
    const isPainted = (style) => (parseFloat(style.borderLeftWidth) > 0 && parseFloat(style.borderRightWidth) > 0 && style.borderLeftStyle !== 'none') || (style.backgroundColor !== 'transparent' && !/^rgba\([^)]*, 0\)$|\/ 0\)$/.test(style.backgroundColor));
    const findHolder = (el) => {
      if (!el || el === document.documentElement) return { left: 0, right: document.documentElement.clientWidth, name: 'screen' };
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.opacity === '0') return null;
      if (style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none' || el.hasAttribute('data-clips-text') || /(^|[\s:])overflow-(x-)?(auto|scroll)/.test(el.getAttribute('class') ?? '') || /overflow-x:\s*(auto|scroll)/.test(el.getAttribute('style') ?? '')) return null;
      const isInline = style.display === 'inline';
      const isClipper = !isInline && style.overflowX !== 'visible' && el !== document.body;
      if (isClipper && el.clientWidth <= 2) return null;
      if (isClipper || (!isInline && isPainted(style))) { const r = el.getBoundingClientRect(); return { el, left: r.left, right: r.right, isClipper, name: `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').split(/\s+/).slice(0, 4).join('.')}` }; }
      if (style.position === 'absolute' || style.position === 'fixed') return null;
      return findHolder(el.parentElement);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.textContent.trim() && node.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(node.parentElement.tagName)) texts.push(node);
    }
    const holders = [...new Set(texts.map((node) => node.parentElement))].filter((el) => el instanceof HTMLElement);
    const sizes = holders.map((el) => [el, el.style.getPropertyValue('font-size'), el.style.getPropertyPriority('font-size'), parseFloat(getComputedStyle(el).fontSize)]);
    sizes.forEach(([el, , , size]) => el.style.setProperty('font-size', `${size * textScale}px`, 'important'));
    const found = texts.flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      const holder = rects.length > 0 ? findHolder(node.parentElement) : null;
      if (!holder) return [];
      const isOutside = (r) => r.left >= holder.right || r.right <= holder.left;
      const findSlide = (el, slide = null) => (!el || el === holder.el ? slide : findSlide(el.parentElement, isOutside(el.getBoundingClientRect()) ? el : slide));
      const isNextSlide = holder.isClipper && (findSlide(node.parentElement)?.getBoundingClientRect().width ?? 0) >= (holder.right - holder.left) / 2;
      const inView = isNextSlide ? rects.filter((r) => !isOutside(r)) : rects;
      const past = Math.max(...inView.map((r) => Math.max(r.right - holder.right, holder.left - r.left)));
      return past > 1 ? [`"${node.textContent.trim().slice(0, 50)}" runs ${Math.round(past)}px past ${holder.name}`] : [];
    });
    const covered = texts.flatMap((node) => {
      const holder = findHolder(node.parentElement);
      if (!holder?.el || holder.el.className?.includes?.('rounded-full')) return [];
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      const icons = [...holder.el.querySelectorAll('button svg')].filter((svg) => {
        const corner = svg.closest('.absolute');
        return corner && !svg.closest('.fixed, .sticky') && corner !== holder.el && holder.el.contains(corner) && !corner.contains(node) && corner.getBoundingClientRect().width <= 48 && getComputedStyle(corner).position === 'absolute';
      });
      const over = Math.max(0, ...icons.flatMap((svg) => { const i = svg.getBoundingClientRect(); return rects.map((r) => (Math.min(r.bottom, i.bottom) - Math.max(r.top, i.top) > 2 ? Math.min(r.right, i.right) - Math.max(r.left, i.left) : 0)); }));
      return over > 1 ? [`"${node.textContent.trim().slice(0, 50)}" runs ${Math.round(over)}px under a corner icon in ${holder.name}`] : [];
    });
    const squashed = [...document.querySelectorAll('[class*="rounded-full"]')].flatMap((el) => {
      const names = (el.getAttribute('class') ?? '').split(/\s+/);
      const isSquare = names.some((name) => /^size-[\d.]+!?$/.test(name)) || names.some((name) => /^w-[\d.]+!?$/.test(name) && names.includes(name.replace('w-', 'h-')));
      const r = el.getBoundingClientRect();
      return isSquare && r.width > 0 && r.height - r.width > 1 ? [`"${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 50)}" circle squashed by ${Math.round(r.height - r.width)}px: ${names.slice(0, 5).join('.')}`] : [];
    });
    sizes.forEach(([el, size, priority]) => (size ? el.style.setProperty('font-size', size, priority) : el.style.removeProperty('font-size')));
    return [...found, ...covered, ...squashed];
  }, textScale);
}
