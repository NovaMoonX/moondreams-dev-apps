import type { DocumentSnapshot, Transaction } from 'firebase-admin/firestore';

import { dayInZone } from '../../engine/dates.js';
import { findHistoryDuplicates } from '../../engine/linkHistory.js';
import {
  findBankMerges,
  getChangeItemIds,
  getLinkHistoryRanges,
  getMovedMark,
  repriceTyped,
  toHistoryPurchases,
} from '../../engine/mergeMatch.js';
import {
  describePurchaseMatch,
  getMergeEntryId,
  toBankMergeSealed,
} from '../../engine/mergeText.js';
import {
  openMove,
  openPurchase,
  type ReadSealed,
} from '../../engine/openDocs.js';
import { getCostPaidMoveId, getUndoMoveId } from '../../engine/progress.js';
import { isEnvelopeLive, toSealedPayload } from '../../engine/purchases.js';
import type {
  CostPaidSealed,
  DoneForYouSealed,
  MergedPurchase,
  MoveDoc,
  OpenPurchase,
  PlanItemDoc,
  PurchaseDoc,
  PurchaseSealed,
} from '../../runwayTypes.js';
import {
  createDone,
  isInClosedMonth,
  isPastDeadline,
  logPassFailure,
  moveReceiptImages,
  openFor,
  planDoc,
  readReceiptImages,
  sealFor,
  writeChange,
  type PassContext,
} from './passKit.js';

const MAX_MARK_LOOKUPS = 40;
const MAX_MARK_PROBES = 12;

interface LiveMark {
  moveId: string;
  index: number;
  payload: CostPaidSealed & {
    itemId: string;
    fromGoalCents: number;
    goalId: string | null;
    isPart: boolean;
    closesParts: boolean;
  };
}

/** The live mark a typed purchase made on a cost's payment, found by reading the marks of the payment in turn. */
async function findLiveMark(
  ctx: PassContext,
  typed: OpenPurchase,
): Promise<LiveMark | null> {
  const ref = typed.costRef ?? null;
  if (ref === null) return null;
  const read: ReadSealed = async <T extends object>(sealed: unknown) =>
    openFor<T>(ctx, sealed);
  const lookup = async (index: number): Promise<LiveMark | null> => {
    if (index >= MAX_MARK_LOOKUPS) return null;
    const moveId = getCostPaidMoveId(ref.itemId, ref.costId, ref.dueOn, index);
    const [move, undo] = await Promise.all([
      planDoc(ctx, `moves/${moveId}`).get(),
      planDoc(ctx, `moves/${getUndoMoveId(moveId)}`).get(),
    ]);
    if (!move.exists) return null;
    if (undo.exists) return lookup(index + 1);
    const opened = await openMove(
      { ...(move.data() as MoveDoc), id: moveId },
      read,
    );
    return opened.kind === 'costPaid' && opened.payload.purchaseId === typed.id
      ? {
          moveId,
          index,
          payload: {
            ...opened.payload,
            itemId: ref.itemId,
            fromGoalCents: opened.payload.fromGoalCents ?? 0,
            goalId: opened.payload.goalId ?? null,
            isPart: opened.payload.isPart ?? false,
            closesParts: opened.payload.closesParts ?? false,
          },
        }
      : lookup(index + 1);
  };
  return lookup(0);
}

/** The id the next mark of a payment takes, past marks that were undone (and live ones, for a part); null when a live mark already holds it. */
async function findOpenMarkId(
  transaction: Transaction,
  ctx: PassContext,
  mark: LiveMark,
  at: number,
): Promise<string | null> {
  if (at >= mark.index + 1 + MAX_MARK_PROBES) return null;
  const { itemId, costId, dueOn, isPart } = mark.payload;
  const id = getCostPaidMoveId(itemId, costId, dueOn, at);
  const existing = await transaction.get(planDoc(ctx, `moves/${id}`));
  if (!existing.exists) return id;
  const undone = await transaction.get(
    planDoc(ctx, `moves/${getUndoMoveId(id)}`),
  );
  return undone.exists || isPart
    ? findOpenMarkId(transaction, ctx, mark, at + 1)
    : null;
}

/**
 * Makes a bank purchase and the one typed by hand for it one purchase, as the phone's merge does: the bank's keeps its day, amount, status and id and takes the typed one's envelopes, name, note, receipt and photos, a cost's mark moves onto it, and the typed one is removed. Writes the Done for you entry in the same transaction. Resolves with null, writing nothing, when either purchase changed after it was read or a guard fails.
 */
