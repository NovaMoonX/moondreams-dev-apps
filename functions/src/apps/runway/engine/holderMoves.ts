// Generated from src/apps/runway/engine/holderMoves.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { areSameBank, getKeptInAccountId } from './accounts.js';
import { DAY_MS, dayInZone } from './dates.js';
import { isTrackingLevel } from './level.js';
import {
  findCodesIn,
  getTransferCode,
} from './transferCodes.js';
import type {
  Cents,
  DateOnly,
  Level,
  MoveRoute,
  OpenAccount,
  OpenMove,
} from '../runwayTypes.js';

/** How long a move that has not reached the bank is listed below Link, from its day; at Link it stays until a transfer reaches it or it is taken back. */
const LISTED_DAYS = 30;
const REACHED_DAYS = 7;
/** How far after the move's day a bank transfer of the same route and amount can still be it. */
const MATCH_DAYS = 7;

type BankedAccount = Pick<OpenAccount, 'id' | 'institution'>;

/** The memo code ("RW-K7P2") a bank transfer carries to identify a move; null between two banks. */
export const getHolderMoveCode = (
  moveId: string,
  route: MoveRoute,
  accounts: readonly BankedAccount[],
): string | null =>
  areSameBank(accounts, route.fromAccountId, route.toAccountId)
    ? getTransferCode(moveId, route.fromAccountId, route.toAccountId)
    : null;

/** Null when one account, either is unknown, or below Track, where a move has no bank transfer to make. */
export const getAccountMoveRoute = (
  level: Level,
  fromAccountId: string | null,
  toAccountId: string | null,
): MoveRoute | null =>
  !isTrackingLevel(level) ||
  fromAccountId === null ||
  toAccountId === null ||
  fromAccountId === toAccountId
    ? null
    : { fromAccountId, toAccountId };

/** The route of money moving between two holders (null is Free to Spend, which sits in the main account); no route when either side is outside the plan. */
export const getHolderMoveRoute = (input: {
  level: Level;
  fromId: string | null;
  toId: string | null;
  isOutside: boolean;
  accounts: readonly Pick<OpenAccount, 'id' | 'holds' | 'updatedAt'>[];
  mainAccountId: string | null;
}): MoveRoute | null => {
  const keptIn = (itemId: string | null) =>
    itemId === null
      ? input.mainAccountId
      : getKeptInAccountId(itemId, input.accounts, input.mainAccountId);
  return input.isOutside
    ? null
    : getAccountMoveRoute(
        input.level,
        keptIn(input.fromId),
        keptIn(input.toId),
      );
};

export interface HolderBankMove {
  id: string;
  purchaseIds: readonly string[];
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  on: DateOnly;
  text: string;
}

export interface HolderMoveTodo {
  moveId: string;
  date: DateOnly;
  route: MoveRoute;
  cents: Cents;
  code: string | null;
  /** The bank transfer that carried it, once seen (Link only); `purchaseIds` is that transfer's id. */
  reached: { purchaseIds: string[]; date: DateOnly } | null;
}

export interface HolderMoveInput {
  moves: readonly OpenMove[];
  level: Level;
  today: DateOnly;
  bankMoves: readonly HolderBankMove[];
  usedBankMoveIds: ReadonlySet<string>;
  accounts: readonly Pick<OpenAccount, 'id' | 'balanceOn' | 'institution'>[];
  /** The person's time zone, for the day a move was taken back; null reads the device's. */
  zone: string | null;
}

interface Candidate {
  moveId: string;
  date: DateOnly;
  route: MoveRoute;
  cents: Cents;
  code: string | null;
  /** The day the move was taken back; a bank transfer after it is not this move. */
  until: DateOnly | null;
}

type Reach = { bank: HolderBankMove; on: DateOnly };

const toCandidate = (
  move: OpenMove,
  accounts: readonly BankedAccount[],
  until: DateOnly | null,
  date: DateOnly = move.date,
): Candidate | null =>
  move.kind !== 'transfer' || (move.payload.route ?? null) === null
    ? null
    : {
        moveId: move.id,
        date,
        route: move.payload.route as MoveRoute,
        cents: move.payload.cents,
        code: getHolderMoveCode(
          move.id,
          move.payload.route as MoveRoute,
          accounts,
        ),
        until,
      };

export const getHolderMoveCodes = (
  moves: readonly OpenMove[],
  accounts: readonly BankedAccount[],
): Set<string> =>
  new Set(
    moves.flatMap((move) => {
      const found = toCandidate(move, accounts, null);
      return found?.code == null ? [] : [found.code];
    }),
  );

const isSameRoute = (bank: HolderBankMove, route: MoveRoute) =>
  bank.fromAccountId === route.fromAccountId &&
  bank.toAccountId === route.toAccountId;

