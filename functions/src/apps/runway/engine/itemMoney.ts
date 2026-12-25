// Generated from src/apps/runway/engine/itemMoney.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type { Cents, DateOnly, OpenPurchase } from '../runwayTypes.js';

import { getGoalPart, type BalancesInput } from './balances.js';
import { joinPaid } from './closings.js';
import { getEffectiveSplits } from './correct.js';
import { START_DAY_KEY } from './engineConstants.js';
import {
  collectCostPaid,
  collectFunded,
  collectMovedIn,
  collectPaid,
  collectStarted,
  collectTransferEntries,
  settlePaid,
  type FundedDay,
} from './progress.js';

/** One thing that moved money into or out of an item; `cents` is what it did to the item, plus in and minus out. */
export type ItemMoneyEntry =
  | { kind: 'start'; id: string; on: DateOnly; cents: Cents }
  | {
      kind: 'pay';
      id: string;
      on: DateOnly;
      cents: Cents;
      dayId: string;
      payLineId: string | null;
    }
  | {
      kind: 'purchase';
      id: string;
      on: DateOnly;
      cents: Cents;
      purchase: OpenPurchase;
    }
  | {
      kind: 'move';
      id: string;
      on: DateOnly;
      cents: Cents;
      /** The other side; null is Free to Spend, or outside the plan when `isOutside`. */
      otherId: string | null;
      isOutside: boolean;
    }
  | {
      kind: 'paid';
      id: string;
      on: DateOnly;
      cents: Cents;
      /** The Horizon item the payment was marked on: this item, or the item a goal helped pay. */
      ownerId: string;
      costId: string;
    }
  | {
      kind: 'earlier';
      id: string;
      on: DateOnly;
      cents: Cents;
      /** The first day the list holds; everything before it is summed in this row. */
      before: DateOnly;
    };

export type ItemMoneyRow = ItemMoneyEntry & { heldAfterCents: Cents };

/** Newest day first; within a day the starting amount and pays came first, then everything else in the order made. */
const byNewest =
  (madeAt: ReadonlyMap<string, number>) =>
  (a: ItemMoneyEntry, b: ItemMoneyEntry) =>
    b.on - a.on ||
    Number(isArrival(a)) - Number(isArrival(b)) ||
    (madeAt.get(b.id) ?? 0) - (madeAt.get(a.id) ?? 0) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

const isArrival = (entry: ItemMoneyEntry) =>
  entry.kind === 'start' || entry.kind === 'pay';

/** Oldest first. Two devices' clocks can disagree on a bill, so money out that would take it below nothing waits, and holds back later money out, when that day's later money in covers it. */
const waitForCover = (
  oldest: readonly ItemMoneyEntry[],
  openingCents: Cents,
): ItemMoneyEntry[] =>
  oldest.reduce<{
    done: ItemMoneyEntry[];
    waiting: ItemMoneyEntry[];
    held: Cents;
  }>(
    ({ done, waiting, held }, entry, index) => {
      const isDayEnd = oldest[index + 1]?.on !== entry.on;
      const laterInCents = oldest
        .slice(index + 1)
        .filter((next) => next.on === entry.on && next.cents > 0)
        .reduce((sum, next) => sum + next.cents, 0);
      const isWaiting =
        entry.cents < 0 &&
        (waiting.length > 0 ||
          (held + entry.cents < 0 && held + entry.cents + laterInCents >= 0));
      const queued = isWaiting ? [...waiting, entry] : waiting;
      const taken = isWaiting ? done : [...done, entry];
      const heldNext = isWaiting ? held : held + entry.cents;
      const released = queued.reduce(
        (acc, next) => {
          const isHeldBack =
            !isDayEnd && (acc.waiting.length > 0 || acc.held + next.cents < 0);
          if (isHeldBack) acc.waiting.push(next);
          else {
            acc.done.push(next);
            acc.held += next.cents;
          }
          return acc;
        },
        { done: taken, waiting: [] as ItemMoneyEntry[], held: heldNext },
      );
      return released;
    },
    { done: [], waiting: [], held: openingCents },
  ).done;

