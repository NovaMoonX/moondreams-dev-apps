// Generated from src/apps/runway/engine/payTransfers.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  Cents,
  DateOnly,
  MoneyRoute,
  OpenAccount,
} from '../runwayTypes.js';

import { areSameBank, getKeptInAccountId } from './accounts.js';
import type { AccountMove } from './moves.js';
import { findRoute } from './routes.js';
import { getTransferCode } from './transferCodes.js';

export interface TransferLineInput {
  itemId: string;
  name: string;
  cents: Cents;
}

export interface PayTransfersInput {
  dayKey: string;
  accounts: readonly Pick<
    OpenAccount,
    'id' | 'holds' | 'updatedAt' | 'isPullAccount' | 'institution'
  >[];
  routes: readonly MoneyRoute[];
  /** The account the day's pay landed in, else the main account; null when neither is known. */
  landingAccountId: string | null;
  mainAccountId: string | null;
  moves: readonly AccountMove[];
  /** Each bill due inside the move window, by id, with the account it is paid from (null when none is set). */
  windowBillPayFrom: ReadonlyMap<string, string | null>;
  /** The day's funded lines, the ones that put money aside. */
  lines: readonly TransferLineInput[];
  freeToSpendCents: Cents;
  accountNameById: Readonly<Record<string, string>>;
}

export interface TransferPart {
  /** The bill, card or line the money is for. */
  itemId: string;
  name: string;
  cents: Cents;
  /** The day a bill or card it is for pulls; null for money set aside. */
  dueOn: DateOnly | null;
  /** Where this money ends up, which a hop on the way only passes on. */
  finalAccountId: string;
}

export interface PayTransfer {
  /** What ticks it in the day's `doneLineIds`. */
  lineId: string;
  /** The memo code of a hop between two accounts at one bank; null between banks, where a transfer takes no memo. */
  code: string | null;
  fromAccountId: string | null;
  toAccountId: string;
  cents: Cents;
  parts: TransferPart[];
  /** The earliest day a bill or card it is for pulls; null when it only sets money aside. */
  byOn: DateOnly | null;
  /** No route joins the two accounts, so the hop is drawn as a direct one. */
  isUnrouted: boolean;
}

export interface PayStayItem {
  /** Null for Free to Spend. */
  itemId: string | null;
  name: string;
  cents: Cents;
}

export interface PayStays {
  accountId: string;
  items: PayStayItem[];
  totalCents: Cents;
}

export interface PayTransfersPlan {
  transfers: PayTransfer[];
  /** Null when the pay's account is not known. */
  stays: PayStays | null;
}

/** The part id of Free to Spend when it is sent on to a main account the pay did not land in. */
export const FREE_TO_SPEND_PART_ID = 'free-to-spend';

/** Parts that say how the money already moved bears on a hop; neither is something the hop is for. */
export const MOVED_EXTRA_PART_ID = 'moved-extra';
export const ALREADY_MOVED_PART_ID = 'already-moved';

/**
 * What moved money covers of each part a transfer asks for, listed in the order it covers them: what is due first
 * wherever it ends up, undated money last; on a tie, money going on before money that stays.
 */
function coverMoved(
  asks: readonly TransferPart[],
  toAccountId: string,
  moved: Cents,
) {
  const goesOn = (part: TransferPart) => part.finalAccountId !== toAccountId;
  return [...asks]
    .sort(
      (a, b) =>
        (a.dueOn ?? Infinity) - (b.dueOn ?? Infinity) ||
        Number(goesOn(b)) - Number(goesOn(a)),
    )
    .reduce<{ skip: Cents; cuts: Map<TransferPart, Cents> }>(
      (state, part) => {
        const cut = Math.min(state.skip, part.cents);
        return { skip: state.skip - cut, cuts: state.cuts.set(part, cut) };
      },
      { skip: Math.max(0, moved), cuts: new Map() },
    ).cuts;
}

/** What the moved money covers of each part: a record's own card first, then the rest in the order parts are met. */
function getCuts(
  asks: TransferPart[],
  toAccountId: string,
  moved: Cents,
  recorded: ReadonlyMap<string, Cents>,
): ReadonlyMap<TransferPart, Cents> {
  const named = asks.reduce<{
    left: Cents;
    cards: Map<string, Cents>;
    cuts: Map<TransferPart, Cents>;
  }>(
    ({ left, cards, cuts }, part) => {
      const cut = Math.max(
        0,
        Math.min(left, part.cents, cards.get(part.itemId) ?? 0),
      );
      return {
        left: left - cut,
        cards: cards.set(part.itemId, (cards.get(part.itemId) ?? 0) - cut),
        cuts: cuts.set(part, cut),
      };
    },
    { left: Math.max(0, moved), cards: new Map(recorded), cuts: new Map() },
  );
  const rest = asks.map((part) => ({
    ...part,
    cents: part.cents - (named.cuts.get(part) ?? 0),
  }));
  const others = coverMoved(rest, toAccountId, named.left);
  return new Map(
    asks.map((part, at) => [
      part,
      (named.cuts.get(part) ?? 0) + (others.get(rest[at]) ?? 0),
    ]),
  );
}

