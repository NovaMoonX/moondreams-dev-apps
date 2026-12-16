import type { Transaction } from 'firebase-admin/firestore';

import { resolvePayFromAccountId } from '../../engine/accounts.js';
import {
  findAutoMarks,
  findChargeMatches,
  findHeldPaymentKeys,
  getMatchedKeys,
  getMerchantKeys,
  toMatchBills,
  type AutoBill,
} from '../../engine/autoPay.js';
import {
  describeAutoMark,
  describeChargeMatch,
  getAutoMarkEntryId,
  getChargeEntryId,
  getHeldFor,
  getMarkCardId,
  getMarkIndex,
  mergeKeys,
  toAutoMarkSealed,
  toChargeSealed,
  toMarkPayload,
  toMatchedMark,
  toPaidPayload,
  toPaymentChangeSealed,
  toReplacement,
  toWrittenMark,
} from '../../engine/autoPayWrite.js';
import { formatSentenceMoney } from '../../engine/doneText.js';
import { getPaysItselfFromByBill } from '../../engine/figures.js';
import { isTrackingLevel } from '../../engine/level.js';
import { toSealedPayload } from '../../engine/purchases.js';
import {
  countMarks,
  getPaidMoveId,
  getUndoMoveId,
} from '../../engine/progress.js';
import type {
  ChargeMatchResult,
  DateOnly,
  MatchSealed,
  MoveDoc,
  OpenPurchase,
  PurchaseDoc,
  PurchaseSealed,
  WrittenPaidMark,
} from '../../runwayTypes.js';
import {
  createDone,
  isPastDeadline,
  logPassFailure,
  logPassSkip,
  markLedgerWrite,
  openFor,
  planDoc,
  sealFor,
  writePaymentChange,
  type PassContext,
} from './passKit.js';

/** How many earlier marks of one payment are looked past, which the run may not have loaded. */
const MAX_MARK_PROBES = 12;

interface AutoPayInput {
  bills: readonly AutoBill[];
  waiting: readonly OpenPurchase[];
  pullAccountId: string | null;
  matched: ReadonlySet<string>;
}

/** What the phone's auto-pay effect reads, or null when no bill pays itself or remembers a charge. Every bill is in it, flagged by `paysItself`: the marks read only those that pay themselves. */
async function readAutoPayInput(
  ctx: PassContext,
): Promise<AutoPayInput | null> {
  const { input, figures } = ctx;
  const [{ matchKeys, matchSources }, isLinkHistory] = await Promise.all([
    ctx.lists.sort(),
    ctx.lists.isLinkHistory(),
  ]);
  const accounts = input.accounts.filter(
    ({ archivedAt }) => archivedAt === null,
  );
  const bills = toMatchBills(
    figures.detail.bills,
    figures.detail.payments,
    figures.level,
    input.moves,
    accounts,
    matchKeys,
    input.plan.startDate ?? null,
    ctx.from,
    getPaysItselfFromByBill(input.versions),
    matchSources,
  );
  if (!bills.some((bill) => bill.paysItself || bill.merchantKeys.length > 0)) {
    return null;
  }
  return {
    bills,
    waiting: input.needsHome.filter((purchase) => !isLinkHistory(purchase)),
    pullAccountId: resolvePayFromAccountId(null, accounts),
    matched: getMatchedKeys(input.purchases),
  };
}

/** The slot a match's mark goes in: after the mark it replaces, or after every earlier mark; null when the replaced mark's id is not one the app makes. */
function findStartIndex(replace: WrittenPaidMark | null, marks: number) {
  if (replace === null) return marks;
  try {
    return getMarkIndex(replace) + 1;
  } catch {
    return null;
  }
}

export const moveRef = (ctx: PassContext, id: string) =>
  planDoc(ctx, `moves/${id}`);

/** The id of the first mark of a payment, from `start` on, that is free or whose earlier mark was undone; null when a live mark is in the way or too many were taken back. */
async function findOpenMarkId(
  transaction: Transaction,
  ctx: PassContext,
  billId: string,
  dueOn: DateOnly,
  start: number,
): Promise<string | null> {
  const probe = async (at: number): Promise<string | null> => {
    if (at >= start + MAX_MARK_PROBES) return null;
    const id = getPaidMoveId(billId, dueOn, at);
    if (!(await transaction.get(moveRef(ctx, id))).exists) return id;
    return (await transaction.get(moveRef(ctx, getUndoMoveId(id)))).exists
      ? probe(at + 1)
      : null;
  };
  return probe(start);
}

export const moveDoc = (
  ctx: PassContext,
  mark: WrittenPaidMark,
  reversesMoveId: string | null,
  id: string,
) =>
  ({
    id,
    kind: 'billPaid',
    date: mark.dueOn,
    refId: mark.billId,
    reversesMoveId,
    createdAt: Date.now(),
    sealed: sealFor(ctx, toPaidPayload(mark)),
  }) satisfies MoveDoc;

