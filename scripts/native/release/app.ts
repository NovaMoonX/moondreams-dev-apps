import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FIREBASE_PROJECT = 'moondreams-dev-apps';
export const EXPO_ACCOUNT = process.env.EXPO_ACCOUNT ?? 'novamoon';

export type WhatsNewRelease = {
  version: string;
  date: string;
  showModal: boolean;
  whoSeesYou?: string;
  entries: { emoji: string; title: string; description: string }[];
};

export type MobileApp = {
  id: string;
  dir: string;
  name: string;
  bundleId: string;
  version: string;
  expoFullName: string;
  /** Whether this release locks older versions out (`LOCK_OLDER_VERSIONS` in src/constants/version.ts; locks when unset). */
  lockOlderVersions: boolean;
};

/** One mobile app's release facts, read from `native/<app>/app.config.js` without running it (APP picks the app). */
export function readApp(id = process.env.APP ?? ''): MobileApp {
  if (!/^[a-z0-9-]+$/.test(id))
    throw new Error(`Set APP to a mobile app id like waybi (got "${id}").`);
  const dir = resolve('native', id);
  const configPath = join(dir, 'app.config.js');
  if (!existsSync(configPath))
    throw new Error(`No mobile app at native/${id}/ (no app.config.js).`);
  const config = readFileSync(configPath, 'utf8');
  const read = (pattern: RegExp, what: string) => {
    const value = config.match(pattern)?.[1];
    if (!value)
      throw new Error(
        `native/${id}/app.config.js has no ${what} this script can read.`,
      );
    return value;
  };
  const slug = read(/\bslug: '([^']+)'/, 'slug');
  return {
    id,
    dir,
    name: read(/\bname: '([^']+)'/, 'name'),
    bundleId: read(/\b(?:APP_ID =|bundleIdentifier:) '([^']+)'/, 'bundle id'),
    version: read(/\bversion: '(\d+\.\d+\.\d+)'/, 'version'),
    expoFullName: `@${EXPO_ACCOUNT}/${slug}`,
    lockOlderVersions: readLockOlder(dir),
  };
}

/** The app's What's new history (`src/constants/whatsNew.ts`), checked for shape since it is loaded by path. */
export async function readWhatsNew(app: MobileApp): Promise<WhatsNewRelease[]> {
  const module: { WHATS_NEW?: unknown } = await import(
    pathToFileURL(join(app.dir, 'src/constants/whatsNew.ts')).href
  );
  if (!Array.isArray(module.WHATS_NEW))
    throw new Error(
      `native/${app.id}/src/constants/whatsNew.ts exports no WHATS_NEW list.`,
    );
  return module.WHATS_NEW as WhatsNewRelease[];
}

export function ok(message: string): void {
  console.log(`✓ ${message}`);
}

export function fail(message: string): never {
  console.log(
    process.env.GITHUB_ACTIONS ? `::error::${message}` : `✗ ${message}`,
  );
  process.exit(1);
}

/** `LOCK_OLDER_VERSIONS` from the app's src/constants/version.ts: an app that doesn't say keeps locking, as before. */
export function readLockOlder(dir: string): boolean {
  const versionPath = join(dir, 'src', 'constants', 'version.ts');
  if (!existsSync(versionPath)) return true;
  const said = readFileSync(versionPath, 'utf8').match(/\bLOCK_OLDER_VERSIONS\s*(?::\s*boolean\s*)?=\s*(true|false)\b/)?.[1];
  return said !== 'false';
}
