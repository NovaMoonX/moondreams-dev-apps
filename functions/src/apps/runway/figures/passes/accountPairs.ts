import type { DocumentSnapshot } from 'firebase-admin/firestore';

import { DAY_MS } from '../../engine/dates.js';
import { findAccountPairs } from '../../engine/matching.js';
import { AUTO_MATCH_DAYS } from '../../engine/mergeMatch.js';
import {
  describeAccountPair,
  getCardNamer,
  getCardPaymentCovers,
  getCardPaymentMoveId,
  getPairEntryId,
  getPairSideName,
  toPairSealed,
} from '../../engine/pairing.js';
import { toSealedPayload } from '../../engine/purchases.js';
import type {
  CardPaymentSealed,
  MoveDoc,
  OpenPurchase,
  PurchaseDoc,
  PurchasePairKind,
  PurchaseSealed,
} from '../../runwayTypes.js';
import { readPairExit } from './pairExit.js';
import {
  createDone,
  isPastDeadline,
  markLedgerWrite,
  logPassFailure,
  planDoc,
  sealFor,
  writeChange,
  type PassContext,
} from './passKit.js';

const MAX_PAIR_MOVE_PROBES = 12;

interface AccountPair {
  out: OpenPurchase;
  into: OpenPurchase;
  kind: PurchasePairKind;
}

/**
 * Pairs money out with the money in it is the other side of, as the phone's pairing does: both leave Needs a home with no envelopes, and a card payment writes the card's `cardPayment` move. Writes the Done for you entry in the same transaction. Resolves with null, writing nothing, when either purchase changed after it was read or a guard fails.
 */
