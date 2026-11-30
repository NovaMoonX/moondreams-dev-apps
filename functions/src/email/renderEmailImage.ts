import { lookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

import { logger } from 'firebase-functions';
import type { Browser, HTTPRequest } from 'puppeteer-core';

/** The width of a typical phone's screen in CSS pixels; an email is drawn as a phone's mail app draws it. */
export const PHONE_WIDTH = 390;
const PIXEL_RATIO = 2;
/** WebP refuses a side over 16,383 pixels, so a very long email is cut there. */
const MAX_HEIGHT = Math.floor(16_000 / PIXEL_RATIO);
const LOAD_WAIT_MS = 15_000;
const DRAW_LIMIT_MS = 45_000;
const RESOURCE_WAIT_MS = 8_000;
const MAX_RESOURCE_BYTES = 5 * 1024 * 1024;
const LOADED_TYPES = new Set(['document', 'image', 'font', 'stylesheet']);

const PRIVATE_RANGES = new BlockList();
(
  [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['224.0.0.0', 3],
  ] as const
).forEach(([net, prefix]) => PRIVATE_RANGES.addSubnet(net, prefix, 'ipv4'));
(
  [
    ['::', 127],
    ['fc00::', 7],
    ['fe80::', 10],
    ['ff00::', 8],
  ] as const
).forEach(([net, prefix]) => PRIVATE_RANGES.addSubnet(net, prefix, 'ipv6'));

/** True for an address on a private, loopback, link-local or otherwise non-public range, IPv4 written inside IPv6 included. */
export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return PRIVATE_RANGES.check(mapped[1], 'ipv4');
  const family = isIP(address);
  if (family === 0) return true;
  return PRIVATE_RANGES.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

/** Only the page itself and the pictures, fonts and styles an email shows, from a named public host: no frames or calls, no address typed as numbers, no single-word host. */
export function isLoadAllowed(url: string, resourceType: string): boolean {
  if (!LOADED_TYPES.has(resourceType)) return false;
  if (url.startsWith('data:') || url === 'about:blank') return true;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      host.includes('.') &&
      isIP(host.replace(/^\[|\]$/g, '')) === 0 &&
      !/(^|\.)(localhost|internal|local)$/.test(host)
    );
  } catch {
    return false;
  }
}