/**
 * A transfer part way moved, as what is left: the moved money that still counts toward it comes off its parts, and
 * the part for what was moved beyond them, which has paid bills since, leaves it.
 */
export function toLeftTransfer(
  transfer: PayTransfer,
  moved: Cents,
  /** The part of `moved` recorded for a card, which comes off that card's part first. */
  recorded: ReadonlyMap<string, Cents> = new Map(),
) {
  const asks = transfer.parts.filter(
    (part) => part.itemId !== MOVED_EXTRA_PART_ID,
  );
  const usedCents = transfer.parts.reduce(
    (sum, part) =>
      part.itemId === MOVED_EXTRA_PART_ID ? sum + part.cents : sum,
    0,
  );
  const counted = moved - usedCents;
  const already = {
    itemId: ALREADY_MOVED_PART_ID,
    name: 'Already moved',
    cents: -counted,
    dueOn: null,
    finalAccountId: transfer.toAccountId,
  };
  return {
    usedCents,
    covered: [
      ...getCuts(asks, transfer.toAccountId, counted, recorded),
    ].flatMap(([part, cents]) =>
      cents > 0 ? [{ name: part.name, isWhole: cents === part.cents }] : [],
    ),
    transfer: {
      ...transfer,
      cents: transfer.cents - moved,
      parts: counted > 0 && asks.length > 0 ? [...asks, already] : asks,
    },
  };
}

/**
 * A transfer as it still has to be made, for Home and the account sheets; null once it has all moved.
 */
export function getOpenTransfer(
  transfer: PayTransfer,
  moved: Cents,
  /** The part of `moved` recorded for a card, which comes off that card's part first. */
  recorded: ReadonlyMap<string, Cents> = new Map(),
): PayTransfer | null {
  if (moved <= 0) return transfer;
  if (moved >= transfer.cents) return null;
  const cents = transfer.cents - moved;
  const asks = transfer.parts.filter(
    (part) => part.itemId !== MOVED_EXTRA_PART_ID,
  );
  const cuts = getCuts(
    asks,
    transfer.toAccountId,
    asks.reduce((sum, part) => sum + part.cents, 0) - cents,
    recorded,
  );
  const parts = asks.flatMap((part) => {
    const left = part.cents - (cuts.get(part) ?? 0);
    return left > 0 ? [{ ...part, cents: left }] : [];
  });
  return { ...transfer, cents, parts };
}

export const NO_TRANSFERS: PayTransfersPlan = { transfers: [], stays: null };

/** The id a hop is ticked by: the old `move:<to>` when it leaves the landing account, so earlier ticks keep their meaning. */
export const getHopLineId = (
  landingAccountId: string | null,
  fromAccountId: string | null,
  toAccountId: string,
) =>
  fromAccountId === null || fromAccountId === landingAccountId
    ? `move:${toAccountId}`
    : `move:${fromAccountId}>${toAccountId}`;

interface Destination {
  accountId: string;
  byOn: DateOnly | null;
  parts: Omit<TransferPart, 'finalAccountId'>[];
}

interface Hop {
  fromAccountId: string;
  toAccountId: string;
  depth: number;
  isUnrouted: boolean;
  byOn: DateOnly | null;
  parts: TransferPart[];
}

/** What moveCents covers of a move's items: a typed balance already holds the earliest ones. */
const getMoveParts = (move: AccountMove): Destination['parts'] => {
  const covered = Math.max(0, move.pullsCents - move.moveCents);
  return move.items.reduce<{ skip: Cents; parts: Destination['parts'] }>(
    ({ skip, parts }, item) => {
      const cents = item.cents - Math.min(skip, item.cents);
      return {
        skip: Math.max(0, skip - item.cents),
        parts:
          cents > 0
            ? [
                ...parts,
                { itemId: item.id, name: item.name, cents, dueOn: item.dueOn },
              ]
            : parts,
      };
    },
    { skip: covered, parts: [] },
  ).parts;
};

const addDestination = (
  list: Destination[],
  next: Destination,
): Destination[] =>
  list.some((entry) => entry.accountId === next.accountId)
    ? list.map((entry) =>
        entry.accountId === next.accountId
          ? {
              ...entry,
              byOn:
                entry.byOn === null || next.byOn === null
                  ? (entry.byOn ?? next.byOn)
                  : Math.min(entry.byOn, next.byOn),
              parts: [...entry.parts, ...next.parts],
            }
          : entry,
      )
    : [...list, next];

