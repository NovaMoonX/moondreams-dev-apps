import type { DocumentSnapshot } from 'firebase-admin/firestore';

import {
  findEmailJoins,
  findEmailTwins,
  isAnsweredEmail,
  isSettledByPerson,
} from '../../engine/emailTwins.js';
import { getChangeItemIds } from '../../engine/mergeMatch.js';
import {
  describeEmailJoin,
  describePurchaseMatch,
  describeSplitMatch,
  getEmailJoinEntryId,
  getMergeEntryId,
  getSplitEntryId,
  toEmailJoinSealed,
  toEmailSplitSealed,
  toEmailTwinSealed,
} from '../../engine/mergeText.js';
import { isEnvelopeLive, toSealedPayload } from '../../engine/purchases.js';
import { splitOrderLines } from '../../engine/storeOrders.js';
import type {
  MergedPurchase,
  MergedSplit,
  OpenPurchase,
  PlanItemDoc,
  PurchaseDoc,
  PurchaseLine,
  PurchaseSealed,
} from '../../runwayTypes.js';
import { mergeOne } from './mergePurchases.js';
import {
  createDone,
  isInClosedMonth,
  isPastDeadline,
  logPassFailure,
  moveReceiptImages,
  planDoc,
  readReceiptImages,
  sealFor,
  writeChange,
  type PassContext,
} from './passKit.js';

const isChanged = (snap: DocumentSnapshot, purchase: OpenPurchase) =>
  !snap.exists || (snap.data() as PurchaseDoc).updatedAt !== purchase.updatedAt;

const isClosedIn = (
  ctx: PassContext,
  planSnap: DocumentSnapshot,
  dates: readonly number[],
) =>
  isInClosedMonth(
    {
      dirtyFrom: (planSnap.get('dirtyFrom') as string | null) ?? null,
      today: ctx.today,
    },
    dates,
  );

const nameOfIn = (ctx: PassContext) => (envelopeId: string) =>
  ctx.looks.get(envelopeId)?.name ?? 'An envelope';

/** Makes a store's order email and the bank's alert email for one purchase a single purchase that keeps both emails, as the phone's join does. Resolves with null, writing nothing, when either changed after it was read or its month is closed. */
async function joinOne(
  ctx: PassContext,
  order: OpenPurchase,
  alert: OpenPurchase,
): Promise<MergedPurchase | null> {
  const [kept, dropped] =
    isAnsweredEmail(alert) && !isAnsweredEmail(order)
      ? [alert, order]
      : [order, alert];
  if (isInClosedMonth(ctx, [kept.date, dropped.date])) return null;
  const sealed = sealFor(ctx, {
    ...toSealedPayload(kept),
    merchant: order.merchant ?? alert.merchant,
    merchantLogo: order.merchantLogo ?? alert.merchantLogo ?? null,
    bankName: alert.bankName ?? null,
    label: kept.label ?? dropped.label,
    note: kept.note ?? dropped.note,
    link: kept.link ?? dropped.link,
    receiptText: kept.receiptText ?? dropped.receiptText,
    paidByCardId: alert.paidByCardId ?? null,
    storeEmail: order.storeEmail ?? null,
    orderLog: order.orderLog ?? null,
    notSameAs: [
      ...new Set([...(kept.notSameAs ?? []), ...(dropped.notSameAs ?? [])]),
    ].filter((id) => id !== kept.id && id !== dropped.id),
  } satisfies PurchaseSealed);
  const images = await readReceiptImages(ctx, dropped.id);
  const keptRef = planDoc(ctx, `purchases/${kept.id}`);
  const droppedRef = planDoc(ctx, `purchases/${dropped.id}`);
  const eventRef =
    dropped.emailEventId === null
      ? null
      : planDoc(ctx, `emailEvents/${dropped.emailEventId}`);

  return ctx.firestore.runTransaction(async (transaction) => {
    const [keptSnap, droppedSnap, planSnap, eventSnap] = await Promise.all([
      transaction.get(keptRef),
      transaction.get(droppedRef),
      transaction.get(planDoc(ctx, '')),
      eventRef === null ? null : transaction.get(eventRef),
    ]);
    if (
      !planSnap.exists ||
      isChanged(keptSnap, kept) ||
      isChanged(droppedSnap, dropped) ||
      isClosedIn(ctx, planSnap, [kept.date, dropped.date])
    ) {
      return null;
    }
    const updatedAt = Math.max(Date.now(), kept.updatedAt + 1);
    const merged: MergedPurchase = {
      bank: kept,
      typed: dropped,
      images,
      updatedAt,
    };
    transaction.update(keptRef, {
      accountId: alert.accountId,
      expenseId: kept.expenseId ?? dropped.expenseId,
      emailWaitUntil:
        Math.max(kept.emailWaitUntil ?? 0, dropped.emailWaitUntil ?? 0) || null,
      updatedAt,
      sealed,
    });
    transaction.delete(droppedRef);
    moveReceiptImages(transaction, ctx, dropped.id, kept.id, images);
    if (eventRef !== null && eventSnap?.exists) {
      transaction.update(eventRef, { purchaseId: kept.id });
    }
    writeChange(transaction, ctx, {
      summary: describeEmailJoin(kept, dropped, nameOfIn(ctx), false),
      itemIds: getChangeItemIds(kept.lines, dropped.lines),
      createdAt: updatedAt,
    });
    createDone(
      transaction,
      ctx,
      getEmailJoinEntryId(kept, dropped),
      'merge',
      toEmailJoinSealed(merged, ctx.looks),
    );
    return merged;
  });
}

