import { FieldValue, type Transaction } from 'firebase-admin/firestore';

import { readTickRef } from '../../engine/payTransfers.js';
import { openMove, type ReadSealed } from '../../engine/openDocs.js';
import { getUndoCardPaymentMoveId } from '../../engine/pairing.js';
import type {
  CardPaymentSealed,
  MoveDoc,
  OpenPurchase,
} from '../../runwayTypes.js';
import { openFor, planDoc, sealFor, type PassContext } from './passKit.js';

/**
 * Reads, before the transaction's first write, the card payment a purchase leaving its pair carries, and returns the write that takes it back: the move that reverses it, unless that already exists. Resolves with null when the payment it names is gone, for the caller to refuse.
 */
export async function readPairExit(
  transaction: Transaction,
  ctx: PassContext,
  purchase: Pick<OpenPurchase, 'cardPaymentMoveId'>,
  now: number,
): Promise<(() => void) | null> {
  const paymentId = purchase.cardPaymentMoveId;
  if (paymentId === null) return () => undefined;
  const reversalId = getUndoCardPaymentMoveId(paymentId);
  const [payment, reversal] = await Promise.all([
    transaction.get(planDoc(ctx, `moves/${paymentId}`)),
    transaction.get(planDoc(ctx, `moves/${reversalId}`)),
  ]);
  if (!payment.exists) return null;
  if (reversal.exists) return () => undefined;
  const read: ReadSealed = async <T extends object>(sealed: unknown) =>
    openFor<T>(ctx, sealed);
  const taken = await openMove(
    { ...(payment.data() as MoveDoc), id: payment.id },
    read,
  );
  if (taken.kind !== 'cardPayment') return () => undefined;
  const sealed = sealFor(ctx, {
    amountCents: taken.payload.amountCents,
    covers: taken.payload.covers ?? 'full',
  } satisfies CardPaymentSealed);
  return () =>
    transaction.set(planDoc(ctx, `moves/${reversalId}`), {
      id: reversalId,
      kind: 'cardPayment',
      date: taken.date,
      refId: taken.refId,
      reversesMoveId: taken.id,
      createdAt: now,
      sealed,
    } satisfies MoveDoc);
}

/** Reads, before the first write, the income day and transfer line the purchase's old pairing ticked (a bare day names its old "Move to" line), and returns the write that unticks it; nothing when it ticked none or that day is gone. */
export async function readTickExit(
  transaction: Transaction,
  ctx: PassContext,
  purchase: Pick<OpenPurchase, 'tickedDayKey' | 'accountId'>,
): Promise<{ dayKey: string; lineId: string; write: () => void } | null> {
  if (purchase.tickedDayKey === null || purchase.accountId === null) {
    return null;
  }
  const tick = readTickRef(purchase.tickedDayKey, purchase.accountId);
  if (tick === null) return null;
  const ref = planDoc(ctx, `days/${tick.dayKey}`);
  const day = await transaction.get(ref);
  if (!day.exists) return null;
  const { lineId } = tick;
  return {
    dayKey: tick.dayKey,
    lineId,
    write: () =>
      transaction.update(ref, { doneLineIds: FieldValue.arrayRemove(lineId) }),
  };
}
