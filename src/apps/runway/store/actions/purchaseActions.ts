import { runHeldTransaction } from '@apps/runway/store/actions/heldTransaction';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  type Transaction,
  where,
} from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { generateUuid } from '@/utils/idUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  AUTO_PAY_WORDS,
  DEPOSIT_WORDS,
  HORIZON_END_WORDS,
  MAX_PURCHASE_LINES,
  PAIR_WORDS,
  PURCHASE_COST_WORDS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import {
  getCountedFrom,
  isEnvelopeLive,
  isInTrackingPeriods,
  sumLines,
  toAssignedSealed,
} from '@apps/runway/engine/purchases';
import { createSealedReader } from '@lib/security';
import { openJson, sealJson } from '@apps/runway/security';
import { getMovedMark } from '@apps/runway/utils/costMarkMove';
import { markLedgerWrite } from '@apps/runway/store/actions/closingActions';
import { setLinesDone } from '@apps/runway/store/actions/moveActions';
import { readTickRef, toTickRef } from '@apps/runway/engine/payTransfers';
import {
  findOpenCostMark,
  getCostPaidChange,
  isCostUnmarked,
  isReopenTaken,
  sealCostUnmark,
  sealReopen,
  setCostUnmark,
  undoCostPaid,
  type CostPaidNames,
  type FinishedHorizon,
  type WrittenCostPaid,
} from '@apps/runway/store/actions/horizonActions';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getNextVersionId } from '@apps/runway/engine/horizon';
import {
  isAnsweredEmail,
  isSettledByPerson,
} from '@apps/runway/engine/emailTwins';
import { getRuleEntryId } from '@apps/runway/engine/doneText';
import { splitOrderLines } from '@apps/runway/engine/storeOrders';
import { getCostPaidMoveId, getUndoMoveId } from '@apps/runway/engine/progress';
import {
  openMove,
  openPurchase,
} from '@apps/runway/store/listeners/openLedger';
import {
  getCardPaymentMoveId,
  getUndoCardPaymentMoveId,
} from '@apps/runway/store/actions/cardActions';
import { removeReceiptImagesOf } from '@apps/runway/store/actions/receiptActions';
import {
  describePurchaseKeptFree,
  describePurchaseRemoval,
  describePurchaseReturned,
} from '@apps/runway/utils/purchaseText';
import type {
  Cents,
  CardPaymentCovers,
  CardPaymentSealed,
  CostPaidSealed,
  CostRef,
  DateOnly,
  DoneForYouDoc,
  DoneForYouSealed,
  OpenPurchase,
  OpenReleasedCharge,
  ChangeDoc,
  ChangeSealed,
  PlanDoc,
  MoveDoc,
  PlanItemDoc,
  PurchaseDoc,
  PurchaseLine,
  PurchaseSealed,
  PlanVersionDoc,
  ExpenseDoc,
  ExpenseSealed,
  HorizonSealed,
  IncomeDayDoc,
  MergedPurchase,
  MergedSplit,
  PurchaseAssignedBy,
  PurchasePairKind,
  ReceiptImageDoc,
  RunwayEncryption,
  Sealed,
} from '@apps/runway/types';

const purchaseRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'purchases', id);

/** The cost payment a new purchase marks paid, in the same write that adds it. */
export interface AddPurchaseCost {
  ref: CostRef;
  itemName: string;
  costName: string;
  /** The part beyond what the item held, which comes out of Free to Spend. */
  fromFreeCents: Cents;
  /** How many times this payment has been marked before, undone marks included. */
  marks: number;
  /** The purchase is one part of the payment, which stays open for more; false when it settles it. */
  isPart: boolean;
}

export interface AddPurchaseInput {
  date: DateOnly;
  /** Negative for a refund. */
  amountCents: Cents;
  merchant: string | null;
  label: string | null;
  note: string | null;
  lines: PurchaseLine[];
  refundOfId: string | null;
  /** The card it was charged to; null when it was paid in cash. */
  paidByCardId: string | null;
  /** An https link to the order or receipt. */
  link: string | null;
  /** The items read from a receipt. */
  receiptText: string | null;
  /** The expense group it belongs to. */
  expenseId: string | null;
  /** The name of a group made with this purchase, written in the same transaction under `expenseId`. */
  newExpenseName: string | null;
  /** The cost payment it pays; used when adding, since an edit keeps the cost the purchase already pays. */
  cost: AddPurchaseCost | null;
}

/** What taking a purchase back needs to take its cost's mark back with it. */
export interface PurchaseCostMark {
  /** Null when the screen has not loaded the mark; the delete then looks for the live one itself. */
  paid: WrittenCostPaid | null;
  names: CostPaidNames;
  /** The event as it stands when it is finished: taking the mark back reopens it in the same transaction. */
  finished?: FinishedHorizon | null;
}

const MAX_MARK_LOOKUPS = 40;

interface LiveCostMark {
  paid: WrittenCostPaid;
  /** Which mark of its payment this is, which the next one follows. */
  index: number;
}

