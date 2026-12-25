import { store } from '@/store';
import { runHeldTransaction } from '@apps/runway/store/actions/heldTransaction';
import { patchHeld } from '@apps/runway/store/runwaySlice';
import {
  arrayRemove,
  arrayUnion,
  doc,
  updateDoc,
  type Transaction,
} from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { generateUuid } from '@/utils/idUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { PAID_HISTORY_WORDS } from '@apps/runway/constants';
import {
  describeAutoMark,
  toMarkPayload,
  toPaymentChangeSealed,
} from '@apps/runway/engine/autoPayWrite';
import { getPaidMoveId, getUndoMoveId } from '@apps/runway/engine/progress';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { sealJson } from '@apps/runway/security';
import { selectOpenDay } from '@apps/runway/store/selectors/runwaySelectors';
import { getHandTicks, getRestoredTicks } from '@apps/runway/utils/handTicks';
import {
  getLedgerMark,
  markLedgerWrite,
} from '@apps/runway/store/actions/closingActions';
import type {
  AutoPaidMark,
  BillPaidSealed,
  ChangeDoc,
  ChangeSealed,
  StartHolding,
  StartSealed,
  Cents,
  DateOnly,
  IncomeDayDoc,
  MoveDoc,
  MoveNoteDraft,
  MoveNotesSealed,
  PlanDoc,
  RunwayEncryption,
  WrittenPaidMark,
} from '@apps/runway/types';
import { MAX_DONE_LINE_IDS } from '@apps/runway/engine/engineConstants';
import type { DayTickLists } from '@apps/runway/engine/moveDone';

export const moveRef = (uid: string, moveId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'moves', moveId);

export interface MarkBillPaidInput {
  billId: string;
  /** The due date of the payment being paid. */
  dueOn: DateOnly;
  amountCents: Cents;
  /** What was set aside for it already; the rest comes out of Free to Spend. */
  fundedCents: Cents;
  paidOn: DateOnly;
  /** The card it is charged to; null when it is paid in cash. */
  cardId: string | null;
  /** How many times this payment has been marked before, undone marks included. */
  marks: number;
  /** Set when the app writes the mark itself for a bill that pays itself; left out for a mark the person makes. */
  auto?: AutoPaidMark | null;
  /** The History line, when the mark was made for a reason other than autopay. */
  summary?: string | null;
}

export const changeRef = (uid: string, changeId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId);

/** The History entry for one payment marked paid or taken back, which carries what its Undo needs. */
export async function getPaymentChange(
  encryption: RunwayEncryption,
  paid: WrittenPaidMark,
  billName: string,
  isUndo: boolean,
  /** Replaces the usual sentence of a mark (an automatic one, a corrected one). */
  summary: string | null = null,
) {
  const id = generateUuid();
  return {
    id,
    kind: 'paymentChange',
    createdAt: Date.now(),
    effectiveFrom: null,
    itemIds: [paid.billId],
    sealed: await sealJson(
      toPaymentChangeSealed(
        paid,
        billName,
        isUndo,
        summary ??
          PAID_HISTORY_WORDS.summary(
            billName,
            formatDateOrdinalUTC(paid.dueOn),
            formatCents(paid.amountCents),
          ),
      ),
      encryption,
    ),
  } satisfies ChangeDoc;
}

/** How many earlier marks of one payment are looked past when a mark was undone, which the device may not have loaded. */
const MAX_MARK_PROBES = 12;

/** The id of the first mark of a payment, from the `marks`th on, that is free or whose earlier mark was undone; null when a live mark is in the way. */
export async function findOpenMarkId(
  transaction: Transaction,
  uid: string,
  billId: string,
  dueOn: DateOnly,
  marks: number,
  from: number = marks,
): Promise<string | null> {
  if (marks >= from + MAX_MARK_PROBES) {
    throw new Error(
      'This payment was marked and taken back too many times. Open the bill to change it.',
    );
  }
  const id = getPaidMoveId(billId, dueOn, marks);
  const existing = await transaction.get(moveRef(uid, id));
  if (!existing.exists()) return id;
  const undone = await transaction.get(moveRef(uid, getUndoMoveId(id)));
  return undone.exists()
    ? findOpenMarkId(transaction, uid, billId, dueOn, marks + 1, from)
    : null;
}

