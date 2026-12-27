import { settleQueuedWrite } from '@/lib/firebase/queuedWrite';
import { runHeldTransaction } from '@apps/runway/store/actions/heldTransaction';
import { deleteDoc, doc, setDoc, type Transaction } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { generateUuid } from '@/utils/idUtils';
import {
  getCardPaymentMoveId,
  getUndoCardPaymentMoveId,
} from '@apps/runway/engine/pairing';
import { sealJson } from '@apps/runway/security';
import { markLedgerWrite } from '@apps/runway/store/actions/closingActions';
import { getStartMoveId } from '@apps/runway/store/actions/moveActions';
import {
  applyFeePlan,
  readFeePlan,
  sealFeePlan,
  type FeePlan,
} from '@apps/runway/store/actions/cardFeeActions';
import type {
  CardDoc,
  CardPaymentCovers,
  CardPaymentSealed,
  CardSealed,
  ChangeDoc,
  ChangeSealed,
  Cents,
  DateOnly,
  MoveDoc,
  OpenStartedPayment,
  PlanDoc,
  RunwayEncryption,
  StartedPaymentDoc,
  StartedPaymentSealed,
  StartSealed,
} from '@apps/runway/types';

const cardRef = (uid: string, cardId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'cards', cardId);
const moveRef = (uid: string, moveId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'moves', moveId);
const planRef = (uid: string) => doc(db, 'apps', 'runway', 'plans', uid);

/** The change-log entry written in the same transaction as a card action; `summary` is sealed with the person's words for it. */
const getChangeDoc = async (
  encryption: RunwayEncryption,
  summary: string,
  effectiveFrom: DateOnly | null,
) => {
  const id = generateUuid();
  return {
    id,
    kind: 'cardChange',
    createdAt: Date.now(),
    effectiveFrom,
    itemIds: [],
    sealed: await sealJson(
      { summary, note: null } satisfies ChangeSealed,
      encryption,
    ),
  } satisfies ChangeDoc;
};
const changeRef = (uid: string, changeId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId);

/** How many earlier payments of one card on one day are looked past, which the device may not have loaded. */
const MAX_PAYMENT_PROBES = 12;

/** Changed elsewhere since the form opened: a fee bill worked out from the old card would be wrong. */
const CARD_CHANGED =
  'This card changed on another device. Open it again to see it.';

/** A new card's id, made before the form saves so its fee bill can name it. */
export const newCardId = () => generateUuid();

/** Adds a card, what it owed on the starting day as a `start` move, and its annual fee bill, in one transaction. */
export async function createCard(
  uid: string,
  encryption: RunwayEncryption,
  input: CardSealed & { owedCents: Cents },
  summary: string,
  options: { id?: string; fee?: FeePlan | null } = {},
): Promise<string> {
  const id = options.id ?? generateUuid();
  const now = Date.now();
  const fee = options.fee ? await sealFeePlan(encryption, options.fee) : null;
  const [sealed, startSealed, change] = await Promise.all([
    sealJson(
      {
        issuer: input.issuer,
        name: input.name,
        dueDay: input.dueDay,
        lastFour: input.lastFour ?? null,
        payFromAccountId: input.payFromAccountId ?? null,
        annualFee: input.annualFee ?? null,
      } satisfies CardSealed,
      encryption,
    ),
    sealJson(
      { amountCents: input.owedCents, holding: 'card' } satisfies StartSealed,
      encryption,
    ),
    getChangeDoc(encryption, summary, null),
  ]);
  await runHeldTransaction(uid, async (transaction) => {
    const plan = await transaction.get(planRef(uid));
    const feeReads = fee ? await readFeePlan(transaction, uid, fee) : null;
    const data = plan.data() as Partial<PlanDoc> | undefined;
    const startDate = data?.startDate ?? null;
    if (fee && feeReads) applyFeePlan(transaction, uid, fee, feeReads);
    transaction.set(cardRef(uid, id), {
      id,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      linkId: null,
      sealed,
    } satisfies CardDoc);
    transaction.set(changeRef(uid, change.id), change);
    if (startDate === null || input.owedCents <= 0) return;
    markLedgerWrite(transaction, uid, data, [startDate]);
    const moveId = getStartMoveId(id, now);
    transaction.set(moveRef(uid, moveId), {
      id: moveId,
      kind: 'start',
      date: startDate,
      refId: id,
      reversesMoveId: null,
      createdAt: now,
      sealed: startSealed,
    } satisfies MoveDoc);
  });
  return id;
}

