// Generated from src/apps/runway/engine/moveDone.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type { AccountShare } from './accountShares.js';
import { keepOpenAccountId } from './accounts.js';
import { getDayMoveContext, type DayMovesInput } from './moveTick.js';
import { getAccountMoves } from './moves.js';
import {
  getPayTransfers,
  NO_TRANSFERS,
  readTickRef,
  toTickRef,
  type PayTransfer,
  type PayTransfersPlan,
} from './payTransfers.js';
import { findCodesIn } from './transferCodes.js';
import type { EffectiveSplit } from './correct.js';
import type {
  MoneyRoute,
  Cents,
  OpenPurchase,
  PurchasePairKind,
} from '../runwayTypes.js';

export interface MatchedPair {
  out: OpenPurchase;
  into: OpenPurchase;
  kind: PurchasePairKind;
}

type Hop = Pick<
  PayTransfer,
  'lineId' | 'fromAccountId' | 'toAccountId' | 'code' | 'cents'
>;

/** One confirmed payday's transfers and the window a move into them falls in. */
export interface PaydayMoves {
  dayKey: string;
  start: number;
  end: number;
  hops: readonly Hop[];
}

export interface DayTickLists {
  doneLineIds: readonly string[];
  handDoneLineIds: readonly string[];
  handUndoneLineIds: readonly string[];
}

const isOnRoute = (hop: Hop, { out, into }: MatchedPair) =>
  into.accountId === hop.toAccountId &&
  (hop.fromAccountId === null || out.accountId === hop.fromAccountId);

/**
 * The payday transfer (`toTickRef`) a matched move counts toward, or null: the one an older version recorded on it,
 * else the one a code in its bank text names (a code no payday names counts for none), else, unless a move between
 * two accounts is waiting for it, the hop on its route of the payday whose window holds it. `days` is newest first.
 */
export function getMatchedLine(
  pair: MatchedPair,
  days: readonly PaydayMoves[],
  claimedIds: ReadonlySet<string>,
): string | null {
  const { out, into, kind } = pair;
  if (kind !== 'transfer') return null;
  const recorded = into.tickedDayKey
    ? readTickRef(into.tickedDayKey, into.accountId)
    : null;
  const isRecordedHop = days.some(
    (day) =>
      day.dayKey === recorded?.dayKey &&
      day.hops.some(
        (hop) => hop.lineId === recorded.lineId && isOnRoute(hop, pair),
      ),
  );
  if (recorded && isRecordedHop) {
    return toTickRef(recorded.dayKey, recorded.lineId);
  }
  const codes = [out, into].flatMap((side) =>
    findCodesIn(`${side.merchant ?? ''} ${side.bankName ?? ''}`),
  );
  if (codes.length > 0) {
    const coded = days.flatMap((day) =>
      day.hops
        .filter(
          (hop) =>
            hop.code !== null &&
            codes.includes(hop.code) &&
            isOnRoute(hop, pair),
        )
        .map((hop) => toTickRef(day.dayKey, hop.lineId)),
    );
    return coded[0] ?? null;
  }
  if (claimedIds.has(out.id) || claimedIds.has(into.id)) return null;
  const found = days.flatMap((day) => {
    if (into.date < day.start || into.date >= day.end) return [];
    const fitting = day.hops.filter((hop) => isOnRoute(hop, pair));
    const hop =
      fitting.find((entry) => entry.fromAccountId === out.accountId) ??
      fitting[0];
    return hop ? [toTickRef(day.dayKey, hop.lineId)] : [];
  });
  return found[0] ?? null;
}

/** The money matched to each payday transfer, by `toTickRef`. */
export const getMovedByLine = (
  pairs: readonly MatchedPair[],
  days: readonly PaydayMoves[],
  claimedIds: ReadonlySet<string>,
): ReadonlyMap<string, Cents> =>
  pairs.reduce((moved, pair) => {
    const key = getMatchedLine(pair, days, claimedIds);
    return key === null
      ? moved
      : moved.set(key, (moved.get(key) ?? 0) - pair.into.amountCents);
  }, new Map<string, Cents>());

