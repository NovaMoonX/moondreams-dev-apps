import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  selectExpenseCloseDays,
  selectTripById,
  selectTimelineEvents,
} from '@apps/waypoint/store/selectors';
import type {
  Announcement,
  ChecklistItem,
  PersonalExpense,
  TripExpense,
} from '@apps/waypoint/types';
import {
  getExpenseState,
  isExpenseCounted,
} from '@apps/waypoint/utils/expenseCloseOut';
import { canChangeExpense, isTripAdmin } from '@apps/waypoint/utils/roleGuards';
import {
  computePairSettlements,
  isPairSettled,
  type DirectionalOwed,
  type PairSettlement,
} from '@apps/waypoint/utils/splitCalculators';

const EPSILON = 0.005;
const NONE: never[] = [];

export interface ToDoRow {
  item: ChecklistItem;
  isPrivate: boolean;
  /** The event it is due before, when linked to one. */
  eventTitle: string | null;
}

export interface PayRow {
  creditorUid: string;
  amount: number;
  /** Open expenses of the pair, biggest share first. */
  titles: string[];
}

export interface OwedToYou {
  total: number;
  fromUids: string[];
}

export interface CloseOutAsk {
  shared: TripExpense[];
  personal: PersonalExpense[];
}

export interface NeedsYou {
  isLoaded: boolean;
  announcements: Announcement[];
  /** To-dos due before an event, soonest event first. Empty until that row exists. */
  dueBeforeEvent: ToDoRow[];
  todos: ToDoRow[];
  packing: ToDoRow[];
  pay: PayRow[];
  owedToYou: OwedToYou | null;
  closeOut: CloseOutAsk | null;
}

const selectTripMembers = (state: RootState, _uid: string, tripId: string) =>
  selectTripById(tripId)(state)?.members ?? null;

const selectTripExpensesFor = (
  state: RootState,
  _uid: string,
  tripId: string,
) =>
  state.waypoint.expenses.tripId === tripId
    ? state.waypoint.expenses.items
    : NONE;

const selectPairSettlementsFor = createSelector(
  [selectTripExpensesFor, selectTripMembers],
  (expenses, members): PairSettlement[] =>
    members === null || expenses.length === 0
      ? []
      : computePairSettlements(expenses, Object.keys(members)),
);

const getDirection = ({
  personA,
  personB,
  netAmount,
  aOwesB,
  bOwesA,
}: PairSettlement) => {
  const aIsDebtor =
    Math.abs(netAmount) > EPSILON
      ? netAmount > 0
      : aOwesB.total >= bOwesA.total;
  return aIsDebtor
    ? { debtorUid: personA, creditorUid: personB, owed: aOwesB }
    : { debtorUid: personB, creditorUid: personA, owed: bOwesA };
};

const getOpenTitles = (owed: DirectionalOwed) =>
  owed.items
    .filter((item) => !item.isRepaid)
    .sort((a, b) => b.share - a.share)
    .map((item) => item.expense.title);

/** What the viewer owes and is owed, from the same pair settlements the Dues summary reads. */
const selectMoneyFor = createSelector(
  [selectPairSettlementsFor, (_state: RootState, uid: string) => uid],
  (settlements, uid) => {
    const mine = settlements
      .filter(
        (settlement) =>
          [settlement.personA, settlement.personB].includes(uid) &&
          !isPairSettled(settlement),
      )
      .map((settlement) => ({ settlement, ...getDirection(settlement) }));
    const pay = mine
      .filter(({ debtorUid }) => debtorUid === uid)
      .map(({ settlement, creditorUid, owed }): PayRow => ({
        creditorUid,
        amount: Math.abs(settlement.netAmount),
        titles: getOpenTitles(owed),
      }))
      .sort((a, b) => b.amount - a.amount);
    const collect = mine.filter(({ creditorUid }) => creditorUid === uid);
    return {
      pay,
      owedToYou:
        collect.length === 0
          ? null
          : {
              total: collect.reduce(
                (sum, { settlement }) => sum + Math.abs(settlement.netAmount),
                0,
              ),
              fromUids: collect.map(({ debtorUid }) => debtorUid),
            },
    };
  },
);

/** The closed expected expenses the viewer is asked about: an Admin's every one, the creator's own, and the viewer's own closed personal ones. */
const selectCloseOutFor = createSelector(
  [
    selectTripExpensesFor,
    (state: RootState, _uid: string, tripId: string) =>
      state.waypoint.personalExpenses.tripId === tripId
        ? state.waypoint.personalExpenses.items
        : NONE,
    selectExpenseCloseDays,
    (state: RootState, _uid: string, tripId: string) =>
      selectTripById(tripId)(state),
    (_state: RootState, uid: string) => uid,
    (_state: RootState, _uid: string, _tripId: string, now: number) => now,
  ],
  (
    expenses,
    personalExpenses,
    closeDays,
    trip,
    uid,
    now,
  ): CloseOutAsk | null => {
    if (trip === null) {
      return null;
    }
    const isAdmin = isTripAdmin(trip, uid);
    const shared = (expenses as TripExpense[]).filter(
      (expense) =>
        !isExpenseCounted(
          getExpenseState(
            expense,
            { trip, linkedDayIndex: closeDays.get(expense.id) ?? null },
            now,
          ),
        ) &&
        canChangeExpense(trip, uid, expense) &&
        (isAdmin || expense.createdBy === uid),
    );
    const personal = (personalExpenses as PersonalExpense[]).filter(
      (expense) =>
        expense.status === 'EXPECTED' &&
        !isExpenseCounted(
          getExpenseState(expense, { trip, linkedDayIndex: null }, now),
        ),
    );
    return shared.length + personal.length === 0 ? null : { shared, personal };
  },
);

