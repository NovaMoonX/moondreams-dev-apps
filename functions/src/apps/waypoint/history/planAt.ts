// Generated from src/apps/waypoint/utils/planAt.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
type ItemKind = 'EVENT' | 'STAY' | 'RENTAL';
type ChangeKind = 'ADDED' | 'CHANGED' | 'ARCHIVED' | 'UNARCHIVED' | 'DELETED';
type Value = string | number | boolean | string[] | null;
type Fields = Record<string, Value>;

export interface PlanItem {
  itemKind: ItemKind;
  itemId: string;
  fields: Fields;
}

export interface PlanEntry {
  id: string;
  itemKind: ItemKind;
  itemId: string;
  change: ChangeKind;
  before: Fields | null;
  after: Fields | null;
  at: number;
}

type Doc = Record<string, unknown>;

export const TRACKED_FIELDS: Record<ItemKind, readonly string[]> = {
  EVENT: [
    'title',
    'eventType',
    'customTypeLabel',
    'dayIndex',
    'endDayIndex',
    'startTime',
    'endTime',
    'arriveByTime',
    'partOfDay',
    'startAt',
    'endAt',
    'timezone',
    'locationName',
    'address',
    'latitude',
    'longitude',
    'isPlaceholder',
    'attendeeTargetType',
    'assignedMemberIds',
    'linkUrl',
    'isArchived',
  ],
  STAY: [
    'name',
    'address',
    'latitude',
    'longitude',
    'checkInDayIndex',
    'checkInTime',
    'checkOutDayIndex',
    'checkOutTime',
    'plannedArrivalDayIndex',
    'plannedArrivalTime',
    'plannedDepartureDayIndex',
    'plannedDepartureTime',
    'checkInAt',
    'checkOutAt',
    'checkInTimezone',
  ],
  RENTAL: [
    'name',
    'vehicle',
    'pickupAddress',
    'returnAddress',
    'pickupDayIndex',
    'pickupTime',
    'returnDayIndex',
    'returnTime',
    'timezone',
  ],
};

const toValue = (raw: unknown): Value => {
  if (typeof raw === 'string' || typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (Array.isArray(raw)) {
    return raw.every((item) => typeof item === 'string')
      ? (raw as string[])
      : null;
  }
  if (
    typeof raw === 'object' &&
    raw !== null &&
    typeof (raw as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (raw as { toMillis: () => number }).toMillis();
  }
  return null;
};

export const pickTracked = (
  kind: ItemKind,
  doc: Doc | null | undefined,
): Fields =>
  Object.fromEntries(
    TRACKED_FIELDS[kind].map((field) => [field, toValue(doc?.[field])]),
  );

const isSameValue = (a: Value, b: Value): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((item, index) => item === b[index])
    : a === b;

export const getChangedFields = (
  kind: ItemKind,
  before: Doc | null | undefined,
  after: Doc | null | undefined,
): string[] => {
  const was = pickTracked(kind, before);
  const now = pickTracked(kind, after);
  return TRACKED_FIELDS[kind].filter(
    (field) => !isSameValue(was[field], now[field]),
  );
};

export const getChangeKind = (
  before: Doc | null | undefined,
  after: Doc | null | undefined,
): ChangeKind => {
  if (!before) return 'ADDED';
  if (!after) return 'DELETED';
  if (before.isArchived !== true && after.isArchived === true)
    return 'ARCHIVED';
  if (before.isArchived === true && after.isArchived !== true)
    return 'UNARCHIVED';
  return 'CHANGED';
};

export const toPlanItems = (items: {
  events: Doc[];
  stays: Doc[];
  rentals: Doc[];
}): PlanItem[] =>
  [
    ['EVENT', items.events],
    ['STAY', items.stays],
    ['RENTAL', items.rentals],
  ].flatMap(([itemKind, docs]) =>
    (docs as Doc[]).map((doc) => ({
      itemKind: itemKind as ItemKind,
      itemId: String(doc.id),
      fields: pickTracked(itemKind as ItemKind, doc),
    })),
  );

const keyOf = (item: { itemKind: ItemKind; itemId: string }) =>
  `${item.itemKind}:${item.itemId}`;

/** The itinerary as it stood at `at`: today's items with every later entry taken back, newest first. */
export const planAt = (
  current: PlanItem[],
  entries: PlanEntry[],
  at: number,
): PlanItem[] => {
  const byKey = entries
    .filter((entry) => entry.at > at)
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
    .reduce<Record<string, PlanItem>>(
      (items, entry) => {
        const key = keyOf(entry);
        if (entry.change === 'ADDED') {
          return Object.fromEntries(
            Object.entries(items).filter(([k]) => k !== key),
          );
        }
        if (!entry.before) return items;
        if (entry.change === 'DELETED') {
          return {
            ...items,
            [key]: {
              itemKind: entry.itemKind,
              itemId: entry.itemId,
              fields: entry.before,
            },
          };
        }
        const item = items[key];
        if (!item) return items;
        return {
          ...items,
          [key]: { ...item, fields: { ...item.fields, ...entry.before } },
        };
      },
      Object.fromEntries(current.map((item) => [keyOf(item), item])),
    );
  return Object.values(byKey);
};
