import { lookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { LookupFunction } from 'node:net';

import type { Browser, HTTPRequest } from 'puppeteer-core';

import { isPublicAddress } from '../linkMetadata/safeFetch.js';

const LOAD_WAIT_MS = 15_000;
const DRAW_LIMIT_MS = 45_000;
const QUEUE_LIMIT_MS = 50_000;
const RESOURCE_WAIT_MS = 8_000;
const MAX_RESOURCE_BYTES = 5 * 1024 * 1024;
/** A browser refuses an image side over 16,383 pixels, so a very long page is cut there. */
const MAX_SIDE_PIXELS = 16_000;

export interface HtmlImageOptions {
  /** The page's width in CSS pixels. */
  width: number;
  pixelRatio: number;
  type: 'png' | 'webp';
  quality?: number;
  /** A script run in the page after it loads; when it answers a number, that is the height to draw in CSS pixels, else the page's own height is drawn. */
  prepare?: string;
  /** Whether the page may load one of its resources. Without it nothing is loaded from the network; `data:` addresses are always allowed. */
  allowRequest?: (url: string, resourceType: string) => boolean;
}

/** Resolves a host and refuses it when any answer is private; the connection uses the answer that was checked, so a name can't change its address in between. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, answers) => {
    if (error) return callback(error, '', 0);
    const found = answers as unknown as { address: string; family: number }[];
    if (
      found.length === 0 ||
      found.some((entry) => !isPublicAddress(entry.address))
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

/** Fetches one of the page's resources from the function itself, through the checked lookup, without following redirects (the page asks again for the new address and that ask is checked too). */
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

const answer = async (
  request: HTTPRequest,
  allowRequest: HtmlImageOptions['allowRequest'],
) => {
  const url = request.url();
  if (url.startsWith('data:') || url === 'about:blank') {
    return request.continue();
  }
  if (!allowRequest?.(url, request.resourceType())) {
    return request.abort('blockedbyclient');
  }
  try {
    const fetched = await fetchResource(url);
    return await request.respond(fetched);
  } catch {
    return request.abort('blockedbyclient');
  }
};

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
  return browser;
};

/** The shared slot is cleared only while it still holds this browser, so a closing old one never orphans its replacement. */
const openBrowser = () => {
  if (browserStart) return browserStart;
  const mine: Promise<Browser> = launchBrowser().then(
    (browser) => {
      browser.on('disconnected', () => {
        if (browserStart === mine) browserStart = null;
      });
      return browser;
    },
    (error: unknown) => {
      if (browserStart === mine) browserStart = null;
      throw error;
    },
  );
  browserStart = mine;
  return mine;
};

async function draw(html: string, options: HtmlImageOptions): Promise<Buffer> {
  const { width, pixelRatio, type, quality, prepare, allowRequest } = options;
  const browser = await openBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({
      width,
      height: 800,
      deviceScaleFactor: pixelRatio,
    });
    await page.setRequestInterception(true);
    page.on('request', (request: HTTPRequest) => {
      void answer(request, allowRequest).catch(() => undefined);
    });
    await page
      .setContent(html, { waitUntil: 'load', timeout: LOAD_WAIT_MS })
      .catch(() => undefined);
    const prepared: unknown =
      prepare === undefined ? null : await page.evaluate(prepare);
    const height =
      typeof prepared === 'number'
        ? prepared
        : Number(
            await page.evaluate(
              'Math.ceil(document.documentElement.scrollHeight)',
            ),
          );
    const shot = await page.screenshot({
      type,
      ...(quality === undefined ? {} : { quality }),
      captureBeyondViewport: true,
      clip: {
        x: 0,
        y: 0,
        width,
        height: Math.max(
          1,
          Math.min(height, Math.floor(MAX_SIDE_PIXELS / pixelRatio)),
        ),
      },
    });
    return Buffer.from(shot);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** A draw that hangs closes the browser, so the next one starts a fresh browser instead of waiting behind it. */
const drawWithin = (html: string, options: HtmlImageOptions) => {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const closing = browserStart;
      browserStart = null;
      void closing?.then((browser) => browser.close()).catch(() => undefined);
      reject(new Error('drawing took too long'));
    }, DRAW_LIMIT_MS);
  });
  return Promise.race([draw(html, options), limit]).finally(() =>
    clearTimeout(timer),
  );
};

/** A picture of a complete HTML page as a browser of the given width draws it, one page at a time per instance. Rejects when it can't be drawn. */
export function renderHtmlImage(
  html: string,
  options: HtmlImageOptions,
): Promise<Buffer> {
  const queuedAt = Date.now();
  const run = queue.then(() => {
    if (Date.now() - queuedAt > QUEUE_LIMIT_MS) {
      throw new Error('waited too long for an earlier drawing');
    }
    return drawWithin(html, options);
  });
  queue = run.catch(() => undefined);
  return run;
}