/**
 * Records a bill as paid, ahead of its due date or on it. The move's id names the bill, the due date
 * and which mark it is: a mark is skipped past when it exists and was undone, so a payment from a month
 * the device has not loaded can be marked again, and a second tap on one that is paid writes nothing.
 */
export async function markBillPaid(
  uid: string,
  encryption: RunwayEncryption,
  input: MarkBillPaidInput & { billName: string },
): Promise<WrittenPaidMark | null> {
  const payload: BillPaidSealed = toMarkPayload({
    ...input,
    auto: input.auto ?? null,
  });
  const sealed = await sealJson(payload, encryption);
  const ref = doc(db, 'apps', 'runway', 'plans', uid);
  const written = await runHeldTransaction(uid, async (transaction) => {
    const plan = await transaction.get(ref);
    const id = await findOpenMarkId(
      transaction,
      uid,
      input.billId,
      input.dueOn,
      input.marks,
    );
    if (id === null) return null;
    const mark: WrittenPaidMark = {
      moveId: id,
      billId: input.billId,
      dueOn: input.dueOn,
      ...payload,
    };
    const change = await getPaymentChange(
      encryption,
      mark,
      input.billName,
      false,
      input.summary ??
        (input.auto
          ? describeAutoMark(
              input.billName,
              input.dueOn,
              formatCents(input.amountCents),
            )
          : null),
    );
    markLedgerWrite(transaction, uid, plan.data(), [input.dueOn]);
    transaction.set(moveRef(uid, id), {
      id,
      kind: 'billPaid',
      date: input.dueOn,
      refId: input.billId,
      reversesMoveId: null,
      createdAt: Date.now(),
      sealed,
    } satisfies MoveDoc);
    transaction.set(changeRef(uid, change.id), change);
    return mark;
  });
  return written;
}

/** Undoes a paid mark by appending a move that names it; the mark itself stays in the ledger. */
export async function undoBillPaid(
  uid: string,
  encryption: RunwayEncryption,
  paid: {
    moveId: string;
    billId: string;
    dueOn: DateOnly;
  } & BillPaidSealed,
  billName: string,
): Promise<boolean> {
  const id = getUndoMoveId(paid.moveId);
  const sealed = await sealJson(
    {
      amountCents: paid.amountCents,
      paidOn: paid.paidOn,
      fromFreeCents: paid.fromFreeCents,
      cardId: paid.cardId ?? null,
    } satisfies BillPaidSealed,
    encryption,
  );
  const ref = moveRef(uid, id);
  const isWritten = await runHeldTransaction(uid, async (transaction) => {
    const [existing, plan] = await Promise.all([
      transaction.get(ref),
      transaction.get(doc(db, 'apps', 'runway', 'plans', uid)),
    ]);
    if (existing.exists()) return false;
    const change = await getPaymentChange(encryption, paid, billName, true);
    markLedgerWrite(transaction, uid, plan.data(), [paid.dueOn]);
    transaction.set(ref, {
      id,
      kind: 'billPaid',
      date: paid.dueOn,
      refId: paid.billId,
      reversesMoveId: paid.moveId,
      createdAt: Date.now(),
      sealed,
    } satisfies MoveDoc);
    transaction.set(changeRef(uid, change.id), change);
    return true;
  });
  return isWritten;
}

/** Bills one transaction marks or unmarks at most, so its rule reads stay under the limit for one request. */
const BILLS_PER_TRANSACTION = 5;

const toChunks = <T>(list: readonly T[]): T[][] =>
  Array.from(
    { length: Math.ceil(list.length / BILLS_PER_TRANSACTION) },
    (_, index) =>
      list.slice(
        index * BILLS_PER_TRANSACTION,
        (index + 1) * BILLS_PER_TRANSACTION,
      ),
  );

const dayRef = (uid: string, dayId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'days', dayId);

/** Checklist lines a bulk mark ticks by hand, with the day's tick lists as they stood before it. */
export interface DayTickLines {
  dayId: string;
  lineIds: readonly string[];
  stood: DayTickLists;
}

