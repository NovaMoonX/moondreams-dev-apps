// Generated from src/apps/runway/engine/moveTick.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  getBankDueState,
  getCardDueState,
  getDueCards,
  isStillWaitedFor,
  type BankOwed,
  type CoveringPayment,
  type DueCard,
} from './cards.js';
import {
  getAccountMoveName,
  getMainAccountId,
  keepOpenAccountId,
} from './accounts.js';
import { getEffectiveSplit } from './correct.js';
import { getCardName } from './cardNames.js';
import { dayInZone, DAY_MS } from './dates.js';
import type { ListedDay, ListedDays } from './depositDays.js';
import { isTrackingLevel } from './level.js';
import { getAccountMoves, getMoveWindow } from './moves.js';
import type { CardMoveInput, MoveBillInput, MoveCardInput } from './moves.js';
import { resolveCurrentOrNext, resolveVersion } from './resolve.js';
import type { BillPayment } from './demands.js';
import { MAX_DONE_LINE_IDS } from './engineConstants.js';
import { getPayTransfers, type PayTransfer } from './payTransfers.js';
import type {
  BillVersion,
  Cents,
  DateOnly,
  Level,
  MoneyRoute,
  MoveNoteDraft,
  OpenAccount,
  OpenCard,
  OpenCardStatement,
  OpenMove,
  OpenPurchase,
  OpenRecord,
  OpenStartedPayment,
  OpenVersion,
  PayLineVersion,
  PlanItemDoc,
} from '../runwayTypes.js';

/** A card's statement, only while the card is linked and its link still works: a broken link's last statement goes stale with nothing to correct it. */
export const getLinkedStatement = (
  runway: {
    cardStatements: readonly OpenCardStatement[];
    links: readonly { id: string; status: string }[];
  },
  card: Pick<OpenCard, 'id' | 'linkId'>,
): OpenCardStatement | null => {
  const isWorking = runway.links.some(
    (link) => link.id === card.linkId && link.status === 'active',
  );
  if (card.linkId === null || !isWorking) return null;
  return runway.cardStatements.find((entry) => entry.id === card.id) ?? null;
};

/** At Link, each card read from its bank and what warns about it from `today` up to `days` ahead (`getBankDueState`); a working link the bank can't answer for warns by its typed due day, each credit on the card or started payment paying for one due day, and a broken link stays quiet. A payment the person started counts only while it is still waited for on `waitedOn`. */
export const getBankDueByCard = (input: {
  owed: Readonly<Record<string, BankOwed>>;
  cards: readonly OpenCard[];
  runway: {
    cardStatements: readonly OpenCardStatement[];
    links: readonly { id: string; status: string }[];
  };
  started: readonly OpenStartedPayment[];
  purchases: readonly OpenPurchase[];
  startDate: DateOnly;
  today: DateOnly;
  days: number;
  waitedOn: DateOnly;
  /** The zone the card's creation day is read in; left out, the device's. */
  zone?: string | null;
}): Record<string, DueCard | null> =>
  Object.fromEntries(
    input.cards.flatMap((card) => {
      const entry = input.owed[card.id];
      if (entry === undefined) return [];
      const due = getBankDueState({
        card,
        statement: getLinkedStatement(input.runway, card),
        started: input.started,
        purchases: input.purchases,
        owedCents: entry.heldCents,
        today: input.today,
        days: input.days,
        since: Math.max(
          input.startDate,
          dayInZone(card.createdAt, input.zone ?? null),
        ),
        waitedOn: input.waitedOn,
      });
      if (due !== undefined) return [[card.id, due]];
      const isWorking = input.runway.links.some(
        (link) => link.id === card.linkId && link.status === 'active',
      );
      if (!isWorking) return [[card.id, null]];
      return [
        [
          card.id,
          getCardDueState(
            card,
            entry.heldCents,
            getSeenPayments(card, input),
            input.today,
            input.days,
            Math.max(
              input.startDate,
              dayInZone(card.createdAt, input.zone ?? null),
            ),
          ),
        ],
      ];
    }),
  );

