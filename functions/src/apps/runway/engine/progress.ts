// Generated from src/apps/runway/engine/progress.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  AutoPaidMark,
  Cents,
  DateOnly,
  OpenMove,
  OpenRecord,
} from '../runwayTypes.js';

import { START_DAY_KEY } from './engineConstants.js';

import { getEffectiveSplit, getEffectiveSplits } from './correct.js';
import { toDayStamp } from './dates.js';
import type { CostPaidEntry } from './horizon.js';

/** What a confirmed day set aside for a bill. */
export interface FundedDay {
  dayKey: string;
  on: DateOnly;
  cents: Cents;
  /** Money moved into the bill rather than set aside by a pay: it is not a funded day, and what one payment leaves over carries to the next. */
  isMoved?: boolean;
}

/** A payment the person marked paid and has not undone. */
export interface PaidPayment {
  moveId: string;
  dueOn: DateOnly;
  amountCents: Cents;
  paidOn: DateOnly;
  fromFreeCents: Cents;
  /** The card it was charged to; null when it was paid in cash. */
  cardId: string | null;
  /** Set when the app wrote the mark for a bill that pays itself; missing or null for one the person made. */
  auto?: AutoPaidMark | null;
}

/** A card payment not undone. */
export interface CardPaid {
  moveId: string;
  on: DateOnly;
  cents: Cents;
}

/** Everything confirmed records and moves say about one bill, or about the payments a Horizon item's costs have had marked paid. */
export interface BillProgressInput {
  funded: FundedDay[];
  paid: PaidPayment[];
  /** The plan's starting day, beside money a bill holds: a payment due before it is never late. */
  startDate?: DateOnly;
  /** A Horizon item's paid payments; missing for a bill. */
  costPaid?: CostPaidEntry[];
  /** The confirmed days that gave back a Horizon item's fronted payment; missing when none did. */
  repaid?: { costId: string; on: DateOnly }[];
  /** Built for one step of a lookahead, so a plan worked out from it is not worth keeping. */
  isOneStep?: boolean;
}

export const NO_PROGRESS: BillProgressInput = { funded: [], paid: [] };

/** The id of the nth time a payment is marked paid: the first is `paid_<bill>_<due>`, a mark after an undo adds `_<n>`. */
export function getPaidMoveId(billId: string, dueOn: DateOnly, marks: number) {
  const base = `paid_${billId}_${toDayStamp(dueOn)}`;
  const result = marks === 0 ? base : `${base}_${marks + 1}`;
  return result;
}

/** The id of the nth mark of a Horizon cost's payment: `paid_<itemId>_<costId>_<due yyyymmdd>`, then `_<n>` after an undo. */
export const getCostPaidMoveId = (
  itemId: string,
  costId: string,
  dueOn: DateOnly,
  marks: number,
) => getPaidMoveId(`${itemId}_${costId}`, dueOn, marks);

/** Undoing a mark names the move it reverses, so a second undo of it is the same id. */
export const getUndoMoveId = (paidMoveId: string) => `unpaid_${paidMoveId}`;

/** What each goal or bill held on the starting day: the latest start move for it on that day, and none while no start is recorded. */
export function collectStarted(
  moves: readonly OpenMove[],
  startDate: DateOnly | null,
): { money: Cents | null; byItem: Record<string, Cents> } {
  const latest = new Map<string, Extract<OpenMove, { kind: 'start' }>>();
  moves.forEach((move) => {
    if (move.kind !== 'start' || startDate === null || move.date !== startDate)
      return;
    const key = move.refId ?? '';
    const held = latest.get(key);
    if (!held || move.createdAt >= held.createdAt) latest.set(key, move);
  });
  const money = latest.get('')?.payload.amountCents ?? null;
  const byItem = Object.fromEntries(
    [...latest.entries()]
      .filter(([key]) => key !== '')
      .map(([key, move]) => [key, move.payload.amountCents]),
  );
  return { money, byItem };
}

/** Each bill's paid payments: the `billPaid` moves that no later move reverses. */
export function collectPaid(
  moves: readonly OpenMove[],
): Record<string, PaidPayment[]> {
  const reversed = new Set(
    moves.flatMap((move) => (move.reversesMoveId ? [move.reversesMoveId] : [])),
  );
  const inMadeOrder = [...moves].sort((a, b) => a.createdAt - b.createdAt);
  const result = inMadeOrder.reduce<Record<string, PaidPayment[]>>(
    (acc, move) => {
      if (move.kind !== 'billPaid' || move.reversesMoveId || !move.refId)
        return acc;
      if (reversed.has(move.id)) return acc;
      (acc[move.refId] ??= []).push({
        moveId: move.id,
        dueOn: move.date,
        amountCents: move.payload.amountCents,
        paidOn: move.payload.paidOn,
        fromFreeCents: move.payload.fromFreeCents,
        cardId: move.payload.cardId ?? null,
        ...(move.payload.auto ? { auto: move.payload.auto } : {}),
      });
      return acc;
    },
    {},
  );
  return result;
}