// The day is read and its lists written whole, rather than with `arrayUnion`, so the change can be shown before the server answers.
const readTickLists = async (
  transaction: Transaction,
  uid: string,
  lines: DayTickLines | null,
): Promise<DayTickLists | null> => {
  if (lines === null || lines.lineIds.length === 0) return null;
  const day = await transaction.get(dayRef(uid, lines.dayId));
  if (!day.exists()) return null;
  const data = day.data() as Partial<IncomeDayDoc>;
  return {
    doneLineIds: data.doneLineIds ?? [],
    handDoneLineIds: data.handDoneLineIds ?? [],
    handUndoneLineIds: data.handUndoneLineIds ?? [],
  };
};

/**
 * Marks several payments paid at once, a transaction per few bills that re-reads each payment's marks
 * and skips one already paid, and ticks the checklist lines in the first. Returns the marks it wrote,
 * so an Undo can take back exactly those.
 */
/** A later chunk of a bulk mark failed after earlier chunks were written; `written` holds what did land. */
export class PartlyMarkedError extends Error {
  constructor(
    readonly written: WrittenPaidMark[],
    readonly cause: unknown,
  ) {
    super('Some bills were marked paid before a later write failed.');
  }
}

const runChunk = async <T>(
  before: WrittenPaidMark[],
  write: () => Promise<T>,
): Promise<T> => {
  try {
    const result = await write();
    return result;
  } catch (chunkError) {
    if (before.length === 0) throw chunkError;
    throw new PartlyMarkedError(before, chunkError);
  }
};

export async function markBillsPaid(
  uid: string,
  encryption: RunwayEncryption,
  inputs: readonly MarkBillPaidInput[],
  lines: DayTickLines | null,
): Promise<WrittenPaidMark[]> {
  const payloads = await Promise.all(
    inputs.map(async (input) => {
      const payload: BillPaidSealed = toMarkPayload({ ...input, auto: null });
      const sealed = await sealJson(payload, encryption);
      return { input, payload, sealed };
    }),
  );
  const planDoc = doc(db, 'apps', 'runway', 'plans', uid);
  const chunks = payloads.length === 0 ? [[]] : toChunks(payloads);
  const written = await chunks.reduce<Promise<WrittenPaidMark[]>>(
    async (previous, chunk, chunkIndex) => {
      const before = await previous;
      const wrote = await runChunk(before, () =>
        runHeldTransaction(uid, async (transaction) => {
          const plan = await transaction.get(planDoc);
          const ticks = await readTickLists(
            transaction,
            uid,
            chunkIndex === 0 ? lines : null,
          );
          const findOpenMark = async (
            input: MarkBillPaidInput,
            marks: number,
          ): Promise<string | null> => {
            if (marks >= input.marks + MAX_MARK_PROBES) return null;
            const id = getPaidMoveId(input.billId, input.dueOn, marks);
            const existing = await transaction.get(moveRef(uid, id));
            if (!existing.exists()) return id;
            const undone = await transaction.get(
              moveRef(uid, getUndoMoveId(id)),
            );
            return undone.exists() ? findOpenMark(input, marks + 1) : null;
          };
          const ids = await chunk.reduce<Promise<(string | null)[]>>(
            async (found, entry) => [
              ...(await found),
              await findOpenMark(entry.input, entry.input.marks),
            ],
            Promise.resolve([]),
          );
          const open = chunk.flatMap((entry, index) => {
            const id = ids[index];
            return id === null ? [] : [{ ...entry, id }];
          });
          if (open.length > 0) {
            markLedgerWrite(
              transaction,
              uid,
              plan.data(),
              open.map((entry) => entry.input.dueOn),
            );
          }
          open.forEach((entry) =>
            transaction.set(moveRef(uid, entry.id), {
              id: entry.id,
              kind: 'billPaid',
              date: entry.input.dueOn,
              refId: entry.input.billId,
              reversesMoveId: null,
              createdAt: Date.now(),
              sealed: entry.sealed,
            } satisfies MoveDoc),
          );
          if (ticks !== null && lines !== null) {
            transaction.update(
              dayRef(uid, lines.dayId),
              getHandTicks(ticks, lines.lineIds, true),
            );
          }
          return open.map((entry): WrittenPaidMark => ({
            moveId: entry.id,
            billId: entry.input.billId,
            dueOn: entry.input.dueOn,
            ...entry.payload,
          }));
        }),
      );
      return [...before, ...wrote];
    },
    Promise.resolve([]),
  );
  return written;
}