export async function mergeOne(
  ctx: PassContext,
  bank: OpenPurchase,
  typed: OpenPurchase,
  toDone: (merged: MergedPurchase) => DoneForYouSealed = (merged) =>
    toBankMergeSealed(merged, ctx.looks),
): Promise<MergedPurchase | null> {
  if ((bank.costRef ?? null) !== null || (bank.billRef ?? null) !== null) {
    return null;
  }
  const lines = repriceTyped(typed, bank.amountCents);
  const mark = await findLiveMark(ctx, typed);
  if (
    isInClosedMonth(ctx, [
      bank.date,
      typed.date,
      mark?.payload.dueOn ?? bank.date,
    ])
  ) {
    return null;
  }
  const typedMerchant = typed.merchant?.trim() || null;
  const sealed = sealFor(ctx, {
    ...toSealedPayload(typed),
    amountCents: bank.amountCents,
    merchant: bank.merchant ?? typedMerchant,
    merchantLogo: bank.merchantLogo ?? null,
    bankName: bank.bankName ?? null,
    category: bank.category,
    label:
      typed.label ??
      (typedMerchant !== null && typedMerchant !== bank.merchant
        ? typedMerchant
        : null),
    lines,
    paidByCardId: bank.paidByCardId ?? null,
    notSameAs: null,
    costRef: mark === null ? null : (typed.costRef ?? null),
  } satisfies PurchaseSealed);
  const markSeals =
    mark === null
      ? null
      : {
          unmark: sealFor(ctx, {
            costId: mark.payload.costId,
            dueOn: mark.payload.dueOn,
            amountCents: mark.payload.amountCents,
            paidOn: mark.payload.paidOn,
            fromFreeCents: mark.payload.fromFreeCents,
            mark: mark.payload.mark,
            purchaseId: mark.payload.purchaseId,
            fromGoalCents: mark.payload.fromGoalCents,
            goalId: mark.payload.goalId,
            isPart: mark.payload.isPart,
            closesParts: mark.payload.closesParts,
          } satisfies CostPaidSealed),
          moved: sealFor(
            ctx,
            getMovedMark(mark.payload, {
              purchaseId: bank.id,
              amountCents: bank.amountCents,
              date: bank.date,
            }),
          ),
        };
  const images = await readReceiptImages(ctx, typed.id);
  const bankRef = planDoc(ctx, `purchases/${bank.id}`);
  const typedRef = planDoc(ctx, `purchases/${typed.id}`);
  const envelopeIds = [
    ...new Set(lines.flatMap(({ envelopeId }) => envelopeId ?? [])),
  ];

  return ctx.firestore.runTransaction(async (transaction) => {
    const [bankSnap, typedSnap, planSnap, ...itemSnaps]: DocumentSnapshot[] =
      await Promise.all([
        transaction.get(bankRef),
        transaction.get(typedRef),
        transaction.get(planDoc(ctx, '')),
        ...envelopeIds.map((id) =>
          transaction.get(planDoc(ctx, `items/${id}`)),
        ),
      ]);
    if (!bankSnap.exists || !typedSnap.exists || !planSnap.exists) return null;
    const freshDirtyFrom = (planSnap.get('dirtyFrom') as string | null) ?? null;
    if (
      isInClosedMonth({ dirtyFrom: freshDirtyFrom, today: ctx.today }, [
        bank.date,
        typed.date,
        mark?.payload.dueOn ?? bank.date,
      ])
    ) {
      return null;
    }
    if (
      (bankSnap.data() as PurchaseDoc).updatedAt !== bank.updatedAt ||
      (typedSnap.data() as PurchaseDoc).updatedAt !== typed.updatedAt ||
      !itemSnaps.every((snapshot) =>
        isEnvelopeLive(snapshot.data() as PlanItemDoc | undefined),
      )
    ) {
      return null;
    }
    const undone =
      mark === null
        ? null
        : await transaction.get(
            planDoc(ctx, `moves/${getUndoMoveId(mark.moveId)}`),
          );
    const nextMarkId =
      mark === null
        ? null
        : await findOpenMarkId(transaction, ctx, mark, mark.index + 1);
    if (mark !== null && (undone?.exists || nextMarkId === null)) return null;

    const updatedAt = Math.max(Date.now(), bank.updatedAt + 1);
    const merged: MergedPurchase = { bank, typed, images, updatedAt };
    if (mark !== null && markSeals !== null && nextMarkId !== null) {
      const createdAt = Date.now();
      const undoId = getUndoMoveId(mark.moveId);
      const base = {
        kind: 'costPaid',
        date: mark.payload.dueOn,
        refId: mark.payload.itemId,
        createdAt,
      } as const;
      transaction.set(planDoc(ctx, `moves/${undoId}`), {
        ...base,
        id: undoId,
        reversesMoveId: mark.moveId,
        sealed: markSeals.unmark,
      } satisfies MoveDoc);
      transaction.set(planDoc(ctx, `moves/${nextMarkId}`), {
        ...base,
        id: nextMarkId,
        reversesMoveId: null,
        sealed: markSeals.moved,
      } satisfies MoveDoc);
    }
    transaction.update(bankRef, {
      needsHome: false,
      expenseId: typed.expenseId,
      updatedAt,
      sealed,
    });
    transaction.delete(typedRef);
    moveReceiptImages(transaction, ctx, typed.id, bank.id, images);
    const nameOf = (envelopeId: string) =>
      ctx.looks.get(envelopeId)?.name ?? 'An envelope';
    writeChange(transaction, ctx, {
      summary: describePurchaseMatch(bank, typed, nameOf, false),
      itemIds: getChangeItemIds(lines),
      createdAt: updatedAt,
    });
    createDone(
      transaction,
      ctx,
      getMergeEntryId(bank, typed),
      'merge',
      toDone(merged),
    );
    return merged;
  });
}

