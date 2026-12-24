// Generated from src/apps/runway/engine/movedMoney.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  AccountShare,
  AccountShares,
  CardMoneyHere,
  CardMoneyPart,
} from './accountShares.js';
import { DAY_MS } from './dates.js';
import { PAIR_DAYS } from './matching.js';
import type { Cents, DateOnly, OpenPurchase } from '../runwayTypes.js';

export type MovedPurchase = Pick<
  OpenPurchase,
  | 'id'
  | 'date'
  | 'status'
  | 'source'
  | 'amountCents'
  | 'accountId'
  | 'pairedWithId'
  | 'pairKind'
>;

/** A transfer ticked by hand, less what the bank has already matched to it. */
export interface TickedMove {
  id: string;
  fromAccountId: string | null;
  toAccountId: string;
  cents: Cents;
  tickedOn: DateOnly;
}

export interface MovedAccount {
  id: string;
  balanceOn: DateOnly | null;
  isFromBank: boolean;
}

export interface MovedMoneyInput {
  accounts: readonly MovedAccount[];
  purchases: readonly MovedPurchase[];
  ticked: readonly TickedMove[];
  cards: readonly { id: string; payFromId: string | null }[];
  today: DateOnly;
}

/** Money already moved that an account's balance does not show yet; negative for money that has left it. */
export interface MovedMoney {
  id: string;
  otherAccountId: string;
  cents: Cents;
  movedOn: DateOnly;
  /** What ends it: the bank showing the transfer, the balance reaching its day, or a later balance typed. */
  until: 'shown' | 'balance' | 'typed';
}

interface Side {
  accountId: string;
  entry: Omit<MovedMoney, 'otherAccountId' | 'cents'> & {
    otherAccountId: string;
    cents: Cents;
  };
}

/** Card money that travelled with a transfer, to be read where it went. */
interface Carried {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  movedOn: DateOnly;
}

const isSideOfPair = (
  into: MovedPurchase,
  byId: ReadonlyMap<string, MovedPurchase>,
) => {
  const out = byId.get(into.pairedWithId ?? '');
  return into.pairKind === 'transfer' &&
    into.amountCents < 0 &&
    out !== undefined &&
    out.pairedWithId === into.id &&
    out.amountCents === -into.amountCents
    ? out
    : null;
};

/** Each matched transfer's sides whose balance is from before it. A pending charge is already set aside where it sits. */
function getPaired(input: MovedMoneyInput) {
  const byId = new Map(input.purchases.map((entry) => [entry.id, entry]));
  const accounts = new Map(input.accounts.map((entry) => [entry.id, entry]));
  const isOlder = (accountId: string, on: DateOnly) => {
    const balanceOn = accounts.get(accountId)?.balanceOn ?? null;
    return balanceOn !== null && balanceOn < on;
  };
  return input.purchases.flatMap((into) => {
    const out = isSideOfPair(into, byId);
    if (
      out === null ||
      out.accountId === null ||
      into.accountId === null ||
      out.accountId === into.accountId
    ) {
      return [];
    }
    const isComing =
      into.status === 'pending'
        ? (accounts.get(into.accountId)?.balanceOn ?? null) !== null
        : isOlder(into.accountId, into.date);
    const isGoing =
      out.status !== 'pending' && isOlder(out.accountId, out.date);
    return [
      {
        outId: out.id,
        fromAccountId: out.accountId,
        toAccountId: into.accountId,
        cents: out.amountCents,
        movedOn: into.date,
        outOn: out.date,
        isComing,
        isGoing,
      },
    ];
  });
}

/**
 * Each side of a ticked transfer judged by its own account: a typed balance holds it once typed on a later day; a bank
 * one once it shows its own transaction, and with none it is trusted after the days a transfer can take.
 */
