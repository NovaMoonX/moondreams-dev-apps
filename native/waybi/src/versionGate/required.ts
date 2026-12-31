import type { PlayUpdate } from '../../modules/waybi-updates';

// What the version gate decides, kept apart from React Native so a plain check can run it
// (scripts/checkVersionGate.mjs).

// `androidPlayVersion` is written by a release on a Play track with a review (a closed test, #1935): a phone below it
// is asked to update only once Google Play says it can install the update, so nobody is locked out during the review.
// `androidVersion` still asks every older phone at once, as before; builds from before #1935 read only that one.
export type GateDoc = {
  iosVersion?: string;
  androidVersion?: string;
  androidPlayVersion?: string;
  iosStoreUrl?: string;
  androidStoreUrl?: string;
};

/** Compares dotted versions number by number: 0.10.0 is newer than 0.9.3. */
export function isOlder(installed: string, minimum: string): boolean {
  const a = installed.split('.').map(Number);
  const b = minimum.split('.').map(Number);
  for (let part = 0; part < Math.max(a.length, b.length); part += 1) {
    const difference = (a[part] ?? 0) - (b[part] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return false;
}

/**
 * The version this install must reach, if it must update now. `androidVersion` (and `iosVersion`) count at once;
 * `androidPlayVersion` counts only when Google Play says it has an update for this phone. When Play can't answer (no
 * Play, or a build without the check), it doesn't block: the store-wide version still does once the review is done.
 */
export async function requiredVersion(
  os: string,
  installed: string,
  data: GateDoc,
  askPlay: () => Promise<PlayUpdate | null>,
): Promise<string | null> {
  const minimum = os === 'ios' ? data.iosVersion : data.androidVersion;
  if (minimum && isOlder(installed, minimum)) return minimum;
  const playMinimum = os === 'android' ? data.androidPlayVersion : undefined;
  if (!playMinimum || !isOlder(installed, playMinimum)) return null;
  const play = await askPlay();
  return play?.availability === 'available' ? playMinimum : null;
}

