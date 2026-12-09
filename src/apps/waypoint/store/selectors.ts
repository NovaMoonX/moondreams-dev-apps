import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getDayCount, getLocalDayIndex } from '@/utils/dateRangeUtils';
import { compareDayTime } from '@/utils/dayTimeUtils';
import {
  getPerPersonMultiplier,
  getSplitMemberIds,
  scaleAmount,
  type MoneyRange,
} from '@apps/waypoint/utils/splitCalculators';
import { readPersonalAmount } from '@apps/waypoint/utils/personalAmount';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import {
  getExpenseCloseDay,
  getLinkedDayIndex,
} from '@apps/waypoint/utils/expenseCloseOut';
import { getExpenseLinkKey } from '@apps/waypoint/utils/relatedSubjects';
import {
  getMyVote,
  getOptionViews,
  type OptionView,
} from '@apps/waypoint/utils/suggestionToOption';
import { getStayPicks, toLiveStayNights } from '@apps/waypoint/utils/stayPick';
import {
  getEventSortTime,
  getEventTime,
  getStayTime,
  isRelativeTrip,
} from '@apps/waypoint/utils/tripTime';
import type {
  Announcement,
  EventOption,
  TravelInfo,
  EventStatus,
  EventSuggestion,
  IdeaType,
  Rental,
  Stay,
  TimelineEvent,
  PersonalExpense,
  TripExpense,
  TripIdea,
  TripSpace,
  TripStatus,
} from '@apps/waypoint/types';

const REMINDER_WINDOW_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const selectTrips = (state: RootState) => state.waypoint.trip.items;

/** Judged by the viewer's local calendar day, so the trip's last day still counts as active. */
export function getTripStatus(trip: TripSpace, now: number): TripStatus {
  const dayIndex = getLocalDayIndex(trip.startDate, now);
  if (dayIndex < 0) {
    return 'UPCOMING';
  }
  if (dayIndex >= getDayCount(trip.startDate, trip.endDate)) {
    return 'PAST';
  }
  return 'ACTIVE';
}

export const selectTripById =
  (tripId: string | null | undefined) => (state: RootState) =>
    tripId
      ? (state.waypoint.trip.items.find((trip) => trip.id === tripId) ?? null)
      : null;

export function selectShouldShowAlbumReminder(
  state: RootState,
  tripId: string,
  currentUserId: string,
  now = Date.now(),
) {
  const trip = state.waypoint.trip.items.find((item) => item.id === tripId);
  if (!trip || now < trip.startDate || now > trip.endDate + DAY_MS) {
    return false;
  }

  const dayEnd = Math.min(
    trip.endDate + DAY_MS,
    trip.startDate + (Math.floor((now - trip.startDate) / DAY_MS) + 1) * DAY_MS,
  );
  const isNearEnd = now >= dayEnd - REMINDER_WINDOW_MS;
  const canSetAlbum =
    trip.members[currentUserId]?.role === 'ADMIN' ||
    trip.members[currentUserId]?.role === 'EDITOR';

  return isNearEnd && (trip.sharedAlbumUrl !== null || canSetAlbum);
}

export const selectTripExpenses = (state: RootState) =>
  state.waypoint.expenses.items;

/** Keys (`getExpenseLinkKey`) of every event, stay and rental that has an expense attached. */
export const selectExpenseLinkKeys = createSelector(
  [selectTripExpenses],
  (expenses): ReadonlySet<string> =>
    new Set(
      expenses.flatMap((expense) =>
        expense.linkedTo ? [getExpenseLinkKey(expense.linkedTo)] : [],
      ),
    ),
);

/** Per plan (`getExpenseLinkKey`): the expenses attached to it. */
export const selectExpensesByLinkKey = createSelector(
  [selectTripExpenses],
  (expenses): ReadonlyMap<string, TripExpense[]> =>
    expenses.reduce((byKey, expense) => {
      if (!expense.linkedTo) {
        return byKey;
      }
      const key = getExpenseLinkKey(expense.linkedTo);
      return byKey.set(key, [...(byKey.get(key) ?? []), expense]);
    }, new Map<string, TripExpense[]>()),
);

