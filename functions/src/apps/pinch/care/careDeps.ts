import { getFirestore } from 'firebase-admin/firestore';

import { isForcedFixture } from '../../../emulator.js';
import { createOptionalSecretReader } from '../../../imageSearch/optionalSecret.js';
import { CARE_HELD, writeRecipeCare } from './writeRecipeCare.js';
import type { CareContent } from './writeRecipeCare.js';

const readSecret = createOptionalSecretReader({
  fetch: (url, init) => fetch(url, init),
});

// Leaves the add's own wait room for the limit check before the turn and its cost record after it.
const MAX_MILLIS = 8_000;

/** The keeping details of a recipe an assistant is adding; null on any failure or limit. The key is read at run time, so an adder that doesn't bind it still works. */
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