function getTicked(input: MovedMoneyInput) {
  const accounts = new Map(input.accounts.map((entry) => [entry.id, entry]));
  const own = input.purchases
    .filter((entry) => entry.source === 'link' && entry.pairedWithId === null)
    .sort((a, b) => a.date - b.date || a.id.localeCompare(b.id));
  const sorted = [...input.ticked]
    .filter((move) => move.cents > 0)
    // Newest first, so an older tick never claims a later move's transaction.
    .sort((a, b) => b.tickedOn - a.tickedOn || a.id.localeCompare(b.id));
  return sorted.reduce<{
    shown: ReadonlySet<string>;
    list: {
      move: TickedMove;
      from: MovedMoney['until'] | null;
      to: MovedMoney['until'] | null;
      isMade: boolean;
    }[];
  }>(
    ({ shown, list }, move) => {
      const isRecent = input.today <= move.tickedOn + PAIR_DAYS * DAY_MS;
      const judge = (accountId: string | null, amountCents: Cents) => {
        const account =
          accountId === null ? undefined : accounts.get(accountId);
        if (account === undefined || account.balanceOn === null) {
          return { until: null, foundId: null, isProof: false };
        }
        if (!account.isFromBank) {
          return {
            until:
              account.balanceOn <= move.tickedOn ? ('typed' as const) : null,
            foundId: null,
            isProof: true,
          };
        }
        const found = own.find(
          (entry) =>
            !shown.has(entry.id) &&
            entry.accountId === account.id &&
            entry.amountCents === amountCents &&
            entry.date >= move.tickedOn &&
            entry.date <= move.tickedOn + PAIR_DAYS * DAY_MS,
        );
        if (found === undefined) {
          return {
            until: isRecent ? ('shown' as const) : null,
            foundId: null,
            isProof: false,
          };
        }
        const isPending = found.status === 'pending';
        const isShort = isPending
          ? amountCents < 0
          : account.balanceOn < found.date;
        return {
          until: isShort ? ('balance' as const) : null,
          foundId: found.id,
          isProof: true,
        };
      };
      const from = judge(move.fromAccountId, move.cents);
      const to = judge(move.toAccountId, -move.cents);
      const found = [from.foundId, to.foundId].flatMap((id) => id ?? []);
      return {
        shown: new Set([...shown, ...found]),
        list: [
          ...list,
          {
            move,
            from: from.until,
            to: to.until,
            isMade: isRecent || from.isProof || to.isProof,
          },
        ],
      };
    },
    { shown: new Set(), list: [] },
  ).list;
}

const sumCents = (list: readonly { cents: number }[]) =>
  list.reduce((total, entry) => total + entry.cents, 0);

/** Moves up to a transfer's money in card charges from where it left to the account that pays the card. */
function carryCardMoney(
  accounts: readonly AccountShare[],
  carried: Carried,
  input: MovedMoneyInput,
): AccountShare[] {
  const dates = new Map(input.purchases.map((entry) => [entry.id, entry.date]));
  const from = accounts.find(
    (entry) => entry.accountId === carried.fromAccountId,
  );
  const to = accounts.find((entry) => entry.accountId === carried.toAccountId);
  if (!from || !to) return [...accounts];
  const paid = new Set(
    input.cards.flatMap((card) =>
      card.payFromId === carried.toAccountId ? [card.id] : [],
    ),
  );
  const placed = sumCents(
    from.cardMoney.flatMap((entry) =>
      entry.parts.filter(
        (part) =>
          part.kind === 'moved' &&
          part.purchaseId === carried.id &&
          part.cents < 0,
      ),
    ),
  );
  const taken = from.cardMoney.reduce<{
    left: Cents;
    list: { money: CardMoneyHere; cents: Cents }[];
  }>(
    ({ left, list }, money) => {
      if (!paid.has(money.cardId)) return { left, list };
      const charged = sumCents(
        money.parts.filter(
          (part) =>
            part.kind === 'charge' &&
            (dates.get(part.purchaseId) ?? 0) <= carried.movedOn,
        ),
      );
      const cents = Math.max(0, Math.min(left, money.cents, charged));
      return cents === 0
        ? { left, list }
        : { left: left - cents, list: [...list, { money, cents }] };
    },
    // What the shares already moved for this transfer is not moved twice.
    { left: carried.cents + placed, list: [] },
  ).list;
  if (taken.length === 0) return [...accounts];
  const partOf = (otherAccountId: string, cents: Cents): CardMoneyPart => ({
    kind: 'moved',
    purchaseId: carried.id,
    on: carried.movedOn,
    otherAccountId,
    cents,
  });
  const shift = (
    share: AccountShare,
    otherAccountId: string,
    sign: 1 | -1,
  ): AccountShare => ({
    ...share,
    freeCents:
      share.freeCents === null
        ? null
        : share.freeCents - sign * sumCents(taken),
    cardMoney: [
      ...share.cardMoney,
      ...taken
        .filter(
          ({ money }) =>
            !share.cardMoney.some((entry) => entry.cardId === money.cardId),
        )
        .map(({ money }) => ({ ...money, cents: 0, parts: [] })),
    ].flatMap((entry) => {
      const cents =
        sign * (taken.find((t) => t.money.cardId === entry.cardId)?.cents ?? 0);
      if (cents === 0) return [entry];
      return entry.cents + cents === 0
        ? []
        : [
            {
              ...entry,
              cents: entry.cents + cents,
              parts: [...entry.parts, partOf(otherAccountId, cents)],
            },
          ];
    }),
  });
  return accounts.map((share) => {
    if (share.accountId === carried.fromAccountId) {
      return shift(share, carried.toAccountId, -1);
    }
    return share.accountId === carried.toAccountId
      ? shift(share, carried.fromAccountId, 1)
      : share;
  });
}

