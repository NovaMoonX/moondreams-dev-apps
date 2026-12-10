import { createHash } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onRequest } from 'firebase-functions/v2/https';

import {
  buildCardForRecord,
  readStoredCard,
} from '../apps/waypoint/wallet/walletCardRecord.js';
import { buildApplePass } from './applePass.js';
import { readAppleSigning } from './appleSigningSecret.js';
import { getFunctionUrl } from './functionUrl.js';
import { passAuthToken } from './passAuth.js';

if (getApps().length === 0) {
  initializeApp();
}

export const WALLET_CARDS_PATH = 'apps/waypoint/walletCards';

/** How long a download link works, and the only time it can be used once. */
export const DOWNLOAD_LINK_MS = 5 * 60_000;

export const hashDownloadToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export interface ClaimedCard {
  cardId: string;
  tripId: string;
  uid: string;
  serial: string;
}

/** Finds the card a download token belongs to and spends the token in the same transaction, so a second request, an expired token or a voided card gets `null` and nothing says whose card it was. */
export async function claimPassDownload(
  db: Firestore,
  token: string,
  now: number,
): Promise<ClaimedCard | null> {
  const tokenHash = hashDownloadToken(token);
  return db.runTransaction(async (transaction) => {
    const found = await transaction.get(
      db
        .collection(WALLET_CARDS_PATH)
        .where('download.tokenHash', '==', tokenHash)
        .limit(1),
    );
    const doc = found.docs[0];
    const card = doc?.data();
    const download = card?.download as
      { tokenHash?: unknown; expiresAt?: unknown } | null | undefined;
    if (
      !doc ||
      !download ||
      download.tokenHash !== tokenHash ||
      typeof download.expiresAt !== 'number' ||
      download.expiresAt <= now ||
      card?.voidedAt != null ||
      typeof card?.tripId !== 'string' ||
      typeof card?.uid !== 'string' ||
      typeof card?.apple?.serial !== 'string'
    ) {
      return null;
    }
    transaction.update(doc.ref, { download: null, updatedAt: now });
    return {
      cardId: doc.id,
      tripId: card.tripId,
      uid: card.uid,
      serial: card.apple.serial,
    };
  });
}

const refuse = (response: {
  status: (code: number) => {
    type: (type: string) => { send: (body: string) => void };
  };
}) =>
  response
    .status(410)
    .type('text/plain')
    .send('This link has expired. Open Waypoint and tap Add to Wallet again.');

/** The offer row reads this. Written once the signed pass is ready, before it is sent, since an instance may be stopped after its response; a failure here never changes what the person gets. */
const markCardAdded = async (
  db: Firestore,
  uid: string,
  tripId: string,
  now: number,
) => {
  try {
    await db
      .doc(`apps/waypoint/tripPrefs/${uid}/trips/${tripId}`)
      .set({ tripId, walletCardAddedAt: now, updatedAt: now }, { merge: true });
  } catch (error) {
    logger.warn('waypoint.wallet.addedMarkFailed', {
      name: (error as Error)?.name ?? 'Error',
    });
  }
};

/** Serves one person's Apple Wallet pass for a download link made by `getWaypointWalletCard`. A link works once and for five minutes. */
export const passDownload = onRequest(
  { region: 'us-central1', maxInstances: 10, timeoutSeconds: 30 },
  async (request, response) => {
    if (request.method !== 'GET') {
      response.status(405).type('text/plain').send('Method not allowed');
      return;
    }
    const token =
      typeof request.query.token === 'string' ? request.query.token : '';
    if (!/^[a-z0-9]{20,64}$/.test(token)) {
      refuse(response);
      return;
    }
    const signing = await readAppleSigning();
    if (signing === null) {
      response
        .status(503)
        .type('text/plain')
        .send("Apple Wallet isn't set up yet.");
      return;
    }
    const db = getFirestore();
    const now = Date.now();
    const claimed = await claimPassDownload(db, token, now);
    if (claimed === null) {
      logger.info('waypoint.wallet.downloadRefused');
      refuse(response);
      return;
    }
    try {
      const cardRef = db.doc(`${WALLET_CARDS_PATH}/${claimed.cardId}`);
      const stored = readStoredCard(
        claimed.cardId,
        (await cardRef.get()).data() ?? {},
      );
      const built = await buildCardForRecord(
        db,
        { tripId: claimed.tripId, uid: claimed.uid, voidedAt: null },
        now,
      );
      if (built.isVoided) {
        refuse(response);
        return;
      }
      const pass = await buildApplePass(built.card, signing, claimed.serial, {
        relevantAt: built.nextItemAt,
        webServiceURL: getFunctionUrl(
          'applePassService',
          request.headers.host ?? null,
        ),
        authenticationToken: passAuthToken(signing, claimed.serial),
        lastMessage: stored?.lastMessage ?? null,
      });
      await markCardAdded(db, claimed.uid, claimed.tripId, now);
      response.status(200);
      response.set({
        'Content-Type': 'application/vnd.apple.pkpass',
        'Content-Disposition': 'attachment; filename="trip.pkpass"',
        'Cache-Control': 'no-store',
      });
      response.send(pass);
    } catch (error) {
      logger.error('waypoint.wallet.downloadFailed', {
        name: (error as Error)?.name ?? 'Error',
      });
      response
        .status(500)
        .type('text/plain')
        .send(
          "We couldn't make the card. Open Waypoint and tap Add to Wallet again.",
        );
    }
  },
);

export default passDownload;
