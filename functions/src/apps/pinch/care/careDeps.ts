import { getFirestore } from 'firebase-admin/firestore';

import { isForcedFixture } from '../../../emulator.js';
import { createOptionalSecretReader } from '../../../imageSearch/optionalSecret.js';
import { CARE_HELD, writeRecipeCare } from './writeRecipeCare.js';
import type { CareContent } from './writeRecipeCare.js';

const readSecret = createOptionalSecretReader({
  fetch: (url, init) => fetch(url, init),
});

// Ends before the add stops waiting, so the turn's cost is recorded while the call is still open.
const MAX_MILLIS = 9_000;

/** The keeping details of a recipe an assistant is adding; null on any failure or limit. The key is read at run time, since the functions that add recipes don't bind it. */
export const fillAssistantRecipeCare = async (
  uid: string,
  content: CareContent,
) => {
  const apiKey = isForcedFixture('anthropic')
    ? ''
    : ((await readSecret('ANTHROPIC_API_KEY', AbortSignal.timeout(3_000))) ??
      '');
  const written = await writeRecipeCare({
    firestore: getFirestore(),
    uid,
    content,
    apiKey,
    maxMillis: MAX_MILLIS,
  });

  return written === CARE_HELD ? null : written;
};
