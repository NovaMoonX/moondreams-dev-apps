// Generated from src/apps/runway/engine/moveDone.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type { AccountShare } from './accountShares.js';
import { keepOpenAccountId, resolvePayFromAccountId } from './accounts.js';
import {
  getDayMoveContext,
  type DayMoveContext,
  type DayMovesInput,
} from './moveTick.js';
import { getAccountMoves } from './moves.js';
import {
  getPayTransfers,
  MOVED_EXTRA_PART_ID,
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
  accounts: DayMovesInput['accounts'],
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
    accounts,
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
 * What these transfers put into each account. Money moved for a card from where it waited
 * counts only up to what that hop asked, since anything over it is there for the account's bills.
 */
function getArrivedByAccount(
  matched: readonly MatchedPair[],
  getCap: (pair: MatchedPair) => { key: string; cents: Cents | null },
): ReadonlyMap<string, Cents> {
  const byHop = matched.reduce((totals, pair) => {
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
 * Each account as it stood before the matched transfers, with what has since left it taken off, and by account how much
 * of the transferred money is gone. A balance dated the day of a transfer is taken to hold it but not to disprove it,
 * and one dated the day of a pull not yet to show it.
 */
function getAccountsBeforeMatches(
  input: DayMovesInput,
  context: DayMoveContext,
  matched: readonly MatchedPair[],
  arrivedByAccount: ReadonlyMap<string, Cents>,
  sentByAccount: ReadonlyMap<string, Cents>,
) {
  const rows = input.accounts.map((account) => {
    const { balanceCents, balanceOn } = account;
    const freshOn =
      balanceCents !== null && balanceOn !== null && balanceOn >= context.dayOn
        ? balanceOn
        : null;
    const since = freshOn ?? context.dayOn;
    const moves = matched.flatMap(({ out, into }) => {
      if (freshOn !== null && into.date <= freshOn) return [];
      if (into.accountId === account.id) {
        return [{ on: into.date, order: 0, cents: -into.amountCents }];
      }
      return out.accountId === account.id
        ? [{ on: into.date, order: 1, cents: -out.amountCents }]
        : [];
    });
    const leaving = context.pulls.filter(
      (pull) =>
        resolvePayFromAccountId(pull.accountId, input.accounts) === account.id,
    );
    const pulls = leaving.flatMap((pull) =>
      pull.on >= since ? [{ on: pull.on, order: 2, cents: -pull.cents }] : [],
    );
    const arrived = arrivedByAccount.get(account.id) ?? 0;
    if (
      moves.length === 0 &&
      arrived === 0 &&
      pulls.length === 0 &&
      !sentByAccount.get(account.id)
    ) {
      return { account, usedCents: 0 };
    }
    const there = [...moves, ...pulls]
      .sort((a, b) => a.on - b.on || a.order - b.order)
      .reduce(
        (cents, event) => Math.max(0, cents + event.cents),
        freshOn === null ? 0 : (balanceCents ?? 0),
      );
    const sent = matched.reduce(
      (sum, { out }) =>
        out.accountId === account.id ? sum + out.amountCents : sum,
      0,
    );
    const passedOn = sentByAccount.get(account.id) ?? 0;
    const before = there - arrived + passedOn;
    const intoDates = matched.flatMap(({ into }) =>
      into.accountId === account.id ? [into.date] : [],
    );
    // A balance from a later day is the truth of what is there. Else only pulls can have used the money, those it already shows as gone included.
    const isBalanceLater = freshOn !== null && freshOn > Math.max(...intoDates);
    const movedOn = Math.min(...intoDates);
    const pulled = leaving.reduce(
      (sum, pull) => sum + (pull.on >= movedOn ? pull.cents : 0),
      0,
    );
    const short = Math.max(0, -before);
    const usedCents = isBalanceLater
      ? short
      : Math.min(short, pulled + sent - passedOn);
    return freshOn === null && before <= 0
      ? { account, usedCents }
      : {
          account: {
            ...account,
            balanceCents: Math.max(0, before),
            balanceOn: context.today,
          },
          usedCents,
        };
  });
  return {
    accounts: rows.map((row) => row.account),
    usedByAccount: new Map(rows.map((row) => [row.account.id, row.usedCents])),
  };
}

/**
 * One payday's transfers. Each asks what has moved to it plus what is still left: today's ask with the accounts as
 * they are, so money moved for a bill that has since left covers no other. One whose asks have all gone stays as
 * the money moved to it.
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
  const context = getDayMoveContext(input, dayKey);
  if (!context || window === null || input.accounts.length === 0) {
    return NO_TRANSFERS;
  }
  const landingId =
    keepOpenAccountId(context.payAccountId, input.accounts) ?? mainAccountId;
  const build = (
    dayInput: DayMovesInput,
    asked: Partial<DayMoveContext> = {},
  ): PayTransfersPlan => {
    const { accounts } = dayInput;
    const dayContext = {
      ...context,
      cardMoves: dayInput.cardMoves,
      ...asked,
      accounts,
    };
    return getPayTransfers({
      dayKey,
      accounts,
      routes: plan.routes,
      landingAccountId: landingId,
      mainAccountId,
      moves: getAccountMoves(dayContext),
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
  const asked = build(
    getInputBeforeMatches(
      input,
      pairs,
      input.accounts.map((account) => ({ ...account, balanceCents: null })),
      plan.shares,
    ),
    { today: context.dayOn, bills: context.askedBills },
  );
  const day = { dayKey, ...window, hops: asked.transfers };
  const lineByOut = new Map(
    pairs.flatMap((pair) => {
      const key = getMatchedLine(pair, [day], claimedIds);
      return key === null ? [] : [[pair.out.id, key] as const];
    }),
  );
  const matched = pairs.filter((pair) => lineByOut.has(pair.out.id));
  const findAsked = (key: string | undefined) =>
    asked.transfers.find((hop) => toTickRef(dayKey, hop.lineId) === key);
  const cardIds = new Set(input.allCards.map((card) => card.id));
  const arrivedByAccount = getArrivedByAccount(matched, (pair) => {
    const key = lineByOut.get(pair.out.id) ?? pair.into.id;
    const hop = findAsked(key);
    const isCardMoney =
      hop !== undefined &&
      hop.fromAccountId !== landingId &&
      hop.parts.every((part) => cardIds.has(part.itemId));
    return { key, cents: isCardMoney ? hop.cents : null };
  });
  const sent = matched.reduce((totals, pair) => {
    const key = lineByOut.get(pair.out.id) ?? pair.out.id;
    const held = totals.get(key);
    return totals.set(key, {
      from: pair.out.accountId ?? '',
      cents: (held?.cents ?? 0) + pair.out.amountCents,
    });
  }, new Map<string, { from: string; cents: Cents }>());
  const solve = (getPassedOn: (key: string) => Cents | null) => {
    const sentByAccount = [...sent].reduce(
      (totals, [key, { from, cents }]) =>
        totals.set(
          from,
          (totals.get(from) ?? 0) + Math.min(cents, getPassedOn(key) ?? cents),
        ),
      new Map<string, Cents>(),
    );
    const { accounts, usedByAccount } = getAccountsBeforeMatches(
      input,
      context,
      matched,
      arrivedByAccount,
      sentByAccount,
    );
    const current = build(
      getInputBeforeMatches(input, matched, accounts, plan.shares),
    );
    return { current, usedByAccount };
  };
  // Money sent onward covers only what the next hop asks; anything over that has left for good. Once per hop of a route.
  const isPassedOn = matched.some(({ out }) =>
    input.accounts.some(
      (account) => account.id === out.accountId && account.isPullAccount,
    ),
  );
  const { current, usedByAccount } = (isPassedOn ? [0, 1] : []).reduce(
    (solved) =>
      solve(
        (key) =>
          solved.current.transfers.find(
            (hop) => toTickRef(dayKey, hop.lineId) === key,
          )?.cents ?? 0,
      ),
    solve(() => null),
  );
  const movedByLineId = matched.reduce((moved, pair) => {
    const lineId = findAsked(lineByOut.get(pair.out.id))?.lineId;
    return lineId === undefined
      ? moved
      : moved.set(lineId, (moved.get(lineId) ?? 0) - pair.into.amountCents);
  }, new Map<string, Cents>());
  const gone = asked.transfers
    .filter(
      (hop) =>
        movedByLineId.has(hop.lineId) &&
        !current.transfers.some((entry) => entry.lineId === hop.lineId),
    )
    .map((hop) => ({ ...hop, cents: 0, parts: [], byOn: null }));
  const transfers = [...current.transfers, ...gone].reduce<{
    used: ReadonlyMap<string, Cents>;
    list: PayTransfer[];
  }>(
    ({ used, list }, hop) => {
      const moved = movedByLineId.get(hop.lineId) ?? 0;
      const usedLeft = used.get(hop.toAccountId) ?? 0;
      const usedHere = Math.min(moved, usedLeft);
      const left = Math.max(0, hop.cents - (moved - usedHere));
      const cents = moved > 0 ? left + moved : hop.cents;
      const extraPart = {
        itemId: MOVED_EXTRA_PART_ID,
        name: 'Extra moved',
        cents: cents - hop.cents,
        dueOn: null,
        finalAccountId: hop.toAccountId,
      };
      return {
        used: new Map(used).set(hop.toAccountId, usedLeft - usedHere),
        list: [
          ...list,
          {
            ...hop,
            cents,
            parts:
              extraPart.cents > 0 && hop.parts.length > 0
                ? [...hop.parts, extraPart]
                : hop.parts,
          },
        ],
      };
    },
    { used: usedByAccount, list: [] },
  ).list;
  return { ...current, transfers };
}
