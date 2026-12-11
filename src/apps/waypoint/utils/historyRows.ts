import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { formatClockTime, formatDateTime } from '@/utils/formatUtils';
import { TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import type {
  HistoryBatchKind,
  TimeBlock,
  TravelLeg,
  TrackedValue,
  TripHistoryEntry,
  TripSpace,
  TripVersion,
} from '@apps/waypoint/types';
import { toTripMoment } from '@apps/waypoint/utils/tripTime';

type Fields = Record<string, TrackedValue>;

export interface HistoryRow {
  kind: 'row';
  id: string;
  at: number;
  by: string;
  batchKind: HistoryBatchKind | null;
  /** Newest first; one entry unless the writes shared a batch. */
  entries: TripHistoryEntry[];
  /** For an undo: the row it undid, when that row is loaded. */
  undone: HistoryRow | null;
  /** For an undo that was put back: who did it and when; the put-back has no row of its own. */
  putBack: { by: string; at: number } | null;
  /** For a restore: the name of the version it went back to, when the saved version carries it. */
  restoredName: string | null;
}

export type HistoryMarkerKind =
  'NAMED' | 'BEFORE_RESTORE' | 'BEFORE_TRIP' | 'MORNING';

export interface HistoryMarker {
  kind: 'marker';
  id: string;
  at: number;
  name: string;
  markerKind: HistoryMarkerKind;
}

export type HistoryItem = HistoryRow | HistoryMarker;

export interface HistoryDay {
  key: string;
  /** Local midnight of the day. */
  dayStart: number;
  items: HistoryItem[];
}

const DAY_MS = 86_400_000;

const toDayStart = (at: number) => {
  const date = new Date(at);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
};

/** A delete leaves no document to carry a batch stamp, so deletes by one person within this long of the last one read as one act. */
const DELETE_FOLD_MS = 5_000;

/** The key a DELETED entry folds under: the first delete of a run by one person, all within 5 seconds of that first one. */
const toDeleteRuns = (entries: TripHistoryEntry[]) => {
  const deletes = entries
    .filter((entry) => entry.change === 'DELETED' && entry.batchId === null)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const lastByPerson = new Map<string, { at: number; key: string }>();
  return new Map(
    deletes.map((entry) => {
      const last = lastByPerson.get(entry.by);
      const key =
        last !== undefined && entry.at - last.at <= DELETE_FOLD_MS
          ? last.key
          : `single:${entry.id}`;
      const isNewRun = key === `single:${entry.id}`;
      lastByPerson.set(entry.by, isNewRun || last === undefined ? { at: entry.at, key } : last);
      return [entry.id, key] as const;
    }),
  );
};

const groupRows = (entries: TripHistoryEntry[]): HistoryRow[] => {
  const deleteRuns = toDeleteRuns(entries);
  const groups = entries.reduce<Record<string, TripHistoryEntry[]>>(
    (found, entry) => {
      const key =
        entry.batchId ?? deleteRuns.get(entry.id) ?? `single:${entry.id}`;
      return { ...found, [key]: [...(found[key] ?? []), entry] };
    },
    {},
  );
  return Object.entries(groups).map(([key, group]) => {
    const sorted = [...group].sort((a, b) => b.at - a.at);
    return {
      kind: 'row',
      id: key,
      at: sorted[0].at,
      by: sorted[0].by,
      batchKind: sorted[0].batchKind,
      entries: sorted,
      undone: null,
      putBack: null,
      restoredName: null,
    };
  });
};

/** One row per write or batch; an undo names the row it undid, and a put-back folds into its undo's row. */
export const toRows = (entries: TripHistoryEntry[]): HistoryRow[] => {
  const grouped = groupRows(entries);
  const byId = new Map(grouped.map((row) => [row.id, row]));
  const relatedOf = (row: HistoryRow) => row.entries[0].relatedId;
  const findRow = (relatedId: string | null) =>
    relatedId === null
      ? null
      : (byId.get(relatedId) ?? byId.get(`single:${relatedId}`) ?? null);
  const folded = new Set(
    grouped.flatMap((row) =>
      row.batchKind === 'REDO' && findRow(relatedOf(row))?.batchKind === 'UNDO'
        ? [row.id]
        : [],
    ),
  );
  return grouped
    .filter((row) => !folded.has(row.id))
    .map((row) => {
      if (row.batchKind !== 'UNDO') return row;
      const putBack =
        grouped.find(
          (other) => folded.has(other.id) && relatedOf(other) === row.id,
        ) ?? null;
      return {
        ...row,
        undone: findRow(relatedOf(row)),
        putBack: putBack === null ? null : { by: putBack.by, at: putBack.at },
      };
    });
};

const toMilestones = (
  trip: TripSpace,
  rows: HistoryRow[],
  now: number,
): HistoryMarker[] => {
  const tripStart = toTripMoment(trip, 0, '00:00');
  const before: HistoryMarker[] =
    tripStart !== null && tripStart <= now
      ? [
          {
            kind: 'marker',
            id: 'before-trip',
            at: tripStart,
            name: 'Before the trip started',
            markerKind: 'BEFORE_TRIP',
          },
        ]
      : [];
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const mornings = Array.from(
    { length: Math.max(0, dayCount - 1) },
    (_, index) => index + 1,
  ).flatMap((dayIndex): HistoryMarker[] => {
    const start = toTripMoment(trip, dayIndex, '00:00');
    const end = toTripMoment(trip, dayIndex + 1, '00:00');
    const isUsed =
      start !== null &&
      start <= now &&
      rows.some((row) => row.at >= start && (end === null || row.at < end));
    return isUsed
      ? [
          {
            kind: 'marker',
            id: `morning-${dayIndex}`,
            at: start,
            name: `Morning of Day ${dayIndex + 1}`,
            markerKind: 'MORNING',
          },
        ]
      : [];
  });
  return [...before, ...mornings];
};

// The restore callable names the version it saves first `Before restoring “<name>”`.
const readRestoredName = (version: TripVersion | undefined) =>
  version?.name.match(/^Before restoring “(.+)”$/)?.[1] ?? null;

interface BuildHistoryDaysInput {
  entries: TripHistoryEntry[];
  versions: TripVersion[];
  trip: TripSpace;
  now: number;
  /** Markers older than this are left out, so a day with nothing loaded never shows. */
  since?: number;
}

/** The History list, newest day first, each day's rows and markers newest first. */
export function buildHistoryDays({
  entries,
  versions,
  trip,
  now,
  since = 0,
}: BuildHistoryDaysInput): HistoryDay[] {
  const rows = toRows(entries).map((row) =>
    row.batchKind === 'RESTORE'
      ? {
          ...row,
          restoredName: readRestoredName(
            versions.find((version) => version.id === row.entries[0]?.relatedId),
          ),
        }
      : row,
  );
  const named: HistoryMarker[] = versions.map((version) => ({
    kind: 'marker',
    id: `version-${version.id}`,
    at: version.at,
    name: version.name,
    markerKind: version.kind,
  }));
  const items: HistoryItem[] = [
    ...rows,
    ...[...named, ...toMilestones(trip, rows, now)].filter(
      (marker) => marker.at >= since,
    ),
  ].sort(
    (a, b) =>
      b.at - a.at || (a.kind === b.kind ? 0 : a.kind === 'row' ? -1 : 1),
  );
  const days = items.reduce<Record<number, HistoryItem[]>>((found, item) => {
    const dayStart = toDayStart(item.at);
    return { ...found, [dayStart]: [...(found[dayStart] ?? []), item] };
  }, {});
  return Object.entries(days)
    .map(([dayStart, dayItems]) => ({
      key: dayStart,
      dayStart: Number(dayStart),
      items: dayItems,
    }))
    .sort((a, b) => b.dayStart - a.dayStart);
}

const WHEN_FIELDS = [
  'dayIndex',
  'endDayIndex',
  'startTime',
  'endTime',
  'arriveByTime',
  'partOfDay',
  'startAt',
  'endAt',
  'timezone',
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
  'pickupDayIndex',
  'pickupTime',
  'returnDayIndex',
  'returnTime',
];

const PLACE_FIELDS = [
  'locationName',
  'address',
  'latitude',
  'longitude',
  'pickupAddress',
  'returnAddress',
];

type Aspect =
  | 'title'
  | 'when'
  | 'place'
  | 'people'
  | 'link'
  | 'mark'
  | 'kind'
  | 'decided'
  | 'details';

const toAspect = (field: string): Aspect => {
  if (field === 'title' || field === 'name') return 'title';
  if (WHEN_FIELDS.includes(field)) return 'when';
  if (PLACE_FIELDS.includes(field)) return 'place';
  if (field === 'attendeeTargetType' || field === 'assignedMemberIds')
    return 'people';
  if (field === 'linkUrl' || field === 'links') return 'link';
  if (field === 'markEmoji' || field === 'showPhotoOnRoute') return 'mark';
  if (field === 'eventType' || field === 'customTypeLabel') return 'kind';
  if (field === 'isPlaceholder') return 'decided';
  return 'details';
};

const asText = (value: TrackedValue | undefined) =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

interface TrackedLink {
  url: string;
  label: string;
}

// `links` is tracked as JSON text; an older version only has the single `linkUrl`.
const parseSavedLinks = (raw: string | null): TrackedLink[] => {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (link): link is TrackedLink =>
            typeof link?.url === 'string' && typeof link?.label === 'string',
        )
      : [];
  } catch {
    return [];
  }
};