/** The bank's credits on the card and the payments the person started that are still waited for, each paying for one due day as a minimum would, since a payment from an account Runway can't see leaves no move. */
function getSeenPayments(
  card: OpenCard,
  input: {
    started: readonly OpenStartedPayment[];
    purchases: readonly OpenPurchase[];
    waitedOn: DateOnly;
  },
): CoveringPayment[] {
  const credits = input.purchases
    .filter(
      (purchase) =>
        purchase.source === 'link' &&
        (purchase.paidByCardId ?? null) === card.id &&
        purchase.amountCents < 0,
    )
    .map((purchase): CoveringPayment => ({
      on: purchase.date,
      covers: 'minimum',
    }));
  const started = input.started
    .filter(
      (payment) =>
        payment.cardId === card.id && isStillWaitedFor(payment, input.waitedOn),
    )
    .map((payment): CoveringPayment => ({
      on: payment.startedOn,
      covers: 'minimum',
    }));
  return [...credits, ...started];
}

export const getListedCards = (
  cards: readonly OpenCard[],
  reserveByCard: Readonly<Record<string, Cents>>,
) =>
  cards.filter(
    (card) => card.archivedAt === null || (reserveByCard[card.id] ?? 0) > 0,
  );

export const getNextIncomeOn = (listed: ListedDays, day: ListedDay) =>
  [...listed.open, ...listed.confirmed]
    .map((entry) => entry.on)
    .filter((on) => on > day.on)
    .sort((a, b) => a - b)[0] ?? null;

export interface DayMovesInput {
  listed: ListedDays;
  billPayments: Record<string, BillPayment[]>;
  accounts: readonly OpenAccount[];
  /** Every card, the bank's due day in place of the typed one while it is linked. */
  allCards: readonly OpenCard[];
  reserveByCard: Readonly<Record<string, Cents>>;
  level: Level;
  versions: readonly OpenVersion[];
  moves: readonly OpenMove[];
  startDate: DateOnly;
  bankDue: {
    owed: Readonly<Record<string, BankOwed>>;
    runway: Parameters<typeof getLinkedStatement>[0];
    started: readonly OpenStartedPayment[];
    purchases: readonly OpenPurchase[];
  };
  today: DateOnly;
  zone?: string | null;
  /** At Link, the transfers each card's money still needs. */
  cardMoves?: readonly CardMoveInput[];
}

export interface DayMoveContext {
  dayOn: DateOnly;
  nextIncomeOn: DateOnly | null;
  /** The pay line's own account. */
  payAccountId: string | null;
  today: DateOnly;
  bills: MoveBillInput[];
  cards: MoveCardInput[];
  /** Each bill due inside the day's window and not paid by a card, with the account it says it is paid from. */
  windowBillPayFrom: ReadonlyMap<string, string | null>;
  cardMoves?: readonly CardMoveInput[];
}

/** What one confirmed day's moves are worked out from; null when the day is not confirmed. */
export function getDayMoveContext(
  input: DayMovesInput,
  dayKey: string,
): DayMoveContext | null {
  const { listed, today } = input;
  const day = listed.confirmed.find((entry) => entry.dayKey === dayKey);
  if (!day) return null;
  const isTrack = isTrackingLevel(input.level);
  const dayOn = day.arrivedOn ?? day.on;
  const nextIncomeOn = getNextIncomeOn(listed, day);
  const { start, end } = getMoveWindow(dayOn, nextIncomeOn);
  const billVersions = input.versions.filter(
    (version): version is BillVersion => version.kind === 'bill',
  );
  const payLineVersions = input.versions.filter(
    (version): version is PayLineVersion => version.kind === 'payLine',
  );
  const bills = Object.entries(input.billPayments).flatMap(
    ([billId, payments]): MoveBillInput[] =>
      payments.flatMap((payment) => {
        const version = resolveVersion(billVersions, billId, payment.dueOn);
        return payment.paid === null && version
          ? [
              {
                id: billId,
                name: version.payload.name,
                dueOn: payment.payOn,
                cents: payment.totalCents,
                paidByCardId: isTrack
                  ? (version.payload.paidByCardId ?? null)
                  : null,
                accountId: version.payload.accountId ?? null,
              },
            ]
          : [];
      }),
  );
  const windowDays = Math.ceil((end - start) / DAY_MS);
  const listedCards = getListedCards(input.allCards, input.reserveByCard);
  const cards: MoveCardInput[] = isTrack
    ? getDueCards(
        listedCards,
        input.reserveByCard,
        input.moves,
        start,
        windowDays,
        input.startDate,
        getBankDueByCard({
          ...input.bankDue,
          cards: listedCards,
          startDate: input.startDate,
          today: start,
          days: windowDays,
          waitedOn: today,
          zone: input.zone,
        }),
        input.zone ?? null,
      ).map((due) => ({
        id: due.card.id,
        name: getCardName(due.card, input.allCards),
        dueOn: due.dueOn,
        cents: due.waitingCents,
        payFromAccountId: due.card.payFromAccountId ?? null,
      }))
    : [];
  const from = Math.max(start, today);
  return {
    dayOn,
    nextIncomeOn,
    payAccountId:
      resolveCurrentOrNext(
        payLineVersions,
        day.payLineId,
        Math.max(day.on, today),
      )?.payload.accountId ?? null,
    today,
    bills,
    cards,
    cardMoves: input.cardMoves,
    windowBillPayFrom: new Map(
      bills
        .filter(
          (bill) =>
            bill.paidByCardId === null &&
            bill.cents > 0 &&
            bill.dueOn >= from &&
            bill.dueOn < end,
        )
        .map((bill) => [bill.id, bill.accountId ?? null] as const),
    ),
  };
}

