import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { generateToken, generateUuid } from '../../../vendor/idUtils.js';
import { readAppleSigning } from '../../../wallet/appleSigningSecret.js';
import { getDownloadUrl } from '../../../wallet/functionUrl.js';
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
import { hashCard } from './walletCardRecord.js';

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

/** A signed-in trip member's own Wallet card, built from their side of the trip. `ADD` also makes the card's record and a one-use download link and leaves the person's trip prefs alone; a preview writes nothing. */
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
    const { card, watched } = buildTripCard(input, uid, now);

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
          updatedAt: now,
          deviceIds: previous?.apple?.deviceIds ?? [],
          lastMessage: previous?.apple?.lastMessage ?? null,
        },
        google: previous?.google ?? null,
        samsung: previous?.samsung ?? null,
        cardHash: hashCard({
          card,
          watched,
          isVoided: false,
          lastMessage: previous?.apple?.lastMessage ?? null,
        }),
        watched,
        expiresAt: card.expiresAt,
        nextChangeAt: card.nextChangeAt,
        dirtySince: previous?.dirtySince ?? null,
        lastEditAt: previous?.lastEditAt ?? null,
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