const toTrackedLinks = (fields: Fields | null): TrackedLink[] => {
  const saved = parseSavedLinks(asText(fields?.links ?? null));
  const legacyUrl = asText(fields?.linkUrl ?? null);
  return saved.length > 0 || legacyUrl === null
    ? saved
    : [{ url: legacyUrl, label: 'Website' }];
};

const hasSavedLinks = (fields: Fields | null) =>
  asText(fields?.links ?? null) !== null;

// Moving an old single link into `links` changes both fields without changing the link.
const isLinkUnchanged = (entry: TripHistoryEntry) => {
  const was = toTrackedLinks(entry.before);
  const now = toTrackedLinks(entry.after);
  const isSameUrls =
    was.length === now.length && was.every((link, i) => link.url === now[i].url);
  if (!isSameUrls) return false;
  return !(
    hasSavedLinks(entry.before) &&
    hasSavedLinks(entry.after) &&
    was.some((link, i) => link.label !== now[i].label)
  );
};

const toAspects = (entry: TripHistoryEntry) =>
  Array.from(
    new Set(
      entry.changedFields
        .filter((field) => field !== 'isArchived')
        .map(toAspect)
        .filter((aspect) => aspect !== 'link' || !isLinkUnchanged(entry)),
    ),
  );

const describeLinks = (entry: TripHistoryEntry) => {
  const was = toTrackedLinks(entry.before);
  const now = toTrackedLinks(entry.after);
  const wasUrls = new Set(was.map((link) => link.url));
  const nowUrls = new Set(now.map((link) => link.url));
  const added = now.filter((link) => !wasUrls.has(link.url));
  const removed = was.filter((link) => !nowUrls.has(link.url));
  const names = (links: TrackedLink[]) => links.map((link) => link.label).join(', ');
  if (was.length === 1 && now.length === 1) {
    return added.length > 0 ? 'Link changed' : 'Link renamed';
  }
  if (was.length === 0) return now.length === 1 ? 'Link added' : `Links added: ${names(now)}`;
  if (now.length === 0) return was.length === 1 ? 'Link removed' : 'Links removed';
  if (added.length > 0 && removed.length === 0) return `Link added: ${names(added)}`;
  if (removed.length > 0 && added.length === 0) return `Link removed: ${names(removed)}`;
  if (added.length === 0 && removed.length === 0) return 'Link names changed';
  return `Links: ${names(now)}`;
};