/** The lines older versions recorded as ticked by a match, by `toTickRef`; nothing records one now. */
export const getRecordedTicks = (
  purchases: readonly Pick<OpenPurchase, 'tickedDayKey' | 'accountId'>[],
): ReadonlySet<string> =>
  new Set(
    purchases.flatMap((purchase) => {
      const tick = purchase.tickedDayKey
        ? readTickRef(purchase.tickedDayKey, purchase.accountId)
        : null;
      return tick ? [toTickRef(tick.dayKey, tick.lineId)] : [];
    }),
  );

/**
 * The lines of one payday's checklist that are done. A hand mark decides; a tick an older version recorded on a match
 * is worked out again; any other stored tick is the person's; the rest are done when the matched money covers them.
 * Older versions read and write `doneLineIds` alone, so a hand mark holds only while that list still agrees.
 */
export function getDoneLines(input: {
  dayKey: string;
  lists: DayTickLists;
  hops: readonly Pick<Hop, 'lineId' | 'cents'>[];
  moved: ReadonlyMap<string, Cents>;
  recorded: ReadonlySet<string>;
}): ReadonlySet<string> {
  const { dayKey, lists, hops, moved, recorded } = input;
  const ticked = new Set(lists.doneLineIds);
  const handDone = new Set(lists.handDoneLineIds);
  const handUndone = new Set(lists.handUndoneLineIds);
  const ids = new Set([...ticked, ...hops.map((hop) => hop.lineId)]);
  const isDone = (lineId: string) => {
    const key = toTickRef(dayKey, lineId);
    const isTicked = ticked.has(lineId);
    const isRecorded = recorded.has(key);
    const hop = hops.find((entry) => entry.lineId === lineId);
    const isCovered = hop ? (moved.get(key) ?? 0) >= hop.cents : isTicked;
    if (handDone.has(lineId)) return isTicked;
    if (handUndone.has(lineId) && (!isTicked || isRecorded)) return false;
    return isRecorded ? isTicked && isCovered : isTicked || isCovered;
  };
  return new Set([...ids].filter(isDone));
}

/**
 * The day's inputs as they stood before these matched transfers reached the bank. Each transfer counts once, by its
 * match, so neither the balance it landed in nor the card money it was credited to may lower the transfer's ask too.
 */
function getInputBeforeMatches(
  input: DayMovesInput,
  matched: readonly MatchedPair[],
  arrivedByAccount: ReadonlyMap<string, Cents>,
  shares: readonly Pick<AccountShare, 'accountId' | 'cardMoney'>[],
): DayMovesInput {
  const outIds = new Set(matched.map(({ out }) => out.id));
  const credits = shares.flatMap((share) =>
    share.cardMoney.flatMap(({ cardId, parts }) =>
      parts.flatMap((part) =>
        part.kind === 'moved' && part.cents > 0 && outIds.has(part.purchaseId)
          ? [
              {
                cardId,
                fromAccountId: part.otherAccountId,
                toAccountId: share.accountId,
                cents: part.cents,
              },
            ]
          : [],
      ),
    ),
  );
  return {
    ...input,
    accounts: input.accounts.map((account) => {
      const arrived = arrivedByAccount.get(account.id) ?? 0;
      return arrived === 0 || account.balanceCents === null
        ? account
        : { ...account, balanceCents: account.balanceCents - arrived };
    }),
    cardMoves:
      input.cardMoves &&
      credits
        .flatMap((credit) => [
          credit,
          {
            ...credit,
            fromAccountId: credit.toAccountId,
            cents: -credit.cents,
          },
        ])
        .reduce((moves, shift) => {
          const isRow = (move: (typeof moves)[number]) =>
            move.cardId === shift.cardId &&
            move.fromAccountId === shift.fromAccountId &&
            move.toAccountId === shift.toAccountId;
          if (moves.some(isRow)) {
            return moves.map((move) =>
              isRow(move) ? { ...move, cents: move.cents + shift.cents } : move,
            );
          }
          const card = input.allCards.find(
            (entry) => entry.id === shift.cardId,
          );
          return [...moves, { ...shift, label: card?.name ?? '' }];
        }, input.cardMoves),
  };
}

/**
 * What these transfers put into each account's balance. Money moved for a card from where it waited counts only up to
 * what that hop asked, since anything over it is there for the account's bills.
 */
