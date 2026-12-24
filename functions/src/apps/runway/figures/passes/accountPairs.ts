import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';

import { getBankDueDay } from '../../engine/cards.js';
import { DAY_MS } from '../../engine/dates.js';
import { getListedDays } from '../../engine/depositDays.js';
import { findEmailTwins } from '../../engine/emailTwins.js';
import { MAX_DONE_LINE_IDS } from '../../engine/engineConstants.js';
import {
  getBankOwed,
  mergePurchases,
  toTwinnedEmailIds,
} from '../../engine/figures.js';
import { findAccountPairs } from '../../engine/matching.js';
import { AUTO_MATCH_DAYS } from '../../engine/mergeMatch.js';
import {
  getDayTransfers,
  getNextIncomeOn,
  getTransferTick,
  type DayMovesInput,
  type MoveTick,
  type TransferPlan,
} from '../../engine/moveTick.js';
import { getMoveWindow } from '../../engine/moves.js';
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
  CardStatementSealed,
  LinkDoc,
  MoveDoc,
  OpenCard,
  OpenCardStatement,
  OpenPurchase,
  PurchaseDoc,
  PurchasePairKind,
  PurchaseSealed,
} from '../../runwayTypes.js';
import { readTickRef, toTickRef } from '../../engine/payTransfers.js';
import { getOpenRoutes } from '../../engine/routes.js';
import { findCodesIn } from '../../engine/transferCodes.js';
import { readPairExit, readTickExit } from './pairExit.js';
import {
  createDone,
  isPastDeadline,
  markLedgerWrite,
  logPassFailure,
  openFor,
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

/** What the tick needs from the bank, read only when a transfer is about to be paired. */
async function readMoveInput(ctx: PassContext): Promise<DayMovesInput> {
  const { input, figures, today } = ctx;
  const [statementDocs, linkDocs] = await Promise.all([
    ctx.firestore
      .collection(`apps/runway/plans/${ctx.uid}/cardStatements`)
      .get(),
    ctx.firestore.collection(`apps/runway/plans/${ctx.uid}/links`).get(),
  ]);
  const cardStatements = statementDocs.docs.map((entry): OpenCardStatement => ({
    ...openFor<CardStatementSealed>(ctx, entry.get('sealed')),
    id: entry.id,
    asOf: entry.get('asOf') as number,
  }));
  const links = linkDocs.docs.map((entry) => ({
    id: entry.id,
    status: (entry.data() as LinkDoc).status,
  }));
  const runway = { cardStatements, links };
  const twinned = toTwinnedEmailIds(
    findEmailTwins(mergePurchases(input.needsHome, input.purchases)),
  );
  const allCards = [...input.cards]
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .map((card): OpenCard => {
      const statement =
        card.linkId !== null &&
        links.some(
          (link) => link.id === card.linkId && link.status === 'active',
        )
          ? (cardStatements.find((entry) => entry.id === card.id) ?? null)
          : null;
      const day = getBankDueDay(statement);
      return day === null ? card : { ...card, dueDay: day };
    });
  return {
    listed: getListedDays(input.items, input.versions, today, input.days),
    billPayments: figures.detail.payments,
    accounts: [...input.accounts]
      .filter((account) => account.archivedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
    allCards,
    reserveByCard: figures.balances.reserveByCard,
    level: figures.level,
    versions: input.versions,
    moves: input.moves,
    startDate: input.plan.startDate ?? 0,
    bankDue: {
      owed: getBankOwed(
        figures.level,
        input.cards,
        input.accountBalances,
        input.purchases,
        input.needsHome,
        input.startedPayments,
        twinned,
        today,
      ),
      runway,
      started: input.startedPayments,
      purchases: input.purchases,
    },
    today,
    zone: input.zone,
  };
}

/** The tick a transfer into a pull account makes on its income day's checklist, or null when it makes none. */
function readTick(
  ctx: PassContext,
  moves: DayMovesInput,
  out: OpenPurchase,
  into: OpenPurchase,
): MoveTick | null {
  const account = ctx.input.accounts.find(
    (entry) => entry.id === into.accountId,
  );
  if (!account?.isPullAccount) return null;
  const plan = {
    routes: getOpenRoutes(
      ctx.transferPlan.routes,
      new Set(moves.accounts.map((entry) => entry.id)),
    ),
    mainAccountId: ctx.transferPlan.mainAccountId,
    records: ctx.input.records,
  };
  const tick = getTransferTick(moves, plan, ctx.input.days, {
    codes: [out, into].flatMap((side) =>
      findCodesIn(`${side.merchant ?? ''} ${side.bankName ?? ''}`),
    ),
    toAccountId: account.id,
    fromAccountId: out.accountId,
    on: into.date,
  });
  const ticked =
    into.tickedDayKey === null
      ? null
      : readTickRef(into.tickedDayKey, into.accountId);
  if (
    tick === null ||
    (tick.isDone &&
      !(ticked?.dayKey === tick.dayKey && ticked.lineId === tick.lineId))
  ) {
    return null;
  }
  return !isHopCovered(ctx, moves, plan, tick, into) ||
    new Set([...tick.doneIds, tick.lineId]).size > MAX_DONE_LINE_IDS
    ? null
    : tick;
}

function isHopCovered(
  ctx: PassContext,
  moves: DayMovesInput,
  plan: TransferPlan,
  tick: MoveTick,
  into: OpenPurchase,
) {
  const entry = moves.listed.confirmed.find(
    (day) => day.dayKey === tick.dayKey,
  );
  const hop = getDayTransfers(moves, plan, tick.dayKey).find(
    (candidate) => candidate.lineId === tick.lineId,
  );
  if (!entry || !hop) return false;
  const { start, end } = getMoveWindow(
    entry.arrivedOn ?? entry.on,
    getNextIncomeOn(moves.listed, entry),
  );
  const byId = new Map(ctx.input.purchases.map((other) => [other.id, other]));
  const earlierCents = ctx.input.purchases
    .filter(
      (other) =>
        other.id !== into.id &&
        other.pairKind === 'transfer' &&
        other.amountCents < 0 &&
        other.accountId === hop.toAccountId &&
        (hop.fromAccountId === null ||
          byId.get(other.pairedWithId ?? '')?.accountId ===
            hop.fromAccountId) &&
        other.date >= start &&
        other.date < end,
    )
    .reduce((sum, other) => sum - other.amountCents, 0);
  return earlierCents - into.amountCents >= hop.cents;
}

/**
 * Pairs money out with the money in it is the other side of, as the phone's pairing does: both leave Needs a home with no envelopes, a card payment writes the card's `cardPayment` move, and a transfer into a pull account ticks its "Move to" item and records the tick on the money in. The tick is written in the same transaction, so the pair is never left half done. Writes the Done for you entry in the same transaction. Resolves with null, writing nothing, when either purchase changed after it was read or a guard fails.
 */
async function pairOne(
  ctx: PassContext,
  { out, into, kind }: AccountPair,
  getMoves: () => Promise<DayMovesInput>,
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
  const tick =
    kind === 'transfer' ? readTick(ctx, await getMoves(), out, into) : null;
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
    const [outSnap, intoSnap, planSnap, daySnap]: (DocumentSnapshot | null)[] =
      await Promise.all([
        transaction.get(outRef),
        transaction.get(intoRef),
        transaction.get(planDoc(ctx, '')),
        tick === null
          ? null
          : transaction.get(planDoc(ctx, `days/${tick.dayKey}`)),
      ]);
    if (!outSnap?.exists || !intoSnap?.exists || !planSnap?.exists) return null;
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
    const oldTick = await readTickExit(transaction, ctx, into);
    const freshDone = (daySnap?.get('doneLineIds') ?? []) as string[];
    const tickDayKey =
      tick !== null &&
      daySnap?.exists === true &&
      (tick.isDone || !freshDone.includes(tick.lineId)) &&
      new Set([...freshDone, tick.lineId]).size <= MAX_DONE_LINE_IDS
        ? tick.dayKey
        : null;
    const tickRef =
      tickDayKey === null || tick === null
        ? null
        : toTickRef(tickDayKey, tick.lineId);

    const outSealed = sealFor(ctx, {
      ...toSealedPayload(out),
      lines: [],
      assignedBy: 'auto',
      pairedWithId: into.id,
      pairKind: kind,
      cardPaymentMoveId: null,
      tickedDayKey: null,
    } satisfies PurchaseSealed);
    const inSealed = sealFor(ctx, {
      ...toSealedPayload(into),
      lines: [],
      assignedBy: 'auto',
      pairedWithId: out.id,
      pairKind: kind,
      cardPaymentMoveId: paymentId,
      tickedDayKey: tickRef,
    } satisfies PurchaseSealed);

    markLedgerWrite(transaction, ctx, planSnap, [out.date, into.date]);
    leaveOut();
    leaveInto();
    if (
      oldTick !== null &&
      !(oldTick.dayKey === tickDayKey && oldTick.lineId === tick?.lineId)
    ) {
      oldTick.write();
    }
    if (tick !== null && tickDayKey !== null) {
      transaction.update(planDoc(ctx, `days/${tickDayKey}`), {
        doneLineIds: FieldValue.arrayUnion(tick.lineId),
      });
    }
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
      tickedDayKey: null,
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
      tickedDayKey: tickRef,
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
  const cache: { current: Promise<DayMovesInput> | null } = { current: null };
  const getMoves = () => {
    cache.current ??= readMoveInput(ctx);
    return cache.current;
  };
  return pairs.reduce<Promise<number>>(async (previous, pair) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const paired = await pairOne(ctx, pair, getMoves).catch(
      (error: unknown) => {
        logPassFailure('accountPair', ctx, error);
        return null;
      },
    );
    if (paired === null) return count;
    paired.forEach((purchase) => ctx.touched.add(purchase.id));
    return count + 1;
  }, Promise.resolve(0));
}
