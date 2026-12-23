import {
  runHeldTransaction,
  type TransactionStep,
} from '@apps/runway/store/actions/heldTransaction';
import { doc, type Transaction } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { generateUuid } from '@/utils/idUtils';
import { MAX_PURCHASE_CENTS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { sealJson } from '@apps/runway/security';
import { markLedgerWrite } from '@apps/runway/store/actions/closingActions';
import type {
  ChangeDoc,
  ChangeMove,
  ChangeSealed,
  Cents,
  DateOnly,
  MoveDoc,
  MoveRoute,
  PlanDoc,
  PlanItemDoc,
  RunwayEncryption,
  TransferSealed,
} from '@apps/runway/types';

const planRef = (uid: string) => doc(db, 'apps', 'runway', 'plans', uid);
const itemRef = (uid: string, itemId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'items', itemId);
const moveRef = (uid: string, moveId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'moves', moveId);
const changeRef = (uid: string, changeId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId);

/** The id of a new move of money, made when its view opens so a save tried again writes it once. */
export const newTransferMoveId = () => `transfer_${generateUuid()}`;

/** Takes one move of money back by naming it, so a second undo of it is the same id. */
export const getUndoTransferMoveId = (moveId: string) => `untransfer_${moveId}`;

export const getChangeDoc = async (
  encryption: RunwayEncryption,
  summary: string,
  note: string | null,
  itemIds: string[],
  move: ChangeMove,
) => {
  const id = generateUuid();
  return {
    id,
    kind: 'moveChange',
    createdAt: Date.now(),
    effectiveFrom: null,
    itemIds,
    sealed: await sealJson(
      { summary, note, move } satisfies ChangeSealed,
      encryption,
    ),
  } satisfies ChangeDoc;
};

export interface MoveLeftoverInput {
  moveId: string;
  /** Null takes it from Free to Spend. */
  fromId: string | null;
  /** Null moves it to Free to Spend. */
  toId: string | null;
  cents: Cents;
  /** From, or to, outside the plan rather than Free to Spend. */
  isOutside: boolean;
  /** The two accounts a move between them changes; null for a move inside one account. */
  route: MoveRoute | null;
  /** What the source envelope has left as this device reads it; ignored when `fromId` is null. */
  leftCents: Cents;
  note: string | null;
  /** The change-log sentence for this move. */
  summary: string;
  /** What taking it back restores, kept on the log entry so History can offer the Undo. */
  undoText: string;
}

const getItemIds = (fromId: string | null, toId: string | null) =>
  [fromId, toId].filter((id): id is string => id !== null);

const isStopped = (item: Partial<PlanItemDoc> | undefined) =>
  item === undefined || (item.archivedAt ?? null) !== null;

/** Checks a move and seals it with its change entry; nothing is written. */
export async function sealMoveLeftover(
  encryption: RunwayEncryption,
  input: MoveLeftoverInput,
) {
  if (input.cents <= 0 || input.cents > MAX_PURCHASE_CENTS) {
    throw new Error('Enter how much to move.');
  }
  if (input.fromId !== null && input.cents > input.leftCents) {
    throw new Error('That is more than it has left.');
  }
  if (input.route !== null && input.isOutside) {
    throw new Error('A move between accounts stays inside the plan.');
  }
  if (
    input.route !== null &&
    input.route.fromAccountId === input.route.toAccountId
  ) {
    throw new Error('Pick another account.');
  }
  if (
    input.toId === input.fromId &&
    (input.fromId !== null || input.route === null)
  ) {
    throw new Error('Pick somewhere else to move it to.');
  }
  const date = todayAsUtcDate();
  const noteText = input.note === null || input.note === '' ? null : input.note;
  const [sealed, change] = await Promise.all([
    sealJson(
      {
        fromId: input.fromId,
        toId: input.toId,
        cents: input.cents,
        note: noteText,
        isOutside: input.isOutside,
        route: input.route,
      } satisfies TransferSealed,
      encryption,
    ),
    getChangeDoc(
      encryption,
      input.summary,
      noteText,
      getItemIds(input.fromId, input.toId),
      {
        moveId: input.moveId,
        bill: null,
        cost: null,
        date,
        fromId: input.fromId,
        toId: input.toId,
        cents: input.cents,
        note: noteText,
        isOutside: input.isOutside,
        route: input.route,
        undoText: input.undoText,
        isUndo: false,
      },
    ),
  ]);
  return { date, sealed, change };
}

export type SealedMove = Awaited<ReturnType<typeof sealMoveLeftover>>;

/** Throws when the plan has not started by the move's day. */
export function assertPlanStarted(
  plan: Partial<PlanDoc> | undefined,
  date: DateOnly,
) {
  if (plan?.startDate == null || plan.startDate > date) {
    throw new Error('Money can be moved once your plan has started.');
  }
}

/** Throws when a source item is archived or gone. */
export function assertSourceLive(item: Partial<PlanItemDoc> | undefined) {
  if (isStopped(item)) throw new Error('That one was archived.');
}

/** Writes a sealed move and its change entry inside a transaction that has read the plan; the ledger is marked. */
export function writeSealedMove(
  transaction: Transaction,
  uid: string,
  moveId: string,
  plan: Partial<PlanDoc> | undefined,
  { date, sealed, change }: SealedMove,
  refId: string | null,
) {
  markLedgerWrite(transaction, uid, plan, [date]);
  transaction.set(moveRef(uid, moveId), {
    id: moveId,
    kind: 'transfer',
    date,
    refId,
    reversesMoveId: null,
    createdAt: Date.now(),
    sealed,
  } satisfies MoveDoc);
  transaction.set(changeRef(uid, change.id), change);
}

/** Moves money from an envelope or goal to an envelope, another goal or Free to Spend; money on hand changes only for an `isOutside` move. Resolves with the day it is dated, so an Undo can name it. */
export async function moveLeftover(
  uid: string,
  encryption: RunwayEncryption,
  input: MoveLeftoverInput,
): Promise<DateOnly> {
  const sealedMove = await sealMoveLeftover(encryption, input);
  await runHeldTransaction(uid, async (transaction) => {
    const [plan, from, to, existing] = await Promise.all([
      transaction.get(planRef(uid)),
      input.fromId === null
        ? Promise.resolve(null)
        : transaction.get(itemRef(uid, input.fromId)),
      input.toId === null
        ? Promise.resolve(null)
        : transaction.get(itemRef(uid, input.toId)),
      transaction.get(moveRef(uid, input.moveId)),
    ]);
    if (existing.exists()) return;
    const data = plan.data() as Partial<PlanDoc> | undefined;
    assertPlanStarted(data, sealedMove.date);
    if (from !== null) {
      assertSourceLive(from.data() as Partial<PlanItemDoc> | undefined);
    }
    if (
      to !== null &&
      isStopped(to.data() as Partial<PlanItemDoc> | undefined)
    ) {
      throw new Error('That place was archived. Pick another.');
    }
    writeSealedMove(
      transaction,
      uid,
      input.moveId,
      data,
      sealedMove,
      input.fromId ?? input.toId,
    );
  });
  return sealedMove.date;
}

/** Several moves, and one more step when given, written together, all or none; a move already written is left as it is. Resolves with the day they are dated. */
export async function moveSeveral(
  uid: string,
  encryption: RunwayEncryption,
  inputs: readonly MoveLeftoverInput[],
  step?: TransactionStep,
): Promise<DateOnly> {
  const sealed = await Promise.all(
    inputs.map((input) => sealMoveLeftover(encryption, input)),
  );
  const itemIds = [
    ...new Set(inputs.flatMap(({ fromId, toId }) => getItemIds(fromId, toId))),
  ];
  await runHeldTransaction(uid, async (transaction) => {
    const [plan, items, existing, writeStep] = await Promise.all([
      transaction.get(planRef(uid)),
      Promise.all(itemIds.map((id) => transaction.get(itemRef(uid, id)))),
      Promise.all(
        inputs.map(({ moveId }) => transaction.get(moveRef(uid, moveId))),
      ),
      step?.(transaction),
    ]);
    const data = plan.data() as Partial<PlanDoc> | undefined;
    if (
      items.some((item) =>
        isStopped(item.data() as Partial<PlanItemDoc> | undefined),
      )
    ) {
      throw new Error('One of those was archived. Pick again.');
    }
    inputs.forEach((input, index) => {
      if (existing[index].exists()) return;
      assertPlanStarted(data, sealed[index].date);
      writeSealedMove(
        transaction,
        uid,
        input.moveId,
        data,
        sealed[index],
        input.fromId ?? input.toId,
      );
    });
    writeStep?.();
  });
  return sealed[0]?.date ?? todayAsUtcDate();
}

export type UndoTransferInput = Omit<ChangeMove, 'isUndo'>;

const sealUndo = async (
  encryption: RunwayEncryption,
  moved: UndoTransferInput,
) => {
  const [sealed, change] = await Promise.all([
    sealJson(
      {
        fromId: moved.fromId,
        toId: moved.toId,
        cents: moved.cents,
        note: moved.note,
        isOutside: moved.isOutside,
        route: moved.route
          ? {
              fromAccountId: moved.route.toAccountId,
              toAccountId: moved.route.fromAccountId,
            }
          : null,
      } satisfies TransferSealed,
      encryption,
    ),
    getChangeDoc(
      encryption,
      `${moved.undoText}.`,
      null,
      getItemIds(moved.fromId, moved.toId),
      { ...moved, isUndo: true },
    ),
  ]);
  return { id: getUndoTransferMoveId(moved.moveId), moved, sealed, change };
};

/** Takes moves of money back, and does one more step when given, all or none: each appends a move that names it and the move itself stays in the ledger. */
export async function undoSeveral(
  uid: string,
  encryption: RunwayEncryption,
  moves: readonly UndoTransferInput[],
  step?: TransactionStep,
): Promise<void> {
  const undos = await Promise.all(
    moves.map((moved) => sealUndo(encryption, moved)),
  );
  await runHeldTransaction(uid, async (transaction) => {
    const [plan, existing, writeStep] = await Promise.all([
      transaction.get(planRef(uid)),
      Promise.all(undos.map(({ id }) => transaction.get(moveRef(uid, id)))),
      step?.(transaction),
    ]);
    const open = undos.filter((_, index) => !existing[index].exists());
    if (open.length > 0) {
      markLedgerWrite(
        transaction,
        uid,
        plan.data(),
        open.map(({ moved }) => moved.date),
      );
    }
    open.forEach(({ id, moved, sealed, change }) => {
      transaction.set(moveRef(uid, id), {
        id,
        kind: 'transfer',
        date: moved.date,
        refId: moved.fromId ?? moved.toId,
        reversesMoveId: moved.moveId,
        createdAt: Date.now(),
        sealed,
      } satisfies MoveDoc);
      transaction.set(changeRef(uid, change.id), change);
    });
    writeStep?.();
  });
}

/** Takes one move of money back. */
export const undoTransfer = (
  uid: string,
  encryption: RunwayEncryption,
  moved: UndoTransferInput,
): Promise<void> => undoSeveral(uid, encryption, [moved]);
