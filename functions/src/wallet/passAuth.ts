import { createHmac, timingSafeEqual } from 'node:crypto';

import type { ApplePassSigning } from './applePass.js';

/** The pass's authentication token: Apple never lets it change, so it is derived from the signing key and the serial rather than stored. Whitespace in the key is ignored, so re-saving the same key never changes it. */
export const passAuthToken = (
  signing: Pick<ApplePassSigning, 'privateKeyPem'>,
  serial: string,
) =>
  createHmac('sha256', signing.privateKeyPem.replace(/\s+/g, ''))
    .update(`pass-auth:${serial}`)
    .digest('hex')
    .slice(0, 40);

/** The token in an `Authorization: ApplePass <token>` header, or `null`. */
export const readPassAuth = (header: string | undefined): string | null => {
  const match = /^ApplePass ([\w-]{1,128})$/.exec(header ?? '');
  return match ? match[1] : null;
};

export const isPassAuthValid = (
  header: string | undefined,
  signing: Pick<ApplePassSigning, 'privateKeyPem'>,
  serial: string,
) => {
  const given = readPassAuth(header);
  if (given === null) return false;
  const expected = passAuthToken(signing, serial);
  return (
    given.length === expected.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  );
};
