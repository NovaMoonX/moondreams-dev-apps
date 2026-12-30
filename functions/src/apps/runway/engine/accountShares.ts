// Generated from src/apps/runway/engine/accountShares.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  getHolderById,
  getKeptInAccountId,
  resolvePayFromAccountId,
} from './accounts.js';
import {
  CARD_PAYMENT_CATEGORY,
  STARTED_PAYMENT_WINDOW_DAYS,
} from './cards.js';
import type { CashAccount, StartedOut } from './cash.js';
import { DAY_MS } from './dates.js';
import type {
  Cents,
  DateOnly,
  OpenAccount,
  OpenCard,
  OpenPurchase,
} from '../runwayTypes.js';

export interface ShareItemInput {
  id: string;
  kind: 'goal' | 'bill' | 'envelope' | 'horizon';
  /** A goal, envelope, bill or event that stopped holding money: it is in no account. */
  isReleased: boolean;
}

export type SharePurchase = Pick<
  OpenPurchase,
  | 'id'
  | 'date'
  | 'source'
  | 'status'
  | 'amountCents'
  | 'accountId'
  | 'lines'
  | 'pairedWithId'
  | 'pairKind'
> & {
  createdAt?: number;
  paidByCardId?: string | null;
  category?: string | null;
  emailWaiting?: boolean | null;
};

export interface AccountSharesInput {
  /** Every account, archived and uncounted ones included, so an item's holder is found. */
  accounts: readonly OpenAccount[];
  /** The accounts that count with the figure `getCashPosition` reads for each. */
  cashAccounts: readonly CashAccount[];
  mainAccountId: string | null;
  assignedByItem: Readonly<Record<string, Cents>>;
  /** What each card owes, from the same balances the cash position reads. */
  reserveByCard: Readonly<Record<string, Cents>>;
  items: readonly ShareItemInput[];
  /** The goal each Horizon event draws its money from, by event id. */
  horizonGoalIds: Readonly<Record<string, string>>;
  cards: readonly Pick<OpenCard, 'id' | 'payFromAccountId'>[];
  /** The window and Needs a home together. */
  purchases: readonly SharePurchase[];
  twinnedEmailIds?: ReadonlySet<string>;
  /** Purchases a move between two accounts already holds as its bank transfer; such a pair is not counted as moving a card's money. */
  claimedPurchaseIds?: ReadonlySet<string>;
  waitingMoves?: readonly WaitingMoveInput[];
  today: DateOnly;
  /** Money out of an account that a started payment was matched to, whatever the bank calls it. */
  leftPurchaseIds?: ReadonlySet<string>;
  /** Card payments the person started that no account shows leaving yet: what was moved for one is not there for another card. */
  startedPayments?: readonly {
    cardId: string;
    cents: Cents;
    on: DateOnly;
  }[];
  /** What ticked payday moves carried for bills not paid yet, which sits where each move ends rather than where the bill is kept. */
  carried?: readonly CarriedPart[];
  /** The card money in a payday's transfer, by its money-out purchase; a transfer not listed may all be for a card. */
  cardCentsByMove?: Readonly<Record<string, MoveCardCents>>;
  /** Card money in payday moves ticked that no bank transfer shows yet: it counts at the paying account from the tick. */
  tickedCardParts?: readonly TickedCardPart[];
  /** Started payments' money still in an account though the card no longer asks for it, the same list the cash position takes off. */
  startedOut?: readonly StartedOut[];
}

/** Part of a bill's money a ticked payday move carried to `accountId`. */
export interface CarriedPart {
  dayKey: string;
  itemId: string;
  accountId: string;
  cents: Cents;
}

export interface TickedCardPart {
  cardId: string;
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  /** The day it was ticked, which is when what each card needed was worked out. */
  on: DateOnly;
  /** It has only reached an account on the way, so the rest of its route is still asked for. */
  isStop?: boolean;
}

/** Card money a transfer carried on for another account, or only part of the way to the account the card is paid from. */
export interface RoutedCardPart {
  cardId: string;
  /** The account it set out from. */
  fromAccountId: string;
  cents: Cents;
  /** It has only reached an account on the way, so the rest of its route is still asked for. */
  isStop: boolean;
}

export interface MoveCardCents {
  byCard: Readonly<Record<string, Cents>>;
  /** Money the payday's list does not explain, which any card may take. */
  otherCents: Cents;
  /** Beside what `byCard` counts from the account the transfer left. */
  routed?: readonly RoutedCardPart[];
}

export type WaitingDoor =
  | { kind: 'payday'; dayKey: string }
  | { kind: 'todo'; moveId: string }
  | { kind: 'card'; cardId: string };

export interface WaitingMoveInput {
  door: WaitingDoor;
  fromAccountId: string;
  toAccountId: string;
  code: string | null;
  /** The person ticked it off and no balance shows it yet: nothing is left to do, and the money is still where it was. */
  isSent?: boolean;
  /** What the money is for; a part with no item (Free to Spend) is shown nowhere, since a balance already holds it. Card money is still held where it waits, so it changes no share. */
  parts: {
    itemId: string | null;
    name: string;
    cents: Cents;
    finalAccountId: string;
    /** Set on a sent transfer's card money, which already counts at the account it ends in. */
    cardId?: string;
  }[];
}

export interface WaitingMove {
  otherAccountId: string;
  isSent: boolean;
  cents: Cents;
  items: { id: string; name: string; cents: Cents }[];
  code: string | null;
  door: WaitingDoor;
}

