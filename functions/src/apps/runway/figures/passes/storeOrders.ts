import type { DocumentSnapshot } from 'firebase-admin/firestore';

import { DAY_MS } from '../../engine/dates.js';
import { isTrackingLevel } from '../../engine/level.js';
import { getChangeItemIds } from '../../engine/mergeMatch.js';
import { resolveEnvelopes } from '../../engine/figures.js';
import { toSealedPayload } from '../../engine/purchases.js';
import {
  describeStoreCancel,
  describeStorePlace,
  describeStoreRefund,
  findStoreOrder,
  findStoreWork,
  getStoreName,
  isOpenStoreAction,
  planStoreAction,
  STORE_REFUND_LOOKBACK_DAYS,
  toStoreCancelSealed,
  toStoreRefundSealed,
  type StoreAction,
  type StorePlan,
  type StoreWork,
} from '../../engine/storeOrders.js';
import type {
  OpenPurchase,
  PurchaseDoc,
  PurchaseSealed,
} from '../../runwayTypes.js';
import {
  createDone,
  isInClosedMonth,
  isPastDeadline,
  logPassFailure,
  planDoc,
  sealFor,
  writeChange,
  type PassContext,
} from './passKit.js';

interface Written {
  /** The purchases as they now stand, to plan the next action from. */
  changed: (OpenPurchase | null)[];
}

const isUnchanged = (snapshot: DocumentSnapshot, purchase: OpenPurchase) =>
  snapshot.exists &&
  (snapshot.data() as PurchaseDoc).updatedAt === purchase.updatedAt;

/** Lowers an uncharged order by a cancellation and keeps the cancellation with no lines, as the phone does, with its Done for you entry. Null, writing nothing, when either purchase changed after it was read. */
async function takeOff(
  ctx: PassContext,
  order: OpenPurchase,
  cancel: OpenPurchase | null,
  action: StoreAction,
  plan: Extract<StorePlan, { kind: 'takeOff' }>,
): Promise<Written | null> {
  const updatedAt = Math.max(
    Date.now(),
    order.updatedAt + 1,
    (cancel?.updatedAt ?? 0) + 1,
  );
  const kept: OpenPurchase | null =
    cancel === null
      ? null
      : {
          ...cancel,
          lines: [],
          assignedBy: 'auto',
          needsHome: false,
          emailWaiting: false,
          updatedAt,
        };
  const next: OpenPurchase = {
    ...order,
    amountCents: plan.amountCents,
    lines: plan.lines,
    orderLog: [
      ...(order.orderLog ?? []),
      {
        kind: 'cancel',
        cents: plan.cents,
        on: cancel?.date ?? ctx.today,
        emailEventId:
          cancel?.emailEventId ?? (cancel === null ? action.id : null),
        purchaseId: cancel?.id ?? null,
        undoneAt: null,
      },
    ],
    emailWaiting: plan.amountCents === 0 ? false : order.emailWaiting,
    needsHome: plan.amountCents === 0 ? false : order.needsHome,
    updatedAt,
  };
  const store = getStoreName(order, action);
  const orderRef = planDoc(ctx, `purchases/${order.id}`);
  const cancelRef =
    cancel === null ? null : planDoc(ctx, `purchases/${cancel.id}`);
  const orderSealed = sealFor(
    ctx,
    toSealedPayload(next) satisfies PurchaseSealed,
  );
  const keptSealed = kept === null ? null : sealFor(ctx, toSealedPayload(kept));
  return ctx.firestore.runTransaction(async (transaction) => {
    const [planSnap, orderSnap, cancelSnap] = await Promise.all([
      transaction.get(planDoc(ctx, '')),
      transaction.get(orderRef),
      cancelRef === null ? null : transaction.get(cancelRef),
    ]);
    if (
      !planSnap.exists ||
      isInClosedMonth(
        { dirtyFrom: planSnap.get('dirtyFrom') ?? null, today: ctx.today },
        [order.date, cancel?.date ?? order.date],
      ) ||
      !isUnchanged(orderSnap, order) ||
      (cancel !== null && (!cancelSnap || !isUnchanged(cancelSnap, cancel)))
    ) {
      return null;
    }
    transaction.update(orderRef, {
      emailWaiting: next.emailWaiting,
      needsHome: next.needsHome,
      updatedAt,
      sealed: orderSealed,
    });
    if (kept !== null && cancelRef !== null && keptSealed !== null) {
      transaction.update(cancelRef, {
        needsHome: false,
        emailWaiting: false,
        updatedAt,
        sealed: keptSealed,
      });
    }
    writeChange(transaction, ctx, {
      summary: describeStoreCancel(store),
      itemIds: getChangeItemIds(order.lines, next.lines),
      createdAt: updatedAt,
    });
    createDone(
      transaction,
      ctx,
      `storeCancel-${order.id}-${order.updatedAt}-${action.id}-${cancel?.updatedAt ?? 0}`,
      'storeCancel',
      toStoreCancelSealed(
        store,
        plan,
        order,
        next,
        kept,
        action.storeEmail.fromBank === true,
      ),
    );
    return { changed: [next, kept] };
  });
}