/** Resolves a host and refuses it when any answer is private; the connection uses the answer that was checked, so a name can't change its address in between. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, answers) => {
    if (error) return callback(error, '', 0);
    const found = answers as unknown as { address: string; family: number }[];
    if (
      found.length === 0 ||
      found.some((entry) => isPrivateAddress(entry.address))
    ) {
      return callback(new Error('private address refused'), '', 0);
    }
    if ((options as { all?: boolean }).all) {
      return (callback as unknown as (e: null, a: typeof found) => void)(
        null,
        found,
      );
    }
    return callback(null, found[0].address, found[0].family);
  });
};

interface Fetched {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

/** Fetches one of the email's resources from the function itself, through the checked lookup, without following redirects (the page asks again for the new address and that ask is checked too). */
const fetchResource = (url: string) =>
  new Promise<Fetched>((resolve, reject) => {
    const parsed = new URL(url);
    const send = parsed.protocol === 'https:' ? httpsRequest : httpRequest;
    const outgoing = send(
      parsed,
      {
        lookup: publicLookup,
        timeout: RESOURCE_WAIT_MS,
        headers: { accept: '*/*' },
      },
      (incoming) => {
        const chunks: Buffer[] = [];
        let size = 0;
        incoming.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESOURCE_BYTES) {
            incoming.destroy(new Error('resource too large'));
            return;
          }
          chunks.push(chunk);
        });
        incoming.on('error', reject);
        incoming.on('end', () => {
          const kept = ['content-type', 'location'].flatMap((name) => {
            const value = incoming.headers[name];
            return typeof value === 'string' ? [[name, value] as const] : [];
          });
          resolve({
            status: incoming.statusCode ?? 502,
            headers: Object.fromEntries(kept),
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    outgoing.on('timeout', () =>
      outgoing.destroy(new Error('resource timed out')),
    );
    outgoing.on('error', reject);
    outgoing.end();
  });

const answer = async (request: HTTPRequest) => {
  const url = request.url();
  if (!isLoadAllowed(url, request.resourceType())) {
    return request.abort('blockedbyclient');
  }
  if (url.startsWith('data:') || url === 'about:blank')
    return request.continue();
  try {
    const fetched = await fetchResource(url);
    return await request.respond(fetched);
  } catch {
    return request.abort('blockedbyclient');
  }
};

const PAGE_HEAD =
  '<meta charset="utf-8"><meta name="color-scheme" content="light">' +
  `<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'">` +
  '<style>html{font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.4;background:#fff;color:#000}</style>';

/** The email wrapped so its own scripts never run, as in a mail app, with a mail app's plain sans-serif for an email that sets no font. */
export const toPageHtml = (html: string) =>
  /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (head) => `${head}${PAGE_HEAD}`)
    : `<!doctype html><html><head>${PAGE_HEAD}</head><body>${html}</body></html>`;

/** Runs in the page: takes away what a mail app added when the person forwarded the email by hand, so the picture starts at the original. */
const STRIP_FORWARD_HEADER = `(() => {
  const KEPT = new Set(['STYLE', 'META', 'LINK', 'TITLE', 'HEAD']);
  const HEADER_LINE = /^(from|to|cc|subject|date|sent|reply-to)\\s*:/i;
  const removeBefore = (marker) => {
    for (let node = marker; node !== document.body && node.parentElement; node = node.parentElement) {
      const siblings = Array.from(node.parentElement.childNodes);
      siblings.slice(0, siblings.indexOf(node)).filter((sibling) => !KEPT.has(sibling.nodeName)).forEach((sibling) => sibling.remove());
    }
  };
  const isBlank = (node) => node && (node.nodeName === 'BR' || (node.nodeType === 3 && !node.textContent.trim()));
  const flatten = (quote) => {
    Object.assign(quote.style, { margin: '0', padding: '0', border: 'none' });
    while (isBlank(quote.firstChild)) quote.firstChild.remove();
  };
  const gmail = Array.from(document.querySelectorAll('.gmail_attr')).find((entry) => /forwarded message/i.test(entry.textContent || ''));
  if (gmail) {
    removeBefore(gmail);
    const quote = gmail.closest('.gmail_quote');
    gmail.remove();
    if (quote) flatten(quote);
    return;
  }
  const outlook = document.querySelector('#divRplyFwdMsg');
  if (outlook) {
    removeBefore(outlook);
    const after = outlook.parentElement;
    outlook.remove();
    if (after) while (isBlank(after.firstChild)) after.firstChild.remove();
    return;
  }
  const elements = () => Array.from(document.body.querySelectorAll('*'));
  const apple = elements().reverse().find((entry) => /^begin forwarded message/i.test((entry.textContent || '').trim()));
  if (!apple) return;
  removeBefore(apple);
  apple.remove();
  const lines = (entry) => entry.innerText.split('\\n').map((line) => line.trim()).filter(Boolean);
  const isHeaderOnly = (entry) => lines(entry).every((line) => HEADER_LINE.test(line));
  for (let round = 0; round < 8; round += 1) {
    const first = elements().find((entry) => lines(entry).length > 0 && !(HEADER_LINE.test(lines(entry)[0]) && !isHeaderOnly(entry)));
    if (!first || !isHeaderOnly(first)) break;
    first.remove();
  }
  document.querySelectorAll('blockquote[type="cite"]').forEach(flatten);
})()`;

/** Runs in the page: a picture that didn't load is hidden, as a mail app hides it, a designed email (a wide table) sits edge to edge, a plain one gets a margin, and anything wider than the phone is scaled down to fit, as a phone's mail app does. Answers the drawn height. */
const fitToPhone = (width: number) => `(() => {
  Array.from(document.images).filter((image) => image.complete && image.naturalWidth === 0).forEach((image) => { image.style.display = 'none'; });
  const isDesigned = Array.from(document.querySelectorAll('table')).some((table) => table.getBoundingClientRect().width >= ${width} * 0.9);
  document.body.style.margin = isDesigned ? '0' : '16px';
  const wide = document.documentElement.scrollWidth;
  if (wide > ${width}) document.documentElement.style.zoom = String(${width} / wide);
  const content = document.createRange();
  content.selectNodeContents(document.body);
  const zoom = Number(document.documentElement.style.zoom || 1);
  return Math.ceil(content.getBoundingClientRect().bottom + parseFloat(getComputedStyle(document.body).marginBottom) * zoom);
})()`;

let browserStart: Promise<Browser> | null = null;
let queue: Promise<unknown> = Promise.resolve();

const launchBrowser = async () => {
  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([
    import('@sparticuz/chromium'),
    import('puppeteer-core'),
  ]);
  const browser = await puppeteer.launch({
    args: chromium.args,
    executablePath: await chromium.executablePath(),
    headless: true,
  });
  browser.on('disconnected', () => {
    browserStart = null;
  });
  return browser;
};

const openBrowser = () => {
  browserStart ??= launchBrowser().catch((error: unknown) => {
    browserStart = null;
    throw error;
  });
  return browserStart;
};

async function draw(html: string): Promise<Buffer> {
  const browser = await openBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({
      width: PHONE_WIDTH,
      height: 800,
      deviceScaleFactor: PIXEL_RATIO,
    });
    await page.setRequestInterception(true);
    page.on('request', (request: HTTPRequest) => {
      void answer(request).catch(() => undefined);
    });
    await page
      .setContent(toPageHtml(html), {
        waitUntil: 'load',
        timeout: LOAD_WAIT_MS,
      })
      .catch(() => undefined);
    await page.evaluate(STRIP_FORWARD_HEADER);
    const height = Number(await page.evaluate(fitToPhone(PHONE_WIDTH)));
    const shot = await page.screenshot({
      type: 'webp',
      quality: 82,
      captureBeyondViewport: true,
      clip: {
        x: 0,
        y: 0,
        width: PHONE_WIDTH,
        height: Math.max(1, Math.min(height, MAX_HEIGHT)),
      },
    });
    return Buffer.from(shot);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** A draw that hangs closes the browser, so the next email starts a fresh one instead of waiting behind it. */
const drawWithin = (html: string) => {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const closing = browserStart;
      browserStart = null;
      void closing?.then((browser) => browser.close()).catch(() => undefined);
      reject(new Error('drawing took too long'));
    }, DRAW_LIMIT_MS);
  });
  return Promise.race([draw(html), limit]).finally(() => clearTimeout(timer));
};

/** A picture of an email's HTML as a phone's mail app shows it, its pictures loaded; null when it can't be drawn. One email is drawn at a time per instance. */
export function renderEmailImage(html: string): Promise<Buffer | null> {
  const run = queue.then(() => drawWithin(html));
  queue = run.catch(() => undefined);
  return run.catch((error: unknown) => {
    logger.warn('email.renderFailed', {
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  });
}
