import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';

import { renderEmailImage } from '../../../email/renderEmailImage.js';
import { SEALED_SCHEMA_VERSION } from '../link/linkShared.js';
import { gcmEncrypt, sealWithKey, type unwrapPlanKey } from '../planKey.js';
import { planPath } from './emailShared.js';

type PlanKey = Awaited<ReturnType<typeof unwrapPlanKey>>;

const RECEIPT_FILE_NAME = 'email-receipt.webp';

/** Draws a store's email as a phone shows it and adds the picture to the purchase it made, sealed like a photo the person took; a failure is logged and the purchase stands. */
export async function addEmailReceipt(input: {
  firestore: Firestore;
  uid: string;
  purchaseId: string;
  html: string;
  planKey: PlanKey;
}): Promise<boolean> {
  const { firestore, uid, purchaseId, html, planKey } = input;
  const picture = await renderEmailImage(html);
  if (picture === null) return false;
  const imageRef = firestore
    .collection(`${planPath(uid)}/purchases/${purchaseId}/receiptImages`)
    .doc();
  const path = `apps/runway/receipts/${uid}/${purchaseId}/${imageRef.id}`;
  const { ciphertext, nonce } = gcmEncrypt(planKey.key, picture, null);
  const sealedBytes = Buffer.from(ciphertext, 'base64');
  const file = getStorage().bucket().file(path);
  try {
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
        { fileName: RECEIPT_FILE_NAME, contentType: 'image/webp', nonce },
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
