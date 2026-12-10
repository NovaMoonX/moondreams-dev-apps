import { useMemo } from 'react';

import type { HourForecast } from '@/lib/weather/types';

import { useAppSelector } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { zonedDateTimeToEpoch } from '@/utils/timezoneUtils';

import { ATTIRE_EVENT_TYPES } from '@apps/waypoint/constants';
import { selectOpenDueBeforeEvent } from '@apps/waypoint/store/dueBeforeEventSelectors';
import { selectSortedTimelineEvents, selectStays, selectTimelineEvents, selectTravelInfos } from '@apps/waypoint/store/selectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import {
  buildHeadsUp,
  getHeadsUpWeight,
  getHeadsUpWindow,
  type HeadsUpEvent,
  type HeadsUpHour,
  type HeadsUpToDo,
} from '@apps/waypoint/utils/headsUp';
import { buildHeadsUpRoute } from '@apps/waypoint/utils/headsUpRoute';
import { getDayLegs, getLegLookups } from '@apps/waypoint/utils/legs';
import { getEventTime, toTripDayTime, toTripMoment } from '@apps/waypoint/utils/tripTime';
import { useLegRoutes } from '@apps/waypoint/queries/legRouteQueries';
import type { TripWeather } from '@apps/waypoint/hooks/useTripWeather';

const toHeadsUpEvent = (trip: TripSpace, event: TimelineEvent): HeadsUpEvent | null => {
  const time = getEventTime(trip, event);
  const settings = event.eventDetails && 'settings' in event.eventDetails ? event.eventDetails.settings : [];
  return time.dayIndex === null || time.startMs === null
    ? null
    : {
        id: event.id,
        title: event.title,
        dayIndex: time.dayIndex,
        startsAt: time.startMs,
        endsAt: time.endMs !== null && time.endMs > time.startMs ? time.endMs : null,
        isIndoor: settings.includes('INDOOR') && !settings.includes('OUTDOOR'),
        zone: event.timezone,
        attire: ATTIRE_EVENT_TYPES.includes(event.eventType) ? event.attire ?? null : null,
      };
};

const toInstant = (date: string, clock: string, timezone: string) => {
  try {
    return zonedDateTimeToEpoch(date, clock, timezone);
  } catch {
    return Number.NaN;
  }
};

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** `now` to the minute, so selectors that take a time agree across screens that tick at different moments. */
export const toMinute = (now: number) => now - (now % MINUTE_MS);

const toHours = (timezone: string | null, hours: HourForecast[]): HeadsUpHour[] =>
  timezone
    ? hours.flatMap((hour) => {
        const [date, clock] = hour.time.split('T');
        const startsAt = date && clock ? toInstant(date, clock, timezone) : Number.NaN;
        return Number.isFinite(startsAt)
          ? [{ startsAt, zone: timezone, temp: hour.temp, precipChance: hour.precipChance, weatherCode: hour.weatherCode }]
          : [];
      })
    : [];

/** The window, the viewer's events and their open to-dos due before one, without the forecast: enough for the to-do lines. */
export function useHeadsUpBase(trip: TripSpace, uid: string, now: number) {
  const allEvents = useAppSelector(selectSortedTimelineEvents);
  const minute = toMinute(now);
  const dueRows = useAppSelector((state) => selectOpenDueBeforeEvent(state, uid, trip.id, minute));
  const { dayIndex: todayIndex, time } = toTripDayTime(trip, now);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const events = useMemo(
    () =>
      allEvents
        .filter((event) => !event.isArchived && isEventForMember(event, Object.keys(trip.members), uid))
        .flatMap((event) => toHeadsUpEvent(trip, event) ?? [])
        .filter((event) => event.dayIndex === todayIndex || event.dayIndex === todayIndex + 1),
    [allEvents, trip, uid, todayIndex],
  );
  const todos = useMemo(
    (): HeadsUpToDo[] =>
      dueRows.map((row) => ({
        id: row.item.id,
        title: row.item.title,
        eventId: row.eventDue.event.id,
        dueAt: row.eventDue.dueAt,
        isPacking: row.item.category === 'PACKING',
      })),
    [dueRows],
  );
  const window = getHeadsUpWindow({
    now,
    hour: Number(time.slice(0, 2)),
    todayIndex,
    dayCount,
    events,
    tomorrowNoonAt: toTripMoment(trip, todayIndex + 1, '12:00') ?? Number.POSITIVE_INFINITY,
  });
  const zone = trip.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { todayIndex, window, events, todos, zone, dueRows };
}

/** "Before you head out": the viewer's lines for the window, with where the block sits and its tint; nothing while `isEnabled` is off. */
export function useHeadsUp(trip: TripSpace, uid: string, now: number, weather: TripWeather, isEnabled: boolean) {
  const base = useHeadsUpBase(trip, uid, now);
  const { events, todos, zone, todayIndex } = base;
  const window = isEnabled ? base.window : null;
  const dayForecast = window === null ? null : weather.getDayDetails(window.dayIndex);
  const dayHours = window === null ? [] : toHours(weather.getTimezone(window.dayIndex), dayForecast?.hours ?? []);
  // An event's own place beats the day's main town, and a day of only travel has no day forecast at all.
  const eventHours = events
    .filter((event) => event.dayIndex === window?.dayIndex)
    .flatMap((event) => {
      const { timezone, hours } = weather.getEventHours(event.id);
      const end = event.endsAt ?? event.startsAt + HOUR_MS;
      return toHours(timezone, hours).filter((hour) => hour.startsAt + HOUR_MS > event.startsAt && hour.startsAt < end);
    });
  const hours = [
    ...eventHours,
    ...dayHours.filter((hour) => !eventHours.some((other) => other.startsAt === hour.startsAt)),
  ].sort((first, second) => first.startsAt - second.startsAt);
  const timeline = useAppSelector(selectTimelineEvents);
  const stays = useAppSelector(selectStays);
  const travelInfos = useAppSelector(selectTravelInfos);
  const routeDay = window?.dayIndex ?? null;
  const legs = useMemo(
    () => (routeDay === null ? [] : getDayLegs({ trip, events: timeline, stays, dayIndex: routeDay, travelInfos })),
    [trip, timeline, stays, travelInfos, routeDay],
  );
  const lookups = useMemo(() => legs.flatMap((leg) => getLegLookups(leg)), [legs]);
  const { answers } = useLegRoutes({ tripId: trip.id, lookups, isEnabled: lookups.length > 0 });
  const route =
    routeDay === null
      ? null
      : buildHeadsUpRoute({
          trip,
          stays,
          events: timeline,
          legs,
          answers,
          dayIndex: routeDay,
          eventIds: events.filter((event) => event.dayIndex === routeDay).map((event) => event.id),
        });
  const lines = buildHeadsUp({ now, zone, window, events, todos, hours, route });
  const todayStarts = events.filter((event) => event.dayIndex === todayIndex).map((event) => event.startsAt);
  const firstEventStart = todayStarts.length > 0 ? Math.min(...todayStarts) : null;
  const weight = getHeadsUpWeight(lines, window, firstEventStart, now);
  return { ...base, window, lines, weight, firstEventStart, now };
}

export type HeadsUp = ReturnType<typeof useHeadsUp>;