export const findPayment = (
  ctx: PassContext,
  billId: string,
  dueOn: DateOnly,
) =>
  ctx.figures.detail.payments[billId]?.find(
    (payment) => payment.dueOn === dueOn,
  ) ?? null;

/** Marks one payment paid on its due day; false, writing nothing, when any mark was made for it since the moves were read. */
async function markOne(
  ctx: PassContext,
  mark: ReturnType<typeof findAutoMarks>[number],
): Promise<boolean> {
  const { level } = ctx.figures;
  const payment = findPayment(ctx, mark.billId, mark.dueOn);
  const payload = toMarkPayload({
    amountCents: mark.amountCents,
    fundedCents: payment ? getHeldFor(payment, mark.amountCents) : 0,
    paidOn: mark.paidOn,
    cardId: getMarkCardId(level, ctx.input.versions, mark.billId, mark.dueOn),
    auto: { isEstimate: mark.isEstimate, purchaseId: null },
  });
  const marks = countMarks(ctx.input.moves, mark.billId, mark.dueOn);
  return ctx.firestore.runTransaction(async (transaction) => {
    const id = getPaidMoveId(mark.billId, mark.dueOn, marks);
    const [planSnap, slot] = await Promise.all([
      transaction.get(planDoc(ctx, '')),
      transaction.get(moveRef(ctx, id)),
    ]);
    // A mark made since the read, even one taken back, is the person's: never step past it.
    if (!planSnap.exists || slot.exists) return false;
    const written: WrittenPaidMark = {
      moveId: id,
      billId: mark.billId,
      dueOn: mark.dueOn,
      ...payload,
    };
    markLedgerWrite(transaction, ctx, planSnap, [mark.dueOn]);
    transaction.set(moveRef(ctx, id), moveDoc(ctx, written, null, id));
    writePaymentChange(
      transaction,
      ctx,
      toPaymentChangeSealed(
        written,
        mark.billName,
        false,
        describeAutoMark(
          mark.billName,
          mark.dueOn,
          formatSentenceMoney(mark.amountCents),
        ),
      ),
      mark.billId,
    );
    createDone(
      transaction,
      ctx,
      getAutoMarkEntryId(id),
      'autoMark',
      toAutoMarkSealed(
        mark.billId,
        mark.billName,
        ctx.looks.get(mark.billId)?.emoji ?? null,
      ),
    );
    return true;
  });
}

/** Pass 8 (Track): each due payment of a bill that pays itself marked paid on its due day, in the order found, with an Autopay entry in Done for you and no Undo. Link waits for the charge instead, so this never runs there. */
export async function runAutoMarks(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (!isTrackingLevel(ctx.figures.level) || ctx.figures.level === 'link') {
    return 0;
  }
  if (Object.keys(ctx.figures.detail.selfPaying).length === 0) return 0;
  const read = await readAutoPayInput(ctx);
  if (read === null) return 0;
  const marks = findAutoMarks({
    level: ctx.figures.level,
    today: ctx.today,
    bills: read.bills,
    held: findHeldPaymentKeys({
      today: ctx.today,
      bills: read.bills,
      waiting: read.waiting,
      pullAccountId: read.pullAccountId,
      matched: read.matched,
    }),
  });
  return marks.reduce<Promise<number>>(async (previous, mark) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const isWritten = await markOne(ctx, mark).catch((error: unknown) => {
      logPassFailure('autoMark', ctx, error);
      return false;
    });
    return isWritten ? count + 1 : count;
  }, Promise.resolve(0));
}

export const readMemory = (
  ctx: PassContext,
  sealed: unknown,
): {
  keys: string[];
  sources: string[];
  logo: string | null;
  domain: string | null;
} => {
  const none = { keys: [], sources: [], logo: null, domain: null };
  if (!sealed) return none;
  try {
    const payload = openFor<Partial<MatchSealed>>(ctx, sealed);
    return {
      keys: Array.isArray(payload.merchantKeys) ? payload.merchantKeys : [],
      sources: Array.isArray(payload.sourceKeys) ? payload.sourceKeys : [],
      logo: payload.logo ?? null,
      domain: payload.domain ?? null,
    };
  } catch {
    return none;
  }
};

type Match = ReturnType<typeof findChargeMatches>[number];