/** The charge keeps its own state and takes only the email's name, note, link, receipt and group; the emailed purchase is removed. */
async function mergeEmailOnly(
  ctx: PassContext,
  bank: OpenPurchase,
  email: OpenPurchase,
): Promise<MergedPurchase | null> {
  if (isInClosedMonth(ctx, [bank.date, email.date])) return null;
  const sealed = sealFor(ctx, {
    ...toSealedPayload(bank),
    label: bank.label ?? email.label,
    note: bank.note ?? email.note,
    link: bank.link ?? email.link,
    receiptText: bank.receiptText ?? email.receiptText,
    storeEmail: bank.storeEmail ?? email.storeEmail ?? null,
    orderLog: bank.orderLog ?? email.orderLog ?? null,
  } satisfies PurchaseSealed);
  const images = await readReceiptImages(ctx, email.id);
  const bankRef = planDoc(ctx, `purchases/${bank.id}`);
  const emailRef = planDoc(ctx, `purchases/${email.id}`);

  return ctx.firestore.runTransaction(async (transaction) => {
    const [bankSnap, emailSnap, planSnap] = await Promise.all([
      transaction.get(bankRef),
      transaction.get(emailRef),
      transaction.get(planDoc(ctx, '')),
    ]);
    if (
      !planSnap.exists ||
      isChanged(bankSnap, bank) ||
      isChanged(emailSnap, email) ||
      isClosedIn(ctx, planSnap, [bank.date, email.date])
    ) {
      return null;
    }
    const updatedAt = Math.max(Date.now(), bank.updatedAt + 1);
    const merged: MergedPurchase = { bank, typed: email, images, updatedAt };
    transaction.update(bankRef, {
      expenseId: bank.expenseId ?? email.expenseId,
      updatedAt,
      sealed,
    });
    transaction.delete(emailRef);
    moveReceiptImages(transaction, ctx, email.id, bank.id, images);
    writeChange(transaction, ctx, {
      summary: describePurchaseMatch(bank, email, nameOfIn(ctx), false),
      itemIds: getChangeItemIds(email.lines),
      createdAt: updatedAt,
    });
    createDone(
      transaction,
      ctx,
      getMergeEntryId(bank, email),
      'merge',
      toEmailTwinSealed(merged, ctx.looks),
    );
    return merged;
  });
}

