// Generated from src/apps/runway/engine/needsHomeList.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  DateOnly,
  OpenPurchase,
  PurchasePairKind,
  SortingState,
} from '../runwayTypes.js';
import {
  pickLikelyTwins,
  findAccountPairs,
  findDepositDays,
  findPendingMoveHolds,
  findRefundOriginal,
  isBankMove,
  type DepositDay,
  type PurchaseMatches,
} from './matching.js';

const byNewest = (a: OpenPurchase, b: OpenPurchase) =>
  b.date - a.date ||
  b.createdAt - a.createdAt ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The date a day key names (its `yyyymmdd` stamp), as UTC midnight. */
export const getDayKeyDate = (dayKey: string) => {
  const stamp = dayKey.slice(-8);
  return Date.UTC(
    Number(stamp.slice(0, 4)),
    Number(stamp.slice(4, 6)) - 1,
    Number(stamp.slice(6, 8)),
  );
};

/** The deposit linked to each income day, by the day's key; when two devices linked two, the lower id holds the day. */
export const getDepositsByDay = (purchases: readonly OpenPurchase[]) =>
  purchases.reduce((byDay, purchase) => {
    if (purchase.incomeDayId === null) return byDay;
    const held = byDay.get(purchase.incomeDayId);
    return held !== undefined && held.id < purchase.id
      ? byDay
      : byDay.set(purchase.incomeDayId, purchase);
  }, new Map<string, OpenPurchase>());

/** Deposits linked to a pay day no screen shows: its payday moved, it went unconfirmed past the overdue window, or another deposit holds the day. */
export function findLostDeposits(
  purchases: readonly OpenPurchase[],
  knownDayKeys: ReadonlySet<string>,
  daysFrom: DateOnly,
): OpenPurchase[] {
  const byDay = getDepositsByDay(purchases);
  return purchases.filter(
    ({ id, incomeDayId }) =>
      incomeDayId !== null &&
      (byDay.get(incomeDayId)?.id !== id ||
        (!knownDayKeys.has(incomeDayId) &&
          getDayKeyDate(incomeDayId) >= daysFrom)),
  );
}

/** Posted money in held by a pending money out that may be its other side, by the money in's id → the pending purchase. */
export function findPendingHolds(
  known: readonly OpenPurchase[],
  waiting: readonly OpenPurchase[],
): Map<string, OpenPurchase> {
  const knownIds = new Set(known.map((purchase) => purchase.id));
  const all = [
    ...known,
    ...waiting.filter((purchase) => !knownIds.has(purchase.id)),
  ];
  const byId = new Map(all.map((purchase) => [purchase.id, purchase]));
  const { offers } = findAccountPairs(waiting, true);
  return new Map(
    [...findPendingMoveHolds(all)].flatMap(
      ([inId, outId]): [string, OpenPurchase][] => {
        const out = byId.get(outId);
        return out === undefined || (offers.get(inId)?.length ?? 0) > 0
          ? []
          : [[inId, out]];
      },
    ),
  );
}

/** Whether "Place new charges later" keeps a charge out of Needs a home (paused, or made before sorting began); the list adds its own exceptions for pairs and lost links. */
export const isQuietBySorting = (
  purchase: Pick<OpenPurchase, 'amountCents' | 'createdAt'>,
  sorting: SortingState | null,
) =>
  sorting !== null &&
  purchase.amountCents > 0 &&
  (sorting.isPaused || purchase.createdAt < sorting.from);

/** Lost deposits and lost pairs not already waiting, each once, waiting beside the list. */
const withLost = (
  waiting: readonly OpenPurchase[],
  lost: readonly OpenPurchase[],
) => [
  ...waiting,
  ...lost.filter(
    (entry, index) =>
      !waiting.some((other) => other.id === entry.id) &&
      lost.findIndex((other) => other.id === entry.id) === index,
  ),
];

export interface MoneyInAskInput {
  waiting: readonly OpenPurchase[];
  lostDeposits: readonly OpenPurchase[];
  lostPairs: readonly OpenPurchase[];
  depositDays: readonly DepositDay[];
  /** The loaded purchases a refund's original is looked for in. */
  purchases: readonly OpenPurchase[];
  holds: ReadonlyMap<string, OpenPurchase>;
}

/** The money in Needs a home has a question for: a pairing or pay link it lost, a move or a pay day it may be, or a refund of a purchase that went to an envelope or goal. Money in still pending, and a posted side held by a pending money out, never asks: it is on its way. */
export function findMoneyInAsks(input: MoneyInAskInput): Set<string> {
  const lost = [
    ...input.lostDeposits.map((entry) => ({
      ...entry,
      needsHome: true,
      incomeDayId: null,
    })),
    ...input.lostPairs.map((entry) => ({
      ...entry,
      needsHome: true,
      pairedWithId: null,
      pairKind: null,
    })),
  ];
  const waiting = withLost(input.waiting, lost);
  const { offers } = findAccountPairs(waiting, true);
  const byId = new Map(waiting.map((purchase) => [purchase.id, purchase]));
  // A move the bank flagged waits under Account moves and offers this side there.
  const mayPair = (id: string) =>
    (offers.get(id) ?? []).some(({ otherId }) => {
      const other = byId.get(otherId);
      return other !== undefined && !isBankMove(other);
    });
  const deposits = findDepositDays(waiting, input.depositDays, input.purchases);
  return new Set(
    waiting
      .filter(
        (purchase) =>
          purchase.amountCents < 0 &&
          (lost.some((entry) => entry.id === purchase.id) ||
            (purchase.status !== 'pending' &&
              !input.holds.has(purchase.id) &&
              (mayPair(purchase.id) ||
                findRefundOriginal(purchase, input.purchases) !== null ||
                deposits.offers.has(purchase.id) ||
                deposits.clear.has(purchase.id)))),
      )
      .map((purchase) => purchase.id),
  );
}