/** Refuses when the card was saved elsewhere after `seenUpdatedAt`, the copy the fee plan was worked out from. */
const readCardFresh = async (
  transaction: Transaction,
  uid: string,
  cardId: string,
  seenUpdatedAt: number,
) => {
  const snapshot = await transaction.get(cardRef(uid, cardId));
  if (!snapshot.exists()) throw new Error('This card no longer exists.');
  if ((snapshot.data() as Partial<CardDoc>).updatedAt !== seenUpdatedAt)
    throw new Error(CARD_CHANGED);
};

/** Changes a card's issuer, name, due day, last 4 digits, paying account or annual fee, and its fee bill in the same transaction. */
export async function updateCard(
  uid: string,
  encryption: RunwayEncryption,
  cardId: string,
  input: CardSealed,
  summary: string,
  options: { fee?: FeePlan | null; seenUpdatedAt?: number } = {},
): Promise<void> {
  const fee = options.fee ? await sealFeePlan(encryption, options.fee) : null;
  const [sealed, change] = await Promise.all([
    sealJson(
      {
        issuer: input.issuer,
        name: input.name,
        dueDay: input.dueDay,
        lastFour: input.lastFour ?? null,
        payFromAccountId: input.payFromAccountId ?? null,
        annualFee: input.annualFee ?? null,
      } satisfies CardSealed,
      encryption,
    ),
    getChangeDoc(encryption, summary, null),
  ]);
  await runHeldTransaction(uid, async (transaction) => {
    if (options.seenUpdatedAt !== undefined)
      await readCardFresh(transaction, uid, cardId, options.seenUpdatedAt);
    const feeReads = fee ? await readFeePlan(transaction, uid, fee) : null;
    if (fee && feeReads) applyFeePlan(transaction, uid, fee, feeReads);
    transaction.update(cardRef(uid, cardId), { sealed, updatedAt: Date.now() });
    transaction.set(changeRef(uid, change.id), change);
  });
}

/** Hides a card from new charges, ending its annual fee bill in the same transaction; what it was charged and paid stays in the ledger. */
export async function archiveCard(
  uid: string,
  encryption: RunwayEncryption,
  cardId: string,
  summary: string,
  fee: FeePlan | null = null,
): Promise<void> {
  const now = Date.now();
  const [change, sealedFee] = await Promise.all([
    getChangeDoc(encryption, summary, null),
    fee ? sealFeePlan(encryption, fee) : Promise.resolve(null),
  ]);
  await runHeldTransaction(uid, async (transaction) => {
    const feeReads = sealedFee
      ? await readFeePlan(transaction, uid, sealedFee)
      : null;
    if (sealedFee && feeReads)
      applyFeePlan(transaction, uid, sealedFee, feeReads);
    transaction.update(cardRef(uid, cardId), {
      archivedAt: now,
      updatedAt: now,
    });
    transaction.set(changeRef(uid, change.id), change);
  });
}

export interface PayCardInput {
  cardId: string;
  amountCents: Cents;
  /** The day it was paid. */
  date: DateOnly;
  /** How many payments to this card on that day are already known, which the next id counts from. */
  count: number;
  covers: CardPaymentCovers;
  /** The change-log sentence for this payment. */
  summary: string;
}

