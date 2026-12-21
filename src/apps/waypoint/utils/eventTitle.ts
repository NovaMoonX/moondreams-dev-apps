import type { TimelineEvent } from '@apps/waypoint/types';

/** An event's title as a view that doesn't draw pencilled-in stops shows it: "Dinner (to decide)". */
export function formatEventTitle(event: Pick<TimelineEvent, 'title'> & Partial<Pick<TimelineEvent, 'isPlaceholder'>>) {
  return event.isPlaceholder === true ? `${event.title} (to decide)` : event.title;
}