/** The live mark a purchase made, found by reading the marks of its payment in turn, for a delete whose screen has not loaded them. */
async function findLiveCostMark(
  uid: string,
  encryption: RunwayEncryption,
  previous: Pick<OpenPurchase, 'id' | 'costRef'>,
): Promise<LiveCostMark | null> {
  const ref = previous.costRef ?? null;
  if (ref === null) return null;
  const read = createSealedReader(encryption, openJson);
  const lookup = async (index: number): Promise<LiveCostMark | null> => {
    if (index >= MAX_MARK_LOOKUPS) return null;
    const moveId = getCostPaidMoveId(ref.itemId, ref.costId, ref.dueOn, index);
    const [move, undo] = await Promise.all([
      getDoc(doc(db, 'apps', 'runway', 'plans', uid, 'moves', moveId)),
      getDoc(
        doc(db, 'apps', 'runway', 'plans', uid, 'moves', getUndoMoveId(moveId)),
      ),
    ]);
    if (!move.exists()) return null;
    if (undo.exists()) return lookup(index + 1);
    const opened = await openMove(
      { ...(move.data() as MoveDoc), id: move.id },
      read,
    );
    return opened.kind === 'costPaid' &&
      opened.payload.purchaseId === previous.id
      ? {
          index,
          paid: {
            moveId,
            itemId: ref.itemId,
            ...opened.payload,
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

const readLiveCostMark = async (
  uid: string,
  encryption: RunwayEncryption,
  previous: Pick<OpenPurchase, 'id' | 'costRef'>,
) => (await findLiveCostMark(uid, encryption, previous))?.paid ?? null;

export interface AddedPurchase {
  purchase: OpenPurchase;
  /** The mark written with it; null when it pays no cost. */
  paid: WrittenCostPaid | null;
}

const sealNewExpense = (
  input: AddPurchaseInput,
  encryption: RunwayEncryption,
) =>
  input.newExpenseName === null || input.expenseId === null
    ? null
    : sealJson(
        { name: input.newExpenseName, note: null } satisfies ExpenseSealed,
        encryption,
      );

const setNewExpense = (
  transaction: Transaction,
  uid: string,
  input: AddPurchaseInput,
  sealed: Sealed | null,
  now: number,
) => {
  if (sealed === null || input.expenseId === null) return;
  transaction.set(
    doc(db, 'apps', 'runway', 'plans', uid, 'expenses', input.expenseId),
    {
      id: input.expenseId,
      createdAt: now,
      updatedAt: now,
      sealed,
    } satisfies ExpenseDoc,
  );
};

/** Adds a purchase by hand; the plan and each envelope are read fresh in the same transaction, so a day outside tracking or an archived envelope is refused. A purchase that pays a cost marks that payment paid in the same transaction, and is refused when the payment is already marked. */
export async function addPurchase(
  uid: string,
  encryption: RunwayEncryption,
  input: AddPurchaseInput,
): Promise<AddedPurchase> {
  if (input.amountCents === 0) throw new Error('Enter an amount.');
  if (input.lines.length === 0 || input.lines.length > MAX_PURCHASE_LINES) {
    throw new Error('Pick where it comes from.');
  }
  if (sumLines(input.lines) !== input.amountCents) {
    throw new Error('The parts do not add up to the amount.');
  }

  const id = generateUuid();
  const { cost } = input;
  const costRef = cost?.ref ?? null;
  const expenseSealed = await sealNewExpense(input, encryption);
  const payload = {
    amountCents: input.amountCents,
    merchant: input.merchant,
    category: null,
    ruleId: null,
    label: input.label,
    note: input.note,
    lines: input.lines,
    refundOfId: input.refundOfId,
    paidByCardId: input.paidByCardId,
    link: input.link,
    receiptText: input.receiptText,
    costRef,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
  } satisfies PurchaseSealed;
  const sealed = await sealJson(payload, encryption);
  const markPayload: CostPaidSealed | null =
    cost === null
      ? null
      : {
          costId: cost.ref.costId,
          dueOn: cost.ref.dueOn,
          amountCents: input.amountCents,
          paidOn: input.date,
          fromFreeCents: cost.fromFreeCents,
          mark: 'purchase',
          purchaseId: id,
          isPart: cost.isPart,
        };
  const markSealed =
    markPayload === null ? null : await sealJson(markPayload, encryption);

  const written = await runHeldTransaction(uid, async (transaction) => {
    const plan = await checkDayAndEnvelopes(
      transaction,
      uid,
      input.date,
      input.lines,
      new Set(),
      null,
    );

    const now = Date.now();
    const paid = await setCostMark(
      transaction,
      uid,
      encryption,
      cost,
      markPayload,
      markSealed,
    );
    markLedgerWrite(transaction, uid, plan, [
      input.date,
      ...(cost === null ? [] : [cost.ref.dueOn]),
    ]);
    setNewExpense(transaction, uid, input, expenseSealed, now);
    transaction.set(purchaseRef(uid, id), {
      id,
      date: input.date,
      source: 'manual',
      status: null,
      needsHome: false,
      accountId: null,
      dedupeKey: null,
      expenseId: input.expenseId,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      createdAt: now,
      updatedAt: now,
      sealed,
    } satisfies PurchaseDoc);
    return { paid, now };
  });
  return {
    paid: written.paid,
    purchase: {
      ...payload,
      id,
      date: input.date,
      source: 'manual',
      status: null,
      accountId: null,
      needsHome: false,
      expenseId: input.expenseId,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      createdAt: written.now,
      updatedAt: written.now,
    },
  };
}

/** Writes the `costPaid` move for a purchase that pays a cost, with its History entry; the move's id refuses a payment that is already marked. */
async function setCostMark(
  transaction: Transaction,
  uid: string,
  encryption: RunwayEncryption,
  cost: AddPurchaseCost | null,
  payload: CostPaidSealed | null,
  sealed: Sealed | null,
): Promise<WrittenCostPaid | null> {
  if (cost === null || payload === null || sealed === null) return null;
  const moveId = await findOpenCostMark(
    transaction,
    uid,
    cost.ref.itemId,
    cost.ref.costId,
    cost.ref.dueOn,
    cost.marks,
    cost.marks,
    payload.isPart ?? false,
  );
  if (moveId === null) {
    throw new Error(PURCHASE_COST_WORDS.alreadyPaid(cost.costName));
  }
  const paid: WrittenCostPaid = {
    moveId,
    itemId: cost.ref.itemId,
    ...payload,
    fromGoalCents: 0,
    goalId: null,
    isPart: payload.isPart ?? false,
    closesParts: false,
  };
  const change = await getCostPaidChange(
    encryption,
    paid,
    { item: cost.itemName, cost: cost.costName },
    false,
  );
  transaction.set(doc(db, 'apps', 'runway', 'plans', uid, 'moves', moveId), {
    id: moveId,
    kind: 'costPaid',
    date: cost.ref.dueOn,
    refId: cost.ref.itemId,
    reversesMoveId: null,
    createdAt: Date.now(),
    sealed,
  } satisfies MoveDoc);
  transaction.set(
    doc(db, 'apps', 'runway', 'plans', uid, 'changes', change.id),
    change,
  );
  return paid;
}

/** Reads the plan and each envelope named, and refuses a day outside tracking or an envelope that is gone; `known` envelopes (already on the purchase) may be archived since. `isDateStored` skips both day checks for a purchase from the bank, whose date is the bank's and can be before tracking began. `keptDate` is the day an edited purchase already has: keeping it is allowed even when that day is in an earlier stretch, which is listed but never counted, while moving to such a day is refused like adding one. */
async function checkDayAndEnvelopes(
  transaction: Transaction,
  uid: string,
  date: DateOnly,
  lines: readonly PurchaseLine[],
  known: ReadonlySet<string>,
  keptDate: DateOnly | null,
  isDayExempt = false,
  isDateStored = false,
): Promise<Partial<PlanDoc> | undefined> {
  const envelopeIds = [
    ...new Set(
      lines.flatMap((line) =>
        line.envelopeId === null || known.has(line.envelopeId)
          ? []
          : [line.envelopeId],
      ),
    ),
  ];
  const [plan, ...envelopes] = await Promise.all([
    transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
    ...envelopeIds.map((envelopeId) =>
      transaction.get(
        doc(db, 'apps', 'runway', 'plans', uid, 'items', envelopeId),
      ),
    ),
  ]);
  const planData = plan.data() as Partial<PlanDoc> | undefined;
  const periods = planData?.trackingPeriods ?? [];
  if (isDayExempt) return planData;
  if (!isDateStored && !isInTrackingPeriods(periods, date)) {
    throw new Error(
      `Tracking was not on for ${formatDateOrdinalUTC(date)}. Pick a day you were tracking.`,
    );
  }
  const countedFrom = getCountedFrom(periods);
  const isKept = keptDate === date && countedFrom !== null;
  if (
    !isDateStored &&
    !isKept &&
    (countedFrom === null || date < countedFrom)
  ) {
    throw new Error(
      countedFrom === null
        ? 'Tracking is off, probably from another device. Reopen Runway to see where it stands.'
        : `Tracking started again on ${formatDateOrdinalUTC(countedFrom)}, and an earlier day is not counted. Pick that day or a later one.`,
    );
  }
  const isGone = envelopes.some(
    (snapshot) => !isEnvelopeLive(snapshot.data() as PlanItemDoc | undefined),
  );
  if (isGone) {
    throw new Error(
      'An envelope you picked was archived, finished or removed on another device. Pick again.',
    );
  }
  return planData;
}

export const PURCHASE_REMOVED_WORDS =
  'This purchase was already removed on another device.';

/** The purchase as stored must still be the one the person was looking at, or another device got there first. */
export async function readUnchanged(
  transaction: Transaction,
  uid: string,
  previous: OpenPurchase,
) {
  const snapshot = await transaction.get(purchaseRef(uid, previous.id));
  if (!snapshot.exists()) {
    throw new Error(PURCHASE_REMOVED_WORDS);
  }
  if ((snapshot.data() as PurchaseDoc).updatedAt !== previous.updatedAt) {
    throw new Error(SPEND_WORDS.changedElsewhere);
  }
}

export const getChangeItemIds = (...lineSets: (readonly PurchaseLine[])[]) =>
  [
    ...new Set(
      lineSets.flatMap((lines) =>
        lines.flatMap((line) =>
          line.envelopeId === null ? [] : [line.envelopeId],
        ),
      ),
    ),
  ].slice(0, 20);

const isSameLines = (a: readonly PurchaseLine[], b: readonly PurchaseLine[]) =>
  a.length === b.length &&
  a.every(
    (line, index) =>
      line.envelopeId === b[index].envelopeId &&
      line.cents === b[index].cents &&
      line.via === b[index].via,
  );

/** Saves a changed amount, envelope(s), day, place or note on a purchase. The purchase is re-read in the same transaction and refused if another device changed it first, so a second device never applies the difference twice. A change-log entry is written with it. */
export async function editPurchase(
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  input: AddPurchaseInput,
  summary: string,
): Promise<void> {
  if (input.amountCents === 0) throw new Error('Enter an amount.');
  if (input.lines.length === 0 || input.lines.length > MAX_PURCHASE_LINES) {
    throw new Error('Pick where it comes from.');
  }
  if (sumLines(input.lines) !== input.amountCents) {
    throw new Error('The parts do not add up to the amount.');
  }
  if (previous.billRef) throw new Error(AUTO_PAY_WORDS.matchedNoEnvelope);
  const isSameHome = isSameLines(previous.lines, input.lines);
  const [sealed, changeSealed, expenseSealed] = await Promise.all([
    sealJson(
      {
        amountCents: input.amountCents,
        merchant: input.merchant,
        merchantLogo: previous.merchantLogo ?? null,
        bankName: previous.bankName ?? null,
        category: previous.category,
        ruleId: isSameHome ? previous.ruleId : null,
        label: input.label,
        note: input.note,
        lines: input.lines,
        refundOfId: input.refundOfId,
        paidByCardId: input.paidByCardId,
        link: input.link,
        receiptText: input.receiptText,
        costRef: previous.costRef ?? null,
        billRef: previous.billRef ?? null,
        notSameAs: previous.notSameAs,
        incomeDayId: previous.incomeDayId,
        assignedBy: isSameHome ? previous.assignedBy : 'person',
        pairedWithId: null,
        pairKind: null,
        cardPaymentMoveId: null,
        tickedDayKey: null,
        storeEmail: previous.storeEmail ?? null,
        orderLog: previous.orderLog ?? null,
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
    sealNewExpense(input, encryption),
  ]);
  const known = new Set(
    previous.lines.flatMap((line) =>
      line.envelopeId === null ? [] : [line.envelopeId],
    ),
  );
  const changeId = generateUuid();

  const now = Math.max(Date.now(), previous.updatedAt + 1);

  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, previous);
    const plan = await checkDayAndEnvelopes(
      transaction,
      uid,
      input.date,
      input.lines,
      known,
      previous.date,
      false,
      previous.source === 'link' && input.date === previous.date,
    );
    const leavePair = await readPairExit(
      transaction,
      uid,
      encryption,
      previous,
      now,
    );
    markLedgerWrite(transaction, uid, plan, [previous.date, input.date]);
    leavePair();
    setNewExpense(transaction, uid, input, expenseSealed, now);
    transaction.update(purchaseRef(uid, previous.id), {
      date: input.date,
      expenseId: input.expenseId,
      needsHome: false,
      updatedAt: now,
      sealed,
    });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(previous.lines, input.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  await untickPairMove(uid, previous);
}

/** The purchase as stored now (not the store, which lags a write), or null when it is gone. */
export async function readPurchaseNow(
  uid: string,
  encryption: RunwayEncryption,
  id: string,
): Promise<OpenPurchase | null> {
  const snapshot = await getDoc(purchaseRef(uid, id));
  return snapshot.exists()
    ? openPurchase(
        { ...(snapshot.data() as PurchaseDoc), id: snapshot.id },
        createSealedReader(encryption, openJson),
      )
    : null;
}

export interface PurchasePlacement {
  ruleId: string | null;
  assignedBy: PurchaseAssignedBy | null;
}

/** Gives a purchase waiting in Needs a home its envelopes, or none (a deposit left out of spending), in one transaction that refuses when another device changed it first. A change-log entry is written with it; resolves with the purchase's new `updatedAt`. */
export async function assignPurchase(
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  lines: PurchaseLine[],
  summary: string,
  needsHome = false,
  /** Who placed it and by which rule; left out, the person did, by hand. */
  placement: PurchasePlacement | null = null,
  /** What a rule's placement records in Done for you, given the purchase's new `updatedAt`; written in the same transaction under the id the server uses too. */
  ruleEntry: ((updatedAt: number) => DoneForYouSealed) | null = null,
): Promise<number> {
  if (lines.length > MAX_PURCHASE_LINES)
    throw new Error('Pick where it comes from.');
  if (previous.billRef && lines.length > 0) {
    throw new Error(AUTO_PAY_WORDS.matchedNoEnvelope);
  }
  if (lines.length > 0 && sumLines(lines) !== previous.amountCents) {
    throw new Error('The parts do not add up to the amount.');
  }
  const now = Math.max(Date.now(), previous.updatedAt + 1);
  const [sealed, changeSealed, entrySealed] = await Promise.all([
    sealJson(
      toAssignedSealed(
        previous,
        lines,
        placement?.ruleId ?? null,
        placement
          ? placement.assignedBy
          : previous.source === 'email' && !needsHome
            ? 'person'
            : previous.assignedBy,
      ),
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
    ruleEntry === null
      ? Promise.resolve(null)
      : sealJson(ruleEntry(now) satisfies DoneForYouSealed, encryption),
  ]);
  const changeId = generateUuid();

  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, previous);
    const plan = await checkDayAndEnvelopes(
      transaction,
      uid,
      previous.date,
      lines,
      new Set(),
      previous.date,
      lines.length === 0,
      previous.source === 'link',
    );
    const leavePair = await readPairExit(
      transaction,
      uid,
      encryption,
      previous,
      now,
    );
    markLedgerWrite(transaction, uid, plan, [previous.date]);
    leavePair();
    transaction.update(purchaseRef(uid, previous.id), {
      needsHome,
      updatedAt: now,
      sealed,
    });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
    if (entrySealed !== null) {
      const entryId = getRuleEntryId(previous);
      transaction.set(
        doc(db, 'apps', 'runway', 'plans', uid, 'doneForYou', entryId),
        {
          id: entryId,
          kind: 'rule',
          createdAt: Date.now(),
          undoneAt: null,
          sealed: entrySealed,
        } satisfies DoneForYouDoc,
      );
    }
  });
  await untickPairMove(uid, previous);
  return now;
}

/** Puts a purchase sent or left out from Needs a home back to waiting as the bank brought it in: a charge on its one Free to Spend line, money in on none. */
export const returnPurchaseToWaiting = (
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  summary: string,
  placement: PurchasePlacement | null = null,
) =>
  assignPurchase(
    uid,
    encryption,
    previous,
    previous.amountCents > 0
      ? [{ envelopeId: null, cents: previous.amountCents, via: 'free' }]
      : [],
    summary,
    true,
    placement,
  );

/** Takes back a placement made from a purchase's sheet, to wherever it sat before. */
export const undoPlacement = (
  uid: string,
  encryption: RunwayEncryption,
  placed: OpenPurchase,
  before: Pick<OpenPurchase, 'needsHome' | 'lines' | 'ruleId' | 'assignedBy'>,
  nameOf: (envelopeId: string) => string,
) =>
  before.needsHome
    ? returnPurchaseToWaiting(
        uid,
        encryption,
        placed,
        describePurchaseReturned(placed, nameOf),
        { ruleId: null, assignedBy: 'person' },
      )
    : assignPurchase(
        uid,
        encryption,
        placed,
        before.lines,
        describePurchaseKeptFree(placed, nameOf),
        false,
        { ruleId: before.ruleId, assignedBy: before.assignedBy },
      );

/** A cost a charge adds to its item as it is tied to it: the item's next version with the cost in it, from `on`. */
export interface NewCostVersion {
  /** The version after the one in force, so another device's change in between refuses the write. */
  versionId: string;
  /** The item as it stood, which taking the charge back restores. */
  before: HorizonSealed;
  after: HorizonSealed;
  on: DateOnly;
  summary: string;
  undoSummary: string;
}

/** A charge tied to a cost, with what it was before, which taking it back restores. */
export interface ChargeOnCost {
  placed: OpenPurchase;
  paid: WrittenCostPaid;
  before: Pick<OpenPurchase, 'lines' | 'needsHome' | 'ruleId' | 'assignedBy'>;
  addedCost: NewCostVersion | null;
}

const versionRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'versions', id);

/** Writes an item's next Horizon version and its plan change; the caller has read that the version id is free. */
function writeHorizonVersion(
  transaction: Transaction,
  uid: string,
  input: { versionId: string; itemId: string; on: DateOnly },
  sealed: { version: Sealed; change: Sealed },
) {
  const now = Date.now();
  const changeId = generateUuid();
  transaction.set(versionRef(uid, input.versionId), {
    id: input.versionId,
    itemId: input.itemId,
    kind: 'horizon',
    createdAt: now,
    effectiveFrom: input.on,
    effectiveUntil: null,
    changeId,
    sealed: sealed.version,
  } satisfies PlanVersionDoc);
  transaction.set(
    doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
    {
      id: changeId,
      kind: 'planChange',
      createdAt: now,
      effectiveFrom: input.on,
      itemIds: [input.itemId],
      sealed: sealed.change,
    } satisfies ChangeDoc,
  );
}

/** Ties a charge that already exists (from the bank or an email) to the cost it paid: its whole amount goes on the cost's item, and that payment is marked paid, in one transaction that refuses when another device changed the charge or marked the payment first. */
export async function assignChargeToCost(
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  cost: AddPurchaseCost,
  summary: string,
  newCost: NewCostVersion | null = null,
): Promise<ChargeOnCost> {
  if (
    previous.status === 'pending' ||
    previous.amountCents <= 0 ||
    previous.pairedWithId !== null ||
    previous.incomeDayId !== null ||
    (previous.billRef ?? null) !== null ||
    (previous.costRef ?? null) !== null
  ) {
    throw new Error(PURCHASE_COST_WORDS.chargeTaken);
  }
  const lines: PurchaseLine[] = [
    { envelopeId: cost.ref.itemId, cents: previous.amountCents, via: 'chosen' },
  ];
  const now = Math.max(Date.now(), previous.updatedAt + 1);
  const markPayload: CostPaidSealed = {
    costId: cost.ref.costId,
    dueOn: cost.ref.dueOn,
    amountCents: previous.amountCents,
    paidOn: previous.date,
    fromFreeCents: cost.fromFreeCents,
    mark: 'purchase',
    purchaseId: previous.id,
    isPart: cost.isPart,
  };
  const [sealed, markSealed, changeSealed] = await Promise.all([
    sealJson(
      {
        ...toAssignedSealed(previous, lines, null, 'person'),
        costRef: cost.ref,
      },
      encryption,
    ),
    sealJson(markPayload, encryption),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
  ]);
  const costSealed = newCost
    ? {
        version: await sealJson(newCost.after, encryption),
        change: await sealJson(
          { summary: newCost.summary, note: null } satisfies ChangeSealed,
          encryption,
        ),
      }
    : null;
  const changeId = generateUuid();

  const paid = await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, previous);
    if (newCost) {
      const taken = await transaction.get(versionRef(uid, newCost.versionId));
      if (taken.exists()) throw new Error(HORIZON_END_WORDS.changedJustNow);
    }
    const plan = await checkDayAndEnvelopes(
      transaction,
      uid,
      previous.date,
      lines,
      new Set(),
      previous.date,
      false,
      previous.source === 'link',
    );
    const written = await setCostMark(
      transaction,
      uid,
      encryption,
      cost,
      markPayload,
      markSealed,
    );
    markLedgerWrite(transaction, uid, plan, [previous.date, cost.ref.dueOn]);
    if (newCost && costSealed) {
      writeHorizonVersion(
        transaction,
        uid,
        { ...newCost, itemId: cost.ref.itemId },
        costSealed,
      );
    }
    transaction.update(purchaseRef(uid, previous.id), {
      needsHome: false,
      updatedAt: now,
      sealed,
    });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: [cost.ref.itemId],
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
    return written;
  });
  if (paid === null) throw new Error(PURCHASE_COST_WORDS.chargeTaken);
  return {
    paid,
    addedCost: newCost,
    before: {
      lines: previous.lines,
      needsHome: previous.needsHome,
      ruleId: previous.ruleId,
      assignedBy: previous.assignedBy,
    },
    placed: {
      ...previous,
      lines,
      needsHome: false,
      ruleId: null,
      assignedBy: 'person',
      costRef: cost.ref,
      updatedAt: now,
    },
  };
}

