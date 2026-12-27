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

/**
 * The links the update screen's "Update" button opens, written with every update prompt (`publishGate.ts`): the app's
 * Play page (internal testers get the update there too) and, until the app is in the App Store, the TestFlight app.
 */
export function storeLinks(app: MobileApp): { androidStoreUrl: string; iosStoreUrl: string } {
  return {
    androidStoreUrl: `https://play.google.com/store/apps/details?id=${app.bundleId}`,
    iosStoreUrl: 'itms-beta://',
  };
}

/** Where an app's store builds go and when its users are asked to update: `native/<app>/store-tracks.json`. */
export type StoreTracks = {
  /** The Play track builds go to. Only `internal` has no Google review, so only there are phones asked at once. */
  android: string;
  /** Where iPhones install it: TestFlight (asked once the TestFlight group can install it) or the App Store. */
  ios: 'testflight' | 'appstore';
};

/**
 * The app's store tracks, read from `native/<app>/store-tracks.json`. With no file, today's tracks: Play internal
 * testing and TestFlight. A closed test or the App Store has a review, so a release there can't ask phones to update
 * the moment it's sent (owner's family release, Dec 27: family would be locked out during each review).
 */
export function readStoreTracks(app: Pick<MobileApp, 'id' | 'dir'>): StoreTracks {
  const path = join(app.dir, 'store-tracks.json');
  if (!existsSync(path)) return { android: 'internal', ios: 'testflight' };
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const android = raw.android ?? 'internal';
  const ios = raw.ios ?? 'testflight';
  if (typeof android !== 'string' || !/^[a-z0-9:_-]+$/i.test(android))
    throw new Error(`native/${app.id}/store-tracks.json: "android" must be a Play track name, like internal or alpha.`);
  if (ios !== 'testflight' && ios !== 'appstore')
    throw new Error(`native/${app.id}/store-tracks.json: "ios" must be "testflight" or "appstore".`);
  return { android, ios };
}
