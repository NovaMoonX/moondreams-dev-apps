import { formatClockTime } from '@/utils/formatUtils';
import {
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '@/utils/dateInputUtils';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';
import { getEventTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';

const DAY_MS = 86_400_000;
const utcWeekday = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});
const localWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const getClockRange = (start: string, end: string | null) =>
  end ? `${formatClockTime(start)} – ${formatClockTime(end)}` : formatClockTime(start);

/** An option's own time as short words ("7:30 PM", "Sat · 7:30 PM – 9:00 PM"); `null` when it keeps the event's time. */
export function getOptionTimeLabel(
  trip: TripSpace,
  event: TimelineEvent,
  option: OptionView,
): string | null {
  if (isRelativeTrip(trip)) {
    if (!option.startTime) return null;
    const clock = getClockRange(option.startTime, option.endTime);
    const eventDay = getEventTime(trip, event).dayIndex;
    return option.dayIndex === null || option.dayIndex === eventDay
      ? clock
      : `${utcWeekday.format(trip.startDate + option.dayIndex * DAY_MS)} · ${clock}`;
  }
  if (option.startAt === null) return null;
  const clock = getClockRange(
    toLocalTimeInputValue(option.startAt),
    option.endAt === null ? null : toLocalTimeInputValue(option.endAt),
  );
  const eventStart = getEventTime(trip, event).startMs;
  return eventStart === null ||
    toLocalDateInputValue(eventStart) === toLocalDateInputValue(option.startAt)
    ? clock
    : `${localWeekday.format(option.startAt)} · ${clock}`;
}