/** Records a card paid off on a day. Resolves with the move written, so an Undo can name it. */
export async function payCard(
  uid: string,
  encryption: RunwayEncryption,
  input: PayCardInput,
): Promise<string> {
  if (input.amountCents <= 0) throw new Error('Enter how much you paid.');
  const [sealed, change] = await Promise.all([
    sealJson(
      {
        amountCents: input.amountCents,
        covers: input.covers,
      } satisfies CardPaymentSealed,
      encryption,
    ),
    getChangeDoc(encryption, input.summary, null),
  ]);
  const id = await runHeldTransaction(uid, async (transaction) => {
    const plan = await transaction.get(planRef(uid));
    const findFree = async (count: number): Promise<string> => {
      if (count >= input.count + MAX_PAYMENT_PROBES) {
        throw new Error('Too many payments were saved to this card today.');
      }
      const moveId = getCardPaymentMoveId(input.cardId, input.date, count);
      const existing = await transaction.get(moveRef(uid, moveId));
      return existing.exists() ? findFree(count + 1) : moveId;
    };
    const moveId = await findFree(input.count + 1);
    markLedgerWrite(transaction, uid, plan.data(), [input.date]);
    transaction.set(moveRef(uid, moveId), {
      id: moveId,
      kind: 'cardPayment',
      date: input.date,
      refId: input.cardId,
      reversesMoveId: null,
      createdAt: Date.now(),
      sealed,
    } satisfies MoveDoc);
    transaction.set(changeRef(uid, change.id), change);
    return moveId;
  });
  return id;
}

/** Takes a card payment back by appending a move that names it; the payment itself stays in the ledger. */
export async function undoCardPayment(
  uid: string,
  encryption: RunwayEncryption,
  paid: {
    moveId: string;
    cardId: string;
    date: DateOnly;
    amountCents: Cents;
    covers: CardPaymentCovers;
    /** The change-log sentence for taking it back. */
    summary: string;
  },
): Promise<void> {
  const id = getUndoCardPaymentMoveId(paid.moveId);
  const [sealed, change] = await Promise.all([
    sealJson(
      {
        amountCents: paid.amountCents,
        covers: paid.covers,
      } satisfies CardPaymentSealed,
      encryption,
    ),
    getChangeDoc(encryption, paid.summary, null),
  ]);
  await runHeldTransaction(uid, async (transaction) => {
    const [existing, plan] = await Promise.all([
      transaction.get(moveRef(uid, id)),
      transaction.get(planRef(uid)),
    ]);
    if (existing.exists()) return;
    markLedgerWrite(transaction, uid, plan.data(), [paid.date]);
    transaction.set(moveRef(uid, id), {
      id,
      kind: 'cardPayment',
      date: paid.date,
      refId: paid.cardId,
      reversesMoveId: paid.moveId,
      createdAt: Date.now(),
      sealed,
    } satisfies MoveDoc);
    transaction.set(changeRef(uid, change.id), change);
  });
}

const startedPaymentRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'startedPayments', id);

/** Notes a card payment the person started at their bank, which waits until the bank shows it; returns its id for an Undo. Needs a connection. */
export async function startCardPayment(
  uid: string,
  encryption: RunwayEncryption,
  input: { cardId: string; amountCents: Cents; startedOn: DateOnly },
): Promise<string> {
  const id = generateUuid();
  await restoreStartedPayment(uid, encryption, {
    ...input,
    id,
    createdAt: Date.now(),
  });
  return id;
}

/** Writes a started payment under its own id: a new one, or one an Undo puts back. */
export async function restoreStartedPayment(
  uid: string,
  encryption: RunwayEncryption,
  payment: OpenStartedPayment,
) {
  await settleQueuedWrite(
    setDoc(startedPaymentRef(uid, payment.id), {
      id: payment.id,
      cardId: payment.cardId,
      startedOn: payment.startedOn,
      createdAt: payment.createdAt,
      sealed: await sealJson(
        { amountCents: payment.amountCents } satisfies StartedPaymentSealed,
        encryption,
      ),
    } satisfies StartedPaymentDoc),
  );
}

/** Forgets a started payment: one the person didn't make after all, or an Undo. */
export async function removeStartedPayment(uid: string, id: string) {
  await settleQueuedWrite(deleteDoc(startedPaymentRef(uid, id)));
}