/** Settles one payment with its bank charge, as the phone's match does: the charge loses its lines, the mark is settled and the bill learns the charge's names. Null, writing nothing, when the charge changed since it was read or the payment's mark is gone. */
async function matchOne(
  ctx: PassContext,
  { purchase, billId, billName, payment }: Match,
): Promise<ChargeMatchResult | null> {
  const { dueOn } = payment;
  const replace = payment.paid ? toWrittenMark(billId, payment.paid) : null;
  const marks = countMarks(ctx.input.moves, billId, dueOn);
  const startIndex = findStartIndex(replace, marks);
  if (startIndex === null) {
    logPassSkip('chargeMatch', ctx, 'markUnlocatable');
    return null;
  }
  const funded = findPayment(ctx, billId, dueOn);
  const fundedCents = funded ? getHeldFor(funded, purchase.amountCents) : 0;
  const cardId = getMarkCardId(
    ctx.figures.level,
    ctx.input.versions,
    billId,
    dueOn,
  );
  return ctx.firestore.runTransaction(async (transaction) => {
    const [planSnap, stored, header] = await Promise.all([
      transaction.get(planDoc(ctx, '')),
      transaction.get(planDoc(ctx, `purchases/${purchase.id}`)),
      transaction.get(planDoc(ctx, `items/${billId}`)),
    ]);
    if (
      !planSnap.exists ||
      !stored.exists ||
      (stored.data() as PurchaseDoc).updatedAt !== purchase.updatedAt
    ) {
      return null;
    }
    const [oldMove, oldUndone] = await Promise.all(
      replace
        ? [
            transaction.get(moveRef(ctx, replace.moveId)),
            transaction.get(moveRef(ctx, getUndoMoveId(replace.moveId))),
          ]
        : [null, null],
    );
    if (replace && (!oldMove?.exists || oldUndone?.exists)) return null;
    const nextId = await findOpenMarkId(
      transaction,
      ctx,
      billId,
      dueOn,
      startIndex,
    );
    if (nextId === null) return null;
    const {
      keys: before,
      sources,
      logo,
      domain,
    } = readMemory(ctx, header.get('matchSealed'));
    const learned = mergeKeys(getMerchantKeys(purchase), before);
    const isLearned = learned.join('|') !== before.join('|');
    const next = replace
      ? toReplacement(replace, purchase.amountCents, {
          isEstimate: false,
          purchaseId: purchase.id,
        })
      : toMatchedMark(purchase, billId, dueOn, fundedCents, cardId);
    const written: WrittenPaidMark = { ...next, moveId: nextId };
    const updatedAt = Math.max(Date.now(), purchase.updatedAt + 1);
    markLedgerWrite(transaction, ctx, planSnap, [purchase.date, dueOn]);
    if (replace) {
      const undoId = getUndoMoveId(replace.moveId);
      transaction.set(
        moveRef(ctx, undoId),
        moveDoc(ctx, replace, replace.moveId, undoId),
      );
    }
    transaction.set(moveRef(ctx, nextId), moveDoc(ctx, written, null, nextId));
    writePaymentChange(
      transaction,
      ctx,
      toPaymentChangeSealed(
        written,
        billName,
        false,
        describeChargeMatch(
          billName,
          dueOn,
          formatSentenceMoney(purchase.amountCents),
          purchase.merchant,
        ),
      ),
      billId,
    );
    transaction.update(planDoc(ctx, `purchases/${purchase.id}`), {
      needsHome: false,
      updatedAt,
      sealed: sealFor(ctx, {
        ...toSealedPayload(purchase),
        lines: [],
        ruleId: null,
        assignedBy: 'auto',
        billRef: { billId, dueOn, moveId: nextId },
      } satisfies PurchaseSealed),
    });
    if (isLearned) {
      transaction.update(planDoc(ctx, `items/${billId}`), {
        matchSealed: sealFor(ctx, {
          merchantKeys: [...learned],
          sourceKeys: [...sources],
          logo,
          domain,
        } satisfies MatchSealed),
      });
    }
    const result: ChargeMatchResult = {
      purchase,
      billId,
      billName,
      dueOn,
      updatedAt,
      written,
      replaced: replace,
      keysBefore: before.length > 0 ? before : null,
      keysAfter: isLearned ? learned : null,
    };
    createDone(
      transaction,
      ctx,
      getChargeEntryId(purchase),
      'charge',
      toChargeSealed(result, ctx.looks.get(billId)?.emoji ?? null),
    );
    return result;
  });
}

/** Pass 9 (Link): each bank charge that is clearly a bill's payment matched to it, in the order found, with the Done for you entry and Undo the phone writes. At Track the marks above run instead, so a run never does both. */
export async function runChargeMatches(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.figures.level !== 'link') return 0;
  const read = await readAutoPayInput(ctx);
  if (read === null) return 0;
  const matches = findChargeMatches({
    level: ctx.figures.level,
    today: ctx.today,
    bills: read.bills,
    waiting: read.waiting,
    pullAccountId: read.pullAccountId,
    matched: read.matched,
  });
  const claimed = new Set<string>();
  return matches.reduce<Promise<number>>(async (previous, match) => {
    const count = await previous;
    const { id } = match.purchase;
    if (
      count >= limit ||
      isPastDeadline(ctx) ||
      claimed.has(id) ||
      ctx.touched.has(id)
    ) {
      return count;
    }
    claimed.add(id);
    const result = await matchOne(ctx, match).catch((error: unknown) => {
      logPassFailure('chargeMatch', ctx, error);
      return null;
    });
    if (result === null) return count;
    ctx.touched.add(id);
    return count + 1;
  }, Promise.resolve(0));
}
