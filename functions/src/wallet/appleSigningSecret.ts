import { createOptionalSecretReader } from '../imageSearch/optionalSecret.js';
import type { FetchLike } from '../imageSearch/types.js';
import { readApplePassSigning, type ApplePassSigning } from './applePass.js';

export const APPLE_SIGNING_SECRET = 'WAYPOINT_APPLE_PASS_SIGNING';

const fetchLike: FetchLike = (url, init) => fetch(url, init);
// A secret holding a certificate, its key and Apple's intermediate runs to several kilobytes.
const readSecret = createOptionalSecretReader({
  fetch: fetchLike,
  maxLength: 16_384,
});

/** The pass signing keys, read when needed so a deploy never waits on them; `null` when missing or malformed. */
export async function readAppleSigning(): Promise<ApplePassSigning | null> {
  const raw = await readSecret(
    APPLE_SIGNING_SECRET,
    AbortSignal.timeout(4_000),
  ).catch(() => null);
  return readApplePassSigning(raw);
}
