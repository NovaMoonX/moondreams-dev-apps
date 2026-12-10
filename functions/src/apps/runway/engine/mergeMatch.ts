// Generated from src/apps/runway/engine/mergeMatch.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { addUtcDays, DAY_MS } from './dates.js';
import { findPurchaseMatches } from './matching.js';
import type {
  Cents,
  CostPaidSealed,
  DateOnly,
  OpenPurchase,
  PurchaseLine,
} from '../runwayTypes.js';

/** Older charges are left to the offer on their own sheet, so a first link never merges weeks of purchases at once. */
export const AUTO_MATCH_DAYS = 14;

// A bank sends about a month before the link day, and a typed twin can sit three days earlier still.
const LINK_HISTORY_DAYS_BEFORE = 37;
const LINK_HISTORY_DAYS_AFTER = 4;

/** The date ranges to read around each day a bank was linked, kept before the recent window and merged where they overlap. */
export const getLinkHistoryRanges = (
  linkDays: readonly DateOnly[],
  windowFrom: DateOnly | null,
): [DateOnly, DateOnly][] => {
  if (linkDays.length === 0 || windowFrom === null) return [];
  return [...linkDays]
    .sort((a, b) => a - b)
    .map((day): [number, number] => [
      addUtcDays(day, -LINK_HISTORY_DAYS_BEFORE),
      Math.min(addUtcDays(day, LINK_HISTORY_DAYS_AFTER), windowFrom),
    ])
    .filter(([from, to]) => from < to)
    .reduce<[number, number][]>((merged, range) => {
      const last = merged.at(-1);
      if (last && range[0] <= last[1]) {
        return [...merged.slice(0, -1), [last[0], Math.max(last[1], range[1])]];
      }
      return [...merged, range];
    }, []);
};

/** The recent window's purchases and the ones read around the days banks were linked, which may be older; the window's copy wins. */
export const toHistoryPurchases = (
  window: readonly OpenPurchase[],
  linkHistory: readonly OpenPurchase[] | null,
): OpenPurchase[] => [
  ...new Map(
    [...(linkHistory ?? []), ...window].map((purchase) => [
      purchase.id,
      purchase,
    ]),
  ).values(),
];

/** Each recent waiting bank charge with the one typed purchase it clearly is. */
export const findBankMerges = (
  waiting: readonly OpenPurchase[],
  purchases: readonly OpenPurchase[],
  today: DateOnly,
): { bank: OpenPurchase; typed: OpenPurchase }[] => {
  const since = today - AUTO_MATCH_DAYS * DAY_MS;
  const byId = new Map(
    [...waiting, ...purchases].map((purchase) => [purchase.id, purchase]),
  );
  return [...findPurchaseMatches(waiting, purchases).clear].flatMap(
    ([bankId, typedId]) => {
      const bank = byId.get(bankId);
      const typed = byId.get(typedId);
      return bank && typed && bank.date >= since ? [{ bank, typed }] : [];
    },
  );
};

// A difference (a tip added when it posted) lands on the last line the person chose, never a spill line.
export function repriceTyped(
  typed: OpenPurchase,
  amountCents: Cents,
): PurchaseLine[] {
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

/** A cost payment's mark as it reads once it belongs to another purchase: that purchase's id, amount and day, the goal's share held to the new amount and Free to Spend taking up the difference, never past it. */
export function getMovedMark(
  paid: Required<Pick<CostPaidSealed, 'fromGoalCents' | 'goalId'>> &
    Omit<CostPaidSealed, 'fromGoalCents' | 'goalId'>,
  to: { purchaseId: string; amountCents: Cents; date: DateOnly },
): CostPaidSealed {
  const fromGoalCents = Math.min(paid.fromGoalCents, to.amountCents);
  return {
    costId: paid.costId,
    dueOn: paid.dueOn,
    amountCents: to.amountCents,
    paidOn: to.date,
    fromFreeCents: Math.min(
      Math.max(0, paid.fromFreeCents + to.amountCents - paid.amountCents),
      to.amountCents - fromGoalCents,
    ),
    mark: paid.mark,
    purchaseId: to.purchaseId,
    fromGoalCents,
    goalId: paid.goalId,
    isPart: paid.isPart ?? false,
  };
}