const asNumber = (value: TrackedValue | undefined) =>
  typeof value === 'number' ? value : null;

const toDayText = (trip: TripSpace, dayIndex: number | null) =>
  dayIndex === null ? null : getDayDateLabel(trip.startDate, dayIndex);

const DAY_FIELD: Record<string, string> = {
  EVENT: 'dayIndex',
  STAY: 'checkInDayIndex',
  RENTAL: 'pickupDayIndex',
};

const TIME_FIELD: Record<string, string> = {
  EVENT: 'startTime',
  STAY: 'checkInTime',
  RENTAL: 'pickupTime',
};

const toTimeText = (itemKind: string, fields: Fields) => {
  const clock = asText(fields[TIME_FIELD[itemKind]]);
  if (clock !== null) return formatClockTime(clock);
  const part = asText(fields.partOfDay);
  if (itemKind === 'EVENT' && part !== null)
    return TIME_BLOCK_LABELS[part as TimeBlock] ?? null;
  const startAt = asNumber(fields.startAt);
  return itemKind === 'EVENT' && startAt !== null
    ? formatDateTime(startAt)
    : null;
};

const toWhenText = (itemKind: string, fields: Fields, trip: TripSpace) =>
  [
    toDayText(trip, asNumber(fields[DAY_FIELD[itemKind]])),
    toTimeText(itemKind, fields),
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');

const toMovedLine = (entry: TripHistoryEntry, trip: TripSpace) => {
  const after = entry.after ?? {};
  const dayChanged = entry.changedFields.includes(DAY_FIELD[entry.itemKind]);
  const time = toTimeText(entry.itemKind, after);
  const day = dayChanged
    ? toDayText(trip, asNumber(after[DAY_FIELD[entry.itemKind]]))
    : null;
  if (time !== null) return `to ${time}${day !== null ? ` on ${day}` : ''}`;
  return day !== null ? `to ${day}` : null;
};

/** One short line for a row, with the person first: "Alex moved Dinner to 7:30 PM on Sat, Dec 6". */
export function describeRow(
  row: HistoryRow,
  nameOf: (uid: string) => string,
  trip: TripSpace,
): string {
  return `${nameOf(row.by)} ${describeChange(row, trip)}`;
}

/** A row's line without the person: "moved Dinner to 7:30 PM on Sat, Dec 6". */
export function describeChange(row: HistoryRow, trip: TripSpace): string {
  if (row.entries.length > 1 || row.batchKind !== null) {
    return describeBatch(row, trip);
  }
  return describeEntry(row.entries[0], trip);
}

const toWayName = (entry: TripHistoryEntry) => {
  const fields = entry.after ?? entry.before;
  const direction = fields?.direction;
  return direction === 'HOME'
    ? 'the way home'
    : direction === 'BETWEEN'
      ? `a ${fields?.way === 'BOAT' ? 'boat' : 'flight'} between stops`
      : 'the way there';
};

function describeEntry(entry: TripHistoryEntry, trip: TripSpace): string {
  const title = entry.itemTitle;
  if (entry.itemKind === 'TRAVEL') {
    if (entry.change === 'ADDED') return `added ${toWayName(entry)}`;
    if (entry.change === 'DELETED') return `removed ${toWayName(entry)}`;
    return `changed ${toWayName(entry)}`;
  }
  if (entry.change === 'ADDED') return `added ${title}`;
  if (entry.change === 'DELETED') return `deleted ${title}`;
  if (entry.change === 'ARCHIVED') return `archived ${title}`;
  if (entry.change === 'UNARCHIVED') return `brought back ${title}`;
  const aspects = toAspects(entry);
  if (
    entry.before?.isPlaceholder === true &&
    entry.after?.isPlaceholder === false
  ) {
    return `decided ${title}`;
  }
  if (aspects.length !== 1) return `changed ${title}`;
  const [aspect] = aspects;
  if (aspect === 'when') {
    const moved = toMovedLine(entry, trip);
    return moved === null
      ? `changed ${title}'s time`
      : `moved ${title} ${moved}`;
  }
  if (aspect === 'title') {
    const was = asText(entry.before?.title ?? entry.before?.name);
    return was === null ? `renamed ${title}` : `renamed ${was} to ${title}`;
  }
  if (aspect === 'place') return `changed ${title}'s place`;
  if (aspect === 'people') return `changed who ${title} is for`;
  if (aspect === 'link') return `changed ${title}'s link`;
  if (aspect === 'mark') return `changed ${title}'s mark`;
  return `changed ${title}`;
}

const toSortKey = (entry: TripHistoryEntry) => {
  const fields = entry.before ?? entry.after ?? {};
  const day = asNumber(fields[DAY_FIELD[entry.itemKind]]);
  const time = asText(fields[TIME_FIELD[entry.itemKind]]) ?? '99:99';
  return `${String((day ?? 9999) + 1000).padStart(5, '0')}${time}`;
};

const toMinutes = (itemKind: string, fields: Fields | null) => {
  const day = asNumber(fields?.[DAY_FIELD[itemKind]] ?? null);
  const time = asText(fields?.[TIME_FIELD[itemKind]] ?? null);
  if (day === null || time === null) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return day * 1440 + hours * 60 + minutes;
};

const toShiftAmount = (entries: TripHistoryEntry[]) => {
  const deltas = entries.map((entry) => {
    const before = toMinutes(entry.itemKind, entry.before);
    const after = toMinutes(entry.itemKind, entry.after);
    return before === null || after === null ? null : after - before;
  });
  const [first] = deltas;
  if (first === null || first === 0 || deltas.some((delta) => delta !== first))
    return null;
  const size = Math.abs(first);
  const hours = Math.floor(size / 60);
  const rest = size % 60;
  const amount = [
    hours > 0 ? `${hours} hr` : null,
    rest > 0 ? `${rest} min` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' ');
  return `${amount} ${first > 0 ? 'later' : 'earlier'}`;
};

function describeBatch(row: HistoryRow, trip: TripSpace): string {
  const count = row.entries.length;
  if (row.batchKind === 'IDEAS_TO_PLAN') {
    return `added ${count} ${count === 1 ? 'idea' : 'ideas'} to the plan`;
  }
  if (row.batchKind === 'START_PLANNING') {
    return `started planning and added ${count} ${count === 1 ? 'idea' : 'ideas'}`;
  }
  if (row.batchKind === 'RESTORE')
    return row.restoredName === null
      ? 'restored an earlier version of the plan'
      : `restored “${row.restoredName}”`;
  if (row.batchKind === 'UNDO') {
    const undone = row.undone === null ? null : describeChange(row.undone, trip);
    if (undone !== null) return `undid: ${undone}`;
    return count === 1
      ? `undid a change to ${row.entries[0].itemTitle}`
      : `undid changes to ${count} items`;
  }
  if (row.batchKind === 'REDO') {
    return count === 1
      ? `put back ${row.entries[0].itemTitle}`
      : `put back ${count} items`;
  }
  if (row.batchKind === 'SHIFT_DATES') {
    return `moved the trip's dates and kept ${count} ${count === 1 ? 'item' : 'items'} on their days`;
  }
  if (count === 1) return describeEntry(row.entries[0], trip);
  const [first] = [...row.entries].sort((a, b) =>
    toSortKey(a).localeCompare(toSortKey(b)),
  );
  if (row.entries.every((entry) => entry.change === 'DELETED')) {
    return `deleted ${row.entries[count - 1].itemTitle} and ${count - 1} more`;
  }
  if (row.batchKind === 'SELECTION') {
    const dayOf = (entry: TripHistoryEntry) =>
      asNumber(entry.after?.[DAY_FIELD[entry.itemKind]] ?? null);
    const isMoved = row.entries.every(
      (entry) =>
        asNumber(entry.before?.[DAY_FIELD[entry.itemKind]] ?? null) !== dayOf(entry),
    );
    if (isMoved) {
      const toDay = row.entries.every((entry) => dayOf(entry) === dayOf(first))
        ? toDayText(trip, dayOf(first))
        : null;
      return `moved ${first.itemTitle} and ${count - 1} more${toDay === null ? '' : ` to ${toDay}`}`;
    }
    if (row.entries.every((entry) => entry.change === 'ARCHIVED')) {
      return `archived ${first.itemTitle} and ${count - 1} more`;
    }
    const amount = toShiftAmount(row.entries);
    if (amount !== null) return `moved ${first.itemTitle} and ${count - 1} more ${amount}`;
  }
  if (row.batchKind === 'SHIFT') {
    const amount = toShiftAmount(row.entries);
    return `moved ${first.itemTitle} and ${count - 1} after it${amount === null ? '' : ` ${amount}`}`;
  }
  return `changed ${first.itemTitle} and ${count - 1} more`;
}

const toPlace = (fields: Fields | null) =>
  asText(fields?.locationName ?? null) ??
  asText(fields?.pickupAddress ?? null) ??
  asText(fields?.address ?? null);

function describeAspect(
  aspect: Aspect,
  entry: TripHistoryEntry,
  trip: TripSpace,
): string {
  const before = entry.before ?? {};
  const after = entry.after ?? {};
  if (aspect === 'title') {
    return `Name changed from ${asText(before.title ?? before.name) ?? 'nothing'} to ${asText(after.title ?? after.name) ?? 'nothing'}`;
  }
  if (aspect === 'when') {
    const was = toWhenText(entry.itemKind, before, trip);
    const now = toWhenText(entry.itemKind, after, trip);
    if (was !== '' && now !== '') return `Moved from ${was} to ${now}`;
    return now !== '' ? `Set to ${now}` : 'Time taken off';
  }
  if (aspect === 'place') {
    const was = toPlace(before);
    const now = toPlace(after);
    if (was !== null && now !== null)
      return `Place changed from ${was} to ${now}`;
    return now !== null ? `Place set to ${now}` : 'Place taken off';
  }
  if (aspect === 'people') return 'Who it is for changed';
  if (aspect === 'link') {
    return describeLinks(entry);
  }
  if (aspect === 'mark') return 'The mark changed';
  if (aspect === 'kind') return 'The kind of plan changed';
  if (aspect === 'decided') return 'Decided: it is no longer a spot to decide';
  return 'Details changed';
}

const WAY_WORDS: Record<string, string> = {
  FLYING: 'Flying',
  DRIVING: 'Driving',
  TRAIN_OR_BUS: 'Train or bus',
  BOAT: 'Boat',
  LIVES_THERE: 'Lives there',
  NOT_SURE: 'Not sure yet',
};

const toWayWords = (fields: Fields | null) =>
  WAY_WORDS[asText(fields?.way ?? null) ?? ''] ?? null;

const readLegs = (value: TrackedValue | undefined): TravelLeg[] => {
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as TravelLeg[]) : [];
  } catch {
    return [];
  }
};

