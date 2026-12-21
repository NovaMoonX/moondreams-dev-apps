import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { hasTripStarted } from '@apps/waypoint/utils/roleGuards';

const IDEATING_EVENTS_BELOW = 3;

/** True before the trip starts while the plan holds fewer than three events or pencilled-in spots; travel and archived events never count. */
export function isTripIdeating(
  trip: TripSpace,
  events: readonly TimelineEvent[],
  now: number,
) {
  if (hasTripStarted(trip, now)) return false;
  const planned = events.filter(
    (event) => !event.isArchived && event.eventType !== 'TRAVEL',
  );
  return planned.length < IDEATING_EVENTS_BELOW;
}
