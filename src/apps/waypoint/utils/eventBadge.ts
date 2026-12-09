import {
  EVENT_TYPE_BADGE_CLASSES,
  EVENT_TYPE_LABELS,
  MEAL_TYPE_BADGE_CLASSES,
  MEAL_TYPE_LABELS,
  TRANSIT_TYPE_BADGE_CLASSES,
  TRANSIT_TYPE_LABELS,
} from '@apps/waypoint/constants';
import { toMark, type MarkRef } from '@apps/waypoint/marks';
import type { TimelineEvent } from '@apps/waypoint/types';

export interface EventBadge {
  mark: MarkRef;
  label: string;
  className: string;
}

type BadgeSource = Pick<TimelineEvent, 'eventType' | 'eventDetails'> & Partial<Pick<TimelineEvent, 'customTypeLabel'>>;

/** How an event announces its kind: a travel event shows its transit type and a dining event its
 * meal (each with its own color) rather than the generic badge. */
export function getEventBadge({ eventType, eventDetails, customTypeLabel }: BadgeSource): EventBadge {
  if (eventType === 'TRAVEL' && eventDetails && 'transitType' in eventDetails) {
    const { transitType } = eventDetails;
    if (TRANSIT_TYPE_LABELS[transitType]) {
      return {
        mark: toMark('transit', transitType),
        label: TRANSIT_TYPE_LABELS[transitType],
        className: TRANSIT_TYPE_BADGE_CLASSES[transitType],
      };
    }
  }
  if (eventType === 'DINING' && eventDetails && 'mealType' in eventDetails) {
    const { mealType } = eventDetails;
    if (MEAL_TYPE_LABELS[mealType]) {
      return {
        mark: toMark('meal', mealType),
        label: MEAL_TYPE_LABELS[mealType],
        className: MEAL_TYPE_BADGE_CLASSES[mealType],
      };
    }
  }
  return {
    mark: toMark('eventType', eventType),
    label: (eventType === 'OTHER' && customTypeLabel?.trim()) || EVENT_TYPE_LABELS[eventType],
    className: EVENT_TYPE_BADGE_CLASSES[eventType],
  };
}

/** A group's badge: its members' shared kind, or the plain event type when they differ. */
export function getGroupBadge(events: BadgeSource[]): EventBadge {
  const badges = events.map(getEventBadge);
  const [first] = badges;
  if (first === undefined) {
    return getEventBadge({ eventType: 'OUTING', eventDetails: null });
  }
  return badges.every((badge) => badge.label === first.label)
    ? first
    : getEventBadge({ eventType: events[0].eventType, eventDetails: null });
}