/**
 * Lays money already moved over the shares of the balances that do not show it yet. It changes each account's free
 * money and where card money is read, never the total, what a card needs or what is waiting to be moved.
 */
export function applyMovedMoney(
  shares: AccountShares,
  input: MovedMoneyInput,
): AccountShares {
  const paired = getPaired(input);
  const ticked = getTicked(input);
  const toSides = (move: {
    id: string;
    fromAccountId: string | null;
    toAccountId: string;
    cents: Cents;
    movedOn: DateOnly;
    outOn: DateOnly;
    from: MovedMoney['until'] | null;
    to: MovedMoney['until'] | null;
  }): Side[] => [
    ...(move.to === null
      ? []
      : [
          {
            accountId: move.toAccountId,
            entry: {
              id: `${move.id}-in`,
              otherAccountId: move.fromAccountId ?? '',
              cents: move.cents,
              movedOn: move.movedOn,
              until: move.to,
            },
          },
        ]),
    ...(move.from === null || move.fromAccountId === null
      ? []
      : [
          {
            accountId: move.fromAccountId,
            entry: {
              id: `${move.id}-out`,
              otherAccountId: move.toAccountId,
              cents: -move.cents,
              movedOn: move.outOn,
              until: move.from,
            },
          },
        ]),
  ];
  const sides = [
    ...paired.flatMap((pair) =>
      toSides({
        ...pair,
        id: pair.outId,
        from: pair.isGoing ? 'balance' : null,
        to: pair.isComing ? 'balance' : null,
      }),
    ),
    ...ticked.flatMap(({ move, from, to }) =>
      toSides({
        ...move,
        movedOn: move.tickedOn,
        outOn: move.tickedOn,
        from,
        to,
      }),
    ),
  ];
  // The shares limit what a matched transfer carries by the payer's balance, which may not hold all of a ticked one yet.
  const carried: Carried[] = [
    ...paired
      .filter(
        (pair) =>
          pair.isComing ||
          input.ticked.some(
            (move) =>
              move.fromAccountId === pair.fromAccountId &&
              move.toAccountId === pair.toAccountId,
          ),
      )
      .map((pair) => ({ ...pair, id: pair.outId })),
    ...ticked.flatMap(({ move, isMade }) =>
      isMade && move.fromAccountId !== null
        ? [
            {
              ...move,
              fromAccountId: move.fromAccountId,
              movedOn: move.tickedOn,
            },
          ]
        : [],
    ),
  ];
  const accounts = carried.reduce<AccountShare[]>(
    (list, move) => carryCardMoney(list, move, input),
    shares.accounts,
  );
  return {
    ...shares,
    accounts: accounts.map((share) => {
      const moved = sides.flatMap((side) =>
        side.accountId === share.accountId ? [side.entry] : [],
      );
      return moved.length === 0
        ? share
        : {
            ...share,
            moved,
            freeCents:
              share.freeCents === null
                ? null
                : share.freeCents + sumCents(moved),
          };
    }),
  };
}