/** Per expense: the day it closes at the end of (its own, its linked item's, else the trip's last); `null` when the trip has no dates. */
export const selectExpenseCloseDays = createSelector(
  [
    selectTripExpenses,
    (state: RootState) => state.waypoint.events.items,
    (state: RootState) => state.waypoint.stays.items,
    (state: RootState) => state.waypoint.rentals.items,
    selectTrips,
  ],
  (
    expenses,
    events,
    stays,
    rentals,
    trips,
  ): ReadonlyMap<string, number | null> =>
    new Map(
      expenses.map((expense) => {
        const trip = trips.find((item) => item.id === expense.tripId);
        const linkedDayIndex = trip
          ? getLinkedDayIndex(
              expense.linkedTo,
              { events, stays, rentals },
              trip,
            )
          : null;
        return [
          expense.id,
          trip ? getExpenseCloseDay(expense, linkedDayIndex, trip) : null,
        ];
      }),
    ),
);

/** Keys of plans marked "no expense needed", across the trips in the store. */
export const selectNoExpenseKeys = createSelector(
  [selectTrips],
  (trips): ReadonlySet<string> =>
    new Set(trips.flatMap((trip) => trip.noExpenseKeys ?? [])),
);

export interface BookingStatus {
  total: number;
  open: number;
}

/** Per plan: how many shared to-dos are linked to it and how many are still open. */
export const selectBookingStatusByKey = createSelector(
  [(state: RootState) => state.waypoint.checklist.items],
  (items): ReadonlyMap<string, BookingStatus> =>
    items.reduce((byKey, item) => {
      if (!item.linkedTo) {
        return byKey;
      }
      const key = getExpenseLinkKey(item.linkedTo);
      const current = byKey.get(key) ?? { total: 0, open: 0 };
      return byKey.set(key, {
        total: current.total + 1,
        open: current.open + (item.isCompleted ? 0 : 1),
      });
    }, new Map<string, BookingStatus>()),
);

export const selectPersonalChecklistItems = (state: RootState) =>
  state.waypoint.personalChecklist.items;

export const selectPersonalExpenses = (state: RootState) =>
  state.waypoint.personalExpenses.items;

interface ExpenseTotal {
  min: number;
  max: number;
}

export interface TripExpenseTotals {
  paid: ExpenseTotal;
  expected: ExpenseTotal;
  total: ExpenseTotal;
}

function getExpenseValue(
  expense: TripExpense,
  memberIds: string[],
): ExpenseTotal {
  const multiplier = getPerPersonMultiplier(
    expense,
    getSplitMemberIds(expense, memberIds),
  );

  if (expense.amount !== null) {
    const amount = scaleAmount(expense.amount, multiplier);
    return { min: amount, max: amount };
  }

  if (expense.status === 'PAID' && expense.paidAmount !== null) {
    const paidAmount = scaleAmount(expense.paidAmount, multiplier);
    return { min: paidAmount, max: paidAmount };
  }

  const range = {
    min: scaleAmount(expense.amountMin ?? 0, multiplier),
    max: scaleAmount(expense.amountMax ?? expense.amountMin ?? 0, multiplier),
  };
  return range;
}

function addExpenseValue(
  total: ExpenseTotal,
  expense: TripExpense,
  memberIds: string[],
) {
  const value = getExpenseValue(expense, memberIds);
  total.min += value.min;
  total.max += value.max;
}

export function computeExpenseTotals(
  expenses: TripExpense[],
  memberIds: string[],
): TripExpenseTotals {
  const totals: TripExpenseTotals = {
    paid: { min: 0, max: 0 },
    expected: { min: 0, max: 0 },
    total: { min: 0, max: 0 },
  };

  for (const expense of expenses) {
    addExpenseValue(totals.total, expense, memberIds);
    addExpenseValue(
      expense.status === 'PAID' ? totals.paid : totals.expected,
      expense,
      memberIds,
    );
  }

  return totals;
}

const roundCents = (value: number) => Math.round(value * 100) / 100;

