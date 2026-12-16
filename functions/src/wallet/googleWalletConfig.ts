import { logger } from 'firebase-functions';

import { createOptionalSecretReader } from '../imageSearch/optionalSecret.js';
import type { FetchLike } from '../imageSearch/types.js';

export const GOOGLE_WALLET_SECRET = 'WAYPOINT_GOOGLE_WALLET';

export interface GoogleWalletConfig {
  issuerId: string;
  serviceAccountEmail: string;
}

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });

/** The issuer and signing account from the secret's JSON; `null` when it is missing or malformed, with the part that failed logged and never its value. */
export function readGoogleWalletConfig(
  raw: string | null,
): GoogleWalletConfig | null {
  if (raw === null) return null;
  const fail = (part: string) => {
    logger.warn('waypoint.wallet.googleConfigInvalid', { part });
    return null;
  };
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return fail('json');
  }
  const { issuerId, serviceAccountEmail } = parsed ?? {};
  if (typeof issuerId !== 'string' || !/^\d{1,30}$/.test(issuerId)) {
    return fail('issuerId');
  }
  if (
    typeof serviceAccountEmail !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(serviceAccountEmail)
  ) {
    return fail('serviceAccountEmail');
  }
  return { issuerId, serviceAccountEmail };
}

/** The Google Wallet settings, read when needed so a deploy never waits on them; `null` when not set up. */
export async function loadGoogleWalletConfig(): Promise<GoogleWalletConfig | null> {
  const raw = await readSecret(
    GOOGLE_WALLET_SECRET,
    AbortSignal.timeout(4_000),
  ).catch(() => null);
  return readGoogleWalletConfig(raw);
}