const mergeParts = (parts: readonly TransferPart[]): TransferPart[] =>
  parts.reduce<TransferPart[]>((merged, part) => {
    const same = merged.find(
      (entry) =>
        entry.itemId === part.itemId &&
        entry.name === part.name &&
        entry.finalAccountId === part.finalAccountId,
    );
    return same
      ? merged.map((entry) =>
          entry === same
            ? { ...entry, cents: entry.cents + part.cents }
            : entry,
        )
      : [...merged, part];
  }, []);

const joinTransfers = (a: PayTransfer, b: PayTransfer): PayTransfer => {
  const parts = mergeParts([...a.parts, ...b.parts]);
  return {
    ...a,
    cents: parts.reduce((sum, part) => sum + part.cents, 0),
    parts,
    byOn:
      a.byOn === null || b.byOn === null
        ? (a.byOn ?? b.byOn)
        : Math.min(a.byOn, b.byOn),
  };
};

/**
 * The transfers a confirmed pay asks for, one per hop between the person's accounts: the money each pull account
 * needs for what it pays before the next pay, and the money of each funded line kept in another account than the one
 * the pay landed in, sent along the person's routes. A hop several destinations pass through is one line with every part
 * it carries. What stays in the landing account is listed beside it.
 */
export function getPayTransfers(input: PayTransfersInput): PayTransfersPlan {
  const { dayKey, landingAccountId } = input;
  const getCode = (fromAccountId: string | null, toAccountId: string) =>
    areSameBank(input.accounts, fromAccountId, toAccountId)
      ? getTransferCode(dayKey, fromAccountId, toAccountId)
      : null;
  if (landingAccountId === null) {
    return {
      transfers: input.moves.map((move): PayTransfer => ({
        lineId: getHopLineId(
          null,
          move.heldInAccountId ?? null,
          move.accountId,
        ),
        code: getCode(move.heldInAccountId ?? null, move.accountId),
        fromAccountId: move.heldInAccountId ?? null,
        toAccountId: move.accountId,
        cents: move.moveCents,
        parts: getMoveParts(move).map((part) => ({
          ...part,
          finalAccountId: move.accountId,
        })),
        byOn: move.byOn,
        isUnrouted: false,
      })),
      stays: null,
    };
  }
  const isHeldElsewhere = (move: AccountMove) =>
    move.heldInAccountId != null && move.heldInAccountId !== landingAccountId;
  const moveDestinations = input.moves
    .filter(
      (move) => move.accountId !== landingAccountId && !isHeldElsewhere(move),
    )
    .map((move): Destination => ({
      accountId: move.accountId,
      byOn: move.byOn,
      parts: getMoveParts(move),
    }));
  const placed = input.lines
    .filter((line) => line.cents > 0)
    .map((line) => ({
      line,
      accountId: getKeptInAccountId(
        line.itemId,
        input.accounts,
        input.mainAccountId,
      ),
    }));
  const pulls = input.accounts.filter((account) => account.isPullAccount);
  const getPayFromId = (accountId: string | null) =>
    pulls.some((account) => account.id === accountId)
      ? accountId
      : pulls.length === 1
        ? pulls[0].id
        : null;
  const holdingDestinations = placed
    .filter(
      ({ line, accountId }) =>
        accountId !== null &&
        accountId !== landingAccountId &&
        !(
          input.windowBillPayFrom.has(line.itemId) &&
          getPayFromId(input.windowBillPayFrom.get(line.itemId) ?? null) !==
            null
        ),
    )
    .map(({ line, accountId }) => ({
      accountId: accountId as string,
      byOn: null,
      parts: [
        {
          itemId: line.itemId,
          name: line.name,
          cents: line.cents,
          dueOn: null,
        },
      ],
    }));
  const freeGoesToMain =
    input.freeToSpendCents > 0 &&
    input.mainAccountId !== null &&
    input.mainAccountId !== landingAccountId &&
    input.accounts.some((account) => account.id === input.mainAccountId);
  const freeDestinations: Destination[] = freeGoesToMain
    ? [
        {
          accountId: input.mainAccountId as string,
          byOn: null,
          parts: [
            {
              itemId: FREE_TO_SPEND_PART_ID,
              name: 'Free to Spend',
              cents: input.freeToSpendCents,
              dueOn: null,
            },
          ],
        },
      ]
    : [];
  const destinations = [
    ...moveDestinations,
    ...holdingDestinations,
    ...freeDestinations,
  ].reduce(addDestination, []);
  const hops = destinations
    .flatMap((destination): Hop[] => {
      const route = findRoute(
        input.routes,
        landingAccountId,
        destination.accountId,
      );
      const path = route ?? [landingAccountId, destination.accountId];
      return path.slice(1).map((toAccountId, index) => ({
        fromAccountId: path[index],
        toAccountId,
        depth: index,
        isUnrouted: route === null,
        byOn: destination.byOn,
        parts: destination.parts.map((part) => ({
          ...part,
          finalAccountId: destination.accountId,
        })),
      }));
    })
    .reduce<Hop[]>((merged, hop) => {
      const same = merged.find(
        (entry) =>
          entry.fromAccountId === hop.fromAccountId &&
          entry.toAccountId === hop.toAccountId,
      );
      if (!same) return [...merged, hop];
      return merged.map((entry) =>
        entry === same
          ? {
              ...entry,
              depth: Math.min(entry.depth, hop.depth),
              isUnrouted: entry.isUnrouted && hop.isUnrouted,
              byOn:
                entry.byOn === null || hop.byOn === null
                  ? (entry.byOn ?? hop.byOn)
                  : Math.min(entry.byOn, hop.byOn),
              parts: [...entry.parts, ...hop.parts],
            }
          : entry,
      );
    }, []);
  const nameOf = (id: string) => input.accountNameById[id] ?? id;
  const transfers = [...hops]
    .sort(
      (a, b) =>
        a.depth - b.depth ||
        nameOf(a.toAccountId).localeCompare(nameOf(b.toAccountId)) ||
        a.toAccountId.localeCompare(b.toAccountId),
    )
    .map((hop): PayTransfer => {
      const parts = mergeParts(hop.parts);
      return {
        lineId: getHopLineId(
          landingAccountId,
          hop.fromAccountId,
          hop.toAccountId,
        ),
        code: getCode(hop.fromAccountId, hop.toAccountId),
        fromAccountId: hop.fromAccountId,
        toAccountId: hop.toAccountId,
        cents: parts.reduce((sum, part) => sum + part.cents, 0),
        parts,
        byOn: hop.byOn,
        isUnrouted: hop.isUnrouted,
      };
    });
  const heldTransfers = input.moves
    .filter(isHeldElsewhere)
    .map((move): PayTransfer => {
      const fromAccountId = move.heldInAccountId as string;
      return {
        lineId: getHopLineId(landingAccountId, fromAccountId, move.accountId),
        code: getCode(fromAccountId, move.accountId),
        fromAccountId,
        toAccountId: move.accountId,
        cents: move.moveCents,
        parts: getMoveParts(move).map((part) => ({
          ...part,
          finalAccountId: move.accountId,
        })),
        byOn: move.byOn,
        isUnrouted: false,
      };
    })
    .reduce<PayTransfer[]>(
      (merged, next) =>
        merged.some((entry) => entry.lineId === next.lineId)
          ? merged.map((entry) =>
              entry.lineId === next.lineId ? joinTransfers(entry, next) : entry,
            )
          : [...merged, next],
      [],
    );
  const allTransfers = heldTransfers.reduce(
    (list, held) =>
      list.some((entry) => entry.lineId === held.lineId)
        ? list.map((entry) =>
            entry.lineId === held.lineId ? joinTransfers(entry, held) : entry,
          )
        : [...list, held],
    transfers,
  );
  const stayItems: PayStayItem[] = [
    ...placed
      .filter(
        ({ line, accountId }) =>
          accountId === landingAccountId ||
          (input.windowBillPayFrom.has(line.itemId) &&
            getPayFromId(input.windowBillPayFrom.get(line.itemId) ?? null) ===
              landingAccountId),
      )
      .map(({ line }) => ({
        itemId: line.itemId,
        name: line.name,
        cents: line.cents,
      })),
    ...(input.freeToSpendCents > 0 && !freeGoesToMain
      ? [
          {
            itemId: null,
            name: '',
            cents: input.freeToSpendCents,
          },
        ]
      : []),
  ];
  return {
    transfers: allTransfers,
    stays: {
      accountId: landingAccountId,
      items: stayItems,
      totalCents: stayItems.reduce((sum, item) => sum + item.cents, 0),
    },
  };
}

/** What a purchase records of the tick its transfer made: the day, and the line when it is not the old `move:<account>` one. */
export const toTickRef = (dayKey: string, lineId: string) =>
  `${dayKey}|${lineId}`;

/** The day and line a recorded tick names; one recorded before lines were named is the day's `move:<receiving account>`. */
export const readTickRef = (
  tickRef: string,
  receivingAccountId: string | null,
): { dayKey: string; lineId: string } | null => {
  const [dayKey, lineId] = tickRef.split('|');
  if (lineId !== undefined) return { dayKey, lineId };
  return receivingAccountId === null
    ? null
    : { dayKey, lineId: `move:${receivingAccountId}` };
};