export interface MoveTick {
  dayKey: string;
  lineId: string;
  /** Ticks already on the day, which a tick is added to. */
  doneIds: readonly string[];
  isDone: boolean;
  /** The transfer as it stands, for the note sealed with the tick. */
  transfer: PayTransfer;
}

const NO_DONE: string[] = [];

/** The plan's saved choices a payday's transfer list is drawn from. */
export interface TransferPlan {
  routes: readonly MoneyRoute[];
  mainAccountId: string | null;
  /** The confirmed days' records, so a day's own lines and Free to Spend decide its hops as they do on the phone. */
  records: readonly OpenRecord[];
}

const isLiveOn = (item: PlanItemDoc, on: number) =>
  (item.archivedAt === null || on < item.archivedAt) &&
  (item.endedAt === null || on <= item.endedAt);

/** The plan's main account from its live pay lines as they stand on `on`, read as the phone's resolved plan reads them. */
export function getPlanMainAccountId(
  savedId: string | null,
  accounts: readonly OpenAccount[],
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  on: number,
): string | null {
  const live = items.filter((item) => isLiveOn(item, on));
  const sourceIds = new Set(
    live
      .filter(
        (item) =>
          item.kind === 'source' &&
          resolveCurrentOrNext(
            versions.filter((version) => version.kind === 'source'),
            item.id,
            on,
          ) !== null,
      )
      .map((item) => item.id),
  );
  const payLines = versions.filter(
    (version): version is PayLineVersion => version.kind === 'payLine',
  );
  return getMainAccountId(
    savedId,
    accounts,
    live
      .filter(
        (item) =>
          item.kind === 'payLine' &&
          item.parentId !== null &&
          sourceIds.has(item.parentId),
      )
      .flatMap((item) => {
        const version = resolveCurrentOrNext(payLines, item.id, on);
        return version
          ? [{ accountId: version.payload.accountId ?? null }]
          : [];
      }),
  );
}

/**
 * The hops one confirmed pay asks for, with the same ids and codes the payday list shows: its moves, the lines its
 * effective record funds and its Free to Spend, along the plan's routes from the account the pay landed in.
 */