/** The viewer's own private expenses, summed by status. */
export function computePersonalTotals(
  expenses: PersonalExpense[],
): Record<'paid' | 'expected' | 'total', MoneyRange> {
  const sum = (items: PersonalExpense[]): MoneyRange =>
    items.reduce<MoneyRange>(
      (total, item) => {
        const { min, max } = readPersonalAmount(item);
        return {
          min: roundCents(total.min + min),
          max: roundCents(total.max + max),
        };
      },
      { min: 0, max: 0 },
    );
  return {
    paid: sum(expenses.filter((expense) => expense.status === 'PAID')),
    expected: sum(expenses.filter((expense) => expense.status !== 'PAID')),
    total: sum(expenses),
  };
}

export const selectTripExpenseTotals = (
  state: RootState,
): TripExpenseTotals => {
  const trip = state.waypoint.trip.items.find(
    (item) => item.id === state.waypoint.expenses.tripId,
  );
  const totals = computeExpenseTotals(
    state.waypoint.expenses.items,
    trip ? Object.keys(trip.members) : [],
  );
  return totals;
};

/** True once every trip-scoped listener has delivered its first snapshot for this trip, so
 * a section never renders its empty state (or the previous trip's items) while data is in flight. */
export const selectIsTripDataLoaded = (state: RootState, tripId: string) =>
  [
    state.waypoint.events,
    state.waypoint.stays,
    state.waypoint.rentals,
    state.waypoint.ideas,
    state.waypoint.checklist,
    state.waypoint.expenses,
    state.waypoint.eventSuggestions,
    state.waypoint.eventOptions,
    state.waypoint.announcements,
  ].every((slice) => slice.loaded && slice.tripId === tripId);

export const selectTimelineEvents = (state: RootState) =>
  state.waypoint.events.items;

export const selectStays = (state: RootState) => state.waypoint.stays.items;

const selectEventsTrip = (state: RootState) =>
  state.waypoint.trip.items.find(
    (item) => item.id === state.waypoint.events.tripId,
  ) ?? null;

const selectStaysTrip = (state: RootState) =>
  state.waypoint.trip.items.find(
    (item) => item.id === state.waypoint.stays.tripId,
  ) ?? null;

/** Earliest first; events with no day sort last. Legacy trips keep their exact-instant order. */
export const selectSortedTimelineEvents = createSelector(
  [selectTimelineEvents, selectEventsTrip],
  (events, trip): TimelineEvent[] => {
    if (!trip) {
      return events;
    }

    const keyed = events.map((event) => ({
      event,
      time: getEventTime(trip, event),
      sortTime: getEventSortTime(trip, event),
    }));
    const sorted = keyed
      .sort((a, b) => {
        if (!isRelativeTrip(trip)) {
          return (a.time.startMs ?? 0) - (b.time.startMs ?? 0);
        }
        if (a.time.dayIndex === null || b.time.dayIndex === null) {
          return (
            Number(a.time.dayIndex === null) - Number(b.time.dayIndex === null)
          );
        }
        return compareDayTime(
          { day: a.time.dayIndex, time: a.sortTime ?? '00:00' },
          { day: b.time.dayIndex, time: b.sortTime ?? '00:00' },
        );
      })
      .map(({ event }) => event);
    return sorted;
  },
);

export const selectSortedStays = createSelector(
  [selectStays, selectStaysTrip],
  (stays, trip): Stay[] => {
    if (!trip) {
      return stays;
    }

    const keyed = stays.map((stay) => ({
      stay,
      time: getStayTime(trip, stay).plannedArrival,
    }));
    const sorted = keyed
      .sort((a, b) =>
        compareDayTime(
          { day: a.time.dayIndex ?? 0, time: a.time.time ?? '00:00' },
          { day: b.time.dayIndex ?? 0, time: b.time.time ?? '00:00' },
        ),
      )
      .map(({ stay }) => stay);
    return sorted;
  },
);

export const selectRentals = (state: RootState) => state.waypoint.rentals.items;

/** Earliest pickup first. */
export const selectSortedRentals = createSelector(
  [selectRentals],
  (rentals): Rental[] => {
    const sorted = [...rentals].sort((a, b) =>
      compareDayTime(
        { day: a.pickupDayIndex, time: a.pickupTime },
        { day: b.pickupDayIndex, time: b.pickupTime },
      ),
    );
    return sorted;
  },
);