/** What moved one item's money in the loaded ledger, newest first, from the inputs the balances sum. A bill's paid payments are `paid` entries for what they took from what it set aside. */
export function collectItemMoney(
  itemId: string,
  input: Pick<
    BalancesInput,
    | 'startDate'
    | 'moves'
    | 'records'
    | 'arrivedOn'
    | 'purchases'
    | 'expectedOn'
    | 'closing'
  > & { payLineByDay?: ReadonlyMap<string, string> },
): ItemMoneyEntry[] {
  const { startDate } = input;
  if (startDate === null) return [];
  const startCents = collectStarted(input.moves, startDate).byItem[itemId];
  const start: ItemMoneyEntry[] =
    startCents === undefined || startCents === 0
      ? []
      : [
          {
            kind: 'start',
            id: `start_${itemId}`,
            on: startDate,
            cents: startCents,
          },
        ];
  const pays = getEffectiveSplits(input.records).flatMap(
    (split): ItemMoneyEntry[] => {
      const on = input.arrivedOn.get(split.dayId) ?? 0;
      const cents = split.lines
        .filter((line) => line.itemId === itemId)
        .reduce((sum, line) => sum + line.cents, 0);
      return on < startDate || cents === 0
        ? []
        : [
            {
              kind: 'pay',
              id: `pay_${split.dayId}`,
              on,
              cents,
              dayId: split.dayId,
              payLineId: input.payLineByDay?.get(split.dayId) ?? null,
            },
          ];
    },
  );
  const purchases = (input.purchases ?? []).flatMap(
    (purchase): ItemMoneyEntry[] => {
      const lineCents = purchase.lines
        .filter((line) => line.envelopeId === itemId)
        .reduce((sum, line) => sum + line.cents, 0);
      return purchase.date < startDate ||
        !purchase.lines.some((line) => line.envelopeId === itemId) ||
        lineCents === 0
        ? []
        : [
            {
              kind: 'purchase',
              id: purchase.id,
              on: purchase.date,
              cents: -lineCents,
              purchase,
            },
          ];
    },
  );
  const transferEntries = collectTransferEntries(input.moves, startDate);
  const moves = transferEntries.flatMap((entry): ItemMoneyEntry[] => {
    if (entry.fromId === entry.toId) return [];
    if (entry.toId === itemId) {
      return [
        {
          kind: 'move',
          id: entry.moveId,
          on: entry.on,
          cents: entry.cents,
          otherId: entry.fromId,
          isOutside: entry.isOutside,
        },
      ];
    }
    if (entry.fromId === itemId) {
      return [
        {
          kind: 'move',
          id: entry.moveId,
          on: entry.on,
          cents: -entry.cents,
          otherId: entry.toId,
          isOutside: entry.isOutside,
        },
      ];
    }
    return [];
  });
  const paid = Object.entries(collectCostPaid(input.moves)).flatMap(
    ([ownerId, entries]) =>
      entries.flatMap((entry): ItemMoneyEntry[] => {
        if (entry.paidOn < startDate || entry.mark !== 'item') return [];
        const fromGoal = getGoalPart(entry);
        const fromFree = Math.min(
          Math.max(0, entry.fromFreeCents),
          entry.amountCents,
        );
        const cents =
          ownerId === itemId
            ? entry.amountCents - fromFree - fromGoal
            : entry.goalId === itemId
              ? fromGoal
              : 0;
        return cents === 0
          ? []
          : [
              {
                kind: 'paid',
                id: `${entry.moveId}_${itemId}`,
                on: entry.paidOn,
                cents: -cents,
                ownerId,
                costId: entry.costId,
              },
            ];
      }),
  );
  const billFunded: FundedDay[] =
    collectMovedIn([...(input.closing?.transfers ?? []), ...transferEntries], {
      [itemId]: [
        ...(startCents === undefined
          ? []
          : [{ dayKey: START_DAY_KEY, on: startDate, cents: startCents }]),
        ...(input.closing?.billFunded[itemId] ?? []),
        ...(collectFunded(
          input.records.filter(
            (record) => (input.arrivedOn.get(record.dayId) ?? 0) >= startDate,
          ),
          input.expectedOn ?? input.arrivedOn,
        )[itemId] ?? []),
      ],
    })[itemId] ?? [];
  const billPaid = settlePaid(
    billFunded,
    (
      joinPaid(input.closing ?? null, collectPaid(input.moves))[itemId] ?? []
    ).filter((payment) => payment.paidOn >= startDate),
  ).flatMap((payment): ItemMoneyEntry[] => {
    const cents = payment.amountCents - payment.fromFreeCents;
    return cents === 0
      ? []
      : [
          {
            kind: 'paid',
            id: `${payment.moveId}_${itemId}`,
            on: payment.paidOn,
            cents: -cents,
            ownerId: itemId,
            costId: '',
          },
        ];
  });
  const result = [
    ...start,
    ...pays,
    ...purchases,
    ...moves,
    ...paid,
    ...billPaid,
  ].sort(
    byNewest(
      new Map([
        // A corrected pay keeps the time it was first confirmed.
        ...[...input.records]
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((record): [string, number] => [
            `pay_${record.dayId}`,
            record.createdAt,
          ]),
        ...(input.purchases ?? []).map((entry): [string, number] => [
          entry.id,
          entry.createdAt,
        ]),
        ...input.moves.flatMap((move): [string, number][] => [
          [move.id, move.createdAt],
          [`${move.id}_${itemId}`, move.createdAt],
        ]),
      ]),
    ),
  );
  return result;
}

const toRows = (
  newest: readonly ItemMoneyEntry[],
  heldNowCents: Cents,
): ItemMoneyRow[] =>
  newest.reduce<{ rows: ItemMoneyRow[]; held: Cents }>(
    (acc, entry) => {
      acc.rows.push({ ...entry, heldAfterCents: acc.held });
      acc.held -= entry.cents;
      return acc;
    },
    { rows: [], held: heldNowCents },
  ).rows;

/** Each entry with what the item held after it, worked back from what it holds now, so the newest row always matches the item's figure however far back the list is cut. Only a bill's day is ever reordered. */
export function withHeldAfter(
  entries: readonly ItemMoneyEntry[],
  heldNowCents: Cents,
  isBill = false,
): ItemMoneyRow[] {
  if (!isBill) return toRows(entries, heldNowCents);
  const openingCents =
    heldNowCents - entries.reduce((sum, entry) => sum + entry.cents, 0);
  return toRows(
    waitForCover([...entries].reverse(), openingCents).reverse(),
    heldNowCents,
  );
}

/** The rows with one row for whatever days summed away (a closing) did, placed where those days fall, so every total adds up to the item's figure. */
export function withBroughtForward(
  rows: readonly ItemMoneyRow[],
  heldNowCents: Cents,
  itemId: string,
  before: DateOnly | null,
): ItemMoneyRow[] {
  const gap = heldNowCents - rows.reduce((sum, row) => sum + row.cents, 0);
  if (before === null || gap === 0) return [...rows];
  const olderAt = rows.findIndex((row) => row.on < before);
  const cut = olderAt === -1 ? rows.length : olderAt;
  return toRows(
    [
      ...rows.slice(0, cut),
      {
        kind: 'earlier',
        id: `earlier_${itemId}`,
        on: before - 1,
        cents: gap,
        before,
      },
      ...rows.slice(cut),
    ],
    heldNowCents,
  );
}
