import { createSelector, lruMemoize } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  selectTimelineEvents,
  selectTripById,
} from '@apps/waypoint/store/selectors';
import type { ChecklistItem } from '@apps/waypoint/types';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import { getEventDue, type EventDue } from '@apps/waypoint/utils/checklistDue';
import { canEditExistingItem } from '@apps/waypoint/utils/roleGuards';
import { getEventTime } from '@apps/waypoint/utils/tripTime';

const NONE: never[] = [];
const DAY_MS = 86_400_000;

/** How far ahead an event's to-dos lead For you. */
export const DUE_BEFORE_EVENT_DAYS = 7;

export interface DueBeforeEventRow {
  item: ChecklistItem;
  isPrivate: false;
  eventDue: EventDue;
  /** When the event starts, or its due time when it has no start time. */
  startsAt: number;
  /** Due within 24 hours (or already past) while the event has not started. */
  isUrgent: boolean;
}

/** The viewer's open to-dos they may tick (an Anyone to-do only for a planner), due before an event they are in that starts within a week and has not started, soonest event first. */
export const selectOpenDueBeforeEvent = createSelector(
  [
    (state: RootState, _uid: string, tripId: string) =>
      state.waypoint.checklist.tripId === tripId
        ? state.waypoint.checklist.items
        : NONE,
    selectTimelineEvents,
    (state: RootState, _uid: string, tripId: string) =>
      selectTripById(tripId)(state),
    (_state: RootState, uid: string) => uid,
    (_state: RootState, _uid: string, _tripId: string, now: number) => now,
  ],
  (items, events, trip, uid, now): DueBeforeEventRow[] => {
    if (trip === null) {
      return [];
    }
    const eventsById = new Map(events.map((event) => [event.id, event]));
    const memberIds = Object.keys(trip.members);
    const canTickAll = canEditExistingItem(trip, uid);
    return (items as ChecklistItem[])
      .filter(
        (item) =>
          !item.isCompleted &&
          (canTickAll
            ? item.assignedToUids.length === 0 ||
              item.assignedToUids.includes(uid)
            : item.assignedToUids.includes(uid)),
      )
      .flatMap((item) => {
        const eventDue = getEventDue(item, eventsById, trip);
        const startsAt = eventDue
          ? (getEventTime(trip, eventDue.event).startMs ?? eventDue.dueAt)
          : null;
        return eventDue &&
          startsAt !== null &&
          startsAt > now &&
          startsAt - now <= DUE_BEFORE_EVENT_DAYS * DAY_MS &&
          isEventForMember(eventDue.event, memberIds, uid)
          ? [
              {
                item,
                isPrivate: false as const,
                eventDue,
                isUrgent:
                  eventDue.dueAt !== null && eventDue.dueAt - now <= DAY_MS,
                startsAt,
              },
            ]
          : [];
      })
      .sort(
        (a, b) =>
          a.startsAt - b.startsAt ||
          (a.eventDue.dueAt ?? 0) - (b.eventDue.dueAt ?? 0) ||
          a.item.createdAt - b.item.createdAt,
      );
  },
  // `now` changes every minute; keeping only the latest result stops the cache growing all session.
  { memoize: lruMemoize, argsMemoize: lruMemoize },
);
