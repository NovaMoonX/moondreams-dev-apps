// Generated from src/apps/runway/engine/moveTick.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  getBankDueState,
  getDueCards,
  type BankOwed,
  type DueCard,
} from './cards.js';
import { getCardName } from './cardNames.js';
import { dayInZone, DAY_MS } from './dates.js';
import type { ListedDay, ListedDays } from './depositDays.js';
import { isTrackingLevel } from './level.js';
import { getAccountMoves, getMoveWindow } from './moves.js';
import type { AccountMove, MoveBillInput, MoveCardInput } from './moves.js';
import { resolveCurrentOrNext, resolveVersion } from './resolve.js';
import type { BillPayment } from './demands.js';
import { MAX_DONE_LINE_IDS } from './engineConstants.js';
import type {
  BillVersion,
  Cents,
  DateOnly,
  Level,
  OpenAccount,
  OpenCard,
  OpenCardStatement,
  OpenLink,
  OpenMove,
  OpenStartedPayment,
  OpenVersion,
  PayLineVersion,
} from '../runwayTypes.js';

/** The id a move is ticked by in its day's `doneLineIds`; the account's id, never an amount or a name. */
export const getMoveLineId = (accountId: string) => `move:${accountId}`;

/** A card's statement, only while the card is linked and its link still works: a broken link's last statement goes stale with nothing to correct it. */
export const getLinkedStatement = (
  runway: {
    cardStatements: readonly OpenCardStatement[];
    links: readonly Pick<OpenLink, 'id' | 'status'>[];
  },
  card: Pick<OpenCard, 'id' | 'linkId'>,
): OpenCardStatement | null => {
  const isWorking = runway.links.some(
    (link) => link.id === card.linkId && link.status === 'active',
  );
  if (card.linkId === null || !isWorking) return null;
  return runway.cardStatements.find((entry) => entry.id === card.id) ?? null;
};

/** At Link, each card read from its bank and what warns about it from `today` up to `days` ahead, from the bank's minimum alone (`getBankDueState`); a card here never warns from Runway's own record of payments. A payment the person started counts only while it is still waited for on `waitedOn`. */
export const getBankDueByCard = (input: {
  owed: Readonly<Record<string, BankOwed>>;
  cards: readonly OpenCard[];
  runway: Parameters<typeof getLinkedStatement>[0];
  started: readonly OpenStartedPayment[];
  startDate: DateOnly;
  today: DateOnly;
  days: number;
  waitedOn: DateOnly;
  zone?: string | null;
}): Record<string, DueCard | null> =>
  Object.fromEntries(
    input.cards.flatMap((card) => {
      const entry = input.owed[card.id];
      if (entry === undefined) return [];
      return [
        [
          card.id,
          getBankDueState({
            card,
            statement: getLinkedStatement(input.runway, card),
            started: input.started,
            owedCents: entry.heldCents,
            today: input.today,
            days: input.days,
            since: Math.max(
              input.startDate,
              dayInZone(card.createdAt, input.zone ?? null),
            ),
            waitedOn: input.waitedOn,
          }),
        ],
      ];
    }),
  );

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
  };
  today: DateOnly;
  zone?: string | null;
}

const NO_MOVES: AccountMove[] = [];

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

/** The money to move into each pull account after one confirmed income day, soonest needed first; empty when the day is not confirmed. */
export function getDayAccountMoves(
  input: DayMovesInput,
  dayKey: string,
): AccountMove[] {
  const context =
    input.accounts.length === 0 ? null : getDayMoveContext(input, dayKey);
  return context === null
    ? NO_MOVES
    : getAccountMoves({
        accounts: input.accounts,
        dayOn: context.dayOn,
        nextIncomeOn: context.nextIncomeOn,
        payAccountId: context.payAccountId,
        today: context.today,
        bills: context.bills,
        cards: context.cards,
      });
}

export interface MoveTick {
  dayKey: string;
  lineId: string;
  /** Ticks already on the day, which a tick is added to. */
  doneIds: readonly string[];
  isDone: boolean;
}

const NO_DONE: string[] = [];

/** The checklist item that moving money into this account on this date is: the confirmed income day whose moves include the account and whose window holds the date. */
export const getMoveTick = (
  input: DayMovesInput,
  openDays: readonly { id: string; doneLineIds: readonly string[] }[],
  accountId: string,
  on: number,
): MoveTick | null => {
  const { listed } = input;
  const day = listed.confirmed.find((entry) => {
    const { start, end } = getMoveWindow(
      entry.arrivedOn ?? entry.on,
      getNextIncomeOn(listed, entry),
    );
    return (
      on >= start &&
      on < end &&
      getDayAccountMoves(input, entry.dayKey).some(
        (move) => move.accountId === accountId,
      )
    );
  });
  if (!day) return null;
  const doneIds =
    openDays.find((entry) => entry.id === day.dayKey)?.doneLineIds ?? NO_DONE;
  const lineId = getMoveLineId(accountId);
  return {
    dayKey: day.dayKey,
    lineId,
    doneIds,
    isDone: doneIds.includes(lineId),
  };
};

/** Whether ticking one more line would fill the checklist. */
export const isChecklistFull = (current: readonly string[], lineId: string) =>
  new Set([...current, lineId]).size > MAX_DONE_LINE_IDS;
