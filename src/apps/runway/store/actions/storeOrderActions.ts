import { doc } from 'firebase/firestore';

import { db } from '@lib/firebase/config';
import { generateUuid } from '@/utils/idUtils';
import { sealJson } from '@apps/runway/security';
import { markLedgerWrite } from '@apps/runway/store/actions/closingActions';
import { runHeldTransaction } from '@apps/runway/store/actions/heldTransaction';
import { readUnchanged } from '@apps/runway/store/actions/purchaseActions';
import type {
  ChangeDoc,
  ChangeSealed,
  OpenPurchase,
  OrderLogEntry,
  PlanDoc,
  PurchaseLine,
  RunwayEncryption,
} from '@apps/runway/types';
import { getChangeItemIds } from '@apps/runway/engine/mergeMatch';
import { toSealedPayload } from '@apps/runway/engine/purchases';

const planRef = (uid: string) => doc(db, 'apps', 'runway', 'plans', uid);
const purchaseRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'purchases', id);
const changeRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'changes', id);

const sealChange = (summary: string, encryption: RunwayEncryption) =>
  sealJson({ summary, note: null } satisfies ChangeSealed, encryption);

const writeChange = (
  transaction: Parameters<Parameters<typeof runHeldTransaction>[1]>[0],
  uid: string,
  now: number,
  lines: readonly PurchaseLine[][],
  sealed: ChangeDoc['sealed'],
) => {
  const id = generateUuid();
  transaction.set(changeRef(uid, id), {
    id,
    kind: 'purchaseChange',
    createdAt: now,
    effectiveFrom: null,
    itemIds: getChangeItemIds(...lines),
    sealed,
  } satisfies ChangeDoc);
};

/** The refund goes back untied to Needs a home, marked as the person's so the app never ties it again. */
export async function undoStoreRefund(
  uid: string,
  encryption: RunwayEncryption,
  applied: OpenPurchase,
  summary: string,
): Promise<void> {
  const now = Math.max(Date.now(), applied.updatedAt + 1);
  const next: OpenPurchase = {
    ...applied,
    refundOfId: null,
    lines: [{ envelopeId: null, cents: applied.amountCents, via: 'free' }],
    assignedBy: 'person',
    needsHome: true,
    updatedAt: now,
  };
  const [sealed, changeSealed] = await Promise.all([
    sealJson(toSealedPayload(next), encryption),
    sealChange(summary, encryption),
  ]);
  await runHeldTransaction(uid, async (transaction) => {
    const plan = (await transaction.get(planRef(uid))).data() as
      Partial<PlanDoc> | undefined;
    await readUnchanged(transaction, uid, applied);
    markLedgerWrite(transaction, uid, plan, [applied.date]);
    transaction.update(purchaseRef(uid, applied.id), {
      needsHome: true,
      updatedAt: now,
      sealed,
    });
    writeChange(
      transaction,
      uid,
      now,
      [applied.lines, next.lines],
      changeSealed,
    );
  });
}

export interface TakeOff {
  amountCents: number;
  lines: PurchaseLine[];
  entry: OrderLogEntry;
}

/** Counts the order in full again, the entry marked undone so it never comes off again; the cancellation stays counted nowhere, as the person's. */
export async function undoTakeOff(
  uid: string,
  encryption: RunwayEncryption,
  before: OpenPurchase,
  written: OpenPurchase,
  cancel: OpenPurchase | null,
  emailEventId: string | null,
  summary: string,
): Promise<void> {
  const now = Math.max(Date.now(), written.updatedAt + 1);
  const undoneAt = Date.now();
  const order: OpenPurchase = {
    ...before,
    orderLog: (written.orderLog ?? []).map((entry) =>
      entry.emailEventId === emailEventId && entry.undoneAt === null
        ? { ...entry, undoneAt }
        : entry,
    ),
    updatedAt: now,
  };
  const back: OpenPurchase | null =
    cancel === null
      ? null
      : {
          ...cancel,
          lines: [],
          assignedBy: 'person',
          needsHome: false,
          updatedAt: Math.max(now, cancel.updatedAt + 1),
        };
  const [orderSealed, backSealed, changeSealed] = await Promise.all([
    sealJson(toSealedPayload(order), encryption),
    back === null ? null : sealJson(toSealedPayload(back), encryption),
    sealChange(summary, encryption),
  ]);
  await runHeldTransaction(uid, async (transaction) => {
    const plan = (await transaction.get(planRef(uid))).data() as
      Partial<PlanDoc> | undefined;
    await readUnchanged(transaction, uid, written);
    if (cancel !== null) await readUnchanged(transaction, uid, cancel);
    markLedgerWrite(transaction, uid, plan, [before.date, back?.date ?? null]);
    transaction.update(purchaseRef(uid, before.id), {
      emailWaiting: before.emailWaiting,
      needsHome: before.needsHome,
      updatedAt: now,
      sealed: orderSealed,
    });
    if (back !== null && backSealed !== null) {
      transaction.update(purchaseRef(uid, back.id), {
        needsHome: false,
        updatedAt: back.updatedAt,
        sealed: backSealed,
      });
    }
    writeChange(
      transaction,
      uid,
      now,
      [written.lines, before.lines],
      changeSealed,
    );
  });
}