async function pairOne(
  ctx: PassContext,
  { out, into, kind }: AccountPair,
): Promise<OpenPurchase[] | null> {
  if (
    !out.needsHome ||
    !into.needsHome ||
    out.pairedWithId !== null ||
    into.pairedWithId !== null
  ) {
    return null;
  }
  const cardId = kind === 'cardPayment' ? (into.paidByCardId ?? null) : null;
  if (kind === 'cardPayment' && cardId === null) return null;
  const covers = getCardPaymentCovers(
    out.amountCents,
    into.paidByCardId ?? null,
    ctx.figures.balances.reserveByCard,
  );
  const names = {
    from: getPairSideName(
      out,
      ctx.input.accounts,
      getCardNamer(ctx.input.cards),
    ),
    to: getPairSideName(
      into,
      ctx.input.accounts,
      getCardNamer(ctx.input.cards),
    ),
  };
  const outRef = planDoc(ctx, `purchases/${out.id}`);
  const intoRef = planDoc(ctx, `purchases/${into.id}`);

  return ctx.firestore.runTransaction(async (transaction) => {
    const [outSnap, intoSnap, planSnap]: DocumentSnapshot[] = await Promise.all(
      [
        transaction.get(outRef),
        transaction.get(intoRef),
        transaction.get(planDoc(ctx, '')),
      ],
    );
    if (!outSnap.exists || !intoSnap.exists || !planSnap.exists) return null;
    if (
      (outSnap.data() as PurchaseDoc).updatedAt !== out.updatedAt ||
      (intoSnap.data() as PurchaseDoc).updatedAt !== into.updatedAt
    ) {
      return null;
    }
    const findFree = async (count: number): Promise<string | null> => {
      if (count > MAX_PAIR_MOVE_PROBES || cardId === null) return null;
      const candidate = getCardPaymentMoveId(cardId, into.date, count);
      const existing = await transaction.get(
        planDoc(ctx, `moves/${candidate}`),
      );
      return existing.exists ? findFree(count + 1) : candidate;
    };
    const paymentId = cardId === null ? null : await findFree(1);
    if (cardId !== null && paymentId === null) return null;
    const now = Math.max(Date.now(), out.updatedAt + 1, into.updatedAt + 1);
    const [leaveOut, leaveInto] = await Promise.all([
      readPairExit(transaction, ctx, out, now),
      readPairExit(transaction, ctx, into, now),
    ]);
    if (leaveOut === null || leaveInto === null) return null;

    const outSealed = sealFor(ctx, {
      ...toSealedPayload(out),
      lines: [],
      assignedBy: 'auto',
      pairedWithId: into.id,
      pairKind: kind,
      cardPaymentMoveId: null,
    } satisfies PurchaseSealed);
    const inSealed = sealFor(ctx, {
      ...toSealedPayload(into),
      lines: [],
      assignedBy: 'auto',
      pairedWithId: out.id,
      pairKind: kind,
      cardPaymentMoveId: paymentId,
    } satisfies PurchaseSealed);

    markLedgerWrite(transaction, ctx, planSnap, [out.date, into.date]);
    leaveOut();
    leaveInto();
    transaction.update(outRef, {
      needsHome: false,
      updatedAt: now,
      sealed: outSealed,
    });
    transaction.update(intoRef, {
      needsHome: false,
      updatedAt: now,
      sealed: inSealed,
    });
    if (paymentId !== null && cardId !== null) {
      transaction.set(planDoc(ctx, `moves/${paymentId}`), {
        id: paymentId,
        kind: 'cardPayment',
        date: into.date,
        refId: cardId,
        reversesMoveId: null,
        createdAt: now,
        sealed: sealFor(ctx, {
          amountCents: out.amountCents,
          covers,
        } satisfies CardPaymentSealed),
      } satisfies MoveDoc);
    }
    writeChange(transaction, ctx, {
      summary: describeAccountPair(out, into, kind, names, false),
      itemIds: [],
      createdAt: now,
    });
    const pairedOut: OpenPurchase = {
      ...out,
      lines: [],
      needsHome: false,
      assignedBy: 'auto',
      pairedWithId: into.id,
      pairKind: kind,
      cardPaymentMoveId: null,
      updatedAt: now,
    };
    const pairedInto: OpenPurchase = {
      ...into,
      lines: [],
      needsHome: false,
      assignedBy: 'auto',
      pairedWithId: out.id,
      pairKind: kind,
      cardPaymentMoveId: paymentId,
      updatedAt: now,
    };
    createDone(
      transaction,
      ctx,
      getPairEntryId(out, into),
      'pair',
      toPairSealed(out, into, kind, names, {
        out: pairedOut,
        into: pairedInto,
      }),
    );
    return [pairedOut, pairedInto];
  });
}

/** Pass 5: each recent posted money out with the one money in it clearly is the other side of. */
export async function runAccountPairs(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.input.needsHome.length === 0) return 0;
  const memories = await ctx.lists.memories();
  const routes = memories.flatMap((memory) =>
    memory.kind === 'route' ? [memory] : [],
  );
  const since = ctx.today - AUTO_MATCH_DAYS * DAY_MS;
  const byId = new Map(
    ctx.input.needsHome.map((purchase) => [purchase.id, purchase]),
  );
  const pairs = [
    ...findAccountPairs(ctx.input.needsHome, false, routes).clear,
  ].flatMap(([outId, { inId, kind }]): AccountPair[] => {
    const out = byId.get(outId);
    const into = byId.get(inId);
    return !out ||
      !into ||
      out.date < since ||
      into.date < since ||
      ctx.touched.has(out.id) ||
      ctx.touched.has(into.id)
      ? []
      : [{ out, into, kind }];
  });
  return pairs.reduce<Promise<number>>(async (previous, pair) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const paired = await pairOne(ctx, pair).catch((error: unknown) => {
      logPassFailure('accountPair', ctx, error);
      return null;
    });
    if (paired === null) return count;
    paired.forEach((purchase) => {
      ctx.touched.add(purchase.id);
    });
    return count + 1;
  }, Promise.resolve(0));
}
