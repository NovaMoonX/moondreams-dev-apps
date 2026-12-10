import type { DocumentSnapshot } from 'firebase-admin/firestore';

import { DAY_MS } from '../../engine/dates.js';
import {
  getDepositDays,
  getListedDays,
  toChainsByDay,
  toSplitsByDay,
} from '../../engine/depositDays.js';
import { findDepositDays } from '../../engine/matching.js';
import { AUTO_MATCH_DAYS } from '../../engine/mergeMatch.js';
import {
  describeDepositLinked,
  getDepositEntryId,
  toDepositSealed,
} from '../../engine/pairing.js';
import { toSealedPayload } from '../../engine/purchases.js';
import type {
  IncomeDayDoc,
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
import { readPairExit, readTickExit } from './pairExit.js';

interface DepositLink {
  deposit: OpenPurchase;
  dayKey: string;
  dayOn: number;
}

/**
 * Links a posted deposit to the income day it is, as the phone's link does: it leaves Needs a home with no envelopes, and a pair or tick it was still carrying is taken back. Writes the Done for you entry in the same transaction. Resolves with null, writing nothing, when the deposit changed after it was read, the day was marked not arrived or a guard fails.
 */
async function linkOne(
  ctx: PassContext,
  { deposit, dayKey, dayOn }: DepositLink,
): Promise<OpenPurchase | null> {
  const sealed = sealFor(ctx, {
    ...toSealedPayload(deposit),
    lines: [],
    incomeDayId: dayKey,
    assignedBy: 'auto',
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    storeEmail: deposit.storeEmail ?? null,
    orderLog: deposit.orderLog ?? null,
  } satisfies PurchaseSealed);
  const depositRef = planDoc(ctx, `purchases/${deposit.id}`);

  return ctx.firestore.runTransaction(async (transaction) => {
    const [stored, day, plan]: DocumentSnapshot[] = await Promise.all([
      transaction.get(depositRef),
      transaction.get(planDoc(ctx, `days/${dayKey}`)),
      transaction.get(planDoc(ctx, '')),
    ]);
    if (!stored.exists || !plan.exists) return null;
    if ((stored.data() as PurchaseDoc).updatedAt !== deposit.updatedAt) {
      return null;
    }
    if (
      isInClosedMonth(
        {
          dirtyFrom: (plan.get('dirtyFrom') as string | null) ?? null,
          today: ctx.today,
        },
        [deposit.date],
      )
    ) {
      return null;
    }
    if (
      (day.data() as Partial<IncomeDayDoc> | undefined)?.status === 'notArrived'
    ) {
      return null;
    }
    const now = Math.max(Date.now(), deposit.updatedAt + 1);
    const leavePair = await readPairExit(transaction, ctx, deposit, now);
    if (leavePair === null) return null;
    const leaveTick = await readTickExit(transaction, ctx, deposit);

    leavePair();
    leaveTick?.write();
    transaction.update(depositRef, {
      needsHome: false,
      updatedAt: now,
      sealed,
    });
    writeChange(transaction, ctx, {
      summary: describeDepositLinked(deposit, dayOn, false),
      itemIds: [],
      createdAt: now,
    });
    const linked: OpenPurchase = {
      ...deposit,
      lines: [],
      needsHome: false,
      incomeDayId: dayKey,
      assignedBy: 'auto',
      updatedAt: now,
    };
    createDone(
      transaction,
      ctx,
      getDepositEntryId(deposit, dayKey),
      'deposit',
      toDepositSealed(deposit, linked, dayOn),
    );
    return linked;
  });
}

/** Pass 4: each recent posted deposit waiting in Needs a home with the one income day it clearly is. */
export async function runDepositDays(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.input.needsHome.length === 0) return 0;
  const [isLinkHistory, memories] = await Promise.all([
    ctx.lists.isLinkHistory(),
    ctx.lists.memories(),
  ]);
  const waiting = ctx.input.needsHome.filter(
    (purchase) => !isLinkHistory(purchase),
  );
  const payers = memories.flatMap((memory) =>
    memory.kind === 'payer' ? [memory] : [],
  );
  const listed = getListedDays(
    ctx.input.items,
    ctx.input.versions,
    ctx.today,
    ctx.input.days,
  );
  const days = getDepositDays(
    listed,
    toSplitsByDay(toChainsByDay(ctx.input.records)),
  );
  const since = ctx.today - AUTO_MATCH_DAYS * DAY_MS;
  const byId = new Map(waiting.map((purchase) => [purchase.id, purchase]));
  const links = [
    ...findDepositDays(waiting, days, ctx.input.purchases, payers).clear,
  ].flatMap(([depositId, dayKey]): DepositLink[] => {
    const deposit = byId.get(depositId);
    const day = days.find((entry) => entry.dayKey === dayKey);
    return !deposit ||
      !day ||
      deposit.date < since ||
      ctx.touched.has(deposit.id) ||
      isInClosedMonth(ctx, [deposit.date])
      ? []
      : [{ deposit, dayKey, dayOn: day.expectedOn }];
  });
  return links.reduce<Promise<number>>(async (previous, link) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const linked = await linkOne(ctx, link).catch((error: unknown) => {
      logPassFailure('deposit', ctx, error);
      return null;
    });
    if (linked === null) return count;
    ctx.touched.add(linked.id);
    return count + 1;
  }, Promise.resolve(0));
}
