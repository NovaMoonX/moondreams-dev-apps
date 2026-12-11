import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import {
  buildSaveUrl,
  ensureGenericClass,
  GOOGLE_WALLET_CONFIG,
  patchGenericObject,
  readWalletConfig,
  upsertGenericObject,
  walletId,
  WalletApiError,
  type WalletConfig,
} from '../../../googleWallet/googleWallet.js';
import {
  runwayCardObjectId,
  turnOffWalletCard,
  walletCardStatePath,
} from './syncWalletCard.js';
import {
  buildRunwayCardClass,
  buildRunwayCardOff,
  buildRunwayCardWaiting,
  RUNWAY_CARD_CLASS,
} from './walletCard.js';

if (getApps().length === 0) {
  initializeApp();
}

const OPTIONS = {
  region: 'us-central1',
  maxInstances: 5,
  timeoutSeconds: 30,
  secrets: [GOOGLE_WALLET_CONFIG],
  cors: [
    'https://apps.moondreams.dev',
    /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
  ],
};

const planPath = (uid: string) => `apps/runway/plans/${uid}`;

const NO_ANSWER = "Google Wallet didn't answer. Try again in a minute.";

/** Maps any failure to a plain message, keeping Google's status in the log and nothing the person typed. */
function failure(event: string, error: unknown): HttpsError {
  if (error instanceof HttpsError) return error;
  logger.error(event, {
    status: error instanceof WalletApiError ? error.status : null,
    reason: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
  });
  return new HttpsError('unavailable', NO_ANSWER);
}

const readConfig = (): WalletConfig => {
  try {
    return readWalletConfig();
  } catch (error) {
    throw failure('runway.wallet.configInvalid', error);
  }
};

async function requirePlan(uid: string | undefined) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Sign in to add your card.');
  }
  const ref = getFirestore().doc(planPath(uid));
  const snapshot = await ref.get();
  if (!snapshot.exists) {
    throw new HttpsError('failed-precondition', 'Set up your plan first.');
  }
  return { uid, ref, snapshot };
}

/** Puts the person's Runway card in the pass list (or wakes the one already there) and returns the Google Wallet link that saves it to their phone. */
export const addRunwayWalletCard = onCall(OPTIONS, async (request) => {
  const { uid, ref, snapshot } = await requirePlan(request.auth?.uid);
  const config = readConfig();
  try {
    const classId = walletId(config, RUNWAY_CARD_CLASS);
    const objectId = runwayCardObjectId(config, uid);
    await ensureGenericClass(config, buildRunwayCardClass(classId));
    const hasFigures = (
      await getFirestore().doc(walletCardStatePath(uid)).get()
    ).exists;
    if (hasFigures) {
      await patchGenericObject(config, objectId, { state: 'ACTIVE' });
    } else {
      await upsertGenericObject(
        config,
        buildRunwayCardWaiting(objectId, classId),
      );
    }
    if (typeof snapshot.get('walletCardAt') !== 'number') {
      await ref.update({ walletCardAt: Date.now() });
    }
    const saveUrl = await buildSaveUrl(config, [{ id: objectId, classId }]);
    return { saveUrl };
  } catch (error) {
    throw failure('runway.wallet.addFailed', error);
  }
});

/** Turns the card off in Google Wallet (it moves to expired passes) and stops keeping it current. */
export const removeRunwayWalletCard = onCall(OPTIONS, async (request) => {
  const { uid, ref, snapshot } = await requirePlan(request.auth?.uid);
  const config = readConfig();
  const before = snapshot.get('walletCardAt') ?? null;
  try {
    const classId = walletId(config, RUNWAY_CARD_CLASS);
    const objectId = runwayCardObjectId(config, uid);
    // Off first, so a rework running now stops sending; put back if Google never heard.
    await ref.update({ walletCardAt: null });
    await turnOffWalletCard(
      getFirestore(),
      config,
      uid,
      buildRunwayCardOff(objectId, classId),
    ).catch(async (error: unknown) => {
      // A card never added has no object: nothing to turn off.
      if (error instanceof WalletApiError && error.status === 404) return;
      await ref.update({ walletCardAt: before });
      throw error;
    });
    return { removed: true };
  } catch (error) {
    throw failure('runway.wallet.removeFailed', error);
  }
});
