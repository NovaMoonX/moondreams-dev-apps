import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { selectTripById } from '@apps/waypoint/store/selectors';
import type { TimelineEvent } from '@apps/waypoint/types';
import { getEventSortTime, getEventTime } from '@apps/waypoint/utils/tripTime';

const NONE: never[] = [];

export interface TripSoFarDay {
  dayIndex: number;
  names: string[];
  /** Times held with no place picked yet. */
  toDecide: number;
  isEmpty: boolean;
}

export interface TripSoFar {
  dayCount: number;
  days: TripSoFarDay[];
  withThings: number;
  toDecide: number;
  open: number;
}

const selectTripEvents = (state: RootState, tripId: string) =>
  state.waypoint.events.tripId === tripId ? state.waypoint.events.items : NONE;

/** One line a day of what is on the trip, from the events a person added: travel is left out, and a multi-day event counts on its first day. `null` when there are none. */
export const selectTripSoFar = createSelector(
  [
    (state: RootState, tripId: string) => selectTripById(tripId)(state),
    selectTripEvents,
  ],
  (trip, events): TripSoFar | null => {
    if (!trip) {
      return null;
    }
    const counted = (events as TimelineEvent[])
      .filter((event) => !event.isArchived && event.eventType !== 'TRAVEL')
      .map((event) => ({
        event,
        time: getEventTime(trip, event),
        sortTime: getEventSortTime(trip, event),
      }))
      .filter(({ time }) => time.dayIndex !== null)
      .sort((a, b) =>
        (a.sortTime ?? '99:99').localeCompare(b.sortTime ?? '99:99'),
      );
    if (counted.length === 0) {
      return null;
    }
    const dayCount = getDayCount(trip.startDate, trip.endDate);
    const days = Array.from({ length: dayCount }, (_, dayIndex) => {
      const things = counted.filter(({ time }) => time.dayIndex === dayIndex);
      return {
        dayIndex,
        names: things.map(({ event }) => event.title),
        toDecide: things.filter(({ event }) => event.isPlaceholder === true).length,
        isEmpty: things.every(({ event }) => event.eventType === 'ERRAND'),
      };
    });
    const withThings = days.filter((day) => !day.isEmpty).length;
    return {
      dayCount,
      days,
      withThings,
      toDecide: days.reduce((total, day) => total + day.toDecide, 0),
      open: dayCount - withThings,
    };
  },
);