export const selectActiveStaysForDay =
  (dayIndex: number) =>
  (state: RootState): Stay[] => {
    const trip = state.waypoint.trip.items.find(
      (item) => item.id === state.waypoint.stays.tripId,
    );
    if (!trip) {
      return [];
    }

    return state.waypoint.stays.items.filter((stay) => {
      const { plannedArrival, plannedDeparture } = getStayTime(trip, stay);
      return (
        plannedArrival.dayIndex !== null &&
        plannedDeparture.dayIndex !== null &&
        plannedArrival.dayIndex <= dayIndex &&
        dayIndex <= plannedDeparture.dayIndex
      );
    });
  };

export const selectEventSuggestionsForEvent =
  (eventId: string) =>
  (state: RootState): EventSuggestion[] =>
    state.waypoint.eventSuggestions.items.filter(
      (suggestion) => suggestion.eventId === eventId,
    );

const NO_OPTIONS: EventOption[] = [];
const NO_TRAVEL: TravelInfo[] = [];

/** The open trip's travel info: ways there and home. */
export const selectTravelInfos = (state: RootState) =>
  state.waypoint.travelInfo.tripId === state.waypoint.events.tripId
    ? state.waypoint.travelInfo.items
    : NO_TRAVEL;
const NO_SUGGESTIONS: EventSuggestion[] = [];

const selectOpenTripOptions = (state: RootState) =>
  state.waypoint.eventOptions.tripId === state.waypoint.events.tripId
    ? state.waypoint.eventOptions.items
    : NO_OPTIONS;

const selectOpenTripSuggestions = (state: RootState) =>
  state.waypoint.eventSuggestions.tripId === state.waypoint.events.tripId
    ? state.waypoint.eventSuggestions.items
    : NO_SUGGESTIONS;

const MAX_KEPT_OPTION_SELECTORS = 400;
const optionViewSelectors = new Map<
  string,
  (state: RootState) => OptionView[]
>();

/** An event's Other options, stored and pending together; the same array while nothing it reads changed. */
export const selectEventOptionViews = (eventId: string) => {
  const kept = optionViewSelectors.get(eventId);
  if (kept) {
    return kept;
  }
  const selector = createSelector(
    [selectOpenTripOptions, selectOpenTripSuggestions],
    (options, suggestions) => getOptionViews(eventId, options, suggestions),
  );
  // Ids from trips opened earlier pile up over a long session; starting over only costs one recompute each.
  if (optionViewSelectors.size >= MAX_KEPT_OPTION_SELECTORS) {
    optionViewSelectors.clear();
  }
  optionViewSelectors.set(eventId, selector);
  return selector;
};

/** Per event: how many Other options it has, pending suggestions included. */
export const selectOptionCountByEvent = createSelector(
  [selectOpenTripOptions, selectOpenTripSuggestions],
  (options, suggestions): Record<string, number> =>
    [...options, ...suggestions].reduce<Record<string, number>>(
      (counts, { eventId }) => ({
        ...counts,
        [eventId]: (counts[eventId] ?? 0) + 1,
      }),
      {},
    ),
);

/** Upcoming events the person attends that have Other options with no vote from them yet. */
export const selectOptionVotesWaiting = createSelector(
  [
    (state: RootState) => state.waypoint.events,
    selectOpenTripOptions,
    selectOpenTripSuggestions,
    (_state: RootState, trip: TripSpace) => trip,
    (_state: RootState, _trip: TripSpace, uid: string) => uid,
    (_state: RootState, _trip: TripSpace, _uid: string, now: number) => now,
  ],
  (events, options, suggestions, trip, uid, now) => {
    if (events.tripId !== trip.id) return [];
    const memberIds = Object.keys(trip.members);
    return events.items
      .filter(
        (event) =>
          !event.isArchived &&
          event.eventType !== 'TRAVEL' &&
          isEventForMember(event, memberIds, uid) &&
          getEventStatus(trip, event, now) === 'UPCOMING',
      )
      .map((event) => ({
        event,
        views: getOptionViews(event.id, options, suggestions),
      }))
      .filter(
        ({ event, views }) =>
          views.length > 0 && getMyVote(uid, event, views) === null,
      )
      .map(({ event, views }) => ({ event, count: views.length }));
  },
);

