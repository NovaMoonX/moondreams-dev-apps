import type { DocumentData } from 'firebase-admin/firestore';

import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';
import {
  DUE_EVENT_FIELDS,
  getEventEndsAt,
  getEventStartsAt,
  readDueEvent,
  type DueEventRead,
  type DueTrip,
} from './dueBeforeEventPushes.js';
import { buildHeadsUp, getHeadsUpWindow, type HeadsUpEvent, type HeadsUpHour } from './headsUp.js';

export interface HeadsUpEventRead extends DueEventRead {
  endDayIndex: number | null;
  endTime: string | null;
  endTimezone: string | null;
  isIndoor: boolean;
}

export const HEADS_UP_EVENT_FIELDS = [...DUE_EVENT_FIELDS, 'endDayIndex', 'endTime', 'endTimezone', 'eventDetails'];

const readString = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

/** An event as the morning's weather line reads it: indoor only when it is marked indoor and not also outdoor. */
export function readHeadsUpEvent(id: string, data: DocumentData): HeadsUpEventRead {
  const settings = ((data.eventDetails ?? {}) as { settings?: unknown }).settings;
  const marks = Array.isArray(settings) ? settings : [];
  return {
    ...readDueEvent(id, data),
    endDayIndex: typeof data.endDayIndex === 'number' ? data.endDayIndex : null,
    endTime: readString(data.endTime),
    endTimezone: readString(data.endTimezone),
    isIndoor: marks.includes('INDOOR') && !marks.includes('OUTDOOR'),
  };
}

/** Open-Meteo's hourly rows ("YYYY-MM-DDTHH:00" in the trip's zone) as instants; a row that can't be placed is dropped. */
export function toHeadsUpHours(
  hourly: { time?: unknown[]; temperature_2m?: (number | null)[]; precipitation_probability?: (number | null)[]; weather_code?: (number | null)[] } | undefined,
  zone: string,
): HeadsUpHour[] {
  return (hourly?.time ?? []).flatMap((time, index) => {
    if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time)) {
      return [];
    }
    try {
      return [
        {
          startsAt: zonedDateTimeToEpoch(time.slice(0, 10), time.slice(11, 16), zone),
          zone,
          temp: hourly?.temperature_2m?.[index] ?? null,
          precipChance: hourly?.precipitation_probability?.[index] ?? null,
          weatherCode: hourly?.weather_code?.[index] ?? null,
        },
      ];
    } catch {
      return [];
    }
  });
}

/** Each member's first weather line for today (storms, rain, cold or heat while they are out), from the shared heads-up rules; members with none are absent. */
export function getMorningWeatherLines(input: {
  events: HeadsUpEventRead[];
  hours: HeadsUpHour[];
  trip: DueTrip;
  memberUids: string[];
  dayIndex: number;
  dayCount: number;
  now: number;
}): Map<string, string> {
  const { events, hours, trip, memberUids, dayIndex, dayCount, now } = input;
  const timed = events.flatMap((event) => {
    if (event.isArchived || event.isPlaceholder || event.dayIndex !== dayIndex) {
      return [];
    }
    const located = { ...event, dayIndex: event.dayIndex };
    const startsAt = getEventStartsAt(located, trip);
    const heads: HeadsUpEvent = {
      id: event.id,
      title: event.title,
      dayIndex: event.dayIndex,
      startsAt,
      endsAt: getEventEndsAt(located, trip, startsAt),
      isIndoor: event.isIndoor,
      zone: event.timezone,
      // The push carries one line, and what to wear never takes it from a to-do or the weather.
      attire: null,
    };
    return [{ event, heads }];
  });
  return memberUids.reduce((lines, uid) => {
    const mine = timed
      .filter(({ event }) => (event.attendeeTargetType === 'EVERYONE_INCLUDING_FUTURE' ? memberUids : event.assignedMemberIds).includes(uid))
      .map(({ heads }) => heads);
    const window = getHeadsUpWindow({ now, hour: 8, todayIndex: dayIndex, dayCount, events: mine, tomorrowNoonAt: now });
    const first = buildHeadsUp({ now, zone: trip.timezone, window, events: mine, todos: [], hours, route: null })[0];
    return first ? new Map([...lines, [uid, first.text]]) : lines;
  }, new Map<string, string>());
}