/** Ties a store's refund to its order and places it, or leaves it in Needs a home when where it goes is the person's pick; a bank refund's email copy is kept with no lines. Null, writing nothing, when either purchase changed after it was read. */
async function refund(
  ctx: PassContext,
  order: OpenPurchase,
  email: OpenPurchase,
  bank: OpenPurchase | null,
  action: StoreAction,
  plan: Exclude<StorePlan, { kind: 'takeOff' }>,
): Promise<Written | null> {
  const target = bank ?? email;
  const emailCopy = bank === null ? null : email;
  const lines = plan.kind === 'refund' ? plan.lines : null;
  const updatedAt = Math.max(
    Date.now(),
    target.updatedAt + 1,
    (emailCopy?.updatedAt ?? 0) + 1,
  );
  const kept: OpenPurchase | null =
    emailCopy === null
      ? null
      : {
          ...emailCopy,
          lines: [],
          assignedBy: 'auto',
          needsHome: false,
          updatedAt,
        };
  const applied: OpenPurchase = {
    ...target,
    refundOfId: order.id,
    lines: lines ?? target.lines,
    assignedBy: 'auto',
    needsHome: lines === null,
    updatedAt,
  };
  const nameOf = (id: string) => ctx.looks.get(id)?.name ?? 'An envelope';
  const place = lines === null ? null : describeStorePlace(lines, nameOf);
  const store = getStoreName(order, action);
  const targetRef = planDoc(ctx, `purchases/${target.id}`);
  const copyRef =
    emailCopy === null ? null : planDoc(ctx, `purchases/${emailCopy.id}`);
  const appliedSealed = sealFor(
    ctx,
    toSealedPayload(applied) satisfies PurchaseSealed,
  );
  const keptSealed = kept === null ? null : sealFor(ctx, toSealedPayload(kept));
  return ctx.firestore.runTransaction(async (transaction) => {
    const [planSnap, targetSnap, copySnap] = await Promise.all([
      transaction.get(planDoc(ctx, '')),
      transaction.get(targetRef),
      copyRef === null ? null : transaction.get(copyRef),
    ]);
    if (
      !planSnap.exists ||
      isInClosedMonth(
        { dirtyFrom: planSnap.get('dirtyFrom') ?? null, today: ctx.today },
        [order.date, target.date, emailCopy?.date ?? target.date],
      ) ||
      !isUnchanged(targetSnap, target) ||
      (emailCopy !== null && (!copySnap || !isUnchanged(copySnap, emailCopy)))
    ) {
      return null;
    }
    transaction.update(targetRef, {
      needsHome: applied.needsHome,
      updatedAt,
      sealed: appliedSealed,
    });
    if (kept !== null && copyRef !== null && keptSealed !== null) {
      transaction.update(copyRef, {
        needsHome: false,
        updatedAt,
        sealed: keptSealed,
      });
    }
    writeChange(transaction, ctx, {
      summary: describeStoreRefund(store, place),
      itemIds: getChangeItemIds(target.lines, applied.lines),
      createdAt: updatedAt,
    });
    createDone(
      transaction,
      ctx,
      `storeRefund-${target.id}-${target.updatedAt}-${order.id}-${emailCopy?.updatedAt ?? 0}`,
      'storeRefund',
      toStoreRefundSealed(store, action, applied, place),
    );
    return {
      changed: [applied, kept],
    };
  });
}