const selectIdeasState = (state: RootState) => state.waypoint.ideas;

const selectEventsState = (state: RootState) => state.waypoint.events;
const selectStaysState = (state: RootState) => state.waypoint.stays;

/** Ids of the events and stays that exist, or `null` until both have loaded for the trip. */
export const selectLiveItineraryIds = createSelector(
  [
    selectEventsState,
    selectStaysState,
    (state: RootState) => state.waypoint.eventOptions,
    (_state: RootState, tripId: string) => tripId,
  ],
  (
    eventsState,
    staysState,
    optionsState,
    tripId,
  ): ReadonlySet<string> | null =>
    eventsState.loaded &&
    staysState.loaded &&
    optionsState.loaded &&
    eventsState.tripId === tripId &&
    staysState.tripId === tripId &&
    optionsState.tripId === tripId
      ? new Set(
          [
            ...eventsState.items,
            ...staysState.items,
            ...optionsState.items,
          ].map((item) => item.id),
        )
      : null,
);

/** An idea is on the itinerary while what it became still exists; before that is known, it counts. */
export function isIdeaOnItinerary(
  idea: TripIdea,
  liveIds: ReadonlySet<string> | null,
): boolean {
  return (
    idea.convertedToEntityId !== null &&
    (liveIds === null || liveIds.has(idea.convertedToEntityId))
  );
}

export const selectIsIdeaOnItinerary = (
  state: RootState,
  idea: TripIdea,
): boolean =>
  isIdeaOnItinerary(idea, selectLiveItineraryIds(state, idea.tripId));

/** Decided ideas (already on the itinerary) sink; otherwise most votes first, then newest. */
export const selectSortedIdeas = createSelector(
  [
    selectIdeasState,
    selectLiveItineraryIds,
    (_state: RootState, tripId: string) => tripId,
  ],
  (ideasState, liveIds, tripId): TripIdea[] =>
    ideasState.tripId !== tripId
      ? []
      : [...ideasState.items].sort(
          (a, b) =>
            Number(isIdeaOnItinerary(a, liveIds)) -
              Number(isIdeaOnItinerary(b, liveIds)) ||
            b.voterUids.length - a.voterUids.length ||
            b.createdAt - a.createdAt,
        ),
);

export interface IdeasForMeGroup {
  /** Not voted on by the viewer, not theirs, not on the itinerary: most votes first, then newest. */
  waiting: TripIdea[];
  /** Every idea of the group, whatever its state. */
  total: number;
}

export type IdeasForMe = Record<IdeaType, IdeasForMeGroup>;

const NO_IDEAS_FOR_ME: IdeasForMe = {
  RESTAURANT: { waiting: [], total: 0 },
  ACTIVITY: { waiting: [], total: 0 },
  STAY: { waiting: [], total: 0 },
};

/** Per idea group, what is waiting on the viewer's vote. */
export const selectIdeasForMe = createSelector(
  [
    selectIdeasState,
    selectLiveItineraryIds,
    selectStaysState,
    selectTrips,
    (_state: RootState, tripId: string) => tripId,
    (_state: RootState, _tripId: string, uid: string) => uid,
  ],
  (ideasState, liveIds, staysState, trips, tripId, uid): IdeasForMe => {
    if (ideasState.tripId !== tripId) return NO_IDEAS_FOR_ME;
    const trip = trips.find((item) => item.id === tripId) ?? null;
    const notChosenIds =
      trip === null || staysState.tripId !== tripId
        ? new Set<string>()
        : getStayPicks(
            trip,
            ideasState.items.filter((idea) => idea.ideaType === 'STAY'),
            toLiveStayNights(staysState.items),
          ).notChosenIds;
    const forGroup = (ideaType: IdeaType): IdeasForMeGroup => {
      const inGroup = ideasState.items.filter(
        (idea) => idea.ideaType === ideaType,
      );
      return {
        total: inGroup.length,
        waiting: inGroup
          .filter(
            (idea) =>
              !idea.voterUids.includes(uid) &&
              idea.addedByUid !== uid &&
              idea.stay?.candidate.pickedAt == null &&
              !notChosenIds.has(idea.id) &&
              !isIdeaOnItinerary(idea, liveIds),
          )
          .sort(
            (a, b) =>
              b.voterUids.length - a.voterUids.length ||
              b.createdAt - a.createdAt,
          ),
      };
    };
    return {
      RESTAURANT: forGroup('RESTAURANT'),
      ACTIVITY: forGroup('ACTIVITY'),
      STAY: forGroup('STAY'),
    };
  },
);

