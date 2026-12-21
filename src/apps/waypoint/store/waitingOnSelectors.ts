import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { selectTripById } from '@apps/waypoint/store/selectors';
import type {
  ChecklistItem,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { canCreateItem, isTripAdmin } from '@apps/waypoint/utils/roleGuards';
import { isRelativeTrip, toTripDayTime } from '@apps/waypoint/utils/tripTime';

const NONE: never[] = [];

/** A to-do counts as waiting once it is overdue or due within this many days on both the app and the server. */
export const WAITING_WINDOW_DAYS = 7;

export type MissingLeg = 'THERE' | 'HOME';

export interface WaitingPerson {
  uid: string;
  legs: MissingLeg[];
  todos: ChecklistItem[];
}

export interface WaitingOn {
  requestUids: string[];
  /** Days from the first day with nothing on them, before the trip starts only. */
  emptyDays: number[];
  /** Times held with no place yet, from today on, soonest first. */
  toDecide: TimelineEvent[];
  people: WaitingPerson[];
}

/** One member's missing way there and way home, read exactly as the member is asked for them. */
function getMissingLegs(
  trip: TripSpace,
  events: TimelineEvent[],
  uid: string,
  now: number,
): MissingLeg[] {
  const today = toTripDayTime(trip, now).dayIndex;
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  if (
    !isRelativeTrip(trip) ||
    trip.isArchived ||
    !canCreateItem(trip, uid) ||
    today >= dayCount
  ) {
    return [];
  }
  const memberIds = Object.keys(trip.members);
  const travel = events.filter(
    (event) =>
      !event.isArchived &&
      event.eventType === 'TRAVEL' &&
      getEventAttendeeIds(event, memberIds).includes(uid),
  );
  const hasThere =
    today > 1 ||
    travel.some(
      (event) =>
        (event.endDayIndex ?? event.dayIndex ?? Number.POSITIVE_INFINITY) <= 1,
    );
  const hasHome = travel.some(
    (event) => (event.dayIndex ?? -1) >= dayCount - 2,
  );
  return [
    ...(hasThere ? [] : (['THERE'] as const)),
    ...(hasHome ? [] : (['HOME'] as const)),
  ];
}

const selectTripEvents = (state: RootState, _uid: string, tripId: string) =>
  state.waypoint.events.tripId === tripId ? state.waypoint.events.items : NONE;

const selectTripChecklist = (state: RootState, _uid: string, tripId: string) =>
  state.waypoint.checklist.tripId === tripId
    ? state.waypoint.checklist.items
    : NONE;

const selectTripRequests = (state: RootState) =>
  state.waypoint.pendingRequests.tripRequests;

/** What an Admin is waiting on: join requests, days with nothing planned and members with things left. `null` for anyone else. */
export const selectWaitingOn = createSelector(
  [
    (state: RootState, _uid: string, tripId: string) =>
      selectTripById(tripId)(state),
    selectTripEvents,
    selectTripChecklist,
    selectTripRequests,
    (_state: RootState, uid: string) => uid,
    (_state: RootState, _uid: string, tripId: string) => tripId,
    (_state: RootState, _uid: string, _tripId: string, now: number) => now,
  ],
  (trip, events, checklist, requests, uid, tripId, now): WaitingOn | null => {
    if (!trip || !isTripAdmin(trip, uid)) {
      return null;
    }
    const today = toTripDayTime(trip, now).dayIndex;
    const dayCount = getDayCount(trip.startDate, trip.endDate);
    const busyDays = new Set(
      (events as TimelineEvent[])
        .filter((event) => !event.isArchived && event.dayIndex !== null)
        .flatMap((event) =>
          Array.from(
            {
              length:
                (event.endDayIndex ?? event.dayIndex ?? 0) -
                (event.dayIndex ?? 0) +
                1,
            },
            (_, offset) => (event.dayIndex ?? 0) + offset,
          ),
        ),
    );
    const dueTodos = (checklist as ChecklistItem[])
      .filter(
        (item) =>
          !item.isCompleted &&
          item.completeByDayIndex !== null &&
          item.completeByDayIndex - today <= WAITING_WINDOW_DAYS,
      )
      .sort(
        (a, b) => (a.completeByDayIndex ?? 0) - (b.completeByDayIndex ?? 0),
      );
    return {
      requestUids: requests
        .filter((request) => request.tripId === tripId)
        .sort((a, b) => a.requestedAt - b.requestedAt)
        .map((request) => request.uid),
      emptyDays:
        today < 0 && isRelativeTrip(trip)
          ? Array.from({ length: dayCount }, (_, index) => index).filter(
              (index) => !busyDays.has(index),
            )
          : [],
      toDecide: (events as TimelineEvent[])
        .filter(
          (event) =>
            event.isPlaceholder === true &&
            !event.isArchived &&
            event.dayIndex !== null &&
            event.dayIndex >= today,
        )
        .sort((a, b) => (a.dayIndex ?? 0) - (b.dayIndex ?? 0)),
      people: Object.keys(trip.members)
        .filter((memberUid) => memberUid !== uid)
        .map((memberUid) => ({
          uid: memberUid,
          legs: getMissingLegs(trip, events as TimelineEvent[], memberUid, now),
          todos: dueTodos.filter((item) =>
            item.assignedToUids.includes(memberUid),
          ),
        }))
        .filter((person) => person.legs.length + person.todos.length > 0)
        .map((person) => ({
          person,
          firstDue: Math.min(
            ...person.todos.map((item) => item.completeByDayIndex ?? dayCount),
            ...person.legs.map((leg) => (leg === 'THERE' ? 0 : dayCount - 1)),
          ),
        }))
        .sort((a, b) => a.firstDue - b.firstDue)
        .map(({ person }) => person),
    };
  },
);