export interface ShareItem {
  id: string;
  cents: Cents;
}

/** One reason a card's money is in an account; a transfer that took money out of it is negative. */
export type CardMoneyPart =
  | {
      kind: 'charge';
      purchaseId: string;
      itemId: string | null;
      cents: Cents;
    }
  | {
      kind: 'moved';
      /** The bank transfer's side that left the other account; null while only a tick says it moved. */
      purchaseId: string | null;
      otherAccountId: string;
      on: DateOnly;
      cents: Cents;
    }
  | { kind: 'unexplained'; cents: Cents };

export interface CardMoneyHere {
  cardId: string;
  cents: Cents;
  /** What `cents` is made of; the parts always add up to it. */
  parts: CardMoneyPart[];
  /** The items whose charges it is; empty for money no charge explains. */
  itemIds: string[];
}

export interface AccountShare {
  accountId: string;
  balanceCents: Cents | null;
  /** Items the account holds by choice. */
  held: ShareItem[];
  /** Items counted here because this is the main account and nothing else holds them. */
  counted: ShareItem[];
  /** What of `held` a payday move brought for a bill kept elsewhere. */
  carried: CarriedPart[];
  /** Money owed on a card that waits here. */
  cardMoney: CardMoneyHere[];
  /** A pending charge on this account. */
  pendingCents: Cents;
  /** The charges that make up `pendingCents`, one per purchase. */
  pending: ShareItem[];
  /** Card payments the person started that have not left this account yet and that no card money here covers. */
  startedOut: { cardId: string; cents: Cents }[];
  /** Negative when more is placed here than it holds. Counts what waits to leave as taken and what is on its way in as already here. */
  freeCents: Cents | null;
  waitingOut: WaitingMove[];
  waitingIn: WaitingMove[];
}

export interface CardTransfer {
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  itemIds: string[];
  /** Part of it is for charges with no envelope or goal. */
  hasOther: boolean;
}

export interface CardNeed {
  cardId: string;
  payFromAccountId: string;
  transfers: CardTransfer[];
}

export interface AccountShares {
  accounts: AccountShare[];
  /** What the cash position takes off the cash that no counted account can hold, because there is no main account that counts. */
  unplaced: { cents: Cents; itemIds: string[] };
  /** `cashCents - committedCents - envelopesCents` before its clamp: the shares added up, less what is unplaced; null while a balance is unknown. */
  freeCents: Cents | null;
  /** The moves each card still needs before it can be paid. */
  cardNeeds: CardNeed[];
}

interface Row {
  accountId: string | null;
  itemId: string;
  cents: Cents;
}

const NO_ITEM = '';
const ANY_CARD = '';

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

const groupBy = <T>(list: readonly T[], keyOf: (value: T) => string) =>
  list.reduce(
    (groups, value) =>
      groups.set(keyOf(value), [...(groups.get(keyOf(value)) ?? []), value]),
    new Map<string, T[]>(),
  );

/** Each account's net cents per item over some rows, zero items dropped. */
const toTotals = (rows: readonly Row[]) =>
  [...groupBy(rows, (row) => row.accountId ?? '\0')].flatMap(([, list]) => {
    const byItem = [...groupBy(list, (row) => row.itemId)]
      .map(([itemId, itemRows]) => ({
        itemId,
        cents: sum(itemRows.map((row) => row.cents)),
      }))
      .filter((entry) => entry.cents !== 0);
    return byItem.length === 0
      ? []
      : [
          {
            accountId: list[0].accountId,
            byItem,
            cents: sum(byItem.map((entry) => entry.cents)),
          },
        ];
  });