/** Takes back marks one act wrote, skipping any already taken back, and unticks the lines it ticked. Returns how many it took back. */
export async function undoBillsPaid(
  uid: string,
  encryption: RunwayEncryption,
  marks: readonly WrittenPaidMark[],
  lines: DayTickLines | null,
): Promise<number> {
  const sealedMarks = await Promise.all(
    marks.map(async (paid) => ({
      paid,
      sealed: await sealJson(
        {
          amountCents: paid.amountCents,
          paidOn: paid.paidOn,
          fromFreeCents: paid.fromFreeCents,
          cardId: paid.cardId ?? null,
        } satisfies BillPaidSealed,
        encryption,
      ),
    })),
  );
  const planDoc = doc(db, 'apps', 'runway', 'plans', uid);
  const chunks = sealedMarks.length === 0 ? [[]] : toChunks(sealedMarks);
  const count = await chunks.reduce<Promise<number>>(
    async (previous, chunk, chunkIndex) => {
      const before = await previous;
      const undone = await runHeldTransaction(uid, async (transaction) => {
        const plan = await transaction.get(planDoc);
        const ticks = await readTickLists(
          transaction,
          uid,
          chunkIndex === 0 ? lines : null,
        );
        const existing = await Promise.all(
          chunk.map((entry) =>
            transaction.get(moveRef(uid, getUndoMoveId(entry.paid.moveId))),
          ),
        );
        const open = chunk.filter((_, index) => !existing[index].exists());
        if (open.length > 0) {
          markLedgerWrite(
            transaction,
            uid,
            plan.data(),
            open.map((entry) => entry.paid.dueOn),
          );
        }
        open.forEach((entry) => {
          const id = getUndoMoveId(entry.paid.moveId);
          transaction.set(moveRef(uid, id), {
            id,
            kind: 'billPaid',
            date: entry.paid.dueOn,
            refId: entry.paid.billId,
            reversesMoveId: entry.paid.moveId,
            createdAt: Date.now(),
            sealed: entry.sealed,
          } satisfies MoveDoc);
        });
        if (ticks !== null && lines !== null) {
          transaction.update(
            dayRef(uid, lines.dayId),
            getRestoredTicks(ticks, lines.lineIds, lines.stood),
          );
        }
        return open.length;
      });
      return before + undone;
    },
    Promise.resolve(0),
  );
  return count;
}

/** The sealed notes of a day once `isDone` lines gain `added` and unticked lines lose theirs; null when nothing about them changes. */
async function sealMoveNotes(
  uid: string,
  dayId: string,
  lineIds: readonly string[],
  isDone: boolean,
  added: Record<string, MoveNoteDraft> | undefined,
) {
  const known = selectOpenDay(store.getState(), dayId)?.moveNotes ?? {};
  const unticked = new Set(lineIds);
  const tickedAt = Date.now();
  const next = isDone
    ? {
        ...known,
        ...Object.fromEntries(
          Object.entries(added ?? {}).map(([id, note]) => [
            id,
            { ...note, tickedAt },
          ]),
        ),
      }
    : Object.fromEntries(
        Object.entries(known).filter(([id]) => !unticked.has(id)),
      );
  const isChanged = isDone
    ? added !== undefined && Object.keys(added).length > 0
    : Object.keys(next).length !== Object.keys(known).length;
  if (!isChanged) return null;
  const encryption = await getRunwayEncryption(uid);
  return {
    notes: next,
    sealed: await sealJson<MoveNotesSealed>({ notes: next }, encryption),
  };
}

const dayQueues = new Map<string, Promise<unknown>>();