function toTravelWhen(fields: Fields | null, trip: TripSpace): string | null {
  const legs = readLegs(fields?.legs);
  if (legs.length === 0) return null;
  const isHome = fields?.direction === 'HOME';
  const leg = isHome ? legs[0] : legs[legs.length - 1];
  const day = isHome ? leg.departDayIndex : leg.arriveDayIndex;
  const time = isHome ? leg.departTime : leg.arriveTime;
  if (typeof day !== 'number') return null;
  const when = [
    getDayDateLabel(trip.startDate, day),
    typeof time === 'string' ? formatClockTime(time) : null,
  ]
    .filter(Boolean)
    .join(' at ');
  return `${isHome ? 'Leaves' : 'Arrives'} ${when}`;
}

function describeTravelChanges(
  entry: TripHistoryEntry,
  trip: TripSpace,
): string[] {
  const way = toWayWords(entry.after);
  const when = toTravelWhen(entry.after, trip);
  if (entry.change === 'ADDED') {
    return [[way, when].filter(Boolean).join(' · ') || 'Added'];
  }
  if (entry.change === 'DELETED') return ['Taken off the trip'];
  const was = toWayWords(entry.before);
  const lines = [
    entry.changedFields.includes('way') && was !== null && way !== null
      ? `From ${was} to ${way}`
      : null,
    entry.changedFields.includes('legs')
      ? (when ?? 'Times or places changed')
      : null,
    entry.changedFields.includes('travellerIds')
      ? 'Who is travelling changed'
      : null,
  ].filter((line): line is string => line !== null);
  return lines.length > 0 ? lines : ['Details changed'];
}

