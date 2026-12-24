import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isForcedFixture } from '../../../emulator.js';
import { SERVED_ORIGINS } from '../../../servedOrigins.js';
import { isRecipeId } from '../pinchShareView.js';
import type { RecipeCare } from '../share/pinchTypes.js';
import { fillSavedRecipeCare } from './fillSavedRecipeCare.js';
import { writeRecipeCare } from './writeRecipeCare.js';

if (getApps().length === 0) {
  initializeApp();
}

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const MAX_MILLIS = 20_000;

const readKey = () => {
  if (isForcedFixture('anthropic')) return '';
  try {
    return ANTHROPIC_API_KEY.value();
  } catch {
    return '';
  }
};

/** Fills in the keeping details one of the caller's saved recipes lacks, and saves them. */
export const fillPinchRecipeCare = onCall(
  {
    region: 'us-central1',
    maxInstances: 10,
    enforceAppCheck: true,
    secrets: [ANTHROPIC_API_KEY],
    timeoutSeconds: 60,
    cors: SERVED_ORIGINS,
  },
  async (
    request,
  ): Promise<{ care: RecipeCare | null; noteId: string | null }> => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const recipeId = (request.data as { recipeId?: unknown } | null)?.recipeId;
    if (!isRecipeId(recipeId)) {
      throw new HttpsError('invalid-argument', 'Name a recipe.');
    }
    const firestore = getFirestore();
    const outcome = await fillSavedRecipeCare(firestore, {
      uid,
      recipeId,
      now: Date.now(),
      write: (content) =>
        writeRecipeCare({
          firestore,
          uid,
          content,
          apiKey: readKey(),
          maxMillis: MAX_MILLIS,
        }),
    });
    if (outcome.status === 'notFound') {
      throw new HttpsError('not-found', 'That recipe is gone.');
    }
    if (outcome.status === 'held') {
      throw new HttpsError('resource-exhausted', 'Try again later.');
    }
    if (outcome.status === 'unavailable') {
      throw new HttpsError('unavailable', 'Try again later.');
    }

    return { care: outcome.care, noteId: outcome.noteId };
  },
);
