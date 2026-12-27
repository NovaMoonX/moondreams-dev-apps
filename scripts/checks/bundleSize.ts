import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// The service worker's default ceiling: a larger file is left out of the offline copy, and the build stops.
const PRECACHE_LIMIT = 2 * 1024 * 1024;
const WARN_AT = PRECACHE_LIMIT * 0.9;
// Downloaded only when someone turns the feature on, so never precached (`globIgnores` in vite.config.ts).
const NOT_PRECACHED = /^(piperWorker|textWorker)-|^speech\/asr\//;

const toKb = (bytes: number) => `${(bytes / 1000).toFixed(0)} kB`;

/** Fails, naming each one, when a built js or css file is close to the offline cache's size ceiling. */
export async function checkBundleSize(distDir: string) {
  const names = await readdir(distDir, { recursive: true });
  const files = names
    .map((name) => name.split(path.sep).join('/'))
    .filter((name) => /\.(js|css)$/.test(name))
    .filter((name) => !NOT_PRECACHED.test(name.replace(/^assets\//, '')));
  if (files.length === 0) throw new Error(`No built files in ${distDir}`);
  const sizes = await Promise.all(
    files.map(async (name) => ({
      name,
      bytes: (await stat(path.join(distDir, name))).size,
    })),
  );
  const large = sizes.filter(({ bytes }) => bytes > WARN_AT);
  if (large.length > 0) {
    const list = large
      .map(({ name, bytes }) => `${name}: ${toKb(bytes)}`)
      .join('\n');
    throw new Error(
      `Over 90% of the ${toKb(PRECACHE_LIMIT)} precache limit. Split it with a lazy part:\n${list}`,
    );
  }
  const [largest] = sizes.sort((a, b) => b.bytes - a.bytes);
  console.log(
    `bundle-size: ${files.length} files under ${toKb(WARN_AT)}; largest ${largest.name} ${toKb(largest.bytes)}`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await checkBundleSize(path.resolve(process.argv[2] ?? 'dist'));
}