/** An answered email gives the charge its answer through the full bank merge; when that can't be carried, or the email was never answered, the charge keeps its own state. An email that paid a cost merges only the full way. */
async function mergeEmailTwin(
  ctx: PassContext,
  bank: OpenPurchase,
  email: OpenPurchase,
): Promise<MergedPurchase | null> {
  const isOnCost = (email.costRef ?? null) !== null;
  if (isAnsweredEmail(email) && !isSettledByPerson(bank)) {
    if ((bank.costRef ?? null) !== null || (bank.billRef ?? null) !== null) {
      return null;
    }
    const merged = await mergeOne(ctx, bank, email, (entry) =>
      toEmailTwinSealed(entry, ctx.looks),
    );
    if (merged !== null || isOnCost) return merged;
  }
  return isOnCost ? null : mergeEmailOnly(ctx, bank, email);
}

/** Writes one split's purchases; `shares` null leaves each charge's own state. `'uncarried'` means an envelope the shares name is gone, so the same split may be written without them. */
async function splitOne(
  ctx: PassContext,
  banks: readonly OpenPurchase[],
  email: OpenPurchase,
  shares: readonly PurchaseLine[][] | null,
): Promise<MergedSplit | null | 'uncarried'> {
  if (isInClosedMonth(ctx, [...banks.map((bank) => bank.date), email.date])) {
    return null;
  }
  const sealed = banks.map((bank, index) =>
    sealFor(ctx, {
      ...toSealedPayload(bank),
      label: bank.label ?? email.label,
      link: bank.link ?? email.link,
      storeEmail: bank.storeEmail ?? email.storeEmail ?? null,
      ...(index === 0
        ? {
            note: bank.note ?? email.note,
            receiptText: bank.receiptText ?? email.receiptText,
            orderLog: bank.orderLog ?? email.orderLog ?? null,
          }
        : {}),
      ...(shares === null
        ? {}
        : {
            lines: shares[index],
            assignedBy: email.assignedBy,
            ruleId: email.ruleId,
          }),
    } satisfies PurchaseSealed),
  );
  const images = await readReceiptImages(ctx, email.id);
  const emailRef = planDoc(ctx, `purchases/${email.id}`);
  const bankRefs = banks.map((bank) => planDoc(ctx, `purchases/${bank.id}`));
  const envelopeIds = [
    ...new Set(
      (shares ?? []).flatMap((share) =>
        share.flatMap(({ envelopeId }) => envelopeId ?? []),
      ),
    ),
  ];

  return ctx.firestore.runTransaction(async (transaction) => {
    const [emailSnap, planSnap, bankSnaps, itemSnaps] = await Promise.all([
      transaction.get(emailRef),
      transaction.get(planDoc(ctx, '')),
      Promise.all(bankRefs.map((ref) => transaction.get(ref))),
      Promise.all(
        envelopeIds.map((id) => transaction.get(planDoc(ctx, `items/${id}`))),
      ),
    ]);
    if (
      !planSnap.exists ||
      isChanged(emailSnap, email) ||
      bankSnaps.some((snap, index) => isChanged(snap, banks[index])) ||
      isClosedIn(ctx, planSnap, [...banks.map((bank) => bank.date), email.date])
    ) {
      return null;
    }
    if (
      !itemSnaps.every((snap) =>
        isEnvelopeLive(snap.data() as PlanItemDoc | undefined),
      )
    ) {
      return 'uncarried';
    }
    const updatedAt = Math.max(
      Date.now(),
      ...banks.map((bank) => bank.updatedAt + 1),
    );
    const merged: MergedSplit = {
      banks: [...banks],
      typed: email,
      images,
      updatedAt,
    };
    banks.forEach((bank, index) =>
      transaction.update(bankRefs[index], {
        ...(shares === null ? {} : { needsHome: false }),
        expenseId: bank.expenseId ?? email.expenseId,
        updatedAt,
        sealed: sealed[index],
      }),
    );
    transaction.delete(emailRef);
    moveReceiptImages(transaction, ctx, email.id, banks[0].id, images);
    writeChange(transaction, ctx, {
      summary: describeSplitMatch(merged, nameOfIn(ctx), false),
      itemIds: getChangeItemIds(email.lines),
      createdAt: updatedAt,
    });
    createDone(
      transaction,
      ctx,
      getSplitEntryId(banks, email),
      'merge',
      toEmailSplitSealed(merged, ctx.looks),
    );
    return merged;
  });
}