/** Takes a charge back off the cost it was tied to: its lines, place and rule go back as they were and the payment's mark is taken back, a finished event reopening, in one transaction that refuses when the charge changed since or the mark is already taken back. */
export async function unassignChargeFromCost(
  uid: string,
  encryption: RunwayEncryption,
  linked: ChargeOnCost,
  names: CostPaidNames,
  summary: string,
  finished: FinishedHorizon | null = null,
): Promise<void> {
  const { placed, paid, before, addedCost } = linked;
  const restore = addedCost
    ? {
        versionId: getNextVersionId(addedCost.versionId),
        version: await sealJson(addedCost.before, encryption),
        change: await sealJson(
          { summary: addedCost.undoSummary, note: null } satisfies ChangeSealed,
          encryption,
        ),
      }
    : null;
  const [sealed, changeSealed, unmarkSealed, unmarkChange, reopen] =
    await Promise.all([
      sealJson(
        {
          ...toAssignedSealed(
            placed,
            before.lines,
            before.ruleId,
            before.assignedBy,
          ),
          costRef: null,
        },
        encryption,
      ),
      sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
      sealCostUnmark(encryption, paid),
      getCostPaidChange(
        encryption,
        paid,
        { ...names, keepsPurchase: before.needsHome ? 'home' : true },
        true,
      ),
      finished
        ? sealReopen(
            encryption,
            finished,
            paid.itemId,
            names.cost,
            todayAsUtcDate(),
            HORIZON_END_WORDS.calledOffRemovePurchase,
          )
        : Promise.resolve(null),
    ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), placed.updatedAt + 1);

  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, placed);
    const [plan, isUnmarked, isReopenGone] = await Promise.all([
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
      isCostUnmarked(transaction, uid, paid),
      isReopenTaken(transaction, uid, reopen),
    ]);
    if (isUnmarked) throw new Error(SPEND_WORDS.changedElsewhere);
    if (isReopenGone) throw new Error(HORIZON_END_WORDS.changedJustNow);
    if (restore) {
      const taken = await transaction.get(versionRef(uid, restore.versionId));
      if (taken.exists()) throw new Error(HORIZON_END_WORDS.changedJustNow);
    }
    markLedgerWrite(transaction, uid, plan.data(), [placed.date, paid.dueOn]);
    setCostUnmark(transaction, uid, paid, unmarkSealed, unmarkChange, reopen);
    if (restore) {
      writeHorizonVersion(
        transaction,
        uid,
        {
          versionId: restore.versionId,
          itemId: paid.itemId,
          on: todayAsUtcDate(),
        },
        restore,
      );
    }
    transaction.update(purchaseRef(uid, placed.id), {
      needsHome: before.needsHome,
      updatedAt: now,
      sealed,
    });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(placed.lines, before.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
}