// Sealing can wait on the key, so without this a later tap's write overtakes an earlier one's.
const inDayOrder = <T>(
  uid: string,
  dayId: string,
  step: () => Promise<T>,
): Promise<T> => {
  const key = `${uid}/${dayId}`;
  const result = (dayQueues.get(key) ?? Promise.resolve()).then(step);
  dayQueues.set(
    key,
    result.catch(() => undefined),
  );
  return result;
};

const readShownTicks = (dayId: string) => {
  const day = selectOpenDay(store.getState(), dayId);
  return {
    doneLineIds: day?.doneLineIds ?? [],
    handDoneLineIds: day?.handDoneLineIds ?? [],
    handUndoneLineIds: day?.handUndoneLineIds ?? [],
  };
};

/** Ticks or unticks lines on a confirmed day's checklist by hand, sealing a note of what each ticked move was alongside. Field-scoped, so another device's tick is never overwritten. */
export async function setLinesDone(
  uid: string,
  dayId: string,
  lineIds: readonly string[],
  isDone: boolean,
  current: DayTickLists,
  notes?: Record<string, MoveNoteDraft>,
): Promise<void> {
  const next = getHandTicks(current, lineIds, isDone);
  if (isDone && next.doneLineIds.length > MAX_DONE_LINE_IDS) {
    throw new Error('This checklist is full. Untick an item first.');
  }
  // The server's answer is wrapped, so the next step in the day's queue doesn't wait for it.
  const { sent, sealedNotes, knownNotes } = await inDayOrder(
    uid,
    dayId,
    async () => {
      const sealedNotes = await sealMoveNotes(
        uid,
        dayId,
        lineIds,
        isDone,
        notes,
      );
      const knownNotes = selectOpenDay(store.getState(), dayId)?.moveNotes;
      store.dispatch(
        patchHeld({
          kind: 'days',
          id: dayId,
          fields: {
            ...getHandTicks(readShownTicks(dayId), lineIds, isDone),
            ...(sealedNotes ? { moveNotes: sealedNotes.notes } : {}),
          },
        }),
      );
      const add = arrayUnion(...lineIds);
      const drop = arrayRemove(...lineIds);
      const sent = updateDoc(dayRef(uid, dayId), {
        doneLineIds: isDone ? add : drop,
        handDoneLineIds: isDone ? add : drop,
        handUndoneLineIds: isDone ? drop : add,
        ...(sealedNotes ? { moveNotes: sealedNotes.sealed } : {}),
      });
      return { sent, sealedNotes, knownNotes };
    },
  );
  try {
    await sent;
  } catch (error) {
    const shown = store
      .getState()
      .runway.held.days.filter((hold) => hold.id === dayId)
      .at(-1)?.item;
    if (shown) {
      store.dispatch(
        patchHeld({
          kind: 'days',
          id: dayId,
          fields: {
            ...getRestoredTicks(shown, lineIds, current),
            ...(sealedNotes && knownNotes ? { moveNotes: knownNotes } : {}),
          },
        }),
      );
    }
    throw error;
  }
}

/** Takes back one line's hand tick, leaving it in each list only where `stood` had it, so it can still tick itself. */
export async function restoreLineTick(
  uid: string,
  dayId: string,
  lineId: string,
  stood: DayTickLists,
): Promise<void> {
  const { sent, shown, knownNotes } = await inDayOrder(uid, dayId, async () => {
    const sealedNotes = await sealMoveNotes(
      uid,
      dayId,
      [lineId],
      false,
      undefined,
    );
    const knownNotes = selectOpenDay(store.getState(), dayId)?.moveNotes;
    const shown = readShownTicks(dayId);
    store.dispatch(
      patchHeld({
        kind: 'days',
        id: dayId,
        fields: {
          ...getRestoredTicks(shown, [lineId], stood),
          ...(sealedNotes ? { moveNotes: sealedNotes.notes } : {}),
        },
      }),
    );
    const restore = (key: keyof DayTickLists) =>
      stood[key].includes(lineId) ? arrayUnion(lineId) : arrayRemove(lineId);
    // Not a transaction: it must queue behind a tick still waiting to send.
    const sent = updateDoc(dayRef(uid, dayId), {
      doneLineIds: restore('doneLineIds'),
      handDoneLineIds: restore('handDoneLineIds'),
      handUndoneLineIds: restore('handUndoneLineIds'),
      ...(sealedNotes ? { moveNotes: sealedNotes.sealed } : {}),
    });
    return { sent, shown, knownNotes };
  });
  try {
    await sent;
  } catch (error) {
    store.dispatch(
      patchHeld({
        kind: 'days',
        id: dayId,
        fields: {
          ...shown,
          ...(knownNotes ? { moveNotes: knownNotes } : {}),
        },
      }),
    );
    throw error;
  }
}

