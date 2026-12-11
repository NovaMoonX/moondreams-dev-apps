// Generated from src/apps/waypoint/utils/planAt.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
type ItemKind = 'EVENT' | 'STAY' | 'RENTAL' | 'TRAVEL';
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
  batchId: string | null;
  batchKind: string | null;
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
    'links',
    'markEmoji',
    'showPhotoOnRoute',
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
    'carSize',
    'mileageAllowance',
    'mileageLimit',
    'mileageUnit',
    'fuelPolicy',
    'pickupAddress',
    'returnAddress',
    'pickupDayIndex',
    'pickupTime',
    'returnDayIndex',
    'returnTime',
    'timezone',
  ],
  TRAVEL: ['direction', 'way', 'travellerIds', 'legs'],
};

// Keys are sorted so the same record read back from the server in another key order never reads as a change.
const sortKeys = (raw: unknown): unknown => {
  if (Array.isArray(raw)) return raw.map(sortKeys);
  if (typeof raw !== 'object' || raw === null) return raw;
  return Object.fromEntries(
    Object.keys(raw)
      .sort()
      .map((key) => [key, sortKeys((raw as Doc)[key])]),
  );
};

const toValue = (raw: unknown): Value => {
  if (typeof raw === 'string' || typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (Array.isArray(raw)) {
    return raw.every((item) => typeof item === 'string')
      ? (raw as string[])
      : JSON.stringify(sortKeys(raw));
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

const isEmptyList = (value: Value) => value === null || (Array.isArray(value) && value.length === 0);

// A missing list and an empty one read the same, so a writer filling a new list field isn't a change.
const isSameValue = (a: Value, b: Value): boolean => {
  if (isEmptyList(a) && isEmptyList(b)) return true;
  return Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((item, index) => item === b[index])
    : a === b;
};

// A writer moving the old single link into the list, unchanged, isn't a change either.
const isLegacyLinkMoved = (before: Doc | null | undefined, after: Doc | null | undefined) => {
  const oldUrl = before?.linkUrl;
  const oldLinks = before?.links;
  const newLinks = after?.links;
  return (
    typeof oldUrl === 'string' &&
    oldUrl !== '' &&
    (oldLinks === undefined || oldLinks === null || (Array.isArray(oldLinks) && oldLinks.length === 0)) &&
    (after?.linkUrl ?? null) === null &&
    Array.isArray(newLinks) &&
    newLinks.length === 1 &&
    (newLinks[0] as { url?: unknown } | null)?.url === oldUrl
  );
};

export const getChangedFields = (
  kind: ItemKind,
  before: Doc | null | undefined,
  after: Doc | null | undefined,
): string[] => {
  const was = pickTracked(kind, before);
  const now = pickTracked(kind, after);
  const changed = TRACKED_FIELDS[kind].filter(
    (field) => !isSameValue(was[field], now[field]),
  );
  return isLegacyLinkMoved(before, after)
    ? changed.filter((field) => field !== 'linkUrl' && field !== 'links')
    : changed;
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

const DAY_FIELDS = [
  'dayIndex',
  'endDayIndex',
  'checkInDayIndex',
  'checkOutDayIndex',
  'plannedArrivalDayIndex',
  'plannedDepartureDayIndex',
  'pickupDayIndex',
  'returnDayIndex',
];

const toShiftDays = (entry: PlanEntry): number | null => {
  const field = DAY_FIELDS.find(
    (name) =>
      typeof entry.before?.[name] === 'number' &&
      typeof entry.after?.[name] === 'number',
  );
  return field === undefined
    ? null
    : (entry.after?.[field] as number) - (entry.before?.[field] as number);
};

// Moving the trip's dates renumbers every day so items keep their calendar dates; a past plan
// is read in today's numbering, so it lands on the dates it had then.
const getShiftDays = (later: PlanEntry[]): number =>
  Object.values(
    later
      .filter((entry) => entry.batchKind === 'SHIFT_DATES' && entry.batchId !== null)
      .reduce<Record<string, number>>((found, entry) => {
        const batchId = entry.batchId as string;
        const days = toShiftDays(entry);
        return batchId in found || days === null
          ? found
          : { ...found, [batchId]: days };
      }, {}),
  ).reduce((total, days) => total + days, 0);

/** The itinerary as it stood at `at`: today's items with every later entry taken back, newest first. */
export const planAt = (
  current: PlanItem[],
  entries: PlanEntry[],
  at: number,
): PlanItem[] => {
  const later = entries.filter((entry) => entry.at > at);
  const byKey = [...later]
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
  const shiftDays = getShiftDays(later);
  if (shiftDays === 0) return Object.values(byKey);
  return Object.values(byKey).map((item) => ({
    ...item,
    fields: Object.fromEntries(
      Object.entries(item.fields).map(([field, value]) => [
        field,
        DAY_FIELDS.includes(field) && typeof value === 'number'
          ? value + shiftDays
          : value,
      ]),
    ),
  }));
};