/** Each Horizon item's paid payments: the `costPaid` moves that no later move reverses. */
export function collectCostPaid(
  moves: readonly OpenMove[],
): Record<string, CostPaidEntry[]> {
  const reversed = new Set(
    moves.flatMap((move) => (move.reversesMoveId ? [move.reversesMoveId] : [])),
  );
  const result = moves.reduce<Record<string, CostPaidEntry[]>>((acc, move) => {
    if (move.kind !== 'costPaid' || move.reversesMoveId || !move.refId)
      return acc;
    if (reversed.has(move.id)) return acc;
    (acc[move.refId] ??= []).push({
      moveId: move.id,
      ...move.payload,
      fromGoalCents: move.payload.fromGoalCents ?? 0,
      goalId: move.payload.goalId ?? null,
      isPart: move.payload.isPart ?? false,
      closesParts: move.payload.closesParts ?? false,
    });
    return acc;
  }, {});
  return result;
}

/** The confirmed days' latest lines that give back to Free to Spend for a Horizon item's fronted payment, by item id, each with the day's date. */
export function collectRepaid(
  records: readonly OpenRecord[],
  onByDay: ReadonlyMap<string, DateOnly>,
): Record<string, { costId: string; on: DateOnly }[]> {
  const byDay = records.reduce<Map<string, OpenRecord[]>>((acc, record) => {
    acc.set(record.dayId, [...(acc.get(record.dayId) ?? []), record]);
    return acc;
  }, new Map());
  const result = [...byDay.entries()]
    .flatMap(([dayId, group]) => {
      const on = onByDay.get(dayId);
      return on === undefined
        ? []
        : (getEffectiveSplit(group)?.lines ?? []).flatMap((line) =>
            line.repaysFree && line.costId !== null
              ? [{ itemId: line.itemId, costId: line.costId, on }]
              : [],
          );
    })
    .reduce<Record<string, { costId: string; on: DateOnly }[]>>(
      (acc, { itemId, costId, on }) => {
        (acc[itemId] ??= []).push({ costId, on });
        return acc;
      },
      {},
    );
  return result;
}

/** Each card's payments: the `cardPayment` moves that no later move reverses. */
export function collectCardPaid(
  moves: readonly OpenMove[],
): Record<string, CardPaid[]> {
  const reversed = new Set(
    moves.flatMap((move) => (move.reversesMoveId ? [move.reversesMoveId] : [])),
  );
  const result = moves.reduce<Record<string, CardPaid[]>>((acc, move) => {
    if (move.kind !== 'cardPayment' || move.reversesMoveId || !move.refId)
      return acc;
    if (reversed.has(move.id)) return acc;
    (acc[move.refId] ??= []).push({
      moveId: move.id,
      on: move.date,
      cents: move.payload.amountCents,
    });
    return acc;
  }, {});
  return result;
}

/** One transfer that no later move reverses and that is not dated before the starting day; a move of Free to Spend between two accounts changes no item and is left out. */
export interface TransferEntry {
  moveId: string;
  on: DateOnly;
  /** Null is Free to Spend. */
  fromId: string | null;
  /** Null is Free to Spend. */
  toId: string | null;
  cents: Cents;
  /** Money that came from, or went to, outside the plan. */
  isOutside: boolean;
}

export function collectTransferEntries(
  moves: readonly OpenMove[],
  startDate: DateOnly | null,
): TransferEntry[] {
  const reversed = new Set(
    moves.flatMap((move) => (move.reversesMoveId ? [move.reversesMoveId] : [])),
  );
  // In the order made, not the order read.
  return [...moves]
    .sort((a, b) => a.createdAt - b.createdAt)
    .flatMap((move) =>
      move.kind !== 'transfer' ||
      move.reversesMoveId ||
      reversed.has(move.id) ||
      startDate === null ||
      move.date < startDate ||
      (move.payload.fromId === null && move.payload.toId === null)
        ? []
        : [
            {
              moveId: move.id,
              on: move.date,
              fromId: move.payload.fromId,
              toId: move.payload.toId,
              cents: move.payload.cents,
              isOutside: move.payload.isOutside === true,
            },
          ],
    );
}