/** An order's charges each take their share of its lines when the email was answered and no charge was settled by the person, and that can be carried; otherwise each keeps its own state. */
async function mergeEmailSplit(
  ctx: PassContext,
  banks: readonly OpenPurchase[],
  email: OpenPurchase,
): Promise<MergedSplit | null> {
  const shares = splitOrderLines(
    email.lines,
    banks.map((bank) => bank.amountCents),
  );
  const isCarried =
    shares !== null && isAnsweredEmail(email) && !banks.some(isSettledByPerson);
  const first = await splitOne(ctx, banks, email, isCarried ? shares : null);
  if (first !== 'uncarried') return first;
  const second = await splitOne(ctx, banks, email, null);
  return second === 'uncarried' ? null : second;
}

/** Runs each job in turn up to `limit` or the deadline, counting the ones that wrote; a job on a purchase already written in this run, a refused or a failed one is skipped, never retried in this run. */
const runEach = <T extends { ids: readonly string[] }>(
  ctx: PassContext,
  pass: string,
  jobs: readonly T[],
  limit: number,
  run: (job: T) => Promise<unknown | null>,
): Promise<number> =>
  jobs.reduce<Promise<number>>(async (previous, job) => {
    const count = await previous;
    if (
      count >= limit ||
      isPastDeadline(ctx) ||
      job.ids.some((id) => ctx.touched.has(id))
    ) {
      return count;
    }
    const written = await run(job).catch((error: unknown) => {
      logPassFailure(pass, ctx, error);
      return null;
    });
    if (written === null) return count;
    job.ids.forEach((id) => ctx.touched.add(id));
    return count + 1;
  }, Promise.resolve(0));

const byIdOf = (ctx: PassContext) =>
  new Map(
    [...ctx.input.needsHome, ...ctx.input.purchases].map((purchase) => [
      purchase.id,
      purchase,
    ]),
  );

/** Pass 3a: each store order email that names no card with the bank alert email that is clearly the same purchase. */
export async function runEmailJoins(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.input.needsHome.length === 0) return 0;
  const byId = byIdOf(ctx);
  const joins = [...findEmailJoins([...byId.values()])].flatMap(
    ([orderId, alertId]) => {
      const order = byId.get(orderId);
      const alert = byId.get(alertId);
      return order && alert
        ? [{ order, alert, ids: [order.id, alert.id] }]
        : [];
    },
  );
  return runEach(ctx, 'emailJoin', joins, limit, ({ order, alert }) =>
    joinOne(ctx, order, alert),
  );
}

/** Pass 3b: each charge with the one purchase read from its email that it clearly is, and each store order with the several charges it posted as, at any age and never in a link's history. A split refused once is tried again only when one of its purchases changes. */
export async function runEmailTwins(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  const byId = byIdOf(ctx);
  if (![...byId.values()].some((purchase) => purchase.source === 'email')) {
    return 0;
  }
  const twins = findEmailTwins([...byId.values()]);
  if (twins.split.size === 0 && twins.clear.size === 0) return 0;
  const isLinkHistory = await ctx.lists.isLinkHistory();
  const splits = [...twins.split].flatMap(([emailId, bankIds]) => {
    const email = byId.get(emailId);
    const banks = bankIds.flatMap((id) => byId.get(id) ?? []);
    return email &&
      banks.length === bankIds.length &&
      !banks.some(isLinkHistory)
      ? [{ banks, email, ids: [email.id, ...bankIds] }]
      : [];
  });
  const pairs = [...twins.clear].flatMap(([emailId, bankId]) => {
    const email = byId.get(emailId);
    const bank = byId.get(bankId);
    return email && bank && !isLinkHistory(bank)
      ? [{ bank, email, ids: [email.id, bank.id] }]
      : [];
  });
  const merged = await runEach(
    ctx,
    'emailTwin',
    splits,
    limit,
    ({ banks, email }) => mergeEmailSplit(ctx, banks, email),
  );
  return (
    merged +
    (await runEach(ctx, 'emailTwin', pairs, limit - merged, ({ bank, email }) =>
      mergeEmailTwin(ctx, bank, email),
    ))
  );
}