/** Matches each candidate to at most one transfer: by code first, then same route and exact amount within a week of the move's day; a transfer carrying any move's code is never matched by route. */
const reachAll = (
  candidates: readonly Candidate[],
  banks: readonly HolderBankMove[],
  allCodes: ReadonlySet<string>,
): Map<string, Reach> => {
  const sorted = [...candidates].sort(
    (a, b) => a.date - b.date || a.moveId.localeCompare(b.moveId),
  );
  const isInTime = (candidate: Candidate, bank: HolderBankMove) =>
    candidate.until === null || bank.on <= candidate.until;
  const byCode = sorted.reduce<{
    taken: Set<string>;
    found: Map<string, Reach>;
  }>(
    (state, candidate) => {
      const bank = banks.find(
        (entry) =>
          !state.taken.has(entry.id) &&
          isInTime(candidate, entry) &&
          candidate.code !== null &&
          findCodesIn(entry.text).includes(candidate.code),
      );
      if (bank === undefined) return state;
      state.taken.add(bank.id);
      state.found.set(candidate.moveId, { bank, on: bank.on });
      return state;
    },
    { taken: new Set(), found: new Map() },
  );
  return sorted.reduce((state, candidate) => {
    if (state.found.has(candidate.moveId)) return state;
    const bank = banks.find(
      (entry) =>
        !byCode.taken.has(entry.id) &&
        isInTime(candidate, entry) &&
        isSameRoute(entry, candidate.route) &&
        entry.cents === candidate.cents &&
        entry.on >= candidate.date &&
        entry.on - candidate.date <= MATCH_DAYS * DAY_MS &&
        !findCodesIn(entry.text).some((code) => allCodes.has(code)),
    );
    if (bank === undefined) return state;
    byCode.taken.add(bank.id);
    state.found.set(candidate.moveId, { bank, on: bank.on });
    return state;
  }, byCode).found;
};

const toTodo = (candidate: Candidate, reach: Reach | undefined) =>
  ({
    moveId: candidate.moveId,
    date: candidate.date,
    route: candidate.route,
    cents: candidate.cents,
    code: candidate.code,
    reached:
      reach === undefined
        ? null
        : { purchaseIds: [...reach.bank.purchaseIds], date: reach.on },
  }) satisfies HolderMoveTodo;

/** Whether a bank transfer with no code could be the one an unreached move is waiting for (same route, exact amount, within a week of the move), so no payday hop claims it by route alone. */
export const isAwaitedByTodo = (
  todos: readonly HolderMoveTodo[],
  bank: {
    fromAccountId: string;
    toAccountId: string;
    cents: Cents;
    on: number;
  },
): boolean =>
  todos.some(
    (todo) =>
      todo.reached === null &&
      todo.route.fromAccountId === bank.fromAccountId &&
      todo.route.toAccountId === bank.toAccountId &&
      todo.cents === bank.cents &&
      bank.on >= todo.date &&
      bank.on - todo.date <= MATCH_DAYS * DAY_MS,
  );

/** Newest first. Only Link sees a transfer arrive; below it a move drops once both accounts' typed balances are dated on or after it. */
export function getHolderMoveTodos(input: HolderMoveInput): HolderMoveTodo[] {
  const reversals = new Map(
    input.moves.flatMap((move) =>
      move.kind === 'transfer' && move.reversesMoveId
        ? [[move.reversesMoveId, move] as const]
        : [],
    ),
  );
  // A reversal is dated on the original's day so the ledger nets out; the bank sees the take-back on the day it was made.
  const takenBackOn = (reversal: OpenMove) =>
    Math.max(reversal.date, dayInZone(reversal.createdAt, input.zone));
  const originals = input.moves.flatMap((move) => {
    if (move.kind !== 'transfer' || move.reversesMoveId) return [];
    const reversal = reversals.get(move.id);
    const found = toCandidate(
      move,
      input.accounts,
      reversal === undefined ? null : takenBackOn(reversal),
    );
    return found === null ? [] : [found];
  });
  const allCodes = getHolderMoveCodes(input.moves, input.accounts);
  const banks =
    input.level === 'link'
      ? input.bankMoves.filter((bank) => !input.usedBankMoveIds.has(bank.id))
      : [];
  const reached = reachAll(originals, banks, allCodes);
  const taken = new Set(Array.from(reached.values(), (hit) => hit.bank.id));
  const reversalCandidates = originals.flatMap((original) => {
    const reversal = reversals.get(original.moveId);
    if (reversal === undefined || !reached.has(original.moveId)) return [];
    const found = toCandidate(
      reversal,
      input.accounts,
      null,
      takenBackOn(reversal),
    );
    return found === null ? [] : [found];
  });
  const reversalReached = reachAll(
    reversalCandidates,
    banks.filter((bank) => !taken.has(bank.id)),
    allCodes,
  );
  const todos = [
    ...originals.flatMap((candidate) =>
      reversals.has(candidate.moveId) && !reached.has(candidate.moveId)
        ? []
        : [toTodo(candidate, reached.get(candidate.moveId))],
    ),
    ...reversalCandidates.map((candidate) =>
      toTodo(candidate, reversalReached.get(candidate.moveId)),
    ),
  ];
  const typedOn = (accountId: string) =>
    input.accounts.find((account) => account.id === accountId)?.balanceOn ??
    null;
  const isCovered = (todo: HolderMoveTodo) => {
    const from = typedOn(todo.route.fromAccountId);
    const to = typedOn(todo.route.toAccountId);
    return from !== null && to !== null && from >= todo.date && to >= todo.date;
  };
  return todos
    .filter((todo) =>
      todo.reached !== null
        ? input.today - todo.reached.date <= REACHED_DAYS * DAY_MS
        : input.level === 'link' ||
          (input.today - todo.date < LISTED_DAYS * DAY_MS && !isCovered(todo)),
    )
    .sort((a, b) => b.date - a.date || a.moveId.localeCompare(b.moveId));
}

export const getReachedBankIds = (
  todos: readonly HolderMoveTodo[],
): Set<string> =>
  new Set(todos.flatMap((todo) => todo.reached?.purchaseIds ?? []));
