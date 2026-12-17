// Generated from src/apps/runway/engine/accountShares.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  getHolderById,
  getKeptInAccountId,
  resolvePayFromAccountId,
} from './accounts.js';
import type { CashAccount } from './cash.js';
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
}

export interface ShareItem {
  id: string;
  cents: Cents;
}

export interface CardMoneyHere {
  cardId: string;
  cents: Cents;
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
  /** Money owed on a card that waits here. */
  cardMoney: CardMoneyHere[];
  /** A pending charge on this account. */
  pendingCents: Cents;
  /** The charges that make up `pendingCents`, one per purchase. */
  pending: ShareItem[];
  /** Its own share of Free to Spend; negative when more is placed here than it holds; null while the balance is unknown. */
  freeCents: Cents | null;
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
  lines: { itemId: string; cents: Cents; date: DateOnly }[];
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
      return [
        {
          id: item.id,
          cents,
          isHeld,
          accountId: isHeld ? holder : mainCounted,
        },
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

  const pairedMoves = input.purchases.flatMap((into) => {
    const out = input.purchases.find(
      (purchase) => purchase.id === into.pairedWithId,
    );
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
            fromAccountId: out.accountId,
            toAccountId: into.accountId,
            cents: out.amountCents,
            on: out.date,
          },
        ]
      : [];
  });
  const usedByMove = new Map<string, Cents>();

  const twinned = input.twinnedEmailIds ?? new Set<string>();
  const cardIds = [
    ...new Set([
      ...input.cards.map((card) => card.id),
      ...Object.keys(input.reserveByCard),
    ]),
  ].sort();
  const cardResults = cardIds.flatMap((cardId) => {
    const owedCents = Math.max(0, input.reserveByCard[cardId] ?? 0);
    if (owedCents === 0) return [];
    const card = input.cards.find((entry) => entry.id === cardId);
    const payFromId = resolvePayFromAccountId(
      card?.payFromAccountId ?? null,
      input.accounts,
    );
    const charges = input.purchases.filter(
      (purchase) =>
        (purchase.paidByCardId ?? null) === cardId &&
        purchase.lines.length > 0 &&
        !twinned.has(purchase.id),
    );
    const walked = walkCharges(owedCents, charges);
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
    const movedRows =
      payFromId === null || walked.oldestOn === null
        ? []
        : toTotals(rows).flatMap((total) => {
            if (
              total.accountId === null ||
              total.accountId === payFromId ||
              total.cents <= 0
            ) {
              return [];
            }
            const available = pairedMoves.filter(
              (move) =>
                move.fromAccountId === total.accountId &&
                move.toAccountId === payFromId &&
                move.on >= (walked.oldestOn ?? 0),
            );
            const takes = available.reduce<{ id: string; cents: Cents }[]>(
              (list, move) => {
                const wanted =
                  total.cents - sum(list.map((entry) => entry.cents));
                const free = move.cents - (usedByMove.get(move.id) ?? 0);
                const cents = Math.max(0, Math.min(wanted, free));
                return cents === 0 ? list : [...list, { id: move.id, cents }];
              },
              [],
            );
            takes.forEach(({ id, cents }) =>
              usedByMove.set(id, (usedByMove.get(id) ?? 0) + cents),
            );
            const movedCents = sum(takes.map((entry) => entry.cents));
            return total.byItem
              .filter((entry) => entry.cents > 0)
              .reduce<{ left: Cents; rows: Row[] }>(
                (state, entry) => {
                  const part = Math.min(entry.cents, state.left);
                  return part === 0
                    ? state
                    : {
                        left: state.left - part,
                        rows: [
                          ...state.rows,
                          {
                            accountId: total.accountId,
                            itemId: entry.itemId,
                            cents: -part,
                          },
                          {
                            accountId: payFromId,
                            itemId: entry.itemId,
                            cents: part,
                          },
                        ],
                      };
                },
                { left: movedCents, rows: [] },
              ).rows;
          });
    const finalTotals = toTotals([...rows, ...movedRows]);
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
      itemIds: [...new Set(list.flatMap((row) => row.itemIds))],
    }));
    const pending = pendingByAccount.get(cash.id) ?? [];
    const pendingCents = sum(pending.map((entry) => entry.cents));
    const heldItems = mine
      .filter((item) => item.isHeld)
      .map(({ id, cents }) => ({ id, cents }));
    const countedItems = mine
      .filter((item) => !item.isHeld)
      .map(({ id, cents }) => ({ id, cents }));
    const placedCents =
      sum([...heldItems, ...countedItems].map((item) => item.cents)) +
      sum(cardMoney.map((entry) => entry.cents)) +
      pendingCents;
    return {
      accountId: cash.id,
      balanceCents: cash.cents,
      held: heldItems,
      counted: countedItems,
      cardMoney,
      pendingCents,
      pending,
      freeCents: cash.cents === null ? null : cash.cents - placedCents,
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
  return {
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
}