function getArrivedByAccount(
  input: DayMovesInput,
  matched: readonly MatchedPair[],
  getCap: (pair: MatchedPair) => { key: string; cents: Cents | null },
): ReadonlyMap<string, Cents> {
  const byHop = matched.reduce((totals, pair) => {
    const account = input.accounts.find(
      (entry) => entry.id === pair.into.accountId,
    );
    const balanceOn = account?.balanceOn ?? null;
    if (balanceOn === null || balanceOn < pair.into.date) return totals;
    const { key, cents } = getCap(pair);
    const held = totals.get(key);
    return totals.set(key, {
      accountId: pair.into.accountId ?? '',
      cap: cents,
      cents: (held?.cents ?? 0) - pair.into.amountCents,
    });
  }, new Map<string, { accountId: string; cap: Cents | null; cents: Cents }>());
  return [...byHop.values()].reduce(
    (totals, { accountId, cap, cents }) =>
      totals.set(
        accountId,
        (totals.get(accountId) ?? 0) + Math.min(cents, cap ?? cents),
      ),
    new Map<string, Cents>(),
  );
}

/**
 * One payday's transfers, each asking what it asked before any matched transfer reached the bank, so what is left is
 * that less what has been matched to it.
 */
export function getPaydayTransfers(
  input: DayMovesInput,
  plan: {
    dayKey: string;
    window: { start: number; end: number } | null;
    routes: readonly MoneyRoute[];
    mainAccountId: string | null;
    split: EffectiveSplit | null;
    accountNameById: Record<string, string>;
    pairs: readonly MatchedPair[];
    claimedIds: ReadonlySet<string>;
    shares: readonly Pick<AccountShare, 'accountId' | 'cardMoney'>[];
  },
): PayTransfersPlan {
  const { dayKey, window, mainAccountId, split, claimedIds } = plan;
  const getLandingId = () => {
    const context = getDayMoveContext(input, dayKey);
    return (
      keepOpenAccountId(context?.payAccountId ?? null, input.accounts) ??
      mainAccountId
    );
  };
  const build = (dayInput: DayMovesInput): PayTransfersPlan => {
    const { accounts } = dayInput;
    const context = getDayMoveContext(dayInput, dayKey);
    if (!context || accounts.length === 0) return NO_TRANSFERS;
    return getPayTransfers({
      dayKey,
      accounts,
      routes: plan.routes,
      landingAccountId: getLandingId(),
      mainAccountId,
      moves: getAccountMoves({ ...context, accounts }),
      windowBillPayFrom: context.windowBillPayFrom,
      lines: (split?.lines ?? [])
        .filter((line) => !line.repaysFree)
        .map((line) => ({
          itemId: line.itemId,
          name: line.costName ?? line.name,
          cents: line.cents,
        })),
      freeToSpendCents: split?.freeToSpendCents ?? 0,
      accountNameById: plan.accountNameById,
    });
  };
  const pairs = plan.pairs.filter((pair) => pair.kind === 'transfer');
  if (window === null || pairs.length === 0) return build(input);
  const buildBefore = (
    matched: readonly MatchedPair[],
    getCap: Parameters<typeof getArrivedByAccount>[2],
  ) =>
    build(
      getInputBeforeMatches(
        input,
        matched,
        getArrivedByAccount(input, matched, getCap),
        plan.shares,
      ),
    );
  const before = buildBefore(pairs, (pair) => ({
    key: pair.into.id,
    cents: null,
  }));
  const day = { dayKey, ...window, hops: before.transfers };
  const lineByOut = new Map(
    pairs.flatMap((pair) => {
      const key = getMatchedLine(pair, [day], claimedIds);
      return key === null ? [] : [[pair.out.id, key] as const];
    }),
  );
  const landingId = getLandingId();
  const cardIds = new Set(input.allCards.map((card) => card.id));
  return buildBefore(
    pairs.filter((pair) => lineByOut.has(pair.out.id)),
    (pair) => {
      const key = lineByOut.get(pair.out.id) ?? pair.into.id;
      const hop = before.transfers.find(
        (entry) => toTickRef(dayKey, entry.lineId) === key,
      );
      const isCardMoney =
        hop !== undefined &&
        hop.fromAccountId !== landingId &&
        hop.parts.every((part) => cardIds.has(part.itemId));
      return { key, cents: isCardMoney ? hop.cents : null };
    },
  );
}
