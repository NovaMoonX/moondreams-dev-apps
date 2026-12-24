import { createHash } from 'node:crypto';

import type {
  DocumentSnapshot,
  QueryDocumentSnapshot,
} from 'firebase-admin/firestore';

import { addUtcDays, DAY_MS, dayInZone } from '../../engine/dates.js';
import {
  describeHistoryDone,
  describePurchaseHistory,
} from '../../engine/doneText.js';
import { getPairSideIds, isStillCounted } from '../../engine/linkHistory.js';
import { AUTO_MATCH_DAYS, getChangeItemIds } from '../../engine/mergeMatch.js';
import { toAssignedSealed } from '../../engine/purchases.js';
import type {
  DateOnly,
  LinkDoc,
  OpenPurchase,
  PurchaseDoc,
} from '../../runwayTypes.js';
import { getPairState } from './moveInput.js';
import { readPairExit, readTickExit } from './pairExit.js';
import {
  createDone,
  isPastDeadline,
  logPassFailure,
  markLedgerWrite,
  planDoc,
  sealFor,
  writeChange,
  type PassContext,
} from './passKit.js';

const LINK_DAYS_BACK = 31;

/** Turns one purchase from before its bank was linked into history, as the phone's assign does: no lines, an auto placement, its change, its pair exit and its ledger day. Resolves false, writing nothing, when it changed after it was read. */
async function turnOne(
  ctx: PassContext,
  purchase: OpenPurchase,
): Promise<boolean> {
  const ref = planDoc(ctx, `purchases/${purchase.id}`);
  const summary = describePurchaseHistory(purchase, () => 'An envelope');
  return ctx.firestore.runTransaction(async (transaction) => {
    const [snap, planSnap]: DocumentSnapshot[] = await Promise.all([
      transaction.get(ref),
      transaction.get(planDoc(ctx, '')),
    ]);
    if (!snap.exists || !planSnap.exists) return false;
    if ((snap.data() as PurchaseDoc).updatedAt !== purchase.updatedAt) {
      return false;
    }
    const now = Math.max(Date.now(), purchase.updatedAt + 1);
    const leavePair = await readPairExit(transaction, ctx, purchase, now);
    if (leavePair === null) return false;
    const leaveTick = await readTickExit(
      transaction,
      ctx,
      purchase,
      getPairState(ctx),
    );
    markLedgerWrite(transaction, ctx, planSnap, [purchase.date]);
    leavePair();
    leaveTick.write(now);
    transaction.update(ref, {
      needsHome: false,
      updatedAt: now,
      sealed: sealFor(ctx, toAssignedSealed(purchase, [], null, 'auto')),
    });
    writeChange(transaction, ctx, {
      summary,
      itemIds: getChangeItemIds([]),
      createdAt: now,
    });
    return true;
  });
}

/** One entry per run, under an id made from the purchases it turned, so a retry of the same run fails instead of writing twice. */
async function recordTurned(
  ctx: PassContext,
  turned: readonly OpenPurchase[],
): Promise<void> {
  const id = `history-${createHash('sha256')
    .update(
      turned
        .map((purchase) => `${purchase.id}:${purchase.updatedAt}`)
        .sort()
        .join('|'),
    )
    .digest('hex')
    .slice(0, 32)}`;
  await ctx.firestore
    .runTransaction(async (transaction) => {
      createDone(
        transaction,
        ctx,
        id,
        'history',
        describeHistoryDone(turned.length),
      );
    })
    .catch((error: unknown) => {
      if ((error as { code?: unknown }).code !== 6) throw error;
    });
}

/** The purchases a rule already placed in the days before each unswept link, read once per link. */
async function readPlaced(
  ctx: PassContext,
  toSweep: readonly QueryDocumentSnapshot[],
  startDate: DateOnly | null,
  isLinkHistory: (purchase: OpenPurchase) => boolean,
): Promise<OpenPurchase[]> {
  if (toSweep.length === 0 || startDate === null) return [];
  const linkDays = toSweep.map((entry) =>
    dayInZone(entry.get('createdAt') as number, ctx.input.zone),
  );
  const to = Math.max(...linkDays);
  const from = Math.max(
    startDate,
    addUtcDays(Math.min(...linkDays), -LINK_DAYS_BACK),
  );
  if (from >= to) return [];
  return (await ctx.lists.purchasesBetween(from, to)).filter(
    (purchase) =>
      !purchase.needsHome &&
      purchase.assignedBy === 'auto' &&
      isLinkHistory(purchase) &&
      isStillCounted(purchase),
  );
}

/**
 * Pass: what a bank link brought in from before it was made becomes history, not counted and never asked about. Waiting charges are turned every run; ones already placed by a rule are found once per link (the link remembers it in `historySweptAt`, set only once the dated read was whole and every purchase it found was turned). Runs after the account pairing, so a transfer's two sides are left to it, and after the merge with typed purchases, so one that matches a typed purchase is merged and not turned.
 */
export async function runLinkHistorySweep(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.figures.level !== 'link') return 0;
  const { input } = ctx;
  const linkDocs = await ctx.firestore
    .collection(`apps/runway/plans/${ctx.uid}/links`)
    .get();
  const unswept = linkDocs.docs.filter(
    (entry) =>
      ((entry.data() as Partial<LinkDoc>).historySweptAt ?? null) === null,
  );
  const startDate = input.plan.startDate ?? null;
  const toSweep = startDate === null ? [] : unswept;
  const isLinkHistory = await ctx.lists.isLinkHistory();
  const routes = (
    input.needsHome.length === 0 ? [] : await ctx.lists.memories()
  ).flatMap((memory) => (memory.kind === 'route' ? [memory] : []));
  const pairSides = getPairSideIds(
    input.needsHome,
    ctx.today - AUTO_MATCH_DAYS * DAY_MS,
    routes,
  );
  const fresh = input.needsHome.filter(
    (purchase) =>
      isLinkHistory(purchase) &&
      !pairSides.has(purchase.id) &&
      isStillCounted(purchase),
  );
  if (fresh.length === 0 && toSweep.length === 0) return 0;

  const skippedBefore = ctx.lists.skipped();
  const placed = await readPlaced(ctx, toSweep, startDate, isLinkHistory).catch(
    (error: unknown) => {
      logPassFailure('linkHistory', ctx, error);
      return null;
    },
  );
  const isWholeRead = placed !== null && ctx.lists.skipped() === skippedBefore;

  const work = [...fresh, ...(placed ?? [])].filter(
    (purchase) => !ctx.touched.has(purchase.id),
  );
  const turned = await work.reduce<Promise<OpenPurchase[]>>(
    async (previous, purchase) => {
      const done = await previous;
      if (done.length >= limit || isPastDeadline(ctx)) return done;
      const isTurned = await turnOne(ctx, purchase).catch((error: unknown) => {
        logPassFailure('linkHistory', ctx, error);
        return false;
      });
      if (!isTurned) return done;
      ctx.touched.add(purchase.id);
      return [...done, purchase];
    },
    Promise.resolve([]),
  );

  if (turned.length > 0) {
    await recordTurned(ctx, turned).catch((error: unknown) => {
      logPassFailure('linkHistory', ctx, error);
    });
  }
  const turnedIds = new Set(turned.map((purchase) => purchase.id));
  if (isWholeRead && (placed ?? []).every((entry) => turnedIds.has(entry.id))) {
    const at = Date.now();
    await Promise.all(
      toSweep.map((entry) => entry.ref.update({ historySweptAt: at })),
    ).catch((error: unknown) => {
      logPassFailure('linkHistory', ctx, error);
    });
  }
  return turned.length;
}
