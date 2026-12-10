import { createHash } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../../emulator.js';
import { generateToken, generateUuid } from '../../../vendor/idUtils.js';
import { readAppleSigning } from '../../../wallet/appleSigningSecret.js';
import {
  DOWNLOAD_LINK_MS,
  hashDownloadToken,
  WALLET_CARDS_PATH,
} from '../../../wallet/passDownload.js';
import type {
  WalletCardRequest,
  WalletCardResponse,
} from '../../../wallet/types.js';
import { getMemberUids } from '../tripPushes.js';
import { buildTripCard } from './buildTripCard.js';
import { readTripCardInput } from './readTripCardInput.js';

if (getApps().length === 0) {
  initializeApp();
}

const parseRequest = (data: unknown): WalletCardRequest => {
  const payload = (data ?? {}) as Record<string, unknown>;
  const tripId =
    typeof payload.tripId === 'string' ? payload.tripId.trim() : '';
  if (!tripId || tripId.includes('/')) {
    throw new HttpsError(
      'invalid-argument',
      "We couldn't tell which trip to make a card for.",
    );
  }
  if (payload.wallet !== 'APPLE' && payload.wallet !== 'GOOGLE') {
    throw new HttpsError(
      'invalid-argument',
      "We couldn't tell which wallet to use.",
    );
  }
  return {
    tripId,
    wallet: payload.wallet,
    intent: payload.intent === 'ADD' ? 'ADD' : 'PREVIEW',
  };
};

/** Where a download link is served: the project's HTTP function, or the emulator's when running there. */
export const getDownloadUrl = (token: string, emulatorHost: string | null) => {
  const project = process.env.GCLOUD_PROJECT ?? 'moondreams-dev-apps';
  const base = isRunningInEmulator()
    ? `http://${emulatorHost && /^[\w.-]+:\d+$/.test(emulatorHost) ? emulatorHost : '127.0.0.1:5001'}/${project}/us-central1/passDownload`
    : `https://us-central1-${project}.cloudfunctions.net/passDownload`;
  return `${base}?token=${token}`;
};

/** A signed-in trip member's own Wallet card, built from their side of the trip. `ADD` also makes the card's record and a one-use download link; a preview writes nothing. */
export const getWaypointWalletCard = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request): Promise<WalletCardResponse> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to make a Wallet card.',
      );
    }
    const { tripId, wallet, intent } = parseRequest(request.data);
    const db = getFirestore();
    const tripData = (
      await db.doc(`apps/waypoint/trips/${tripId}`).get()
    ).data();
    if (!tripData) {
      throw new HttpsError('not-found', "We couldn't find this trip.");
    }
    if (!getMemberUids(tripData).includes(uid)) {
      throw new HttpsError(
        'permission-denied',
        "You can't make a Wallet card for this trip.",
      );
    }
    const input = await readTripCardInput(db, tripId);
    if (input === null) {
      throw new HttpsError(
        'failed-precondition',
        'This trip needs dates before it can have a Wallet card.',
      );
    }
    const now = Date.now();
    const { card } = buildTripCard(input, uid, now);

    if (wallet === 'GOOGLE') {
      return { card, status: 'NOT_AVAILABLE', downloadUrl: null };
    }
    if ((await readAppleSigning()) === null) {
      return { card, status: 'NOT_SET_UP', downloadUrl: null };
    }
    if (intent === 'PREVIEW') {
      return { card, status: 'READY', downloadUrl: null };
    }

    const token = generateToken(40);
    const cardRef = db.doc(`${WALLET_CARDS_PATH}/${tripId}_${uid}`);
    await db.runTransaction(async (transaction) => {
      const previous = (await transaction.get(cardRef)).data();
      transaction.set(cardRef, {
        cardId: cardRef.id,
        tripId,
        uid,
        apple: {
          serial: previous?.apple?.serial ?? generateUuid(),
          authTokenHash: previous?.apple?.authTokenHash ?? null,
        },
        google: previous?.google ?? null,
        samsung: previous?.samsung ?? null,
        cardHash: createHash('sha256')
          .update(JSON.stringify(card))
          .digest('hex'),
        nextChangeAt: card.nextChangeAt,
        dirtySince: null,
        messageDay: previous?.messageDay ?? null,
        messagesSent: previous?.messagesSent ?? 0,
        voidedAt: null,
        download: {
          tokenHash: hashDownloadToken(token),
          expiresAt: now + DOWNLOAD_LINK_MS,
        },
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      });
    });
    // The offer row reads this; the person's own trip prefs are the one place the client can see that a card exists.
    await db
      .doc(`apps/waypoint/tripPrefs/${uid}/trips/${tripId}`)
      .set({ walletCardAddedAt: now }, { merge: true });
    logger.info('waypoint.wallet.cardAdded', { wallet });
    return {
      card,
      status: 'READY',
      downloadUrl: getDownloadUrl(
        token,
        request.rawRequest?.headers?.host ?? null,
      ),
    };
  },
);

export default getWaypointWalletCard;
