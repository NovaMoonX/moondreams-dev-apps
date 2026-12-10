import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { generateToken, generateUuid } from '../../../vendor/idUtils.js';
import { readAppleSigning } from '../../../wallet/appleSigningSecret.js';
import { getDownloadUrl } from '../../../wallet/functionUrl.js';
import {
  createGoogleWalletClient,
  getSaveUrl,
  GoogleWalletError,
  buildSaveJwtClaims,
  toGenericObject,
} from '../../../wallet/googleWallet.js';
import { loadGoogleWalletConfig } from '../../../wallet/googleWalletConfig.js';
import {
  DOWNLOAD_LINK_MS,
  hashDownloadToken,
  markCardAdded,
  WALLET_CARDS_PATH,
} from '../../../wallet/passDownload.js';
import type {
  WalletCardRequest,
  WalletCardResponse,
} from '../../../wallet/types.js';
import { getMemberUids } from '../tripPushes.js';
import { buildTripCard } from './buildTripCard.js';
import { readTripCardInput } from './readTripCardInput.js';
import {
  addedCardState,
  GOOGLE_CLASS_SUFFIX,
  hashCard,
} from './walletCardRecord.js';

if (getApps().length === 0) {
  initializeApp();
}

const hasText = (value: unknown) => typeof value === 'string' && value !== '';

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

/** A signed-in trip member's own Wallet card, built from their side of the trip. `ADD` also makes the card's record and the wallet's link: Apple's one-use download, or Google's save link (which also marks the card added on the person's trip prefs); a preview writes nothing. */
export const getWaypointWalletCard = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 60,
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

    const cardRef = db.doc(`${WALLET_CARDS_PATH}/${tripId}_${uid}`);
    // The parts of a record every wallet's add writes the same way.
    const baseRecord = (
      previous: DocumentData | undefined,
      hasOtherWallet: boolean,
    ) => {
      const lastMessage =
        previous?.lastMessage ?? previous?.apple?.lastMessage ?? null;
      return {
        cardId: cardRef.id,
        tripId,
        uid,
        samsung: previous?.samsung ?? null,
        ...addedCardState({
          previous,
          fresh: {
            cardHash: hashCard({ card, watched, isVoided: false, lastMessage }),
            watched,
            lastMessage,
            nextChangeAt: card.nextChangeAt,
          },
          hasOtherWallet,
          now,
        }),
        expiresAt: card.expiresAt,
        lastEditAt: previous?.lastEditAt ?? null,
        messageDay: previous?.messageDay ?? null,
        messagesSent: previous?.messagesSent ?? 0,
        voidedAt: null,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      };
    };

    if (wallet === 'GOOGLE') {
      const config = await loadGoogleWalletConfig();
      if (config === null) {
        return { card, status: 'NOT_SET_UP', downloadUrl: null };
      }
      if (intent === 'PREVIEW') {
        return { card, status: 'READY', downloadUrl: null };
      }
      const classId = `${config.issuerId}.${GOOGLE_CLASS_SUFFIX}`;
      const google = createGoogleWalletClient(config);
      const known = (await cardRef.get()).data();
      const objectId: string =
        known?.google?.objectId ?? `${config.issuerId}.${generateUuid()}`;
      const makeSaveLink = async () => {
        try {
          await google.ensureClass(classId);
          await google.upsertObject(
            toGenericObject(card, { objectId, classId, isVoided: false }),
          );
          return await google.signSaveJwt(
            buildSaveJwtClaims({
              serviceAccountEmail: config.serviceAccountEmail,
              objectId,
              classId,
              now,
            }),
          );
        } catch (error) {
          logger.error('waypoint.wallet.googleFailed', {
            status: error instanceof GoogleWalletError ? error.status : null,
          });
          throw new HttpsError(
            'unavailable',
            "We couldn't reach Google Wallet just now. Try again in a moment.",
          );
        }
      };
      const signedJwt = await makeSaveLink();
      await db.runTransaction(async (transaction) => {
        const previous = (await transaction.get(cardRef)).data();
        transaction.set(cardRef, {
          ...baseRecord(previous, hasText(previous?.apple?.serial)),
          apple: previous?.apple ?? null,
          google: {
            objectId,
            pendingSince: previous?.google?.pendingSince ?? null,
            pendingMessage: previous?.google?.pendingMessage ?? null,
          },
          download: previous?.download ?? null,
        });
      });
      // Google reports nothing about a save, so the tap is the closest moment.
      await markCardAdded(db, uid, tripId, now);
      logger.info('waypoint.wallet.cardAdded', { wallet });
      return { card, status: 'READY', downloadUrl: getSaveUrl(signedJwt) };
    }
    if ((await readAppleSigning()) === null) {
      return { card, status: 'NOT_SET_UP', downloadUrl: null };
    }
    if (intent === 'PREVIEW') {
      return { card, status: 'READY', downloadUrl: null };
    }

    const token = generateToken(40);
    await db.runTransaction(async (transaction) => {
      const previous = (await transaction.get(cardRef)).data();
      transaction.set(cardRef, {
        ...baseRecord(previous, hasText(previous?.google?.objectId)),
        apple: {
          serial: previous?.apple?.serial ?? generateUuid(),
          updatedAt: now,
          deviceIds: previous?.apple?.deviceIds ?? [],
        },
        google: previous?.google ?? null,
        download: {
          tokenHash: hashDownloadToken(token),
          expiresAt: now + DOWNLOAD_LINK_MS,
        },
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