/** What a write changed, in plain words, for a row's sheet. */
export function describeFieldChanges(
  entry: TripHistoryEntry,
  trip: TripSpace,
): string[] {
  if (entry.itemKind === 'TRAVEL') return describeTravelChanges(entry, trip);
  if (entry.change === 'ADDED') {
    const when = toWhenText(entry.itemKind, entry.after ?? {}, trip);
    return [
      when === '' ? 'Added to the plan' : `Added to the plan for ${when}`,
    ];
  }
  if (entry.change === 'DELETED') return ['Taken out of the plan'];
  if (entry.change === 'ARCHIVED')
    return ['Archived, so it no longer shows in the plan'];
  if (entry.change === 'UNARCHIVED') return ['Brought back into the plan'];
  const lines = toAspects(entry).map((aspect) =>
    describeAspect(aspect, entry, trip),
  );
  return lines.length > 0 ? lines : ['Details changed'];
}

/** What undoing does to one item, for the line under the sheet's button: "Dinner goes back to Sat, Dec 6 at 7:30 PM". */
export function describeUndoItem(
  item: {
    itemKind: TripHistoryEntry['itemKind'];
    title: string;
    expected: Fields;
    write: Fields;
  },
  trip: TripSpace,
): string {
  const { title, expected, write } = item;
  if (write.isArchived === false) return `${title} comes back into the plan`;
  if (write.isArchived === true) return `${title} is archived`;
  if (write.isPlaceholder === true) return `${title} becomes a spot to decide again`;
  const after = { ...expected, ...write };
  const aspects = toAspects({
    changedFields: Object.keys(write),
    before: expected,
    after,
  } as TripHistoryEntry);
  if (aspects.length !== 1) return `${title} goes back to how it was`;
  const [aspect] = aspects;
  if (aspect === 'when') {
    const when = toWhenText(item.itemKind, after, trip);
    return when === '' ? `${title} goes back to no set time` : `${title} goes back to ${when}`;
  }
  if (aspect === 'title') {
    return `${title} is named ${asText(after.title ?? after.name) ?? 'as before'} again`;
  }
  if (aspect === 'place') {
    const place = toPlace(after);
    return place === null ? `${title} goes back to no place` : `${title}'s place goes back to ${place}`;
  }
  return `${title} goes back to how it was`;
}

export const HISTORY_WEEK_MS = 7 * DAY_MS;
