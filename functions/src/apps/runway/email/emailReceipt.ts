import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';

import { renderEmailImage } from '../../../email/renderEmailImage.js';
import { SEALED_SCHEMA_VERSION } from '../link/linkShared.js';
import { gcmEncrypt, sealWithKey, type unwrapPlanKey } from '../planKey.js';
import { planPath } from './emailShared.js';

type PlanKey = Awaited<ReturnType<typeof unwrapPlanKey>>;

/** A download name that tells two stores' receipts apart: the store and the day, in plain characters. */
const toFileName = (store: string | null, date: number) => {
  const day = new Date(date).toISOString().slice(0, 10);
  const name = (store ?? '')
    .replace(/[^\p{L}\p{N} .&'-]/gu, '')
    .trim()
    .slice(0, 60);
  return `${name === '' ? 'Email' : name} receipt ${day}.webp`;
};

/** Draws a store's email as a phone shows it and adds the picture to the purchase it made, sealed like a photo the person took; a failure is logged and the purchase stands. */
export async function addEmailReceipt(input: {
  firestore: Firestore;
  uid: string;
  purchaseId: string;
  html: string;
  store: string | null;
  date: number;
  planKey: PlanKey;
}): Promise<boolean> {
  const { firestore, uid, purchaseId, html, store, date, planKey } = input;
  const picture = await renderEmailImage(html);
  if (picture === null) return false;
  const purchaseRef = firestore.doc(`${planPath(uid)}/purchases/${purchaseId}`);
  const imageRef = purchaseRef.collection('receiptImages').doc();
  const path = `apps/runway/receipts/${uid}/${purchaseId}/${imageRef.id}`;
  const file = getStorage().bucket().file(path);
  try {
    if (!(await purchaseRef.get()).exists) return false;
    const { ciphertext, nonce } = gcmEncrypt(planKey.key, picture, null);
    const sealedBytes = Buffer.from(ciphertext, 'base64');
    await file.save(sealedBytes, {
      contentType: 'application/octet-stream',
      resumable: false,
    });
    await imageRef.create({
      id: imageRef.id,
      purchaseId,
      createdAt: Date.now(),
      bytes: sealedBytes.length,
      sealed: sealWithKey(
        planKey,
        { fileName: toFileName(store, date), contentType: 'image/webp', nonce },
        SEALED_SCHEMA_VERSION,
      ),
    });
    return true;
  } catch (error) {
    await file.delete({ ignoreNotFound: true }).catch(() => undefined);
    logger.warn('runway.emailReceiptFailed', {
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
