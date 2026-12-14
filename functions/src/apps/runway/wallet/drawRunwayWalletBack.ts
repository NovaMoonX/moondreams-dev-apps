import { randomBytes } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

import { renderHtmlImage } from '../../../render/renderHtmlImage.js';
import { markRework } from '../figures/markRunwayRework.js';
import {
  walletCardStatePath,
  walletImagePrefix,
  type WalletBackRequest,
  type WalletCardState,
} from './syncWalletCard.js';
import {
  BACK_IMAGE_PIXEL_RATIO,
  BACK_IMAGE_WIDTH,
  BACK_MEASURE_SCRIPT,
  walletBackHtml,
} from './walletBackImage.js';

if (getApps().length === 0) {
  initializeApp();
}

const imagePath = (uid: string, hash: string) =>
  `${walletImagePrefix(uid)}${hash}.png`;

/** An address anyone holding it can open, and nobody can guess: the token is the only key, and the path is closed to every signed-in client by the Storage rules. */
const downloadUrl = (bucket: string, path: string, token: string) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;

const isCardOn = async (uid: string) =>
  typeof (await getFirestore().doc(`apps/runway/plans/${uid}`).get()).get(
    'walletCardAt',
  ) === 'number';

/** Draws the picture of the back of a person's Google Wallet card when a rework asks for one, keeps it at an unguessable address and asks for a rework that sends the card with it. Best effort: a failure is logged and the card keeps its text. */
export const drawRunwayWalletBack = onDocumentWritten(
  {
    document: 'apps/runway/server/{uid}/wallet/back',
    region: 'us-central1',
    memory: '2GiB',
    timeoutSeconds: 60,
    maxInstances: 3,
  },
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    const { uid } = event.params;
    const request = after.data() as WalletBackRequest;
    const { hash } = request;
    const firestore = getFirestore();
    const stateRef = firestore.doc(walletCardStatePath(uid));
    try {
      if (!(await isCardOn(uid))) return;
      const picture = await renderHtmlImage(walletBackHtml(request.sections), {
        width: BACK_IMAGE_WIDTH,
        pixelRatio: BACK_IMAGE_PIXEL_RATIO,
        type: 'png',
        prepare: BACK_MEASURE_SCRIPT,
      });
      if ((await after.ref.get()).get('hash') !== hash) return;
      const bucket = getStorage().bucket();
      const path = imagePath(uid, hash);
      const token = randomBytes(32).toString('hex');
      await bucket.file(path).save(picture, {
        contentType: 'image/png',
        resumable: false,
        metadata: { metadata: { firebaseStorageDownloadTokens: token } },
      });
      const dropped = await firestore.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(stateRef);
        if (!snapshot.exists) return { isKept: false, path: null };
        const before = snapshot.data() as WalletCardState;
        const isSame = before.imagePath === path;
        transaction.update(stateRef, {
          backHash: hash,
          imageUri: downloadUrl(bucket.name, path, token),
          imagePath: path,
          previousImagePath: isSame
            ? (before.previousImagePath ?? null)
            : (before.imagePath ?? null),
          failedBackHash: null,
        });
        return {
          isKept: true,
          path: isSame ? null : (before.previousImagePath ?? null),
        };
      });
      if (!dropped.isKept) {
        await bucket.file(path).delete({ ignoreNotFound: true });
        return;
      }
      await markRework(uid);
      if (dropped.path !== null && dropped.path !== path) {
        await bucket.file(dropped.path).delete({ ignoreNotFound: true });
      }
      logger.info('runway.wallet.backDrawn', { bytes: picture.length });
    } catch (error) {
      logger.warn('runway.wallet.backFailed', {
        reason:
          error instanceof Error ? error.message.slice(0, 200) : 'unknown',
      });
      await stateRef.update({ failedBackHash: hash }).catch(() => undefined);
    }
  },
);