export function filterIdeasByType(
  ideas: TripIdea[],
  ideaType: IdeaType | null,
): TripIdea[] {
  return ideaType === null
    ? ideas
    : ideas.filter((idea) => idea.ideaType === ideaType);
}

export const selectLiveAnnouncements =
  (uid: string, now: number) =>
  (state: RootState): Announcement[] =>
    state.waypoint.announcements.items
      .filter(
        (announcement) =>
          (announcement.expiresAt === null || announcement.expiresAt > now) &&
          !(uid in announcement.dismissedBy),
      )
      .sort((a, b) => b.createdAt - a.createdAt);

export const selectEventsByDay =
  (dayIndex: number, trip: TripSpace, uid: string) => (state: RootState) =>
    state.waypoint.events.items.filter(
      (event) =>
        event.dayIndex === dayIndex &&
        isEventForMember(event, Object.keys(trip.members), uid),
    );

/** Someone else's latest "I'm in", which is news only to the event's author. */
export function getJoinNewsFor(event: TimelineEvent, uid: string) {
  const lastJoin = event.lastJoin ?? null;
  return event.createdBy === uid && lastJoin !== null && lastJoin.uid !== uid
    ? lastJoin
    : null;
}

/** Timestamp of an event's most recent post-trip-start activity (creation or a tracked
 * field edit), or 0 if it has none — `changeHistory` entries are only ever appended while
 * the trip is active, and `createdAt >= trip.startDate` can only be true if the trip had
 * already started at creation time, so both checks are naturally already "post-start." */
export function getEventLastActivityAt(
  event: TimelineEvent,
  trip: TripSpace,
  viewerUid: string | null = null,
) {
  const createdWhileLive =
    event.createdAt >= trip.startDate ? event.createdAt : 0;
  // Events and stays saved before activity tracking existed have no history or seenBy yet.
  const lastChangeAt = (event.changeHistory ?? []).at(-1)?.latestChangedAt ?? 0;
  const archivedAt = event.archivedAt ?? 0;
  const joinedAt =
    viewerUid === null ? 0 : (getJoinNewsFor(event, viewerUid)?.at ?? 0);
  return Math.max(createdWhileLive, lastChangeAt, archivedAt, joinedAt);
}

export function isEventActivityUnseen(
  event: TimelineEvent,
  trip: TripSpace,
  uid: string,
) {
  return getEventLastActivityAt(event, trip, uid) > (event.seenBy?.[uid] ?? 0);
}

export const selectUnseenActivityEvents =
  (trip: TripSpace, uid: string) =>
  (state: RootState): TimelineEvent[] =>
    state.waypoint.events.items
      .filter(
        (event) => !event.isArchived && isEventActivityUnseen(event, trip, uid),
      )
      .sort(
        (a, b) =>
          getEventLastActivityAt(b, trip, uid) -
          getEventLastActivityAt(a, trip, uid),
      );

/** Same idea as `getEventLastActivityAt`, for stays — a stay has no archive concept, so
 * only its creation and tracked-field edits count as activity. */
export function getStayLastActivityAt(stay: Stay, trip: TripSpace) {
  const createdWhileLive =
    stay.createdAt >= trip.startDate ? stay.createdAt : 0;
  const lastChangeAt = (stay.changeHistory ?? []).at(-1)?.latestChangedAt ?? 0;
  return Math.max(createdWhileLive, lastChangeAt);
}

