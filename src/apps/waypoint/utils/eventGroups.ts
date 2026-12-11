import type { EventType, TimelineEvent, TripSpace } from '@apps/waypoint/types';

export interface EventGroup {
  kind: 'group';
  key: string;
  label: string;
  eventType: EventType;
  events: TimelineEvent[];
}

export interface SingleEvent {
  kind: 'event';
  event: TimelineEvent;
}

export type EventListItem = EventGroup | SingleEvent;

export const normalizeLabel = (label: string) => label.trim().toLowerCase();

/** Groups and stacks match by type and label, ignoring case and surrounding spaces. */
export const getGroupKey = (event: Pick<TimelineEvent, 'eventType' | 'groupLabel'>) =>
  event.groupLabel?.trim() ? `${event.eventType}::${normalizeLabel(event.groupLabel)}` : null;

export const getStackKey = (event: Pick<TimelineEvent, 'eventType' | 'stackLabel'>) =>
  event.stackLabel?.trim() ? `${event.eventType}::${normalizeLabel(event.stackLabel)}` : null;

/** Every event that belongs to the same group (or stack) as `event`, matched the way they render. */
export const getGroupMembers = (events: TimelineEvent[], event: TimelineEvent) => {
  const key = getGroupKey(event);
  return key ? events.filter((other) => getGroupKey(other) === key) : [event];
};

export const getStackMembers = (events: TimelineEvent[], event: TimelineEvent) => {
  const key = getStackKey(event);
  return key ? events.filter((other) => getStackKey(other) === key) : [event];
};

/** Collapses events sharing a type and group label into one entry placed where the first
 * member sits. A label held by a single event stays a plain event — there is nothing to nest. */
export function groupEventsByLabel(events: TimelineEvent[]): EventListItem[] {
  const members = events.reduce<Record<string, TimelineEvent[]>>((acc, event) => {
    const key = getGroupKey(event);
    return key ? { ...acc, [key]: [...(acc[key] ?? []), event] } : acc;
  }, {});

  const items = events.flatMap<EventListItem>((event) => {
    const key = getGroupKey(event);
    const group = key ? members[key] : null;
    if (!key || !group || group.length < 2) {
      return [{ kind: 'event', event }];
    }
    if (group[0].id !== event.id) {
      return [];
    }
    return [
      {
        kind: 'group',
        key,
        label: event.groupLabel?.trim() ?? '',
        eventType: event.eventType,
        events: group,
      },
    ];
  });
  return items;
}

export interface EventStack {
  kind: 'stack';
  key: string;
  label: string;
  eventType: EventType;
  /** One itinerary per entry: a group of legs, or a single event. */
  members: (EventGroup | SingleEvent)[];
  events: TimelineEvent[];
}

/** A day out made of stops. `parent: null` is a legacy group read as an outing (key `legacy::<groupKey>::<dayIndex>`: an outing is one day). */
export interface Outing {
  key: string;
  parent: TimelineEvent | null;
  name: string;
  dayIndex: number | null;
  startTime: string | null;
  endTime: string | null;
  stops: TimelineEvent[];
}

export interface OutingItem {
  kind: 'outing';
  outing: Outing;
}

export type TimelineItem = EventStack | EventGroup | SingleEvent | OutingItem;

const getOutingId = (event: Pick<TimelineEvent, 'outingId'>) => event.outingId ?? null;

export interface OutingReadOptions {
  /** Whether non-travel groups read as outings. Off, they stay the groups they were before outings. */
  readsLegacyOutings?: boolean;
}

/** Outings only exist on trips planned by day. */
export const canUseOutings = (trip: Pick<TripSpace, 'timeModel'>) => trip.timeModel === 'RELATIVE';

/** The parent's id when the event is a stop of an outing that is still there and not archived, else `null` (a loose event). Pass the whole trip's events, never a filtered subset. */
export const getLiveOutingId = (event: TimelineEvent, events: TimelineEvent[]) => {
  const outingId = getOutingId(event);
  return outingId !== null &&
    events.some((other) => other.id === outingId && other.eventType === 'OUTING' && !other.isArchived)
    ? outingId
    : null;
};

