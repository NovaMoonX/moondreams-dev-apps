import { getStorage } from 'firebase-admin/storage';

import {
  describeEnvelopes,
  describeReleasedCharge,
  toSubject,
} from '../../engine/doneText.js';
import { RELEASED_WORDS } from '../../engine/engineConstants.js';
import { getChangeItemIds } from '../../engine/mergeMatch.js';
import { planPath } from '../../email/emailShared.js';
import type { OpenReleasedCharge, ReceiptImageDoc } from '../../runwayTypes.js';
import {
  createDone,
  isPastDeadline,
  logPassFailure,
  planDoc,
  writeChange,
  type PassContext,
} from './passKit.js';

const FREE_TO_SPEND = 'Free to Spend';

/** Removes a dropped charge's receipt photos, bytes first and then the document that names them, so a failure leaves the note to be tried again. */
async function removeReceiptImagesOf(ctx: PassContext, purchaseId: string) {
  const found = await ctx.firestore
    .collection(`${planPath(ctx.uid)}/purchases/${purchaseId}/receiptImages`)
    .get();
  await Promise.all(
    found.docs.map(async (entry) => {
      const image = entry.data() as ReceiptImageDoc;
      await getStorage()
        .bucket()
        .file(`apps/runway/receipts/${ctx.uid}/${image.purchaseId}/${entry.id}`)
        .delete({ ignoreNotFound: true });
      await entry.ref.delete();
    }),
  );
}

async function clearOne(
  ctx: PassContext,
  charge: OpenReleasedCharge,
): Promise<boolean> {
  const nameOf = (envelopeId: string) =>
    ctx.looks.get(envelopeId)?.name ?? 'its envelope';
  const isRefund = charge.amountCents < 0;
  await removeReceiptImagesOf(ctx, charge.id);
  const noteRef = planDoc(ctx, `releasedCharges/${charge.id}`);
  return ctx.firestore.runTransaction(async (transaction) => {
    const note = await transaction.get(noteRef);
    if (!note.exists) return false;
    transaction.delete(noteRef);
    writeChange(transaction, ctx, {
      summary: describeReleasedCharge(charge, nameOf),
      itemIds: getChangeItemIds(charge.lines),
      createdAt: Date.now(),
    });
    createDone(
      transaction,
      ctx,
      `released-${charge.id}-${(note.get('createdAt') as number | undefined) ?? 0}`,
      'released',
      {
        title: RELEASED_WORDS.one(charge.title, isRefund),
        detail: RELEASED_WORDS.oneSub(
          describeEnvelopes(charge.lines, nameOf) || FREE_TO_SPEND,
          isRefund,
        ),
        why: null,
        undo: null,
        subject: toSubject({
          purchaseId: charge.id,
          merchant: charge.title,
          amountCents: charge.amountCents,
        }),
      },
    );
    return true;
  });
}

/** At Link: each pending charge the bank dropped after the person placed it, said in History and Done for you and its note cleared. Receipt photos go before the note, so a retry after a failure may remove them twice, which is harmless. */
export async function runReleasedCharges(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.figures.level !== 'link') return 0;
  const charges = await ctx.lists.releasedCharges();
  return charges.reduce<Promise<number>>(async (previous, charge) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const isCleared = await clearOne(ctx, charge).catch((error: unknown) => {
      logPassFailure('releasedCharge', ctx, error);
      return false;
    });
    return isCleared ? count + 1 : count;
  }, Promise.resolve(0));
}
