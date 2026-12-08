import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { keepOpenAccountId } from '@apps/runway/engine/accounts';
import { DAY_MS } from '@apps/runway/engine/dates';
import {
  getPayTransfers,
  NO_TRANSFERS,
  type PayTransfer,
  type PayTransfersPlan,
} from '@apps/runway/engine/payTransfers';
import { getDueCards } from '@apps/runway/engine/cards';
import {
  getAccountMoves,
  getMoveWindow,
  type AccountMove,
  type MoveBillInput,
  type MoveCardInput,
} from '@apps/runway/engine/moves';
import {
  resolveCurrentOrNext,
  resolveVersion,
} from '@apps/runway/engine/resolve';
import { selectLedgerOnlyBalances as selectBalances } from '@apps/runway/store/selectors/balanceSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import {
  getBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectBillPayments,
  selectEffectiveSplit,
  selectListedDays,
  selectMainAccountId,
  selectOpenRoutes,
  type ListedDay,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardName, getListedCards } from '@apps/runway/utils/cardText';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { toHopView } from '@apps/runway/utils/moveText';
import type { BillVersion, DateOnly, PayLineVersion } from '@apps/runway/types';
import { isTrackingLevel } from '@apps/runway/engine/level';

const selectVersions = (state: RootState) => state.runway.versions;
const selectMoves = (state: RootState) => state.runway.moves;
const selectStartDate = (state: RootState) => state.runway.plan?.startDate ?? 0;
const selectBankDueInputs = createSelector(
  [
    selectBankOwedByCard,
    (state: RootState) => state.runway.cardStatements,
    (state: RootState) => state.runway.links,
    (state: RootState) => state.runway.startedPayments,
  ],
  (owed, cardStatements, links, started) => ({
    owed,
    runway: { cardStatements, links },
    started,
  }),
);
const selectDayKey = (_state: RootState, _today: number, dayKey: string) =>
  dayKey;

const NO_MOVES: AccountMove[] = [];
const NO_TRANSFER_LIST: PayTransfer[] = [];
const NO_DONE: string[] = [];

/** The id a move is ticked by in its day's `doneLineIds`; the account's id, never an amount or a name. */
export const getMoveLineId = (accountId: string) => `move:${accountId}`;

const getNextIncomeOn = (
  listed: ReturnType<typeof selectListedDays>,
  day: ListedDay,
) =>
  [...listed.open, ...listed.confirmed]
    .map((entry) => entry.on)
    .filter((on) => on > day.on)
    .sort((a, b) => a - b)[0] ?? null;

interface MoveContext {
  dayOn: DateOnly;
  nextIncomeOn: DateOnly | null;
  /** The pay line's own account. */
  payAccountId: string | null;
  today: DateOnly;
  bills: MoveBillInput[];
  cards: MoveCardInput[];
  /** Each bill due inside the day's window, with the account it says it is paid from. */
  windowBillPayFrom: ReadonlyMap<string, string | null>;
}