/** What outside transfers added to (positive) or took from (negative) the money on hand. */
export const sumOutsideTransfers = (entries: readonly TransferEntry[]): Cents =>
  entries.reduce(
    (sum, entry) =>
      !entry.isOutside
        ? sum
        : sum +
          (entry.toId !== null ? entry.cents : 0) -
          (entry.fromId !== null ? entry.cents : 0),
    0,
  );

/** What a transfer of `cents` out on `on` leaves of a list of money set aside: the latest money in on or before that day goes first, whatever brought it in. */
const takeOut = (
  list: readonly FundedDay[],
  on: DateOnly,
  cents: Cents,
): FundedDay[] => {
  const taken = list
    .map((day, index) => ({ day, index }))
    .filter(({ day }) => day.on <= on && day.cents > 0)
    .sort((a, b) => a.day.on - b.day.on || a.index - b.index)
    .reduceRight<{ owed: Cents; byIndex: Record<number, Cents> }>(
      ({ owed, byIndex }, { day, index }) => {
        const took = Math.min(owed, day.cents);
        return {
          owed: owed - took,
          byIndex: took > 0 ? { ...byIndex, [index]: took } : byIndex,
        };
      },
      { owed: cents, byIndex: {} },
    ).byIndex;
  return list.flatMap((day, index) => {
    const took = taken[index] ?? 0;
    if (took === 0) return [day];
    return day.cents > took ? [{ ...day, cents: day.cents - took }] : [];
  });
};

/**
 * The money set aside in each item: `held` (its starting amount and confirmed days) and the money moved
 * into it, counted from the day it moved, less what a later transfer out of that item took back (the
 * latest money in before it goes first, a pay's included, so lowering a bill lowers what it holds).
 */
// A day's additions come before its removals: each move's time is its device's clock, which may be wrong.
export function collectMovedIn(
  entries: readonly TransferEntry[],
  held: Readonly<Record<string, readonly FundedDay[]>> = {},
): Record<string, FundedDay[]> {
  const steps = entries
    .filter((entry) => entry.cents > 0)
    .flatMap((entry) => [
      ...(entry.toId === null
        ? []
        : [{ entry, itemId: entry.toId, isRemoval: false }]),
      ...(entry.fromId === null
        ? []
        : [{ entry, itemId: entry.fromId, isRemoval: true }]),
    ])
    .sort(
      (a, b) =>
        a.entry.on - b.entry.on || Number(a.isRemoval) - Number(b.isRemoval),
    );
  const days = steps.reduce<Record<string, FundedDay[]>>(
    (acc, { entry, itemId, isRemoval }) => {
      if (!isRemoval) {
        acc[itemId] = [
          ...(acc[itemId] ?? []),
          {
            dayKey: `moved_${entry.moveId}`,
            on: entry.on,
            cents: entry.cents,
            isMoved: true,
          },
        ];
      } else if (acc[itemId] !== undefined) {
        acc[itemId] = takeOut(acc[itemId], entry.on, entry.cents);
      }
      return acc;
    },
    Object.fromEntries(
      Object.entries(held).map(([id, list]) => [id, [...list]]),
    ),
  );
  return Object.fromEntries(
    Object.entries(days).filter(([, list]) => list.length > 0),
  );
}

/** What transfers added to (positive) or took from (negative) each item. */
export function sumTransfers(
  entries: readonly TransferEntry[],
): Record<string, Cents> {
  return entries.reduce<Record<string, Cents>>((sums, entry) => {
    if (entry.fromId !== null) {
      sums[entry.fromId] = (sums[entry.fromId] ?? 0) - entry.cents;
    }
    if (entry.toId !== null) {
      sums[entry.toId] = (sums[entry.toId] ?? 0) + entry.cents;
    }
    return sums;
  }, {});
}

/** How many times a payment has been marked paid, undone ones included, which is what the next mark's id counts. */
export const countMarks = (
  moves: readonly OpenMove[],
  billId: string,
  dueOn: DateOnly,
) =>
  moves.filter(
    (move) =>
      move.kind === 'billPaid' &&
      !move.reversesMoveId &&
      move.refId === billId &&
      move.date === dueOn,
  ).length;

/** How many times a cost's payment has been marked paid, undone ones included. */
export const countCostMarks = (
  moves: readonly OpenMove[],
  itemId: string,
  costId: string,
  dueOn: DateOnly,
) =>
  moves.filter(
    (move) =>
      move.kind === 'costPaid' &&
      !move.reversesMoveId &&
      move.refId === itemId &&
      move.date === dueOn &&
      move.payload.costId === costId,
  ).length;

