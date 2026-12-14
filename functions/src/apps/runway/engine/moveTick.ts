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
  OpenMove,
  OpenPurchase,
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
}

const NO_MOVES: AccountMove[] = [];

/** The money to move into each pull account after one confirmed income day, soonest needed first; empty when the day is not confirmed. */
export function getDayAccountMoves(
  input: DayMovesInput,
  dayKey: string,
): AccountMove[] {
  const { listed, accounts, today } = input;
  const day = listed.confirmed.find((entry) => entry.dayKey === dayKey);
  if (!day || accounts.length === 0) return NO_MOVES;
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
  return getAccountMoves({
    accounts,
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