/** The day, earliest start and latest end across a set of stops. */
export function getOutingSpan(stops: TimelineEvent[]): Pick<Outing, 'dayIndex' | 'startTime' | 'endTime'> {
  const starts = stops.flatMap((stop) => (stop.startTime ? [stop.startTime] : [])).sort();
  const ends = stops.flatMap((stop) => (stop.endTime ? [stop.endTime] : [])).sort();
  return {
    dayIndex: stops[0]?.dayIndex ?? null,
    startTime: starts[0] ?? null,
    endTime: ends[ends.length - 1] ?? null,
  };
}

/** Groups of non-travel events read as outings, one per day, so a trip saved before outings still shows them. */
export function selectLegacyOutings(events: TimelineEvent[]): Outing[] {
  const candidates = events.filter(
    (event) =>
      !event.isArchived &&
      event.eventType !== 'TRAVEL' &&
      event.eventType !== 'OUTING' &&
      getLiveOutingId(event, events) === null,
  );
  const byKey = candidates.reduce<Record<string, TimelineEvent[]>>((acc, event) => {
    const groupKey = getGroupKey(event);
    const key = groupKey ? `${groupKey}::${event.dayIndex ?? 'none'}` : null;
    return key ? { ...acc, [key]: [...(acc[key] ?? []), event] } : acc;
  }, {});
  return Object.entries(byKey)
    .filter(([, stops]) => stops.length >= 2)
    .map(([key, stops]) => ({
      key: `legacy::${key}`,
      parent: null,
      name: stops[0].groupLabel?.trim() ?? '',
      ...getOutingSpan(stops),
      stops,
    }));
}

const sortStops = (stops: TimelineEvent[]) =>
  [...stops].sort((first, second) => (first.outingOrder ?? 0) - (second.outingOrder ?? 0));

function toOuting(parent: TimelineEvent, stops: TimelineEvent[]): Outing {
  const span = parent.startTime ? { startTime: parent.startTime, endTime: parent.endTime } : getOutingSpan(stops);
  return {
    key: parent.id,
    parent,
    name: parent.title,
    dayIndex: parent.dayIndex,
    startTime: span.startTime,
    endTime: span.endTime,
    stops: sortStops(stops),
  };
}

const isForEveryone = (event: Pick<TimelineEvent, 'attendeeTargetType'>) =>
  event.attendeeTargetType !== 'SPECIFIC_MEMBERS';