/** What the confirmed days' lines gave each plan item (a corrected day's latest split), with the day each line was for; `onByDay` is a day's scheduled date. */
export function collectFunded(
  records: readonly OpenRecord[],
  onByDay: ReadonlyMap<string, DateOnly>,
): Record<string, FundedDay[]> {
  const result = getEffectiveSplits(records)
    .flatMap((split) => {
      const on = onByDay.get(split.dayId);
      return on === undefined
        ? []
        : split.lines.map((line) => ({
            itemId: line.itemId,
            entry: { dayKey: split.dayId, on, cents: line.cents },
          }));
    })
    .reduce<Record<string, FundedDay[]>>((sums, { itemId, entry }) => {
      (sums[itemId] ??= []).push(entry);
      return sums;
    }, {});
  return result;
}

/** The days that really set money aside, not the starting amount. */
export const countFundedDays = (funded: readonly FundedDay[]) =>
  funded.filter((entry) => entry.dayKey !== START_DAY_KEY && !entry.isMoved)
    .length;

export const sumFunded = (funded: readonly FundedDay[]) =>
  funded.reduce((sum, entry) => sum + entry.cents, 0);

/**
 * The payments as the bill's money stands now: a payment uses at most what the bill held by the later
 * of its due date and the day it was paid, after the payments before it, and the rest came from Free to
 * spend, so a correction that lowers a day a paid payment used moves the cut to Free to Spend instead of
 * leaving the bill below zero, and money set aside after the due date pays a late payment once.
 */
export function settlePaid(
  funded: readonly FundedDay[],
  paid: readonly PaidPayment[],
): PaidPayment[] {
  // By the day paid, then the order made: a later mark never takes money an earlier one already used.
  const order = [...paid].sort((a, b) => a.paidOn - b.paidOn);
  const settled = order.reduce<{ used: Cents; byId: Map<string, Cents> }>(
    (acc, payment) => {
      const held =
        sumFunded(
          funded.filter(
            (entry) => entry.on <= Math.max(payment.dueOn, payment.paidOn),
          ),
        ) - acc.used;
      const fromBill = Math.min(
        payment.amountCents - payment.fromFreeCents,
        Math.max(0, held),
      );
      acc.byId.set(payment.moveId, payment.amountCents - fromBill);
      return { used: acc.used + fromBill, byId: acc.byId };
    },
    { used: 0, byId: new Map() },
  );
  const result = paid.map((payment) => ({
    ...payment,
    fromFreeCents: settled.byId.get(payment.moveId) ?? payment.fromFreeCents,
  }));
  return result;
}

const countedMarks = new WeakMap<
  BillProgressInput,
  Map<
    DateOnly | null,
    { counted: PaidPayment[]; used: Cents; lastPaidOn: number }
  >
>();

// Asked once for every payment a bill lists, over the same marks each time.
const getCountedMarks = (
  progress: BillProgressInput,
  startDate: DateOnly | null,
) => {
  const kept = countedMarks.get(progress) ?? new Map();
  countedMarks.set(progress, kept);
  const found = kept.get(startDate);
  if (found) return found;
  const counted = progress.paid.filter(
    (entry) => startDate === null || entry.paidOn >= startDate,
  );
  const used = settlePaid(progress.funded, counted).reduce(
    (sum, entry) => sum + entry.amountCents - entry.fromFreeCents,
    0,
  );
  const lastPaidOn = counted.reduce(
    (last, entry) => Math.max(last, entry.paidOn),
    -Infinity,
  );
  const marks = { counted, used, lastPaidOn };
  kept.set(startDate, marks);
  return marks;
};

/** What a payment marked paid on `paidOn` would use from what the bill holds, as `settlePaid` reads it; the rest of `amountCents` comes from Free to Spend. */
export function getHeldForPayment(
  progress: BillProgressInput,
  payment: { dueOn: DateOnly; amountCents: Cents; paidOn: DateOnly },
  startDate: DateOnly | null,
): Cents {
  const { used, lastPaidOn, counted } = getCountedMarks(progress, startDate);
  // A probe paid after every mark settles last, so the marks before it need settling only once.
  if (payment.paidOn >= lastPaidOn) {
    const held =
      sumFunded(
        progress.funded.filter(
          (entry) => entry.on <= Math.max(payment.dueOn, payment.paidOn),
        ),
      ) - used;
    return Math.min(payment.amountCents, Math.max(0, held));
  }
  const probe: PaidPayment = {
    ...payment,
    moveId: '',
    fromFreeCents: 0,
    cardId: null,
  };
  const settled = settlePaid(progress.funded, [...counted, probe]);
  const fromFree =
    settled.find((entry) => entry.moveId === '')?.fromFreeCents ??
    payment.amountCents;
  const result = payment.amountCents - fromFree;
  return result;
}