export interface StartHoldingInput {
  holding: StartHolding;
  /** The goal or bill; null for the money on hand. */
  refId: string | null;
  amountCents: Cents;
}

/** The id of a starting holding written at `createdAt`; a later run writes new ones and the latest counts. */
export const getStartMoveId = (refId: string | null, createdAt: number) =>
  `start_${refId ?? 'money'}_${createdAt}`;

/**
 * Records where things stand on the starting day: the date, one `start` move per holding and one
 * `start` change, in a single transaction that reads the plan, so a changed starting day marks every
 * closing stale. Rerunning it appends newer moves; nothing earlier is edited.
 */
export async function recordStart(
  uid: string,
  encryption: RunwayEncryption,
  startDate: DateOnly,
  holdings: readonly StartHoldingInput[],
): Promise<void> {
  const now = Date.now();
  const changeId = generateUuid();
  const [changeSealed, ...sealedMoves] = await Promise.all([
    sealJson(
      {
        summary: `Started from ${formatDateOrdinalUTC(startDate)}.`,
      } satisfies ChangeSealed,
      encryption,
    ),
    ...holdings.map((entry) =>
      sealJson(
        {
          amountCents: entry.amountCents,
          holding: entry.holding,
        } satisfies StartSealed,
        encryption,
      ),
    ),
  ]);
  const ref = doc(db, 'apps', 'runway', 'plans', uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const plan = snapshot.data() as Partial<PlanDoc> | undefined;
    const before = plan?.startDate ?? null;
    const mark = getLedgerMark(
      plan,
      before === startDate ? [] : [before, startDate],
    );
    transaction.update(ref, { startDate, updatedAt: now, ...mark });
    transaction.set(
      doc(db, 'apps', 'runway', 'plans', uid, 'changes', changeId),
      {
        id: changeId,
        kind: 'start',
        createdAt: now,
        effectiveFrom: startDate,
        itemIds: [],
        sealed: changeSealed,
      } satisfies ChangeDoc,
    );
    holdings.forEach((entry, index) => {
      const id = getStartMoveId(entry.refId, now);
      transaction.set(moveRef(uid, id), {
        id,
        kind: 'start',
        date: startDate,
        refId: entry.refId,
        reversesMoveId: null,
        createdAt: now,
        sealed: sealedMoves[index],
      } satisfies MoveDoc);
    });
  });
}

/**
 * Records what one goal or bill holds on the plan's starting day, for an item added after that day.
 * It writes a single `start` move and leaves the starting day, and every other holding, as they are.
 * Resolves false when the plan's starting day is no longer the one given, so nothing was written.
 */
export async function recordHolding(
  uid: string,
  encryption: RunwayEncryption,
  startDate: DateOnly,
  holding: StartHoldingInput,
): Promise<boolean> {
  const now = Date.now();
  const sealed = await sealJson(
    {
      amountCents: holding.amountCents,
      holding: holding.holding,
    } satisfies StartSealed,
    encryption,
  );
  const ref = doc(db, 'apps', 'runway', 'plans', uid);
  const isWritten = await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const plan = snapshot.data() as Partial<PlanDoc> | undefined;
    if ((plan?.startDate ?? null) !== startDate) return false;
    markLedgerWrite(transaction, uid, plan, [startDate]);
    const id = getStartMoveId(holding.refId, now);
    transaction.set(moveRef(uid, id), {
      id,
      kind: 'start',
      date: startDate,
      refId: holding.refId,
      reversesMoveId: null,
      createdAt: now,
      sealed,
    } satisfies MoveDoc);
    return true;
  });
  return isWritten;
}