/** Who an outing is for: everyone when every stop is (or it has none), otherwise the people its stops name. */
export function getOutingAttendees(
  stops: Pick<TimelineEvent, 'attendeeTargetType' | 'assignedMemberIds'>[],
  memberIds: string[] = [],
): Pick<TimelineEvent, 'attendeeTargetType' | 'assignedMemberIds'> {
  if (stops.every(isForEveryone)) {
    return { attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE', assignedMemberIds: [] };
  }
  const members = stops.flatMap((stop) =>
    isForEveryone(stop) && (stop.assignedMemberIds ?? []).length === 0 ? memberIds : (stop.assignedMemberIds ?? []),
  );
  return { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: Array.from(new Set(members)) };
}

function selectParentOutings(events: TimelineEvent[]): Outing[] {
  return events
    .filter((event) => event.eventType === 'OUTING' && !event.isArchived)
    .map((parent) =>
      toOuting(
        parent,
        events.filter((event) => getLiveOutingId(event, events) === parent.id && !event.isArchived),
      ),
    );
}

export function selectOutings(events: TimelineEvent[], { readsLegacyOutings = true }: OutingReadOptions = {}): Outing[] {
  return [...selectParentOutings(events), ...(readsLegacyOutings ? selectLegacyOutings(events) : [])];
}

/** The new order after dragging `itemId` to `toIndex`. */
export function reorderStopIds(stopIds: string[], itemId: string, toIndex: number): string[] {
  if (!stopIds.includes(itemId)) {
    return stopIds;
  }
  const rest = stopIds.filter((id) => id !== itemId);
  const at = Math.max(0, Math.min(toIndex, rest.length));
  return [...rest.slice(0, at), itemId, ...rest.slice(at)];
}

/** Outings first, then stacks, then travel groups among everything left over, all kept in timeline order.
 * `events` may be a filtered or one-day subset; `allEvents` (the whole trip) decides which stops belong to which outing, so a
 * filter never splits an outing apart: it shows when its parent or any stop is in the subset, with all its live stops.
 * `splitsStacks` shows old non-travel stacks as separate events. A stack of one itinerary is still a stack, so it reads the same as a bigger one rather than as a loose event. */
export function buildTimelineItems(
  events: TimelineEvent[],
  {
    readsLegacyOutings = true,
    allEvents = events,
    splitsStacks = false,
  }: OutingReadOptions & { allEvents?: TimelineEvent[]; splitsStacks?: boolean } = {},
): TimelineItem[] {
  const shownIds = new Set(events.map((event) => event.id));
  const parentOutings = selectParentOutings(allEvents).filter(
    (outing) => shownIds.has(outing.key) || outing.stops.some((stop) => shownIds.has(stop.id)),
  );
  const stopIds = new Set(parentOutings.flatMap((outing) => outing.stops.map((stop) => stop.id)));
  const parentIds = new Set(parentOutings.map((outing) => outing.key));
  const base = events.filter((event) => !stopIds.has(event.id) && !parentIds.has(event.id));

  const byStack = base.reduce<Record<string, TimelineEvent[]>>((acc, event) => {
    const key = splitsStacks && event.eventType !== 'TRAVEL' ? null : getStackKey(event);
    return key ? { ...acc, [key]: [...(acc[key] ?? []), event] } : acc;
  }, {});
  const stacks = Object.entries(byStack).flatMap<EventStack>(([key, stackEvents]) => {
    const members = groupEventsByLabel(stackEvents);
    return [
      {
        kind: 'stack',
        key,
        label: stackEvents[0].stackLabel?.trim() ?? '',
        eventType: stackEvents[0].eventType,
        members,
        events: stackEvents,
      },
    ];
  });
  const stackedIds = new Set(stacks.flatMap((stack) => stack.events.map((event) => event.id)));
  const unstacked = base.filter((event) => !stackedIds.has(event.id));

  const legacyOutings = readsLegacyOutings ? selectLegacyOutings(unstacked) : [];
  const legacyIds = new Set(legacyOutings.flatMap((outing) => outing.stops.map((stop) => stop.id)));
  const rest = groupEventsByLabel(unstacked.filter((event) => !legacyIds.has(event.id))).flatMap<EventListItem>(
    (item) =>
      readsLegacyOutings && item.kind === 'group' && item.eventType !== 'TRAVEL'
        ? item.events.map((event) => ({ kind: 'event', event }))
        : [item],
  );
  const outingItems = [...parentOutings, ...legacyOutings].map<OutingItem>((outing) => ({
    kind: 'outing',
    outing,
  }));

  const firstId = (item: TimelineItem) => {
    if (item.kind === 'event') return item.event.id;
    if (item.kind === 'outing') return item.outing.parent?.id ?? item.outing.stops[0]?.id ?? item.outing.key;
    return item.events[0].id;
  };
  const indexOf = (id: string | undefined) => events.findIndex((event) => event.id === id);
  const firstIndex = (item: TimelineItem) => {
    if (item.kind !== 'outing') return indexOf(firstId(item));
    const parentIndex = indexOf(item.outing.parent?.id);
    if (parentIndex >= 0) return parentIndex;
    return Math.min(...item.outing.stops.map((stop) => indexOf(stop.id)).filter((index) => index >= 0));
  };
  const items = [...outingItems, ...stacks, ...rest].sort((first, second) => firstIndex(first) - firstIndex(second));
  return items;
}