/** What one confirmed day's moves are worked out from; null when the day is not confirmed. */
const selectMoveContext = createSelector(
  [
    selectListedDays,
    selectBillPayments,
    selectCardsWithBankDue,
    selectBalances,
    selectLevel,
    selectVersions,
    selectMoves,
    selectStartDate,
    selectBankDueInputs,
    selectDayKey,
    (_state: RootState, today: number) => today,
  ],
  (
    listed,
    billPayments,
    allCards,
    balances,
    level,
    versions,
    moves,
    startDate,
    bankDueInputs,
    dayKey,
    today,
  ): MoveContext | null => {
    const day = listed.confirmed.find((entry) => entry.dayKey === dayKey);
    if (!day) return null;
    const isTrack = isTrackingLevel(level);
    const dayOn = day.arrivedOn ?? day.on;
    const nextIncomeOn = getNextIncomeOn(listed, day);
    const { start, end } = getMoveWindow(dayOn, nextIncomeOn);
    const billVersions = versions.filter(
      (version): version is BillVersion => version.kind === 'bill',
    );
    const payLineVersions = versions.filter(
      (version): version is PayLineVersion => version.kind === 'payLine',
    );
    const bills = Object.entries(billPayments).flatMap(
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
    const listedCards = getListedCards(allCards, balances.reserveByCard);
    const cards: MoveCardInput[] = isTrack
      ? getDueCards(
          listedCards,
          balances.reserveByCard,
          moves,
          start,
          windowDays,
          startDate,
          getBankDueByCard({
            ...bankDueInputs,
            cards: listedCards,
            startDate,
            today: start,
            days: windowDays,
            waitedOn: today,
          }),
        ).map((due) => ({
          id: due.card.id,
          name: getCardName(due.card, allCards),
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
  },
);

/** The money to move into each pull account after one confirmed income day, soonest needed first; empty when the day is not confirmed. */
export const selectAccountMoves = createSelector(
  [selectAccounts, selectMoveContext],
  (accounts, context): AccountMove[] =>
    !context || accounts.length === 0
      ? NO_MOVES
      : getAccountMoves({
          accounts,
          dayOn: context.dayOn,
          nextIncomeOn: context.nextIncomeOn,
          payAccountId: context.payAccountId,
          today: context.today,
          bills: context.bills,
          cards: context.cards,
        }),
);

const selectSplitOfDay = (state: RootState, _today: number, dayKey: string) =>
  selectEffectiveSplit(state, dayKey);

/** The transfers one confirmed pay asks for, hop by hop with their codes, and what stays in the account it landed in; empty when the day is not confirmed or no account is named. */
export const selectPayTransfers = createSelector(
  [
    selectAccounts,
    selectAccountMoves,
    selectMoveContext,
    selectOpenRoutes,
    selectMainAccountId,
    selectSplitOfDay,
    selectDayKey,
  ],
  (
    accounts,
    moves,
    context,
    routes,
    mainAccountId,
    split,
    dayKey,
  ): PayTransfersPlan => {
    if (!context || accounts.length === 0) return NO_TRANSFERS;
    const landingAccountId =
      keepOpenAccountId(context.payAccountId, accounts) ?? mainAccountId;
    return getPayTransfers({
      dayKey,
      accounts,
      routes,
      landingAccountId,
      mainAccountId,
      moves,
      windowBillPayFrom: context.windowBillPayFrom,
      lines: (split?.lines ?? [])
        .filter((line) => !line.repaysFree)
        .map((line) => ({
          itemId: line.itemId,
          name: line.costName ?? line.name,
          cents: line.cents,
        })),
      freeToSpendCents: split?.freeToSpendCents ?? 0,
      accountNameById: Object.fromEntries(
        accounts.map((account) => [
          account.id,
          getAccountMoveName(account, accounts),
        ]),
      ),
    });
  },
);

export interface HomeMoves {
  dayKey: string;
  moves: PayTransfer[];
}

const selectLatestConfirmed = (state: RootState, today: number) =>
  selectListedDays(state, today).confirmed[0] ?? null;

const selectLatestMoves = (state: RootState, today: number) => {
  const latest = selectLatestConfirmed(state, today);
  return latest
    ? selectPayTransfers(state, today, latest.dayKey).transfers
    : NO_TRANSFER_LIST;
};

const selectLatestEnd = (state: RootState, today: number) => {
  const listed = selectListedDays(state, today);
  const latest = listed.confirmed[0];
  return latest
    ? getMoveWindow(
        latest.arrivedOn ?? latest.on,
        getNextIncomeOn(listed, latest),
      ).end
    : null;
};

const selectLatestDone = (state: RootState, today: number) => {
  const latest = selectLatestConfirmed(state, today);
  return (
    state.runway.days.find((day) => day.id === latest?.dayKey)?.doneLineIds ??
    NO_DONE
  );
};

/** The latest confirmed day's transfers still to do: unticked, and only while the window to the next income day is open. */
export const selectHomeMoves = createSelector(
  [
    selectLatestConfirmed,
    selectLatestMoves,
    selectLatestEnd,
    selectLatestDone,
    (_state: RootState, today: number) => today,
  ],
  (latest, moves, end, done, today): HomeMoves | null => {
    if (!latest || end === null || end <= today) return null;
    const open = moves.filter((move) => !done.includes(move.lineId));
    return open.length === 0 ? null : { dayKey: latest.dayKey, moves: open };
  },
);

export interface MoveTick {
  dayKey: string;
  lineId: string;
  /** Ticks already on the day, which a tick is added to. */
  doneIds: readonly string[];
  isDone: boolean;
  /** The transfer as it stands, for the note sealed with the tick. */
  transfer: PayTransfer;
}

const toTick = (
  state: RootState,
  dayKey: string,
  transfer: PayTransfer,
): MoveTick => {
  const doneIds =
    state.runway.days.find((entry) => entry.id === dayKey)?.doneLineIds ??
    NO_DONE;
  return {
    dayKey,
    lineId: transfer.lineId,
    doneIds,
    isDone: doneIds.includes(transfer.lineId),
    transfer,
  };
};

/** The checklist item that moving money into this account on this date is: the confirmed income day whose transfers include a hop into the account (from `fromAccountId` when it fits) and whose window holds the date. */
export const selectMoveTick = (
  state: RootState,
  today: number,
  accountId: string,
  on: number,
  fromAccountId: string | null = null,
): MoveTick | null => {
  const listed = selectListedDays(state, today);
  const found = listed.confirmed.flatMap((entry) => {
    const { start, end } = getMoveWindow(
      entry.arrivedOn ?? entry.on,
      getNextIncomeOn(listed, entry),
    );
    if (on < start || on >= end) return [];
    const hops = selectPayTransfers(state, today, entry.dayKey).transfers;
    const hop =
      hops.find(
        (candidate) =>
          candidate.toAccountId === accountId &&
          candidate.fromAccountId === fromAccountId,
      ) ??
      hops.find(
        (candidate) =>
          candidate.toAccountId === accountId &&
          (fromAccountId === null || candidate.fromAccountId === null),
      );
    return hop ? [toTick(state, entry.dayKey, hop)] : [];
  });
  return found[0] ?? null;
};

/** The checklist item a transfer code names, among the confirmed days loaded; the newest day first. */
export const selectCodeTick = (
  state: RootState,
  today: number,
  codes: readonly string[],
): MoveTick | null =>
  selectListedDays(state, today)
    .confirmed.flatMap((entry) =>
      selectPayTransfers(state, today, entry.dayKey)
        .transfers.filter((hop) => codes.includes(hop.code))
        .map((hop) => toTick(state, entry.dayKey, hop)),
    )
    .at(0) ?? null;

export interface CodeHit {
  code: string;
  dayKey: string;
  /** The day the pay arrived, else its date. */
  dayOn: DateOnly;
  cents: number;
  fromName: string | null;
  toName: string;
}

const NO_HITS: CodeHit[] = [];

/** The paydays loaded whose transfers used one of these codes, newest first: a confirmed day's plan as it stands, or the note sealed when its transfer was ticked, which wins when both name the code. */
export const selectCodeHits = (
  state: RootState,
  today: number,
  codes: readonly string[],
): CodeHit[] => {
  if (codes.length === 0) return NO_HITS;
  const accounts = selectAccounts(state);
  const noted = [...state.runway.days, ...state.runway.historyDays]
    .filter((day) => day.status === 'confirmed')
    .flatMap((day) =>
      Object.values(day.moveNotes)
        .filter((note) => codes.includes(note.code))
        .map((note): CodeHit => ({
          code: note.code,
          dayKey: day.id,
          dayOn: day.arrivedOn ?? day.expectedOn,
          cents: note.cents,
          fromName: note.fromName,
          toName: note.toName,
        })),
    );
  const live = selectListedDays(state, today).confirmed.flatMap((day) =>
    selectPayTransfers(state, today, day.dayKey)
      .transfers.filter((hop) => codes.includes(hop.code))
      .map((hop): CodeHit => {
        const view = toHopView(hop, accounts);
        return {
          code: hop.code,
          dayKey: day.dayKey,
          dayOn: day.arrivedOn ?? day.on,
          cents: hop.cents,
          fromName: view.fromName,
          toName: view.toName,
        };
      }),
  );
  return [...noted, ...live]
    .filter(
      (hit, index, all) =>
        all.findIndex(
          (other) => other.dayKey === hit.dayKey && other.code === hit.code,
        ) === index,
    )
    .sort((a, b) => b.dayOn - a.dayOn);
};