export function getDayTransfers(
  input: DayMovesInput,
  plan: TransferPlan,
  dayKey: string,
): readonly PayTransfer[] {
  const context =
    input.accounts.length === 0 ? null : getDayMoveContext(input, dayKey);
  if (context === null) return [];
  const split = getEffectiveSplit(
    plan.records.filter((record) => record.dayId === dayKey),
  );
  return getPayTransfers({
    dayKey,
    accounts: input.accounts,
    routes: plan.routes,
    landingAccountId:
      keepOpenAccountId(context.payAccountId, input.accounts) ??
      plan.mainAccountId,
    mainAccountId: plan.mainAccountId,
    moves: getAccountMoves({
      accounts: input.accounts,
      dayOn: context.dayOn,
      nextIncomeOn: context.nextIncomeOn,
      payAccountId: context.payAccountId,
      today: context.today,
      bills: context.bills,
      cards: context.cards,
      cardMoves: context.cardMoves,
    }),
    windowBillPayFrom: context.windowBillPayFrom,
    lines: (split?.lines ?? [])
      .filter((line) => !line.repaysFree)
      .map((line) => ({
        itemId: line.itemId,
        name: line.costName ?? line.name,
        cents: line.cents,
      })),
    freeToSpendCents: split?.freeToSpendCents ?? 0,
    accountNameById: {},
  }).transfers;
}

/** The hop a transfer between two accounts ticks, picked as the payday list's own pairing picks it: a code in the bank text first, newest day first (a code that names a move between two accounts ticks nothing), else the confirmed day whose window holds the date and that has a hop into the account, from `fromAccountId` when one fits. */
export const getTransferTick = (
  input: DayMovesInput,
  plan: TransferPlan,
  openDays: readonly { id: string; doneLineIds: readonly string[] }[],
  transfer: {
    codes: readonly string[];
    toAccountId: string;
    fromAccountId: string | null;
    on: number;
  },
): MoveTick | null => {
  const { listed } = input;
  const toTick = (dayKey: string, hop: PayTransfer): MoveTick => {
    const doneIds =
      openDays.find((entry) => entry.id === dayKey)?.doneLineIds ?? NO_DONE;
    return {
      dayKey,
      lineId: hop.lineId,
      doneIds,
      isDone: doneIds.includes(hop.lineId),
      transfer: hop,
    };
  };
  const coded =
    transfer.codes.length === 0
      ? undefined
      : listed.confirmed
          .flatMap((entry) =>
            getDayTransfers(input, plan, entry.dayKey)
              .filter(
                (hop) => hop.code !== null && transfer.codes.includes(hop.code),
              )
              .map((hop) => toTick(entry.dayKey, hop)),
          )
          .at(0);
  if (coded) return coded;
  if (transfer.codes.length > 0) return null;
  const found = listed.confirmed.flatMap((entry) => {
    const { start, end } = getMoveWindow(
      entry.arrivedOn ?? entry.on,
      getNextIncomeOn(listed, entry),
    );
    if (transfer.on < start || transfer.on >= end) return [];
    const hops = getDayTransfers(input, plan, entry.dayKey);
    const hop =
      hops.find(
        (candidate) =>
          candidate.toAccountId === transfer.toAccountId &&
          candidate.fromAccountId === transfer.fromAccountId,
      ) ??
      hops.find(
        (candidate) =>
          candidate.toAccountId === transfer.toAccountId &&
          (transfer.fromAccountId === null || candidate.fromAccountId === null),
      );
    return hop ? [toTick(entry.dayKey, hop)] : [];
  });
  return found[0] ?? null;
};

/** Whether ticking one more line would fill the checklist. */
export const isChecklistFull = (current: readonly string[], lineId: string) =>
  new Set([...current, lineId]).size > MAX_DONE_LINE_IDS;

/** What each transfer is now, by line id, for the note sealed when it is ticked. */
export const toMoveNotes = (
  transfers: readonly PayTransfer[],
  accounts: readonly OpenAccount[],
): Record<string, MoveNoteDraft> => {
  const nameOf = (id: string | null) => {
    const found = accounts.find((account) => account.id === id);
    return found ? getAccountMoveName(found, accounts) : null;
  };
  return Object.fromEntries(
    transfers.map((transfer): [string, MoveNoteDraft] => [
      transfer.lineId,
      {
        code: transfer.code,
        fromAccountId: transfer.fromAccountId,
        toAccountId: transfer.toAccountId,
        fromName: nameOf(transfer.fromAccountId),
        toName: nameOf(transfer.toAccountId) ?? '',
        cents: transfer.cents,
        parts: transfer.parts.map((part) => ({
          itemId: part.itemId,
          name: part.name,
          cents: part.cents,
          finalName: nameOf(part.finalAccountId) ?? '',
          finalAccountId: part.finalAccountId,
        })),
      },
    ]),
  );
};