export interface PurchaseAssignment {
  purchase: OpenPurchase;
  lines: PurchaseLine[];
  summary: string;
}

const ASSIGNS_PER_CHUNK = 3;

/** A later chunk of a bulk assign failed after earlier ones were written; `written` holds each purchase as it now stands. */
export class PartlyAssignedError extends Error {
  constructor(
    readonly written: OpenPurchase[],
    readonly cause: unknown,
  ) {
    super('Some purchases were placed before a later write failed.');
  }
}

/** Places several waiting purchases, a few transactions at a time, each one refusing when its purchase changed elsewhere. Resolves with each purchase as written, so an Undo can return exactly those; a failure after some were written throws `PartlyAssignedError` carrying them. */
export async function assignPurchases(
  uid: string,
  encryption: RunwayEncryption,
  entries: readonly PurchaseAssignment[],
): Promise<OpenPurchase[]> {
  const chunks = Array.from(
    { length: Math.ceil(entries.length / ASSIGNS_PER_CHUNK) },
    (_, index) =>
      entries.slice(index * ASSIGNS_PER_CHUNK, (index + 1) * ASSIGNS_PER_CHUNK),
  );
  return chunks.reduce<Promise<OpenPurchase[]>>(async (previous, chunk) => {
    const before = await previous;
    const settled = await Promise.allSettled(
      chunk.map(async ({ purchase, lines, summary }) => {
        const updatedAt = await assignPurchase(
          uid,
          encryption,
          purchase,
          lines,
          summary,
        );
        return {
          ...purchase,
          lines,
          needsHome: false,
          incomeDayId: null,
          pairedWithId: null,
          pairKind: null,
          cardPaymentMoveId: null,
          tickedDayKey: null,
          updatedAt,
        } satisfies OpenPurchase;
      }),
    );
    const wrote = settled.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const failure = settled.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    const written = [...before, ...wrote];
    if (failure === undefined) return written;
    if (written.length === 0) throw failure.reason;
    throw new PartlyAssignedError(written, failure.reason);
  }, Promise.resolve([]));
}