export interface NeedsHomeInput {
  waiting: readonly OpenPurchase[];
  lostDeposits: readonly OpenPurchase[];
  lostPairs: readonly OpenPurchase[];
  /** The recent window's purchases and the history read around each link. */
  historyPurchases: readonly OpenPurchase[];
  duplicates: PurchaseMatches;
  sorting: SortingState | null;
  moneyInAsks: ReadonlySet<string>;
  /** Bank charges an emailed purchase is about to absorb, held off the list until the merge has had its run. */
  merging: ReadonlySet<string>;
  isLinkHistory: (purchase: OpenPurchase) => boolean;
}

export interface NeedsHomeList {
  spending: OpenPurchase[];
  moneyIn: OpenPurchase[];
  maybeTwice: OpenPurchase[];
}

/** What waits in Needs a home, newest day first: charges to send to an envelope, money in that has something to ask, and history the person placed by hand that may be counted twice. A card payment or move the bank flagged waits under Account moves instead. */
export function listNeedsHome(input: NeedsHomeInput): NeedsHomeList {
  const { sorting, moneyInAsks } = input;
  const lost = [...input.lostDeposits, ...input.lostPairs];
  const waiting = withLost(
    input.waiting.filter(
      (purchase) =>
        !input.merging.has(purchase.id) || input.isLinkHistory(purchase),
    ),
    lost,
  );
  const sorted = [...waiting].sort(byNewest);
  const sortable = sorted.filter((purchase) => !isBankMove(purchase));
  const alwaysShown = new Set(lost.map((entry) => entry.id));
  const pairs = sorting === null ? null : findAccountPairs(sorted, true);
  const isQuiet = (purchase: OpenPurchase) =>
    isQuietBySorting(purchase, sorting) &&
    !alwaysShown.has(purchase.id) &&
    !(pairs?.offers.has(purchase.id) || pairs?.clear.has(purchase.id));
  const listed = new Set(sorted.map((purchase) => purchase.id));
  const historyById = new Map(
    input.historyPurchases.map((purchase) => [purchase.id, purchase]),
  );
  const isMaybeTwice = (purchase: OpenPurchase) =>
    pickLikelyTwins(
      purchase,
      (input.duplicates.offers.get(purchase.id) ?? []).flatMap(
        (id) => historyById.get(id) ?? [],
      ),
    ).length > 0;
  return {
    spending: sortable.filter(
      (purchase) => purchase.amountCents >= 0 && !isQuiet(purchase),
    ),
    moneyIn: sortable.filter(
      (purchase) => purchase.amountCents < 0 && moneyInAsks.has(purchase.id),
    ),
    maybeTwice: input.historyPurchases
      .filter((purchase) => isMaybeTwice(purchase) && !listed.has(purchase.id))
      .sort(byNewest),
  };
}

export interface NeedsHomeMove {
  /** The money out; the row opens it. */
  purchase: OpenPurchase;
  /** The money in each offered pairing would use, nearest day first. */
  others: { purchase: OpenPurchase; kind: PurchasePairKind }[];
  /** Whether either side has more than one candidate, so no account or card name tells the row apart. */
  isAmbiguous: boolean;
}

/** The list split for the screen, quickest first: moves and card payments (one per money out that has an offer), the money in nothing offers, history that may be in twice, and the remaining charges. Nothing is in two sections. */
export function toNeedsHomeSections({
  spending,
  moneyIn,
  maybeTwice,
}: NeedsHomeList) {
  const all = [...spending, ...moneyIn];
  const { offers } = findAccountPairs(
    all.map((purchase) => ({
      ...purchase,
      needsHome: true,
      pairedWithId: null,
      pairKind: null,
    })),
    true,
  );
  const byId = new Map(all.map((purchase) => [purchase.id, purchase]));
  const moves = spending.flatMap((purchase): NeedsHomeMove[] => {
    const others = (offers.get(purchase.id) ?? []).flatMap(
      ({ otherId, kind }) => {
        const other = byId.get(otherId);
        return other ? [{ purchase: other, kind }] : [];
      },
    );
    return others.length === 0
      ? []
      : [
          {
            purchase,
            others,
            isAmbiguous:
              others.length > 1 ||
              others.some(
                (entry) => (offers.get(entry.purchase.id) ?? []).length > 1,
              ),
          },
        ];
  });
  const inMoves = new Set(
    moves.flatMap(({ others }) => others.map((entry) => entry.purchase.id)),
  );
  const movedIds = new Set([
    ...moves.map(({ purchase }) => purchase.id),
    ...inMoves,
  ]);
  return {
    moves,
    moneyIn: moneyIn.filter((purchase) => !inMoves.has(purchase.id)),
    maybeTwice,
    charges: spending.filter((purchase) => !movedIds.has(purchase.id)),
  };
}

export type NeedsHomeSections = ReturnType<typeof toNeedsHomeSections>;

/** The rows Needs a home draws (a move is one row for both sides): the figure on Home's door and in the evening push. */
export const countNeedsHomeRows = ({
  moves,
  moneyIn,
  maybeTwice,
  charges,
}: NeedsHomeSections) =>
  moves.length + moneyIn.length + maybeTwice.length + charges.length;