/** Walks a card's charges newest first until the card's owed amount is covered; each line's cents belong to its item, and what no charge explains is left over. */
const walkCharges = (
  owedCents: Cents,
  charges: readonly SharePurchase[],
): {
  lines: {
    purchaseId: string;
    itemId: string;
    cents: Cents;
    date: DateOnly;
  }[];
  leftCents: Cents;
  oldestOn: DateOnly | null;
} => {
  const ordered = [...charges].sort(
    (a, b) =>
      b.date - a.date ||
      (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
      b.id.localeCompare(a.id),
  );
  const flat = ordered.flatMap((purchase) =>
    purchase.lines.map((line) => ({
      purchaseId: purchase.id,
      itemId: line.envelopeId ?? NO_ITEM,
      cents: line.cents,
      date: purchase.date,
    })),
  );
  const walked = flat.reduce<{
    leftCents: Cents;
    lines: typeof flat;
    oldestOn: DateOnly | null;
  }>(
    (state, line) => {
      if (state.leftCents <= 0 || line.cents === 0) return state;
      const take =
        line.cents < 0 ? line.cents : Math.min(line.cents, state.leftCents);
      return {
        leftCents: state.leftCents - take,
        lines: [...state.lines, { ...line, cents: take }],
        oldestOn: take > 0 ? line.date : state.oldestOn,
      };
    },
    { leftCents: owedCents, lines: [], oldestOn: null },
  );
  return walked;
};

const mergeParts = (parts: readonly CardMoneyPart[]) =>
  [
    ...groupBy(parts, (part) =>
      part.kind === 'charge'
        ? `charge|${part.purchaseId}|${part.itemId ?? ''}`
        : part.kind === 'moved'
          ? `moved|${part.purchaseId ?? part.on}|${part.otherAccountId}|${part.cents < 0}`
          : part.kind,
    ).values(),
  ]
    .map((list) => ({ ...list[0], cents: sum(list.map((one) => one.cents)) }))
    .filter((part) => part.cents !== 0);

interface PairedMove {
  id: string;
  /** The bank transfer's money-out purchase; null while only a tick says it moved. */
  purchaseId: string | null;
  fromAccountId: string;
  toAccountId: string;
  /** What of it can be a card's money. */
  cents: Cents;
  /** What of it a payday's list says is for something else. */
  otherCents: Cents;
  cards: MoveCardCents | null;
  on: DateOnly;
  /** Ticked, with no bank transfer yet, so no balance holds it. */
  isTicked: boolean;
  /** It ends in an account on the way to the one its card is paid from. */
  isStop: boolean;
}

/** How far back a card payment looks for the transfers made for it before it turns to older ones: a statement cycle and a few days. */
const MOVED_FOR_PAYMENT_DAYS = 35;

/** What is left of each transfer once the card payments that left its account have used it up. A payment takes a transfer of exactly its amount first, then the recent ones oldest first (the newest may be for the next statement), then older ones, latest first; what a payment still to leave takes is kept for its own card. */
const spendMoves = (
  moves: readonly PairedMove[],
  payments: readonly {
    accountId: string;
    cents: Cents;
    on: DateOnly;
    forCardId: string | null;
  }[],
) =>
  [...payments]
    .sort((a, b) => a.on - b.on)
    .reduce<{
      left: Map<string, Cents>;
      kept: { cardId: string; moveId: string; cents: Cents }[];
    }>(
      (state, payment) =>
        moves
          .filter(
            (move) =>
              move.toAccountId === payment.accountId &&
              // A tick's list already left out what was paid by that day.
              (move.isTicked ? move.on < payment.on : move.on <= payment.on),
          )
          .map((move) => ({
            ...move,
            isExact: state.left.get(move.id) === payment.cents,
            isRecent: move.on >= payment.on - MOVED_FOR_PAYMENT_DAYS * DAY_MS,
          }))
          .sort(
            (a, b) =>
              Number(b.isExact) - Number(a.isExact) ||
              Number(b.isRecent) - Number(a.isRecent) ||
              (a.isRecent ? a.on - b.on : b.on - a.on) ||
              a.id.localeCompare(b.id),
          )
          .reduce(
            (inner, move) => {
              const has = inner.left.get(move.id) ?? 0;
              const cents = Math.min(has, inner.unpaid);
              return cents <= 0
                ? inner
                : {
                    unpaid: inner.unpaid - cents,
                    left: new Map(inner.left).set(move.id, has - cents),
                    kept:
                      payment.forCardId === null
                        ? inner.kept
                        : [
                            ...inner.kept,
                            {
                              cardId: payment.forCardId,
                              moveId: move.id,
                              cents,
                            },
                          ],
                  };
            },
            { ...state, unpaid: payment.cents },
          ),
      {
        left: new Map(moves.map((move) => [move.id, move.cents])),
        kept: [],
      },
    );

/** Where every counted account's balance goes: what it holds, the card money waiting in it and its own share of Free to Spend, so the shares add up to the cash position's free figure. */
export function getAccountShares(input: AccountSharesInput): AccountShares {
  const countedIds = new Set(input.cashAccounts.map((account) => account.id));
  const holderById = getHolderById(input.accounts);
  const mainCounted =
    input.mainAccountId !== null && countedIds.has(input.mainAccountId)
      ? input.mainAccountId
      : null;
  const toShareAccount = (accountId: string | null) =>
    accountId !== null && countedIds.has(accountId) ? accountId : mainCounted;
  const keptIn = (itemId: string): string | null => {
    if (itemId === NO_ITEM) return input.mainAccountId;
    const goalId = input.horizonGoalIds[itemId];
    return getKeptInAccountId(
      goalId ?? itemId,
      input.accounts,
      input.mainAccountId,
    );
  };

  const carriedOf = (itemId: string, heldCents: Cents, homeId: string | null) =>
    (input.carried ?? [])
      .filter(
        (part) =>
          part.itemId === itemId &&
          part.accountId !== homeId &&
          countedIds.has(part.accountId),
      )
      .reduce<CarriedPart[]>((taken, part) => {
        const left = heldCents - sum(taken.map((entry) => entry.cents));
        const cents = Math.min(part.cents, left);
        return cents > 0 ? [...taken, { ...part, cents }] : taken;
      }, []);
  const itemRows = input.items
    .filter((item) => !item.isReleased)
    .flatMap((item) => {
      const assigned = input.assignedByItem[item.id] ?? 0;
      const cents =
        item.kind === 'envelope' || item.kind === 'horizon'
          ? Math.max(0, assigned)
          : assigned;
      const goalId = input.horizonGoalIds[item.id];
      const holder =
        holderById[item.kind === 'horizon' ? (goalId ?? item.id) : item.id];
      const isOutside = holder !== undefined && !countedIds.has(holder);
      if (cents === 0) return [];
      if (isOutside && (item.kind === 'goal' || item.kind === 'envelope')) {
        return [];
      }
      const isHeld = holder !== undefined && countedIds.has(holder);
      const homeId = isHeld ? holder : mainCounted;
      const carried =
        item.kind === 'bill' ? carriedOf(item.id, cents, homeId) : [];
      const homeCents = cents - sum(carried.map((part) => part.cents));
      return [
        ...(homeCents === 0
          ? []
          : [
              {
                id: item.id,
                cents: homeCents,
                isHeld,
                accountId: homeId,
                carried: null,
              },
            ]),
        ...carried.map((part) => ({
          id: item.id,
          cents: part.cents,
          isHeld: true,
          accountId: part.accountId,
          carried: part,
        })),
      ];
    });

  const pendingByAccount = input.purchases
    .filter(
      (purchase) =>
        (purchase.source === 'link'
          ? purchase.status === 'pending'
          : purchase.source === 'email' &&
            purchase.emailWaiting === true &&
            !(input.twinnedEmailIds ?? new Set<string>()).has(purchase.id)) &&
        purchase.amountCents > 0 &&
        purchase.accountId !== null &&
        countedIds.has(purchase.accountId),
    )
    .reduce(
      (byId, purchase) =>
        byId.set(purchase.accountId ?? '', [
          ...(byId.get(purchase.accountId ?? '') ?? []),
          { id: purchase.id, cents: purchase.amountCents },
        ]),
      new Map<string, ShareItem[]>(),
    );

  const landedMoves = input.purchases.flatMap((into): PairedMove[] => {
    const out = input.purchases.find(
      (purchase) => purchase.id === into.pairedWithId,
    );
    const cards = out ? (input.cardCentsByMove?.[out.id] ?? null) : null;
    const cardCents =
      out === undefined
        ? 0
        : cards === null
          ? out.amountCents
          : Math.min(
              out.amountCents,
              sum(Object.values(cards.byCard)) + cards.otherCents,
            );
    const routed = cards?.routed ?? [];
    return into.pairKind === 'transfer' &&
      into.amountCents < 0 &&
      out !== undefined &&
      !input.claimedPurchaseIds?.has(out.id) &&
      !input.claimedPurchaseIds?.has(into.id) &&
      out.pairedWithId === into.id &&
      out.amountCents === -into.amountCents &&
      out.accountId !== null &&
      into.accountId !== null
      ? [
          {
            id: out.id,
            purchaseId: out.id,
            fromAccountId: out.accountId,
            toAccountId: into.accountId,
            cents: cardCents,
            otherCents: Math.max(
              0,
              out.amountCents -
                cardCents -
                sum(routed.map((part) => part.cents)),
            ),
            cards,
            on: out.date,
            isTicked: false,
            isStop: false,
          },
          ...routed.map((part, index) => ({
            id: `${out.id}:${index}`,
            purchaseId: out.id,
            fromAccountId: part.fromAccountId,
            toAccountId: into.accountId ?? '',
            cents: part.cents,
            otherCents: 0,
            cards: { byCard: { [part.cardId]: part.cents }, otherCents: 0 },
            on: out.date,
            isTicked: false,
            isStop: part.isStop,
          })),
        ]
      : [];
  });
  // After the bank's own, so a transfer that did land is used first.
  const pairedMoves = [
    ...landedMoves,
    ...(input.tickedCardParts ?? []).map((part, index): PairedMove => ({
      id: `ticked:${index}`,
      purchaseId: null,
      fromAccountId: part.fromAccountId,
      toAccountId: part.toAccountId,
      cents: part.cents,
      otherCents: 0,
      cards: { byCard: { [part.cardId]: part.cents }, otherCents: 0 },
      on: part.on,
      isTicked: true,
      isStop: part.isStop === true,
    })),
  ];
  const payFromOf = (cardId: string) =>
    resolvePayFromAccountId(
      input.cards.find((entry) => entry.id === cardId)?.payFromAccountId ??
        null,
      input.accounts,
    );
  const started = (input.startedPayments ?? []).flatMap((payment) => {
    const accountId = payFromOf(payment.cardId);
    return accountId === null
      ? []
      : [
          {
            accountId,
            cents: payment.cents,
            on: payment.on,
            forCardId: payment.cardId,
          },
        ];
  });
  const outOfAccounts = input.purchases.filter(
    (purchase) =>
      purchase.amountCents > 0 &&
      purchase.accountId !== null &&
      (purchase.paidByCardId ?? null) === null,
  );
  const isCardPayment = (purchase: SharePurchase) =>
    purchase.pairKind === 'cardPayment' ||
    purchase.category === CARD_PAYMENT_CATEGORY ||
    input.leftPurchaseIds?.has(purchase.id) === true;
  const cardPayments = outOfAccounts.filter(isCardPayment);
  // Until a card shows the payment it still asks for the money, so what was moved for it still answers that. A refund of the same amount is not the payment, and one credit answers for one payment.
  const { onItsWay } = cardPayments
    .filter(
      (purchase) =>
        purchase.pairKind !== 'cardPayment' &&
        input.leftPurchaseIds?.has(purchase.id) !== true &&
        purchase.date > input.today - STARTED_PAYMENT_WINDOW_DAYS * DAY_MS,
    )
    .sort((a, b) => a.date - b.date || a.id.localeCompare(b.id))
    .reduce<{ credits: SharePurchase[]; onItsWay: SharePurchase[] }>(
      (acc, purchase) => {
        const shown = acc.credits.find(
          (credit) =>
            credit.amountCents === -purchase.amountCents &&
            Math.abs(credit.date - purchase.date) <=
              STARTED_PAYMENT_WINDOW_DAYS * DAY_MS,
        );
        return shown === undefined
          ? { ...acc, onItsWay: [...acc.onItsWay, purchase] }
          : {
              ...acc,
              credits: acc.credits.filter((credit) => credit !== shown),
            };
      },
      {
        credits: input.purchases.filter(
          (credit) =>
            (credit.paidByCardId ?? null) !== null &&
            credit.amountCents < 0 &&
            credit.category === CARD_PAYMENT_CATEGORY &&
            (credit.pairedWithId ?? null) === null,
        ),
        onItsWay: [],
      },
    );
  const paidOut = cardPayments
    .filter((purchase) => !onItsWay.includes(purchase))
    .map((purchase) => ({
      accountId: purchase.accountId ?? '',
      cents: purchase.amountCents,
      on: purchase.date,
      forCardId: null,
    }));
  const spent = spendMoves(pairedMoves, [...paidOut, ...started]);
  const leftByMove = new Map(spent.left);
  const listedLeft = new Map(
    pairedMoves.flatMap((move) =>
      move.cards === null
        ? []
        : [
            [
              move.id,
              new Map([
                ...Object.entries(move.cards.byCard),
                [ANY_CARD, move.cards.otherCents],
              ]),
            ] as const,
          ],
    ),
  );
  // Moved money can't be more than the account still holds, whatever took the rest.
  const roomByAccount = new Map(
    input.cashAccounts.flatMap((cash) =>
      cash.cents === null
        ? []
        : [
            [
              cash.id,
              Math.max(
                0,
                cash.cents +
                  sum(
                    onItsWay
                      .filter((purchase) => purchase.accountId === cash.id)
                      .map((purchase) => purchase.amountCents),
                  ) -
                  sum(
                    (pendingByAccount.get(cash.id) ?? []).map(
                      (entry) => entry.cents,
                    ),
                  ),
              ),
            ] as const,
          ],
    ),
  );
  const roomByCard = started.reduce((byCard, payment) => {
    const room = roomByAccount.get(payment.accountId);
    if (room === undefined) return byCard;
    const cents = Math.min(room, payment.cents);
    roomByAccount.set(payment.accountId, room - cents);
    return byCard.set(
      payment.forCardId,
      (byCard.get(payment.forCardId) ?? 0) + cents,
    );
  }, new Map<string, Cents>());

  const twinned = input.twinnedEmailIds ?? new Set<string>();
  const cardIds = [
    ...new Set([
      ...input.cards.map((card) => card.id),
      ...Object.keys(input.reserveByCard),
    ]),
  ].sort();
  const owing = cardIds.flatMap((cardId) => {
    const owedCents = Math.max(0, input.reserveByCard[cardId] ?? 0);
    if (owedCents === 0) return [];
    const charges = input.purchases.filter(
      (purchase) =>
        (purchase.paidByCardId ?? null) === cardId &&
        purchase.lines.length > 0 &&
        !twinned.has(purchase.id),
    );
    return [{ cardId, walked: walkCharges(owedCents, charges) }];
  });
  // Bills take moved money too: when an account would read short, what else has left it since the transfers is not card money there.
  roomByAccount.forEach((room, accountId) => {
    const into = landedMoves.filter(
      (move) =>
        move.toAccountId === accountId && (leftByMove.get(move.id) ?? 0) > 0,
    );
    if (into.length === 0) return;
    const placedCents =
      sum(
        itemRows
          .filter((item) => item.accountId === accountId)
          .map((item) => item.cents),
      ) +
      sum(
        owing.flatMap(({ walked }) =>
          walked.lines
            .filter((line) => toShareAccount(keptIn(line.itemId)) === accountId)
            .map((line) => line.cents),
        ),
      );
    // Day by day, so a bill takes only what had arrived by then.
    const stillCents = [
      ...into.map((move) => ({
        on: move.on,
        cents: (leftByMove.get(move.id) ?? 0) + move.otherCents,
      })),
      ...outOfAccounts
        .filter(
          (purchase) =>
            purchase.accountId === accountId &&
            purchase.source === 'link' &&
            purchase.status !== 'pending' &&
            !isCardPayment(purchase),
        )
        .map((purchase) => ({
          on: purchase.date,
          cents: -purchase.amountCents,
        })),
    ]
      .sort((a, b) => a.on - b.on || b.cents - a.cents)
      .reduce((left, entry) => Math.max(0, left + entry.cents), 0);
    roomByAccount.set(
      accountId,
      Math.min(room, Math.max(0, room - placedCents, stillCents)),
    );
  });
  const cardResults = owing.flatMap(({ cardId, walked }) => {
    const payFromId = payFromOf(cardId);
    const walkedRows = walked.lines.map((line): Row => ({
      accountId: toShareAccount(keptIn(line.itemId)),
      itemId: line.itemId,
      cents: line.cents,
    }));
    const leftRows: Row[] =
      walked.leftCents > 0
        ? [
            {
              accountId: toShareAccount(input.mainAccountId),
              itemId: NO_ITEM,
              cents: walked.leftCents,
            },
          ]
        : [];
    const rows = [...walkedRows, ...leftRows];
    const ownLeft = new Map(
      [
        ...groupBy(
          spent.kept.filter((entry) => entry.cardId === cardId),
          (entry) => entry.moveId,
        ),
      ].map(([moveId, list]) => [
        moveId,
        sum(list.map((entry) => entry.cents)),
      ]),
    );
    const movedParts: { accountId: string; part: CardMoneyPart }[] = [];
    const movedRows =
      payFromId === null || walked.oldestOn === null
        ? []
        : toTotals(rows).flatMap((total) => {
            const fromId = total.accountId;
            if (fromId === null || fromId === payFromId || total.cents <= 0) {
              return [];
            }
            const takes = pairedMoves
              .filter(
                (move) =>
                  move.fromAccountId === fromId &&
                  (move.isStop
                    ? move.toAccountId !== payFromId &&
                      countedIds.has(move.toAccountId)
                    : move.toAccountId === payFromId),
              )
              .reduce<{ move: PairedMove; cents: Cents }[]>((list, move) => {
                const wanted =
                  total.cents - sum(list.map((entry) => entry.cents));
                const own = ownLeft.get(move.id) ?? 0;
                const listed = listedLeft.get(move.id);
                const listedOwn = listed?.get(cardId) ?? 0;
                const shared =
                  move.on >= (walked.oldestOn ?? 0)
                    ? Math.min(
                        leftByMove.get(move.id) ?? 0,
                        listed === undefined
                          ? Infinity
                          : listedOwn + (listed.get(ANY_CARD) ?? 0),
                      )
                    : 0;
                const hasOwnRoom = !move.isTicked && !move.isStop;
                const ownRoom = hasOwnRoom ? (roomByCard.get(cardId) ?? 0) : 0;
                const room = move.isTicked
                  ? undefined
                  : roomByAccount.get(move.toAccountId);
                const cents = Math.max(
                  0,
                  Math.min(
                    wanted,
                    own + shared,
                    room === undefined ? Infinity : ownRoom + room,
                  ),
                );
                if (cents === 0) return list;
                const fromOwn = Math.min(cents, own);
                const fromOwnRoom = Math.min(cents, ownRoom);
                ownLeft.set(move.id, own - fromOwn);
                if (listed !== undefined) {
                  const fromListed = Math.min(cents - fromOwn, listedOwn);
                  listed.set(cardId, listedOwn - fromListed);
                  listed.set(
                    ANY_CARD,
                    (listed.get(ANY_CARD) ?? 0) -
                      (cents - fromOwn - fromListed),
                  );
                }
                leftByMove.set(
                  move.id,
                  (leftByMove.get(move.id) ?? 0) - (cents - fromOwn),
                );
                if (hasOwnRoom) {
                  roomByCard.set(cardId, ownRoom - fromOwnRoom);
                }
                if (room !== undefined) {
                  roomByAccount.set(
                    move.toAccountId,
                    room - (cents - fromOwnRoom),
                  );
                }
                return [...list, { move, cents }];
              }, []);
            movedParts.push(
              ...takes.flatMap(({ move, cents }) => {
                const shape = {
                  kind: 'moved' as const,
                  purchaseId: move.purchaseId,
                  on: move.on,
                };
                return [
                  {
                    accountId: fromId,
                    part: {
                      ...shape,
                      otherAccountId: move.toAccountId,
                      cents: -cents,
                    },
                  },
                  {
                    accountId: move.toAccountId,
                    part: { ...shape, otherAccountId: fromId, cents },
                  },
                ];
              }),
            );
            return takes.reduce<{ left: typeof total.byItem; rows: Row[] }>(
              (state, { move, cents }) =>
                state.left.reduce<typeof state & { wanted: Cents }>(
                  (inner, entry) => {
                    const part = Math.max(
                      0,
                      Math.min(entry.cents, inner.wanted),
                    );
                    return {
                      wanted: inner.wanted - part,
                      left: [
                        ...inner.left,
                        { ...entry, cents: entry.cents - part },
                      ],
                      rows:
                        part === 0
                          ? inner.rows
                          : [
                              ...inner.rows,
                              {
                                accountId: fromId,
                                itemId: entry.itemId,
                                cents: -part,
                              },
                              {
                                accountId: move.toAccountId,
                                itemId: entry.itemId,
                                cents: part,
                              },
                            ],
                    };
                  },
                  { wanted: cents, left: [], rows: state.rows },
                ),
              { left: total.byItem, rows: [] },
            ).rows;
          });
    const finalTotals = toTotals([...rows, ...movedRows]);
    const parts = [
      ...walked.lines.map((line) => ({
        accountId: toShareAccount(keptIn(line.itemId)),
        part: {
          kind: 'charge' as const,
          purchaseId: line.purchaseId,
          itemId: line.itemId === NO_ITEM ? null : line.itemId,
          cents: line.cents,
        },
      })),
      ...leftRows.map((row) => ({
        accountId: row.accountId,
        part: { kind: 'unexplained' as const, cents: row.cents },
      })),
      ...movedParts,
    ];
    const transfers = finalTotals.flatMap((total): CardTransfer[] =>
      payFromId === null ||
      total.accountId === null ||
      total.accountId === payFromId ||
      total.cents <= 0
        ? []
        : [
            {
              fromAccountId: total.accountId,
              toAccountId: payFromId,
              cents: total.cents,
              itemIds: total.byItem
                .filter((entry) => entry.itemId !== NO_ITEM && entry.cents > 0)
                .map((entry) => entry.itemId),
              hasOther: total.byItem.some(
                (entry) => entry.itemId === NO_ITEM && entry.cents > 0,
              ),
            },
          ],
    );
    return [
      {
        cardId,
        payFromId,
        totals: finalTotals,
        parts,
        transfers: transfers.sort(
          (a, b) =>
            a.fromAccountId.localeCompare(b.fromAccountId) || b.cents - a.cents,
        ),
      },
    ];
  });

  const cardRows = cardResults.flatMap((result) =>
    result.totals.map((total) => ({
      cardId: result.cardId,
      shareAccountId: toShareAccount(total.accountId),
      cents: total.cents,
      parts: result.parts
        .filter((entry) => entry.accountId === total.accountId)
        .map((entry) => entry.part),
      itemIds: total.byItem
        .filter((entry) => entry.itemId !== NO_ITEM)
        .map((entry) => entry.itemId),
    })),
  );

  const accounts = input.cashAccounts.map((cash): AccountShare => {
    const mine = itemRows.filter((item) => item.accountId === cash.id);
    const cardMoney = [
      ...groupBy(
        cardRows.filter((row) => row.shareAccountId === cash.id),
        (row) => row.cardId,
      ),
    ].map(([cardId, list]): CardMoneyHere => ({
      cardId,
      cents: sum(list.map((row) => row.cents)),
      parts: mergeParts(list.flatMap((row) => row.parts)),
      itemIds: [...new Set(list.flatMap((row) => row.itemIds))],
    }));
    const pending = pendingByAccount.get(cash.id) ?? [];
    const pendingCents = sum(pending.map((entry) => entry.cents));
    const startedOut = (input.startedOut ?? [])
      .filter((entry) => entry.accountId === cash.id)
      .map(({ cardId, cents }) => ({ cardId, cents }));
    const heldItems = [
      ...groupBy(
        mine.filter((item) => item.isHeld),
        (item) => item.id,
      ),
    ].map(([id, list]) => ({ id, cents: sum(list.map((one) => one.cents)) }));
    const countedItems = mine
      .filter((item) => !item.isHeld)
      .map(({ id, cents }) => ({ id, cents }));
    const placedCents =
      sum([...heldItems, ...countedItems].map((item) => item.cents)) +
      sum(cardMoney.map((entry) => entry.cents)) +
      pendingCents +
      sum(startedOut.map((entry) => entry.cents));
    return {
      accountId: cash.id,
      balanceCents: cash.cents,
      held: heldItems,
      counted: countedItems,
      carried: mine.flatMap((item) =>
        item.carried === null ? [] : [item.carried],
      ),
      cardMoney,
      pendingCents,
      pending,
      startedOut,
      freeCents: cash.cents === null ? null : cash.cents - placedCents,
      waitingOut: [],
      waitingIn: [],
    };
  });

  const unplacedItems = itemRows.filter((item) => item.accountId === null);
  const unplacedCards = cardRows.filter((row) => row.shareAccountId === null);
  const unplaced = {
    cents:
      sum(unplacedItems.map((item) => item.cents)) +
      sum(unplacedCards.map((row) => row.cents)),
    itemIds: [
      ...new Set([
        ...unplacedItems.map((item) => item.id),
        ...unplacedCards.flatMap((row) => row.itemIds),
      ]),
    ],
  };
  const hasUnknown = accounts.some((account) => account.freeCents === null);
  const shares: AccountShares = {
    accounts,
    unplaced,
    freeCents: hasUnknown
      ? null
      : sum(accounts.map((account) => account.freeCents ?? 0)) - unplaced.cents,
    cardNeeds: cardResults.flatMap((result) =>
      result.payFromId === null || result.transfers.length === 0
        ? []
        : [
            {
              cardId: result.cardId,
              payFromAccountId: result.payFromId,
              transfers: result.transfers,
            },
          ],
    ),
  };
  return applyWaitingMoves(shares, input.waitingMoves ?? []);
}

/** Lays the transfers not yet made over the shares. Only money for an item kept in the account it ends in counts, or a bill's money the same payday already moved toward it, so a hop through a middle account nets to nothing there. */
export function applyWaitingMoves(
  shares: AccountShares,
  moves: readonly WaitingMoveInput[],
): AccountShares {
  if (moves.length === 0) return shares;
  const byId = new Map(
    shares.accounts.map((entry) => [entry.accountId, entry]),
  );
  // Money one payday carried is not waiting on another payday's transfer for the same bill.
  const ownedOf = (itemId: string, accountId: string, door: WaitingDoor) => {
    const owner = byId.get(accountId);
    if (owner === undefined) return 0;
    const placed = [...owner.held, ...owner.counted].filter(
      (entry) => entry.id === itemId,
    );
    const fromOthers = owner.carried.filter(
      (part) =>
        part.itemId === itemId &&
        !(door.kind === 'payday' && door.dayKey === part.dayKey),
    );
    return (
      sum(placed.map((entry) => entry.cents)) -
      sum(fromOthers.map((part) => part.cents))
    );
  };
  const cardMoneyOf = (cardId: string, accountId: string) =>
    byId.get(accountId)?.cardMoney.find((entry) => entry.cardId === cardId)
      ?.cents ?? 0;
  // An item's money leaves its source once: two moves naming it never claim more than its account keeps, per hop leg.
  const resolvedAll = moves.reduce<{
    used: Map<string, Cents>;
    list: {
      move: WaitingMoveInput;
      items: WaitingMove['items'];
      cents: Cents;
    }[];
  }>(
    (state, move) => {
      if (!byId.has(move.fromAccountId) || !byId.has(move.toAccountId)) {
        return state;
      }
      if (move.door.kind === 'card') {
        const cents = sum(move.parts.map((part) => part.cents));
        return cents > 0
          ? {
              ...state,
              list: [
                ...state.list,
                {
                  move,
                  cents,
                  items: move.parts.flatMap((part) =>
                    part.itemId === null
                      ? []
                      : [
                          {
                            id: part.itemId,
                            name: part.name,
                            cents: part.cents,
                          },
                        ],
                  ),
                },
              ],
            }
          : state;
      }
      const items = move.parts.reduce<WaitingMove['items']>((merged, part) => {
        if (part.itemId === null) return merged;
        const key = `${part.itemId}|${move.fromAccountId}|${part.finalAccountId}`;
        const taken = state.used.get(key) ?? 0;
        const cents = Math.min(
          part.cents,
          (part.cardId === undefined
            ? ownedOf(part.itemId, part.finalAccountId, move.door)
            : cardMoneyOf(part.cardId, part.finalAccountId)) - taken,
        );
        if (cents <= 0) return merged;
        state.used.set(key, taken + cents);
        return merged.some((entry) => entry.id === part.itemId)
          ? merged.map((entry) =>
              entry.id === part.itemId
                ? { ...entry, cents: entry.cents + cents }
                : entry,
            )
          : [...merged, { id: part.itemId, name: part.name, cents }];
      }, []);
      const cents = sum(items.map((item) => item.cents));
      return cents > 0
        ? { ...state, list: [...state.list, { move, items, cents }] }
        : state;
    },
    { used: new Map(), list: [] },
  ).list;
  // A transfer is sized to what the receiver needs, so a receiver that is not short without it (or is, by far less, while the sender can't cover it) already shows it, whenever its balance was read. The last hop is weighed first, since what it takes is what the hop before it brought.
  type Resolved = (typeof resolvedAll)[number];
  const sent = resolvedAll.filter(({ move }) => move.isSent === true);
  const hopsAfter = (entry: Resolved, seen: readonly Resolved[]): number =>
    Math.max(
      0,
      ...sent
        .filter(
          (other) =>
            other.move.fromAccountId === entry.move.toAccountId &&
            other !== entry &&
            !seen.includes(other) &&
            other.items.some((item) =>
              entry.items.some((mine) => mine.id === item.id),
            ),
        )
        .map((other) => 1 + hopsAfter(other, [...seen, entry])),
    );
  const withMove = (free: Map<string, Cents | null>, entry: Resolved) => {
    const shift = (id: string, cents: Cents) => {
      const now = free.get(id) ?? null;
      return now === null ? null : now + cents;
    };
    const { fromAccountId, toAccountId } = entry.move;
    return new Map(free)
      .set(fromAccountId, shift(fromAccountId, -entry.cents))
      .set(toAccountId, shift(toAccountId, entry.cents));
  };
  const alreadyShown = [...sent]
    .sort((a, b) => hopsAfter(a, []) - hopsAfter(b, []))
    .reduce<{ free: Map<string, Cents | null>; gone: Resolved[] }>(
      (state, entry) => {
        const from = state.free.get(entry.move.fromAccountId) ?? null;
        const to = state.free.get(entry.move.toAccountId) ?? null;
        const short = to === null ? entry.cents : Math.max(0, -to);
        const isShown =
          short === 0 ||
          (from !== null && from < entry.cents && short * 2 < entry.cents);
        return isShown
          ? { ...state, gone: [...state.gone, entry] }
          : { ...state, free: withMove(state.free, entry) };
      },
      {
        free: resolvedAll
          .filter(
            ({ move }) => move.isSent !== true && move.door.kind !== 'card',
          )
          .reduce(
            withMove,
            new Map<string, Cents | null>(
              shares.accounts.map((entry) => [
                entry.accountId,
                entry.freeCents,
              ]),
            ),
          ),
        gone: [],
      },
    ).gone;
  const resolved = resolvedAll.filter((entry) => !alreadyShown.includes(entry));
  const accounts = shares.accounts.map((entry): AccountShare => {
    const toWaiting =
      (otherOf: (move: WaitingMoveInput) => string) =>
      ({ move, items, cents }: (typeof resolved)[number]): WaitingMove => ({
        otherAccountId: otherOf(move),
        isSent: move.isSent === true,
        cents,
        items,
        code: move.code,
        door: move.door,
      });
    const waitingOut = resolved
      .filter(
        ({ move }) =>
          move.fromAccountId === entry.accountId && move.door.kind !== 'card',
      )
      .map(toWaiting((move) => move.toAccountId));
    const waitingIn = resolved
      .filter(({ move }) => move.toAccountId === entry.accountId)
      .map(toWaiting((move) => move.fromAccountId));
    return {
      ...entry,
      waitingOut,
      waitingIn,
      freeCents:
        entry.freeCents === null
          ? null
          : entry.freeCents -
            sum(waitingOut.map((move) => move.cents)) +
            sum(
              waitingIn
                .filter((move) => move.door.kind !== 'card')
                .map((move) => move.cents),
            ),
    };
  });
  return {
    ...shares,
    accounts,
    freeCents: accounts.some((entry) => entry.freeCents === null)
      ? null
      : sum(accounts.map((entry) => entry.freeCents ?? 0)) -
        shares.unplaced.cents,
  };
}