export function isStayActivityUnseen(stay: Stay, trip: TripSpace, uid: string) {
  return getStayLastActivityAt(stay, trip) > (stay.seenBy?.[uid] ?? 0);
}

export const selectUnseenActivityStays =
  (trip: TripSpace, uid: string) =>
  (state: RootState): Stay[] =>
    state.waypoint.stays.items
      .filter((stay) => isStayActivityUnseen(stay, trip, uid))
      .sort(
        (a, b) =>
          getStayLastActivityAt(b, trip) - getStayLastActivityAt(a, trip),
      );

/** Event Active Status Machine: UPCOMING -> now >= start -> ACTIVE -> now >= end -> COMPLETED. An event
 * without an end implicitly ends at the end of its own day, so it doesn't stay ACTIVE forever (and doesn't
 * resurface as Active Now once a later event on the same day has finished). `null` when the event has no
 * day or sits outside the trip's dates, so it can never be live. */
export function getEventStatus(
  trip: TripSpace,
  event: TimelineEvent,
  now: number,
): EventStatus | null {
  const { startMs, impliedEndMs } = getEventTime(trip, event);
  if (startMs === null || impliedEndMs === null) {
    return null;
  }
  if (now < startMs) {
    return 'UPCOMING';
  }
  if (now >= impliedEndMs) {
    return 'COMPLETED';
  }
  return 'ACTIVE';
}

/** An event with no end of its own is over once a later one has started, so it never resurfaces as
 * live after that later event finishes. `peers` are the events competing for "now" (archived ones excluded). */
export function getLiveEventStatus(
  trip: TripSpace,
  event: TimelineEvent,
  peers: TimelineEvent[],
  now: number,
): EventStatus | null {
  const status = getEventStatus(trip, event, now);
  if (status !== 'ACTIVE') {
    return status;
  }
  const { startMs, endMs } = getEventTime(trip, event);
  if (endMs !== null) {
    return status;
  }
  const isSuperseded = peers.some((peer) => {
    const peerStartMs = getEventTime(trip, peer).startMs;
    return (
      peer.id !== event.id &&
      peerStartMs !== null &&
      peerStartMs > (startMs ?? 0) &&
      peerStartMs <= now
    );
  });
  const result = isSuperseded ? 'COMPLETED' : status;
  return result;
}

// Among simultaneously active events, the one that started most recently is treated as "the" active event.
// Only events `uid` is part of count: Overview is about what's happening to them.
export const selectActiveEvent =
  (trip: TripSpace, now: number, uid: string) =>
  (state: RootState): TimelineEvent | null => {
    const memberIds = Object.keys(trip.members);
    const peers = state.waypoint.events.items.filter(
      (event) => !event.isArchived && isEventForMember(event, memberIds, uid),
    );
    const activeEvents = peers.filter(
      (event) =>
        event.isPlaceholder !== true &&
        getLiveEventStatus(trip, event, peers, now) === 'ACTIVE',
    );
    if (activeEvents.length === 0) {
      return null;
    }
    const startOf = (event: TimelineEvent) =>
      getEventTime(trip, event).startMs ?? 0;
    return activeEvents.reduce((latest, event) =>
      startOf(event) > startOf(latest) ||
      (startOf(event) === startOf(latest) && (event.outingId ?? null) !== null)
        ? event
        : latest,
    );
  };

export const selectUpNextEvent =
  (trip: TripSpace, now: number, uid: string) =>
  (state: RootState): TimelineEvent | null => {
    const memberIds = Object.keys(trip.members);
    const upcomingEvents = state.waypoint.events.items.filter(
      (event) =>
        isEventForMember(event, memberIds, uid) &&
        getEventStatus(trip, event, now) === 'UPCOMING',
    );
    const decided = upcomingEvents.filter(
      (event) => event.isPlaceholder !== true,
    );
    // A held time with no place is next only when nothing decided is.
    const candidates = decided.length > 0 ? decided : upcomingEvents;
    if (candidates.length === 0) {
      return null;
    }
    return candidates.reduce((soonest, event) =>
      (getEventTime(trip, event).startMs ?? 0) <
      (getEventTime(trip, soonest).startMs ?? 0)
        ? event
        : soonest,
    );
  };
