import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';

import type { Stay, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import { formatEventStartTime, getEventSortTime, getEventTime, getStayTime } from '@apps/waypoint/utils/tripTime';

export const MIN_NOTCH_SPACING = 12;
const DAY_GAP = 10;

export interface ScrubberNotch {
  key: string;
  dayIndex: number;
  /** Where the notch sits inside its day's stretch of the track, 0 to 1. */
  offset: number;
  /** Minutes after midnight on the trip's clock; `null` for a day notch or an untimed event. */
  minutes: number | null;
  /** `null` for a day notch: a day with nothing for the viewer, or every day once the trip is too long for events. */
  event: TimelineEvent | null;
}

export interface ScrubberLayout {
  dayCount: number;
  isDaysOnly: boolean;
  /** The viewer's events on each day, in time order. */
  eventsByDay: TimelineEvent[][];
  notches: ScrubberNotch[];
}

const toMinutes = (time: string | null) => {
  if (time === null) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** The viewer's events as scrubber notches, or one notch per day once the busiest day's would sit closer than 12px. `events` arrive sorted. */
export function buildScrubberNotches(trip: TripSpace, events: TimelineEvent[], uid: string, width: number | null): ScrubberLayout {
  const dayCount = Math.max(1, getDayCount(trip.startDate, trip.endDate));
  const memberIds = Object.keys(trip.members);
  const eventsByDay = Array.from({ length: dayCount }, (_, dayIndex) =>
    events.filter(
      (event) =>
        !event.isArchived && isEventForMember(event, memberIds, uid) && getEventTime(trip, event).dayIndex === dayIndex,
    ),
  );
  const dayNotch = (dayIndex: number): ScrubberNotch => ({ key: `day-${dayIndex}`, dayIndex, offset: 0.5, minutes: null, event: null });
  const dayWidth = width === null ? null : (width - getDayGap(width, dayCount) * (dayCount - 1)) / dayCount;
  const busiestDay = Math.max(1, ...eventsByDay.map((dayEvents) => dayEvents.length));
  const isDaysOnly = dayWidth !== null && dayWidth / busiestDay < MIN_NOTCH_SPACING;
  const notches = eventsByDay.flatMap((dayEvents, dayIndex): ScrubberNotch[] =>
    isDaysOnly || dayEvents.length === 0
      ? [dayNotch(dayIndex)]
      : dayEvents.map((event, index) => ({
          key: event.id,
          dayIndex,
          offset: (index + 0.5) / dayEvents.length,
          minutes: toMinutes(getEventSortTime(trip, event)),
          event,
        })),
  );
  return { dayCount, isDaysOnly, eventsByDay, notches };
}

/** Where "now" sits: inside today's stretch, between the notches whose times bracket it. */
export function getNowOffset(layout: ScrubberLayout, dayIndex: number, time: string) {
  if (dayIndex < 0) return { dayIndex: 0, offset: 0 };
  if (dayIndex >= layout.dayCount) return { dayIndex: layout.dayCount - 1, offset: 1 };
  const minutes = toMinutes(time) ?? 0;
  const anchors = [
    { minutes: 0, offset: 0 },
    ...layout.notches
      .filter((notch) => notch.dayIndex === dayIndex && notch.minutes !== null)
      .map((notch) => ({ minutes: notch.minutes as number, offset: notch.offset })),
    { minutes: 1440, offset: 1 },
  ];
  const fromIndex = Math.min(anchors.filter((anchor) => anchor.minutes <= minutes).length - 1, anchors.length - 2);
  const from = anchors[fromIndex];
  const to = anchors[fromIndex + 1];
  const share = to.minutes === from.minutes ? 0 : (minutes - from.minutes) / (to.minutes - from.minutes);
  return { dayIndex, offset: Math.min(1, from.offset + (to.offset - from.offset) * share) };
}

/** The break between days, narrowed on a long trip so the days still fit. */
export function getDayGap(width: number, dayCount: number) {
  return dayCount > 1 ? Math.min(DAY_GAP, (width * 0.3) / (dayCount - 1)) : 0;
}

export function getTrackX(width: number, dayCount: number, dayIndex: number, offset: number) {
  const gap = getDayGap(width, dayCount);
  const dayWidth = (width - gap * (dayCount - 1)) / dayCount;
  return dayIndex * (dayWidth + gap) + offset * dayWidth;
}

export function getNearestNotchIndex(layout: ScrubberLayout, width: number, x: number) {
  const distances = layout.notches.map((notch) => Math.abs(getTrackX(width, layout.dayCount, notch.dayIndex, notch.offset) - x));
  return distances.indexOf(Math.min(...distances));
}

/** The first notch of the day before or after the given notch's day, for Page Up and Page Down. */
export function getDayStepIndex(layout: ScrubberLayout, index: number, direction: 1 | -1) {
  const targetDay = Math.min(layout.dayCount - 1, Math.max(0, layout.notches[index].dayIndex + direction));
  return layout.notches.findIndex((notch) => notch.dayIndex === targetDay);
}

export function getScrubberDayLine(trip: TripSpace, dayIndex: number) {
  return `${getDayDateLabel(trip.startDate, dayIndex)} · Day ${dayIndex + 1}`;
}

export function formatScrubberEvent(trip: TripSpace, event: TimelineEvent) {
  const time = formatEventStartTime(trip, event);
  return time ? `${time} · ${event.title}` : event.title;
}

/** That night's stay, or on the morning a stay ends, "<name> until 11:00 AM". */
export function getScrubberStayLine(trip: TripSpace, stays: Stay[], dayIndex: number, formatTime: (time: string) => string) {
  const night = stays.find((stay) => {
    const { checkIn, checkOut } = getStayTime(trip, stay);
    return checkIn.dayIndex !== null && checkOut.dayIndex !== null && checkIn.dayIndex <= dayIndex && dayIndex < checkOut.dayIndex;
  });
  if (night) return night.name;
  const leaving = stays.find((stay) => getStayTime(trip, stay).checkOut.dayIndex === dayIndex);
  if (!leaving) return null;
  const checkOutTime = getStayTime(trip, leaving).checkOut.time;
  return checkOutTime ? `${leaving.name} until ${formatTime(checkOutTime)}` : leaving.name;
}

/** What a screen reader hears for a notch: the preview's first two lines. */
export function getNotchValueText(trip: TripSpace, layout: ScrubberLayout, notch: ScrubberNotch) {
  const day = getDayDateLabel(trip.startDate, notch.dayIndex);
  const { event } = notch;
  if (event === null) {
    const count = layout.eventsByDay[notch.dayIndex].length;
    if (count === 0) return `${day}, nothing for you yet`;
    return `${day}, Day ${notch.dayIndex + 1}, ${count} ${count === 1 ? 'plan' : 'plans'}, first ${layout.eventsByDay[notch.dayIndex][0].title}`;
  }
  return [day, formatEventStartTime(trip, event), event.title].filter(Boolean).join(', ');
}
