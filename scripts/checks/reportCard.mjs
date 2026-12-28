import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import { chromium } from 'playwright';
import { build } from 'vite';

const src = path.resolve('src');
const outDir = path.resolve('card-build');
await build({
  configFile: false,
  root: path.resolve('scripts/checks/reportCard'),
  plugins: [tailwindcss()],
  resolve: {
    alias: [
      { find: '@lib/firebase/config', replacement: path.resolve('scripts/checks/reportCard/firebaseStub.ts') },
      ...['apps', 'components', 'hooks', 'lib'].map((name) => ({ find: `@${name}`, replacement: path.join(src, name) })),
      { find: /^@\//, replacement: `${src}/` },
    ],
  },
  build: { outDir, emptyOutDir: true },
});
const server = createServer(async (request, response) => {
  const isAsset = request.url?.startsWith('/assets/');
  const file = path.join(outDir, isAsset ? request.url : 'index.html');
  const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
  response.writeHead(200, { 'content-type': type });
  response.end(await readFile(file));
});
await new Promise((resolve) => server.listen(4179, '127.0.0.1', resolve));
mkdirSync('card-pictures', { recursive: true });
const browser = await chromium.launch();
for (const [name, width, colorScheme] of [['phone', 412, 'light'], ['phone-dark', 412, 'dark'], ['wide', 800, 'light']]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1.5, colorScheme });
  page.on('pageerror', (error) => console.error('page error', error.message));
  await page.goto('http://127.0.0.1:4179');
  if (colorScheme === 'dark') await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `card-pictures/${name}.jpg`, type: 'jpeg', quality: 75, fullPage: true });
  console.log(name, await page.evaluate(() => ({ width: document.documentElement.scrollWidth, text: document.body.innerText })));
}
await browser.close();
server.close();