/** Moves a deposit between Needs a home and an income day (or from a day no screen shows to another) in one transaction that refuses when another device changed it first or the day was marked as not arrived. A change-log entry is written with it; resolves with the deposit's new `updatedAt`. A confirmed day's split is never read or written. */
async function setDepositDay(
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  next: Pick<OpenPurchase, 'incomeDayId' | 'assignedBy' | 'needsHome'>,
  summary: string,
): Promise<number> {
  const [sealed, changeSealed] = await Promise.all([
    sealJson(
      {
        ...toSealedPayload(previous),
        lines: [],
        incomeDayId: next.incomeDayId,
        assignedBy: next.assignedBy,
        pairedWithId: null,
        pairKind: null,
        cardPaymentMoveId: null,
        tickedDayKey: null,
        storeEmail: previous.storeEmail ?? null,
        orderLog: previous.orderLog ?? null,
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
  ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), previous.updatedAt + 1);

  await runHeldTransaction(uid, async (transaction) => {
    const [stored, day, plan] = await Promise.all([
      transaction.get(purchaseRef(uid, previous.id)),
      next.incomeDayId === null
        ? null
        : transaction.get(
            doc(db, 'apps', 'runway', 'plans', uid, 'days', next.incomeDayId),
          ),
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
    ]);
    if (!stored.exists()) throw new Error(DEPOSIT_WORDS.gone);
    const storedDoc = stored.data() as PurchaseDoc;
    if (storedDoc.updatedAt !== previous.updatedAt) {
      throw new Error(SPEND_WORDS.changedElsewhere);
    }
    if (previous.incomeDayId === next.incomeDayId) {
      throw new Error(
        next.needsHome ? DEPOSIT_WORDS.notLinked : DEPOSIT_WORDS.notWaiting,
      );
    }
    if (
      (day?.data() as Partial<IncomeDayDoc> | undefined)?.status ===
      'notArrived'
    ) {
      throw new Error(DEPOSIT_WORDS.dayNotArrived);
    }
    const leavePair = await readPairExit(
      transaction,
      uid,
      encryption,
      previous,
      now,
    );
    markLedgerWrite(transaction, uid, plan.data(), [previous.date]);
    leavePair();
    transaction.update(purchaseRef(uid, previous.id), {
      needsHome: next.needsHome,
      updatedAt: now,
      sealed,
    });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: [],
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  await untickPairMove(uid, previous);
  return now;
}

/** Links a deposit waiting in Needs a home to the income day it is, taking it out of Needs a home with no envelopes. */
export const linkDepositToDay = (
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  dayId: string,
  assignedBy: PurchaseAssignedBy,
  summary: string,
) =>
  setDepositDay(
    uid,
    encryption,
    previous,
    { incomeDayId: dayId, assignedBy, needsHome: false },
    summary,
  );

/** Sends a linked deposit back to Needs a home. It is marked as the person's, so no pass links it again. */
export const unlinkDeposit = (
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  summary: string,
) =>
  setDepositDay(
    uid,
    encryption,
    previous,
    { incomeDayId: null, assignedBy: 'person', needsHome: true },
    summary,
  );

const planRef = (uid: string) => doc(db, 'apps', 'runway', 'plans', uid);
const moveRef = (uid: string, moveId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'moves', moveId);

/** How many payments to one card on one day are looked past when a pairing needs a free move id. */
const MAX_PAIR_MOVE_PROBES = 12;

/** Reads, inside the transaction and before any write, the card payment a purchase leaving its pair carries, and returns the write that takes it back: the move that reverses it, unless that already exists. Throws when the payment it names is gone. Call it before the transaction's first write, then call what it returns. */
async function readPairExit(
  transaction: Transaction,
  uid: string,
  encryption: RunwayEncryption,
  purchase: Pick<OpenPurchase, 'cardPaymentMoveId'>,
  now: number,
): Promise<() => void> {
  const paymentId = purchase.cardPaymentMoveId;
  if (paymentId === null) return () => undefined;
  const reversalId = getUndoCardPaymentMoveId(paymentId);
  const [payment, reversal] = await Promise.all([
    transaction.get(moveRef(uid, paymentId)),
    transaction.get(moveRef(uid, reversalId)),
  ]);
  if (!payment.exists()) throw new Error(PAIR_WORDS.paymentMissing);
  if (reversal.exists()) return () => undefined;
  const taken = await openMove(
    { ...(payment.data() as MoveDoc), id: payment.id },
    createSealedReader(encryption, openJson),
  );
  if (taken.kind !== 'cardPayment') return () => undefined;
  const sealed = await sealJson(
    {
      amountCents: taken.payload.amountCents,
      covers: taken.payload.covers ?? 'full',
    } satisfies CardPaymentSealed,
    encryption,
  );
  return () =>
    transaction.set(moveRef(uid, reversalId), {
      id: reversalId,
      kind: 'cardPayment',
      date: taken.date,
      refId: taken.refId,
      reversesMoveId: taken.id,
      createdAt: now,
      sealed,
    } satisfies MoveDoc);
}

/** Unticks the income day's transfer the pairing ticked, only while the purchase still records it; a tick that does not clear never fails the change that left the pair. */
export async function untickPairMove(
  uid: string,
  purchase: Pick<OpenPurchase, 'tickedDayKey' | 'accountId'>,
) {
  if (purchase.tickedDayKey === null) return;
  const tick = readTickRef(purchase.tickedDayKey, purchase.accountId);
  if (tick === null) return;
  try {
    await setLinesDone(uid, tick.dayKey, [tick.lineId], false, []);
  } catch (error) {
    console.error('A move to an account was not unticked', error);
  }
}

/** Records on the money-in side of a transfer which income day's transfer line the pairing ticked (`tickedDayKey` holds `toTickRef`, or a bare day from before lines were named), so every way out of the pair can untick it. Resolves with the purchase as it now stands; refuses when it changed first. */
export async function recordPairTick(
  uid: string,
  encryption: RunwayEncryption,
  into: OpenPurchase,
  dayKey: string,
  lineId: string,
): Promise<OpenPurchase> {
  const tickedDayKey = toTickRef(dayKey, lineId);
  const sealed = await sealJson(
    { ...toSealedPayload(into), tickedDayKey } satisfies PurchaseSealed,
    encryption,
  );
  const now = Math.max(Date.now(), into.updatedAt + 1);
  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, into);
    transaction.update(purchaseRef(uid, into.id), { updatedAt: now, sealed });
  });
  return { ...into, tickedDayKey, updatedAt: now };
}

/** Both purchases must still be the ones the person saw, or another device got there first. */
async function readPairUnchanged(
  transaction: Transaction,
  uid: string,
  out: OpenPurchase,
  into: OpenPurchase,
) {
  const [storedOut, storedIn] = await Promise.all([
    transaction.get(purchaseRef(uid, out.id)),
    transaction.get(purchaseRef(uid, into.id)),
  ]);
  if (!storedOut.exists() || !storedIn.exists()) {
    throw new Error(PAIR_WORDS.gone);
  }
  if (
    (storedOut.data() as PurchaseDoc).updatedAt !== out.updatedAt ||
    (storedIn.data() as PurchaseDoc).updatedAt !== into.updatedAt
  ) {
    throw new Error(SPEND_WORDS.changedElsewhere);
  }
}

export interface PairedPurchases {
  /** The money out, as it stands after pairing. */
  out: OpenPurchase;
  /** The money in, as it stands after pairing. */
  into: OpenPurchase;
  /** The `cardPayment` move written for a card payment; null for a transfer. */
  moveId: string | null;
}

/** Pairs the money out of one linked account with the same money in to another account or a card as a move between the person's own accounts, in one transaction that refuses when either changed first. Both sides leave Needs a home with no envelopes; a card payment also writes the card's `cardPayment` move, dated on the card's side, so what the card owes follows the bank. A change-log entry is written with it. */
export async function pairAccountPurchases(
  uid: string,
  encryption: RunwayEncryption,
  out: OpenPurchase,
  into: OpenPurchase,
  kind: PurchasePairKind,
  assignedBy: PurchaseAssignedBy,
  summary: string,
  covers: CardPaymentCovers,
): Promise<PairedPurchases> {
  if (
    !out.needsHome ||
    !into.needsHome ||
    out.pairedWithId !== null ||
    into.pairedWithId !== null
  ) {
    throw new Error(PAIR_WORDS.notWaiting);
  }
  const cardId = kind === 'cardPayment' ? (into.paidByCardId ?? null) : null;
  if (kind === 'cardPayment' && cardId === null) {
    throw new Error(PAIR_WORDS.notWaiting);
  }
  const changeSealed = await sealJson(
    { summary, note: null } satisfies ChangeSealed,
    encryption,
  );
  const changeId = generateUuid();
  const now = Math.max(Date.now(), out.updatedAt + 1, into.updatedAt + 1);

  const moveId = await runHeldTransaction(uid, async (transaction) => {
    const [plan] = await Promise.all([
      transaction.get(planRef(uid)),
      readPairUnchanged(transaction, uid, out, into),
    ]);
    const findFree = async (count: number): Promise<string> => {
      if (count > MAX_PAIR_MOVE_PROBES || cardId === null) {
        throw new Error(PAIR_WORDS.tooManyPayments);
      }
      const candidate = getCardPaymentMoveId(cardId, into.date, count);
      const existing = await transaction.get(moveRef(uid, candidate));
      return existing.exists() ? findFree(count + 1) : candidate;
    };
    const paymentId = cardId === null ? null : await findFree(1);
    const [leaveOut, leaveInto] = await Promise.all([
      readPairExit(transaction, uid, encryption, out, now),
      readPairExit(transaction, uid, encryption, into, now),
    ]);
    const [outSealed, inSealed, paymentSealed] = await Promise.all([
      sealJson(
        {
          ...toSealedPayload(out),
          lines: [],
          assignedBy,
          pairedWithId: into.id,
          pairKind: kind,
          cardPaymentMoveId: null,
          tickedDayKey: null,
        } satisfies PurchaseSealed,
        encryption,
      ),
      sealJson(
        {
          ...toSealedPayload(into),
          lines: [],
          assignedBy,
          pairedWithId: out.id,
          pairKind: kind,
          cardPaymentMoveId: paymentId,
          tickedDayKey: null,
        } satisfies PurchaseSealed,
        encryption,
      ),
      paymentId === null
        ? null
        : sealJson(
            {
              amountCents: out.amountCents,
              covers,
            } satisfies CardPaymentSealed,
            encryption,
          ),
    ]);
    markLedgerWrite(transaction, uid, plan.data(), [out.date, into.date]);
    leaveOut();
    leaveInto();
    transaction.update(purchaseRef(uid, out.id), {
      needsHome: false,
      updatedAt: now,
      sealed: outSealed,
    });
    transaction.update(purchaseRef(uid, into.id), {
      needsHome: false,
      updatedAt: now,
      sealed: inSealed,
    });
    if (paymentId !== null && paymentSealed !== null && cardId !== null) {
      transaction.set(moveRef(uid, paymentId), {
        id: paymentId,
        kind: 'cardPayment',
        date: into.date,
        refId: cardId,
        reversesMoveId: null,
        createdAt: now,
        sealed: paymentSealed,
      } satisfies MoveDoc);
    }
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: [],
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
    return paymentId;
  });
  await untickPairMove(uid, into);
  return {
    out: {
      ...out,
      lines: [],
      needsHome: false,
      assignedBy,
      pairedWithId: into.id,
      pairKind: kind,
      cardPaymentMoveId: null,
      tickedDayKey: null,
      updatedAt: now,
    },
    into: {
      ...into,
      lines: [],
      needsHome: false,
      assignedBy,
      pairedWithId: out.id,
      pairKind: kind,
      cardPaymentMoveId: moveId,
      tickedDayKey: null,
      updatedAt: now,
    },
    moveId,
  };
}

/** What the sync gives a purchase waiting in Needs a home: a charge on its one Free to Spend line, money in on none. */
export const getWaitingLines = (amountCents: Cents): PurchaseLine[] =>
  amountCents > 0
    ? [{ envelopeId: null, cents: amountCents, via: 'free' }]
    : [];

/** Sends a pair back to Needs a home, each as the bank brought it in, in one transaction that refuses when either changed first or they are not paired with each other. Both are marked as the person's, so no pass pairs them again. A card payment's move is taken back by appending the move that reverses it. A change-log entry is written with it. */
export async function unpairAccountPurchases(
  uid: string,
  encryption: RunwayEncryption,
  out: OpenPurchase,
  into: OpenPurchase,
  summary: string,
): Promise<{ out: OpenPurchase; into: OpenPurchase }> {
  if (out.pairedWithId !== into.id || into.pairedWithId !== out.id) {
    throw new Error(PAIR_WORDS.notPaired);
  }
  const [outSealed, inSealed, changeSealed] = await Promise.all([
    sealJson(
      {
        ...toSealedPayload(out),
        lines: getWaitingLines(out.amountCents),
        assignedBy: 'person',
        pairedWithId: null,
        pairKind: null,
        cardPaymentMoveId: null,
        tickedDayKey: null,
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson(
      {
        ...toSealedPayload(into),
        lines: getWaitingLines(into.amountCents),
        assignedBy: 'person',
        pairedWithId: null,
        pairKind: null,
        cardPaymentMoveId: null,
        tickedDayKey: null,
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
  ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), out.updatedAt + 1, into.updatedAt + 1);

  await runHeldTransaction(uid, async (transaction) => {
    const [plan, leavePair] = await Promise.all([
      transaction.get(planRef(uid)),
      readPairExit(transaction, uid, encryption, into, now),
      readPairUnchanged(transaction, uid, out, into),
    ]);
    markLedgerWrite(transaction, uid, plan.data(), [out.date, into.date]);
    leavePair();
    transaction.update(purchaseRef(uid, out.id), {
      needsHome: true,
      updatedAt: now,
      sealed: outSealed,
    });
    transaction.update(purchaseRef(uid, into.id), {
      needsHome: true,
      updatedAt: now,
      sealed: inSealed,
    });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: [],
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  await untickPairMove(uid, into);
  return {
    out: {
      ...out,
      lines: getWaitingLines(out.amountCents),
      needsHome: true,
      assignedBy: 'person',
      pairedWithId: null,
      pairKind: null,
      cardPaymentMoveId: null,
      tickedDayKey: null,
      updatedAt: now,
    },
    into: {
      ...into,
      lines: getWaitingLines(into.amountCents),
      needsHome: true,
      assignedBy: 'person',
      pairedWithId: null,
      pairKind: null,
      cardPaymentMoveId: null,
      tickedDayKey: null,
      updatedAt: now,
    },
  };
}

const imageRef = (uid: string, purchaseId: string, imageId: string) =>
  doc(
    db,
    'apps',
    'runway',
    'plans',
    uid,
    'purchases',
    purchaseId,
    'receiptImages',
    imageId,
  );

/** Moves receipt photos' documents to another purchase; each keeps the `purchaseId` its stored bytes sit under. */
function moveImages(
  transaction: Transaction,
  uid: string,
  images: readonly ReceiptImageDoc[],
  from: string,
  to: string,
) {
  images.forEach((image) => {
    transaction.set(imageRef(uid, to, image.id), image);
    transaction.delete(imageRef(uid, from, image.id));
  });
}

const readImages = async (uid: string, purchaseId: string) => {
  const found = await getDocs(
    collection(
      db,
      'apps',
      'runway',
      'plans',
      uid,
      'purchases',
      purchaseId,
      'receiptImages',
    ),
  );
  return found.docs.map((entry) => entry.data() as ReceiptImageDoc);
};

export const toSealedPayload = (purchase: OpenPurchase): PurchaseSealed => ({
  amountCents: purchase.amountCents,
  merchant: purchase.merchant,
  merchantLogo: purchase.merchantLogo ?? null,
  bankName: purchase.bankName ?? null,
  category: purchase.category,
  ruleId: purchase.ruleId,
  label: purchase.label,
  note: purchase.note,
  lines: purchase.lines,
  refundOfId: purchase.refundOfId,
  paidByCardId: purchase.paidByCardId ?? null,
  link: purchase.link,
  receiptText: purchase.receiptText,
  costRef: purchase.costRef ?? null,
  billRef: purchase.billRef ?? null,
  notSameAs: purchase.notSameAs,
  incomeDayId: purchase.incomeDayId,
  assignedBy: purchase.assignedBy,
  pairedWithId: purchase.pairedWithId,
  pairKind: purchase.pairKind,
  cardPaymentMoveId: purchase.cardPaymentMoveId,
  tickedDayKey: purchase.tickedDayKey,
  storeEmail: purchase.storeEmail ?? null,
  orderLog: purchase.orderLog ?? null,
});

// A difference (a tip added when it posted) lands on the last line the person chose, never a spill line.
function repriceTyped(typed: OpenPurchase, amountCents: Cents): PurchaseLine[] {
  const difference = amountCents - typed.amountCents;
  const last = typed.lines.reduce(
    (at, line, index) => (line.via !== 'spill' ? index : at),
    -1,
  );
  const lines = typed.lines.map((line, index) =>
    index === (last === -1 ? typed.lines.length - 1 : last)
      ? { ...line, cents: line.cents + difference }
      : line,
  );
  const isEmptied = (line: PurchaseLine, index: number) =>
    line.cents < 0 || (line.cents === 0 && typed.lines[index].cents !== 0);
  if (lines.some(isEmptied)) {
    throw new Error(
      'The bank’s amount is too far below one of its parts. Change the parts on the one you added first.',
    );
  }
  return lines;
}

/** A cost's live mark moving onto another purchase, planned before the transaction: `stage` reads inside it and returns the writes. Moves are append-only, so the mark is taken back and written again under its next id with the other purchase's id and amount; a purchase that marks no cost, or whose mark is already taken back, plans nothing. */
async function planMarkMove(
  uid: string,
  encryption: RunwayEncryption,
  from: Pick<OpenPurchase, 'id' | 'costRef'>,
  to: { purchaseId: string; amountCents: Cents; date: DateOnly },
): Promise<((transaction: Transaction) => Promise<() => void>) | null> {
  const live = await findLiveCostMark(uid, encryption, from);
  if (live === null) return null;
  const { paid, index } = live;
  const moved = getMovedMark(paid, to);
  const [unmarkSealed, movedSealed] = await Promise.all([
    sealCostUnmark(encryption, paid),
    sealJson(moved, encryption),
  ]);
  return async (transaction) => {
    const [isUnmarked, nextId] = await Promise.all([
      isCostUnmarked(transaction, uid, paid),
      findOpenCostMark(
        transaction,
        uid,
        paid.itemId,
        paid.costId,
        paid.dueOn,
        index + 1,
        index + 1,
        paid.isPart,
      ),
    ]);
    if (isUnmarked || nextId === null) {
      throw new Error(SPEND_WORDS.changedElsewhere);
    }
    return () => {
      const createdAt = Date.now();
      const undoId = getUndoMoveId(paid.moveId);
      transaction.set(moveRef(uid, undoId), {
        id: undoId,
        kind: 'costPaid',
        date: paid.dueOn,
        refId: paid.itemId,
        reversesMoveId: paid.moveId,
        createdAt,
        sealed: unmarkSealed,
      } satisfies MoveDoc);
      transaction.set(moveRef(uid, nextId), {
        id: nextId,
        kind: 'costPaid',
        date: paid.dueOn,
        refId: paid.itemId,
        reversesMoveId: null,
        createdAt,
        sealed: movedSealed,
      } satisfies MoveDoc);
    };
  };
}

/** Makes a bank purchase and the one typed by hand for it one purchase: the bank's keeps its day, amount, status and id and takes the typed one's envelopes, name, note, receipt and photos, and the typed one is removed. Refused when another device changed either first. */
export async function mergeBankPurchase(
  uid: string,
  encryption: RunwayEncryption,
  bank: OpenPurchase,
  typed: OpenPurchase,
  summary: string,
): Promise<MergedPurchase> {
  if ((bank.costRef ?? null) !== null || (bank.billRef ?? null) !== null) {
    throw new Error(SPEND_WORDS.changedElsewhere);
  }
  const lines = repriceTyped(typed, bank.amountCents);
  const moveMark = await planMarkMove(uid, encryption, typed, {
    purchaseId: bank.id,
    amountCents: bank.amountCents,
    date: bank.date,
  });
  const typedMerchant = typed.merchant?.trim() || null;
  const [sealed, changeSealed, images] = await Promise.all([
    sealJson(
      {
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
        costRef: moveMark === null ? null : (typed.costRef ?? null),
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
    readImages(uid, typed.id),
  ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), bank.updatedAt + 1);

  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, bank);
    await readUnchanged(transaction, uid, typed);
    const plan = await checkDayAndEnvelopes(
      transaction,
      uid,
      bank.date,
      lines,
      new Set(),
      bank.date,
      false,
      true,
    );
    const writeMark = moveMark === null ? null : await moveMark(transaction);
    markLedgerWrite(transaction, uid, plan, [bank.date, typed.date]);
    writeMark?.();
    transaction.update(purchaseRef(uid, bank.id), {
      needsHome: false,
      expenseId: typed.expenseId,
      updatedAt: now,
      sealed,
    });
    transaction.delete(purchaseRef(uid, typed.id));
    moveImages(transaction, uid, images, typed.id, bank.id);
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  return { bank, typed, images, updatedAt: now };
}

/** Makes a bank charge and the purchase read from its email one purchase. An email that was answered (an envelope, a rule or the person's own say) gives the charge its answer: its envelopes, rule and who placed it, unless the person already settled the charge, whose answer wins. An email that paid a Horizon cost merges only that way, so its cost's mark moves to the charge, and is refused otherwise. Otherwise, or when the email's answer can't be carried (its envelope archived, its day closed), the charge keeps its own state, in Needs a home or wherever it is, and only takes the email's name, note, link, receipt and group. The emailed purchase is removed. Refused when another device changed either first. Undo with `splitBankPurchase`. */
export async function mergeEmailPurchase(
  uid: string,
  encryption: RunwayEncryption,
  bank: OpenPurchase,
  email: OpenPurchase,
  summary: string,
): Promise<MergedPurchase> {
  const isOnCost = (email.costRef ?? null) !== null;
  if (isAnsweredEmail(email) && !isSettledByPerson(bank)) {
    try {
      return await mergeBankPurchase(uid, encryption, bank, email, summary);
    } catch (error) {
      if (
        isOnCost ||
        (error instanceof Error &&
          error.message === SPEND_WORDS.changedElsewhere)
      ) {
        throw error;
      }
    }
  }
  // Only the full merge moves a cost's paid mark onto the bank charge, so an email on a cost never merges without it.
  if (isOnCost) throw new Error(PURCHASE_COST_WORDS.chargeTaken);
  const [sealed, changeSealed, images] = await Promise.all([
    sealJson(
      {
        ...toSealedPayload(bank),
        label: bank.label ?? email.label,
        note: bank.note ?? email.note,
        link: bank.link ?? email.link,
        receiptText: bank.receiptText ?? email.receiptText,
        storeEmail: bank.storeEmail ?? email.storeEmail ?? null,
        orderLog: bank.orderLog ?? email.orderLog ?? null,
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
    readImages(uid, email.id),
  ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), bank.updatedAt + 1);

  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, bank);
    await readUnchanged(transaction, uid, email);
    const plan = await transaction.get(doc(db, 'apps', 'runway', 'plans', uid));
    markLedgerWrite(transaction, uid, plan.data(), [bank.date, email.date]);
    transaction.update(purchaseRef(uid, bank.id), {
      expenseId: bank.expenseId ?? email.expenseId,
      updatedAt: now,
      sealed,
    });
    transaction.delete(purchaseRef(uid, email.id));
    moveImages(transaction, uid, images, email.id, bank.id);
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(email.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  return { bank, typed: email, images, updatedAt: now };
}

/** Undoes a merge: the typed purchase comes back as it was, marked as not this bank purchase so it is never matched to it again, and the bank's goes back to how it was. Refused when the merged purchase changed since. */
export async function splitBankPurchase(
  uid: string,
  encryption: RunwayEncryption,
  merged: MergedPurchase,
  summary: string,
): Promise<void> {
  const { bank, typed, images } = merged;
  const [typedSealed, bankSealed, changeSealed] = await Promise.all([
    sealJson(
      {
        ...toSealedPayload(typed),
        notSameAs: [...(typed.notSameAs ?? []), bank.id],
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson(toSealedPayload(bank), encryption),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
  ]);
  const changeId = generateUuid();
  const moveMark = await planMarkMove(
    uid,
    encryption,
    { id: bank.id, costRef: typed.costRef ?? null },
    {
      purchaseId: typed.id,
      amountCents: typed.amountCents,
      date: typed.date,
    },
  );

  await runHeldTransaction(uid, async (transaction) => {
    const [stored, typedStored, plan] = await Promise.all([
      transaction.get(purchaseRef(uid, bank.id)),
      transaction.get(purchaseRef(uid, typed.id)),
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
    ]);
    if (
      !stored.exists() ||
      typedStored.exists() ||
      (stored.data() as PurchaseDoc).updatedAt !== merged.updatedAt
    ) {
      throw new Error(SPEND_WORDS.changedElsewhere);
    }
    const kept = await Promise.all(
      images.map((image) => transaction.get(imageRef(uid, bank.id, image.id))),
    );
    const stillThere = images.filter((_, index) => kept[index].exists());
    const now = Math.max(Date.now(), merged.updatedAt + 1);
    const writeMark = moveMark === null ? null : await moveMark(transaction);
    markLedgerWrite(transaction, uid, plan.data(), [bank.date, typed.date]);
    writeMark?.();
    transaction.set(purchaseRef(uid, typed.id), {
      id: typed.id,
      date: typed.date,
      source: typed.source === 'email' ? 'manual' : typed.source,
      status: null,
      needsHome: typed.needsHome,
      accountId: typed.accountId,
      dedupeKey: null,
      expenseId: typed.expenseId,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      createdAt: typed.createdAt,
      updatedAt: now,
      sealed: typedSealed,
    } satisfies PurchaseDoc);
    transaction.update(purchaseRef(uid, bank.id), {
      needsHome: bank.needsHome,
      expenseId: bank.expenseId,
      updatedAt: now,
      sealed: bankSealed,
    });
    moveImages(transaction, uid, stillThere, bank.id, typed.id);
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(bank.lines, typed.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
}

/** Makes a store's order email and the bank's alert email for the same purchase one purchase that keeps both emails: the order stays (unless only the alert was answered, then the alert does) and takes the other's card or account, the store's order and name, and any note, link, receipt, group and photos it lacks; the other is removed and its email now points at the one kept. Both kept waiting for the bank's charge, which the joined purchase now finds on its card. Refused when another device changed either first. Undo with `splitEmailJoin`. */
export async function joinEmailPurchases(
  uid: string,
  encryption: RunwayEncryption,
  order: OpenPurchase,
  alert: OpenPurchase,
  summary: string,
): Promise<MergedPurchase> {
  const [kept, dropped] =
    isAnsweredEmail(alert) && !isAnsweredEmail(order)
      ? [alert, order]
      : [order, alert];
  const [sealed, changeSealed, images] = await Promise.all([
    sealJson(
      {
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
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
    readImages(uid, dropped.id),
  ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), kept.updatedAt + 1);
  const eventRef =
    dropped.emailEventId === null
      ? null
      : doc(
          db,
          'apps',
          'runway',
          'plans',
          uid,
          'emailEvents',
          dropped.emailEventId,
        );

  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, kept);
    await readUnchanged(transaction, uid, dropped);
    const [plan, event] = await Promise.all([
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
      eventRef === null ? null : transaction.get(eventRef),
    ]);
    markLedgerWrite(transaction, uid, plan.data(), [kept.date, dropped.date]);
    transaction.update(purchaseRef(uid, kept.id), {
      accountId: alert.accountId,
      expenseId: kept.expenseId ?? dropped.expenseId,
      emailWaitUntil:
        Math.max(kept.emailWaitUntil ?? 0, dropped.emailWaitUntil ?? 0) || null,
      updatedAt: now,
      sealed,
    });
    transaction.delete(purchaseRef(uid, dropped.id));
    moveImages(transaction, uid, images, dropped.id, kept.id);
    if (eventRef !== null && event?.exists()) {
      transaction.update(eventRef, { purchaseId: kept.id });
    }
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(kept.lines, dropped.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  return { bank: kept, typed: dropped, images, updatedAt: now };
}

/** Undoes a join of two emails: the one removed comes back as its own purchase, typed by hand since only Functions make an emailed one, marked as not the other so they are never joined again, with its email pointing at it; the one kept goes back to how it was. Refused when the joined purchase changed since. */
export async function splitEmailJoin(
  uid: string,
  encryption: RunwayEncryption,
  merged: MergedPurchase,
  summary: string,
): Promise<void> {
  const { bank: kept, typed: dropped, images } = merged;
  const [droppedSealed, keptSealed, changeSealed] = await Promise.all([
    sealJson(
      {
        ...toSealedPayload(dropped),
        notSameAs: [...(dropped.notSameAs ?? []), kept.id],
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson(
      {
        ...toSealedPayload(kept),
        notSameAs: [...(kept.notSameAs ?? []), dropped.id],
      } satisfies PurchaseSealed,
      encryption,
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
  ]);
  const changeId = generateUuid();
  const eventRef =
    dropped.emailEventId === null
      ? null
      : doc(
          db,
          'apps',
          'runway',
          'plans',
          uid,
          'emailEvents',
          dropped.emailEventId,
        );

  await runHeldTransaction(uid, async (transaction) => {
    const [stored, droppedStored, plan, event] = await Promise.all([
      transaction.get(purchaseRef(uid, kept.id)),
      transaction.get(purchaseRef(uid, dropped.id)),
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
      eventRef === null ? null : transaction.get(eventRef),
    ]);
    if (
      !stored.exists() ||
      droppedStored.exists() ||
      (stored.data() as PurchaseDoc).updatedAt !== merged.updatedAt
    ) {
      throw new Error(SPEND_WORDS.changedElsewhere);
    }
    const found = await Promise.all(
      images.map((image) => transaction.get(imageRef(uid, kept.id, image.id))),
    );
    const stillThere = images.filter((_, index) => found[index].exists());
    const now = Math.max(Date.now(), merged.updatedAt + 1);
    markLedgerWrite(transaction, uid, plan.data(), [kept.date, dropped.date]);
    transaction.set(purchaseRef(uid, dropped.id), {
      id: dropped.id,
      date: dropped.date,
      source: 'manual',
      status: null,
      needsHome: dropped.needsHome,
      accountId: dropped.accountId,
      dedupeKey: null,
      expenseId: dropped.expenseId,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      createdAt: dropped.createdAt,
      updatedAt: now,
      sealed: droppedSealed,
    } satisfies PurchaseDoc);
    transaction.update(purchaseRef(uid, kept.id), {
      accountId: kept.accountId,
      expenseId: kept.expenseId,
      emailWaitUntil: kept.emailWaitUntil,
      updatedAt: now,
      sealed: keptSealed,
    });
    moveImages(transaction, uid, stillThere, kept.id, dropped.id);
    if (
      eventRef !== null &&
      event?.exists() &&
      event.data().purchaseId === kept.id
    ) {
      transaction.update(eventRef, { purchaseId: dropped.id });
    }
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(kept.lines, dropped.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
}

/** Makes a store order's email and the several bank charges it posted as one set of purchases: each charge takes its share of the order's lines (when the email was answered and no charge was settled by the person, and the carry is allowed), its name and link; every one takes the store's email (so a refund by order number finds several and waits for the person); the first also takes the note, receipt text, order log and photos; the email is removed. All in one transaction, refused when another device changed any of them first. Undo with `splitBankPurchases`. */
export async function mergeEmailSplit(
  uid: string,
  encryption: RunwayEncryption,
  banks: readonly OpenPurchase[],
  email: OpenPurchase,
  summary: string,
): Promise<MergedSplit> {
  const shares = splitOrderLines(
    email.lines,
    banks.map((bank) => bank.amountCents),
  );
  const isCarried =
    shares !== null && isAnsweredEmail(email) && !banks.some(isSettledByPerson);
  try {
    return await writeEmailSplit(
      uid,
      encryption,
      banks,
      email,
      summary,
      isCarried ? shares : null,
    );
  } catch (error) {
    if (
      !isCarried ||
      (error instanceof Error && error.message === SPEND_WORDS.changedElsewhere)
    ) {
      throw error;
    }
    return writeEmailSplit(uid, encryption, banks, email, summary, null);
  }
}

async function writeEmailSplit(
  uid: string,
  encryption: RunwayEncryption,
  banks: readonly OpenPurchase[],
  email: OpenPurchase,
  summary: string,
  shares: readonly PurchaseLine[][] | null,
): Promise<MergedSplit> {
  const [sealed, changeSealed, images] = await Promise.all([
    Promise.all(
      banks.map((bank, index) =>
        sealJson(
          {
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
          } satisfies PurchaseSealed,
          encryption,
        ),
      ),
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
    readImages(uid, email.id),
  ]);
  const changeId = generateUuid();
  const now = Math.max(Date.now(), ...banks.map((bank) => bank.updatedAt + 1));
  const dates = [...banks.map((bank) => bank.date), email.date];

  await runHeldTransaction(uid, async (transaction) => {
    await Promise.all(
      [email, ...banks].map((purchase) =>
        readUnchanged(transaction, uid, purchase),
      ),
    );
    const plan =
      shares === null
        ? (
            await transaction.get(doc(db, 'apps', 'runway', 'plans', uid))
          ).data()
        : await checkDayAndEnvelopes(
            transaction,
            uid,
            banks[0].date,
            shares.flat(),
            new Set(),
            banks[0].date,
            false,
            true,
          );
    markLedgerWrite(transaction, uid, plan, dates);
    banks.forEach((bank, index) =>
      transaction.update(purchaseRef(uid, bank.id), {
        ...(shares === null ? {} : { needsHome: false }),
        expenseId: bank.expenseId ?? email.expenseId,
        updatedAt: now,
        sealed: sealed[index],
      }),
    );
    transaction.delete(purchaseRef(uid, email.id));
    moveImages(transaction, uid, images, email.id, banks[0].id);
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(email.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
  return { banks: [...banks], typed: email, images, updatedAt: now };
}

/** Undoes `mergeEmailSplit`: the email comes back as it was (as a typed purchase, marked as none of these charges) and every charge goes back to how it was. Refused when any merged charge changed since. */
export async function splitBankPurchases(
  uid: string,
  encryption: RunwayEncryption,
  merged: MergedSplit,
  summary: string,
): Promise<void> {
  const { banks, typed, images } = merged;
  const [typedSealed, bankSealed, changeSealed] = await Promise.all([
    sealJson(
      {
        ...toSealedPayload(typed),
        notSameAs: [
          ...(typed.notSameAs ?? []),
          ...banks.map((bank) => bank.id),
        ],
      } satisfies PurchaseSealed,
      encryption,
    ),
    Promise.all(
      banks.map((bank) => sealJson(toSealedPayload(bank), encryption)),
    ),
    sealJson({ summary, note: null } satisfies ChangeSealed, encryption),
  ]);
  const changeId = generateUuid();

  await runHeldTransaction(uid, async (transaction) => {
    const [stored, typedStored, plan] = await Promise.all([
      Promise.all(
        banks.map((bank) => transaction.get(purchaseRef(uid, bank.id))),
      ),
      transaction.get(purchaseRef(uid, typed.id)),
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
    ]);
    if (
      typedStored.exists() ||
      stored.some(
        (snapshot) =>
          !snapshot.exists() ||
          (snapshot.data() as PurchaseDoc).updatedAt !== merged.updatedAt,
      )
    ) {
      throw new Error(SPEND_WORDS.changedElsewhere);
    }
    const kept = await Promise.all(
      images.map((image) =>
        transaction.get(imageRef(uid, banks[0].id, image.id)),
      ),
    );
    const stillThere = images.filter((_, index) => kept[index].exists());
    const now = Math.max(Date.now(), merged.updatedAt + 1);
    markLedgerWrite(transaction, uid, plan.data(), [
      ...banks.map((bank) => bank.date),
      typed.date,
    ]);
    transaction.set(purchaseRef(uid, typed.id), {
      id: typed.id,
      date: typed.date,
      source: typed.source === 'email' ? 'manual' : typed.source,
      status: null,
      needsHome: typed.needsHome,
      accountId: typed.accountId,
      dedupeKey: null,
      expenseId: typed.expenseId,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      createdAt: typed.createdAt,
      updatedAt: now,
      sealed: typedSealed,
    } satisfies PurchaseDoc);
    banks.forEach((bank, index) =>
      transaction.update(purchaseRef(uid, bank.id), {
        needsHome: bank.needsHome,
        expenseId: bank.expenseId,
        updatedAt: now,
        sealed: bankSealed[index],
      }),
    );
    moveImages(transaction, uid, stillThere, banks[0].id, typed.id);
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: now,
        effectiveFrom: null,
        itemIds: getChangeItemIds(
          typed.lines,
          ...banks.map((bank) => bank.lines),
        ),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
}

/** Says a typed purchase is not these bank purchases, so they are never offered as the same again. Money does not move, so no change-log entry is written. */
export async function markNotSamePurchase(
  uid: string,
  encryption: RunwayEncryption,
  typed: OpenPurchase,
  bankIds: readonly string[],
): Promise<void> {
  const sealed = await sealJson(
    {
      ...toSealedPayload(typed),
      notSameAs: [...new Set([...(typed.notSameAs ?? []), ...bankIds])],
    } satisfies PurchaseSealed,
    encryption,
  );
  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, typed);
    transaction.update(purchaseRef(uid, typed.id), {
      updatedAt: Math.max(Date.now(), typed.updatedAt + 1),
      sealed,
    });
  });
}

// A purchase brought back by undoing an email join is a typed one whose email still points at it, so it is found by that link.
async function findPurchaseEmailRef(uid: string, previous: OpenPurchase) {
  if (previous.source === 'email') {
    return previous.emailEventId === null
      ? null
      : doc(
          db,
          'apps',
          'runway',
          'plans',
          uid,
          'emailEvents',
          previous.emailEventId,
        );
  }
  const linked = await getDocs(
    query(
      collection(db, 'apps', 'runway', 'plans', uid, 'emailEvents'),
      where('purchaseId', '==', previous.id),
      limit(1),
    ),
  );
  return linked.docs[0]?.ref ?? null;
}

/** Removes a purchase (its lines go with it, so the envelopes and Free to Spend recover). Refused when another device changed or removed it first; a change-log entry is written with it. A purchase that pays a cost takes that cost's mark back in the same transaction (`costMark`), unless it was already taken back. */
export async function deletePurchase(
  uid: string,
  encryption: RunwayEncryption,
  previous: OpenPurchase,
  summary: string,
  costMark: PurchaseCostMark | null = null,
): Promise<void> {
  const changeSealed = await sealJson(
    { summary, note: null } satisfies ChangeSealed,
    encryption,
  );
  const paid =
    costMark === null
      ? null
      : (costMark.paid ?? (await readLiveCostMark(uid, encryption, previous)));
  const names = costMark?.names ?? null;
  const [unmarkSealed, unmarkChange, reopen] =
    paid === null || names === null
      ? [null, null, null]
      : await Promise.all([
          sealCostUnmark(encryption, paid),
          getCostPaidChange(encryption, paid, names, true),
          costMark?.finished
            ? sealReopen(
                encryption,
                costMark.finished,
                paid.itemId,
                names.cost,
                todayAsUtcDate(),
                HORIZON_END_WORDS.calledOffRemovePurchase,
              )
            : Promise.resolve(null),
        ]);
  const changeId = generateUuid();
  const emailRef = await findPurchaseEmailRef(uid, previous);
  await runHeldTransaction(uid, async (transaction) => {
    await readUnchanged(transaction, uid, previous);
    const plan = await transaction.get(doc(db, 'apps', 'runway', 'plans', uid));
    const email = emailRef === null ? null : await transaction.get(emailRef);
    const [isUnmarked, isReopenGone] =
      paid === null
        ? [true, false]
        : await Promise.all([
            isCostUnmarked(transaction, uid, paid),
            isReopenTaken(transaction, uid, reopen),
          ]);
    const isUnmarkNeeded = paid !== null && !isUnmarked;
    if (isUnmarkNeeded && isReopenGone) {
      throw new Error(HORIZON_END_WORDS.changedJustNow);
    }
    markLedgerWrite(transaction, uid, plan.data(), [
      previous.date,
      ...(isUnmarkNeeded && paid ? [paid.dueOn] : []),
    ]);
    if (isUnmarkNeeded && paid && unmarkSealed && unmarkChange) {
      setCostUnmark(transaction, uid, paid, unmarkSealed, unmarkChange, reopen);
    }
    transaction.delete(purchaseRef(uid, previous.id));
    if (emailRef !== null && email?.data()?.purchaseId === previous.id) {
      transaction.update(emailRef, { purchaseRemovedAt: Date.now() });
    }
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: Date.now(),
        effectiveFrom: null,
        itemIds: getChangeItemIds(previous.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
  });
}

/** Writes the History line for a pending charge the bank dropped and removes its note, once across devices. Resolves false when another device already did. */
export async function clearReleasedCharge(
  uid: string,
  encryption: RunwayEncryption,
  charge: OpenReleasedCharge,
  summary: string,
): Promise<boolean> {
  const changeSealed = await sealJson(
    { summary, note: null } satisfies ChangeSealed,
    encryption,
  );
  const noteRef = doc(
    db,
    'apps',
    'runway',
    'plans',
    uid,
    'releasedCharges',
    charge.id,
  );
  const changeId = generateUuid();
  return runHeldTransaction(uid, async (transaction) => {
    const note = await transaction.get(noteRef);
    if (!note.exists()) return false;
    transaction.delete(noteRef);
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'purchaseChange',
        createdAt: Date.now(),
        effectiveFrom: null,
        itemIds: getChangeItemIds(charge.lines),
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
    return true;
  });
}

/** Takes a cost's purchase mark back by removing the purchase that made it, which writes the undo with it; a charge from the bank or an email is not removed but goes back to Needs a home. The purchase is read from its own document, since the loaded window may not hold it; one already gone leaves only the mark to take back. Resolves false when the mark was already taken back. */
export async function removePurchaseOfCost(
  uid: string,
  encryption: RunwayEncryption,
  paid: WrittenCostPaid,
  names: CostPaidNames,
  finished: FinishedHorizon | null = null,
): Promise<boolean> {
  const snapshot =
    paid.purchaseId === null
      ? null
      : await getDoc(purchaseRef(uid, paid.purchaseId));
  if (snapshot === null || !snapshot.exists()) {
    return undoCostPaid(uid, encryption, paid, names, finished);
  }
  const previous = await openPurchase(
    { ...(snapshot.data() as PurchaseDoc), id: snapshot.id },
    createSealedReader(encryption, openJson),
  );
  if (previous.source === 'link' || previous.source === 'email') {
    await unassignChargeFromCost(
      uid,
      encryption,
      {
        placed: previous,
        paid,
        before: {
          lines: [
            { envelopeId: null, cents: previous.amountCents, via: 'free' },
          ],
          needsHome: true,
          ruleId: null,
          assignedBy: 'person',
        },
        addedCost: null,
      },
      names,
      PURCHASE_COST_WORDS.chargeUnlinkedSummary(names.cost, names.item),
      finished,
    );
    return true;
  }
  await deletePurchase(
    uid,
    encryption,
    previous,
    describePurchaseRemoval(previous, () => names.item),
    { paid, names, finished },
  );
  await removeReceiptImagesOf(uid, previous.id).catch((cleanupError) => {
    console.error('A removed purchase left receipts behind', cleanupError);
  });
  return true;
}