/** One refund or cancellation tied to its order; null when nothing is to be done or the write was refused. */
async function applyWork(
  ctx: PassContext,
  work: StoreWork,
  all: readonly OpenPurchase[],
  liveIds: ReadonlySet<string>,
): Promise<Written | null> {
  const order = findStoreOrder(work.action, all);
  if (order === null) return null;
  const plan = planStoreAction(work.action, order, all, (id) =>
    liveIds.has(id),
  );
  if (plan === null) return null;
  const dates = [order.date, work.purchase?.date ?? order.date];
  if ([order.id, work.purchase?.id].some((id) => id && ctx.touched.has(id))) {
    return null;
  }
  if (plan.kind === 'takeOff') {
    return isInClosedMonth(ctx, dates)
      ? null
      : takeOff(ctx, order, work.purchase, work.action, plan);
  }
  const email = work.purchase;
  if (email === null) return null;
  const bank =
    plan.bankId === null
      ? null
      : (all.find((entry) => entry.id === plan.bankId) ?? null);
  if (bank !== null && ctx.touched.has(bank.id)) return null;
  return isInClosedMonth(ctx, [...dates, bank?.date ?? order.date])
    ? null
    : refund(ctx, order, email, bank, work.action, plan);
}

/** Pass 6 (Track and Link): each store cancellation taken off the order it cancels, and each store refund tied to its order, in the order found. A refused one is skipped and not retried in this run. */
export async function runStoreOrders(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (!isTrackingLevel(ctx.figures.level)) return 0;
  const known = [...ctx.input.needsHome, ...ctx.input.purchases];
  const hasOpenAction = known.some(isOpenStoreAction);
  const since = ctx.today - STORE_REFUND_LOOKBACK_DAYS * DAY_MS;
  const hasRecentOrder = known.some(
    (purchase) =>
      purchase.storeEmail?.kind === 'order' && purchase.date >= since,
  );
  if (!hasOpenAction && !hasRecentOrder) return 0;
  const emailEvents = hasRecentOrder ? await ctx.lists.emailEvents() : [];
  const liveIds = new Set(
    resolveEnvelopes(ctx.input.items, ctx.input.versions, ctx.today).map(
      ({ item }) => item.id,
    ),
  );
  const start = [
    ...new Map(
      [...ctx.input.needsHome, ...ctx.input.purchases].map((purchase) => [
        purchase.id,
        purchase,
      ]),
    ).values(),
  ];
  const works = findStoreWork(start, emailEvents, ctx.today);
  const done = await works.reduce<
    Promise<{ all: readonly OpenPurchase[]; count: number }>
  >(
    async (previous, work) => {
      const state = await previous;
      if (state.count >= limit || isPastDeadline(ctx)) return state;
      const written = await applyWork(ctx, work, state.all, liveIds).catch(
        (error: unknown) => {
          logPassFailure('storeOrder', ctx, error);
          return null;
        },
      );
      written?.changed.forEach((entry) => {
        if (entry) ctx.touched.add(entry.id);
      });
      return written === null
        ? state
        : {
            count: state.count + 1,
            all: state.all.map(
              (purchase) =>
                written.changed.find((entry) => entry?.id === purchase.id) ??
                purchase,
            ),
          };
    },
    Promise.resolve({ all: start, count: 0 }),
  );
  return done.count;
}