/** Merges each pair in turn, up to `limit`; a pair that is refused or fails is skipped, never retried in this run. */
async function mergeAll(
  ctx: PassContext,
  pass: string,
  pairs: readonly { bank: OpenPurchase; typed: OpenPurchase }[],
  limit: number,
): Promise<number> {
  return pairs
    .filter(({ bank, typed }) => !isInClosedMonth(ctx, [bank.date, typed.date]))
    .reduce<Promise<number>>(async (previous, { bank, typed }) => {
      const count = await previous;
      if (
        count >= limit ||
        isPastDeadline(ctx) ||
        ctx.touched.has(bank.id) ||
        ctx.touched.has(typed.id)
      ) {
        return count;
      }
      const merged = await mergeOne(ctx, bank, typed).catch(
        (error: unknown) => {
          logPassFailure(pass, ctx.uid, error);
          return null;
        },
      );
      if (merged === null) return count;
      ctx.touched.add(bank.id);
      ctx.touched.add(typed.id);
      return count + 1;
    }, Promise.resolve(0));
}

/** Pass 1: each recent bank charge waiting in Needs a home with the one purchase typed by hand it clearly is. Typed purchases from email are never candidates here (the email pass takes those). */
export async function runBankMerges(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.input.needsHome.length === 0) return 0;
  const { isLinkHistory } = await ctx.lists();
  const waiting = ctx.input.needsHome.filter(
    (purchase) => !isLinkHistory(purchase),
  );
  return mergeAll(
    ctx,
    'bankMerge',
    findBankMerges(waiting, ctx.input.purchases, ctx.today),
    limit,
  );
}

/** Pass 2 (Link level): each history purchase the person placed by hand with the one typed purchase it clearly is, at any age. */
export async function runLinkHistoryMerges(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.figures.level !== 'link') return 0;
  const { links, isLinkHistory } = await ctx.lists();
  const ranges = getLinkHistoryRanges(
    links.map((link) => dayInZone(link.createdAt, ctx.input.zone)),
    ctx.from,
  );
  const read: ReadSealed = async <T extends object>(sealed: unknown) =>
    openFor<T>(ctx, sealed);
  const extra = (
    await Promise.all(
      ranges.map(async ([from, to]) =>
        Promise.all(
          (
            await ctx.firestore
              .collection(`apps/runway/plans/${ctx.uid}/purchases`)
              .where('date', '>=', from)
              .where('date', '<=', to)
              .get()
          ).docs.map((entry) =>
            openPurchase(
              { ...(entry.data() as PurchaseDoc), id: entry.id },
              read,
            ),
          ),
        ),
      ),
    )
  ).flat();
  const history = toHistoryPurchases(ctx.input.purchases, extra);
  const byId = new Map(history.map((purchase) => [purchase.id, purchase]));
  const pairs = [
    ...findHistoryDuplicates(history, isLinkHistory).clear,
  ].flatMap(([bankId, typedId]) => {
    const bank = byId.get(bankId);
    const typed = byId.get(typedId);
    return bank && typed ? [{ bank, typed }] : [];
  });
  return mergeAll(ctx, 'linkHistoryMerge', pairs, limit);
}