const compareDue = (a: ToDoRow, b: ToDoRow) =>
  (a.item.completeByDayIndex ?? Infinity) -
    (b.item.completeByDayIndex ?? Infinity) ||
  a.item.createdAt - b.item.createdAt;

/** The viewer's open to-dos: private ones, ones picked for them, and Anyone's. */
const selectOpenToDosFor = createSelector(
  [
    (state: RootState, _uid: string, tripId: string) =>
      state.waypoint.checklist.tripId === tripId
        ? state.waypoint.checklist.items
        : NONE,
    (state: RootState, _uid: string, tripId: string) =>
      state.waypoint.personalChecklist.tripId === tripId
        ? state.waypoint.personalChecklist.items
        : NONE,
    selectTimelineEvents,
    (_state: RootState, uid: string) => uid,
  ],
  (shared, personal, events, uid): ToDoRow[] => {
    const titles = new Map(events.map((event) => [event.id, event.title]));
    const toRow = (item: ChecklistItem, isPrivate: boolean): ToDoRow => ({
      item,
      isPrivate,
      eventTitle:
        item.linkedTo?.kind === 'EVENT'
          ? (titles.get(item.linkedTo.id) ?? null)
          : null,
    });
    return [
      ...(shared as ChecklistItem[])
        .filter(
          (item) =>
            item.assignedToUids.length === 0 ||
            item.assignedToUids.includes(uid),
        )
        .map((item) => toRow(item, false)),
      ...(personal as ChecklistItem[]).map((item) => toRow(item, true)),
    ]
      .filter(({ item }) => !item.isCompleted)
      .sort(compareDue);
  },
);

const selectAnnouncementsFor = createSelector(
  [
    (state: RootState, _uid: string, tripId: string) =>
      state.waypoint.announcements.tripId === tripId
        ? state.waypoint.announcements.items
        : NONE,
    (_state: RootState, uid: string) => uid,
    (_state: RootState, _uid: string, _tripId: string, now: number) => now,
  ],
  (items, uid, now): Announcement[] =>
    (items as Announcement[]).filter(
      (announcement) =>
        (announcement.expiresAt === null || announcement.expiresAt > now) &&
        announcement.createdBy !== uid &&
        !(uid in announcement.dismissedBy),
    ),
);

const selectIsLoadedFor = (state: RootState, _uid: string, tripId: string) =>
  [
    state.waypoint.checklist,
    state.waypoint.expenses,
    state.waypoint.announcements,
    state.waypoint.events,
  ].every((slice) => slice.loaded && slice.tripId === tripId) &&
  state.waypoint.personalChecklist.tripId === tripId &&
  state.waypoint.personalExpenses.tripId === tripId;

/** Everything Needs you shows for one person, read from listeners that are already open. */
export const selectNeedsYou = createSelector(
  [
    selectIsLoadedFor,
    selectAnnouncementsFor,
    selectOpenToDosFor,
    selectMoneyFor,
    selectCloseOutFor,
  ],
  (isLoaded, announcements, openToDos, money, closeOut): NeedsYou => {
    const isPacking = ({ item }: ToDoRow) =>
      item.category === 'PACKING' && item.linkedTo === null;
    return {
      isLoaded,
      announcements: [...announcements].sort(
        (a, b) => b.createdAt - a.createdAt,
      ),
      dueBeforeEvent: [],
      todos: openToDos.filter((row) => !isPacking(row)),
      packing: openToDos.filter(isPacking),
      pay: money.pay,
      owedToYou: money.owedToYou,
      closeOut,
    };
  },
);

export interface PackingRow {
  count: number;
  title: string;
  meta: string;
}

/** Packing as one row: the open Packing to-dos with no event plus the weather ideas not yet decided. `null` at zero of both. */
export function selectPackingRow(
  items: ChecklistItem[],
  ideaCount: number,
): PackingRow | null {
  const count = items.length + ideaCount;
  if (count === 0) {
    return null;
  }
  const ideas =
    ideaCount === 0
      ? null
      : `${ideaCount} ${ideaCount === 1 ? 'idea' : 'ideas'} from the forecast`;
  if (items.length === 0) {
    return { count, title: 'Pack for the weather', meta: ideas ?? '' };
  }
  const names = items.map((item) => item.title).join(', ');
  return {
    count,
    title: `Pack ${count} ${count === 1 ? 'thing' : 'things'}`,
    meta: ideas === null ? names : `${names} · ${ideas}`,
  };
}
