import type {
  HistoryItemKind,
  TrackedValue,
  TripHistoryEntry,
  TimelineEvent,
} from '@apps/waypoint/types';
import { pickTracked } from '@apps/waypoint/utils/planAt';

type Fields = Record<string, TrackedValue>;

/** An item's tracked fields now, keyed by `itemKey`; a missing key is an item that no longer exists. */
export type CurrentItems = ReadonlyMap<string, Fields>;

export const itemKey = (item: { itemKind: HistoryItemKind; itemId: string }) =>
  `${item.itemKind}:${item.itemId}`;

export interface UndoItemPlan {
  itemKind: HistoryItemKind;
  itemId: string;
  title: string;
  /** The tracked fields the item has now; a write that finds them changed stops. */
  expected: Fields;
  /** The fields to write, or `REMOVE` for an item the undone change added. */
  write: Fields | 'REMOVE';
}

export interface UndoPlan {
  /** The row or batch this undoes, written as the change's related id. */
  relatedId: string;
  items: UndoItemPlan[];
}

export type UndoStatus =
  | { kind: 'ok'; plan: UndoPlan }
  | {
      kind: 'stacked';
      plan: UndoPlan;
      /** The later changes it also takes back, oldest first. */
      later: TripHistoryEntry[];
      /** Items outside the row that the later changes also touched. */
      otherItemCount: number;
    }
  | { kind: 'partial'; plan: UndoPlan; changedTitles: string[] }
  | { kind: 'deleted'; title: string; count: number }
  | { kind: 'blockedByDelete'; title: string }
  | { kind: 'already' }
  | { kind: 'notHere'; batchKind: 'SHIFT_DATES' | 'RESTORE' };

export type PutBackStatus =
  | { kind: 'ok'; plan: UndoPlan }
  | { kind: 'changed'; by: string; at: number }
  | { kind: 'gone'; title: string };

interface UndoableRow {
  id: string;
  batchKind: TripHistoryEntry['batchKind'];
  entries: TripHistoryEntry[];
}

const isSame = (a: TrackedValue | undefined, b: TrackedValue | undefined) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((value, index) => value === b[index])
    : (a ?? null) === (b ?? null);

const pick = (fields: Fields | null, names: readonly string[]): Fields =>
  Object.fromEntries(names.map((name) => [name, fields?.[name] ?? null]));

const newestFirst = (a: TripHistoryEntry, b: TripHistoryEntry) =>
  b.at - a.at || b.id.localeCompare(a.id);

/** The id a later write names as the change it undoes or puts back. */
export const toRelatedId = (row: UndoableRow) =>
  row.id.startsWith('single:') ? row.id.slice('single:'.length) : row.id;

const isUnchangedSince = (entry: TripHistoryEntry, now: Fields) =>
  entry.change !== 'DELETED' &&
  entry.changedFields.every((field) => isSame(now[field], entry.after?.[field]));

const newestPerItem = (entries: TripHistoryEntry[]) =>
  [...entries].sort(newestFirst).reduce<Map<string, TripHistoryEntry>>(
    (found, entry) =>
      found.has(itemKey(entry)) ? found : new Map(found).set(itemKey(entry), entry),
    new Map(),
  );

/** Each item's fields with these entries taken back, newest first; an item they added is removed. */
const buildPlan = (
  relatedId: string,
  taken: TripHistoryEntry[],
  current: CurrentItems,
): UndoPlan => {
  const byItem = taken.reduce<Map<string, TripHistoryEntry[]>>(
    (found, entry) =>
      new Map(found).set(itemKey(entry), [...(found.get(itemKey(entry)) ?? []), entry]),
    new Map(),
  );
  const items = [...byItem.entries()].flatMap(([key, itemEntries]): UndoItemPlan[] => {
    const now = current.get(key);
    if (now === undefined) return [];
    const sorted = [...itemEntries].sort(newestFirst);
    const oldest = sorted[sorted.length - 1];
    const base = {
      itemKind: oldest.itemKind,
      itemId: oldest.itemId,
      title: sorted[0].itemTitle,
      expected: now,
    };
    if (oldest.change === 'ADDED') return [{ ...base, write: 'REMOVE' }];
    const restored = sorted.reduce<Fields>(
      (fields, entry) => ({ ...fields, ...pick(entry.before, entry.changedFields) }),
      now,
    );
    const write = Object.fromEntries(
      Object.entries(restored).filter(([field, value]) => !isSame(now[field], value)),
    );
    return Object.keys(write).length === 0 ? [] : [{ ...base, write }];
  });
  return { relatedId, items };
};

/** The row's entries plus every later change to the items they touch, and the whole of any batch that pulls in. */
const collectChain = (row: UndoableRow, entries: TripHistoryEntry[]) => {
  const grow = (taken: Map<string, TripHistoryEntry>): Map<string, TripHistoryEntry> => {
    const since = [...taken.values()].reduce<Map<string, number>>(
      (found, entry) =>
        new Map(found).set(itemKey(entry), Math.min(found.get(itemKey(entry)) ?? Infinity, entry.at)),
      new Map(),
    );
    const later = entries.filter((entry) => {
      const start = since.get(itemKey(entry));
      return start !== undefined && entry.at > start && !taken.has(entry.id);
    });
    const batches = new Set(later.flatMap((entry) => (entry.batchId === null ? [] : [entry.batchId])));
    const joined = entries.filter(
      (entry) => !taken.has(entry.id) && (later.includes(entry) || (entry.batchId !== null && batches.has(entry.batchId))),
    );
    if (joined.length === 0) return taken;
    return grow(new Map([...taken, ...joined.map((entry) => [entry.id, entry] as const)]));
  };
  return [...grow(new Map(row.entries.map((entry) => [entry.id, entry]))).values()];
};

/**
 * Whether a History row can be undone and what the undo writes. A change whose fields still read as it left them undoes alone;
 * one changed since takes the later changes back with it ("Undo both"), and a batch with only some items changed since offers the rest.
 */
export function canUndo(
  row: UndoableRow,
  entries: TripHistoryEntry[],
  current: CurrentItems,
): UndoStatus {
  if (row.batchKind === 'SHIFT_DATES' || row.batchKind === 'RESTORE') {
    return { kind: 'notHere', batchKind: row.batchKind };
  }
  const deleted = row.entries.filter((entry) => entry.change === 'DELETED');
  if (deleted.length > 0) {
    return { kind: 'deleted', title: deleted[0].itemTitle, count: deleted.length };
  }
  const relatedId = toRelatedId(row);
  const newest = [...newestPerItem(row.entries).values()];
  const gone = newest.find((entry) => !current.has(itemKey(entry)));
  if (gone) return { kind: 'blockedByDelete', title: gone.itemTitle };
  const unchanged = newest.filter((entry) => isUnchangedSince(entry, current.get(itemKey(entry)) ?? {}));
  const finish = (plan: UndoPlan, status: UndoStatus): UndoStatus =>
    plan.items.length === 0 ? { kind: 'already' } : status;
  if (unchanged.length === newest.length) {
    const plan = buildPlan(relatedId, row.entries, current);
    return finish(plan, { kind: 'ok', plan });
  }
  if (unchanged.length > 0) {
    const keys = new Set(unchanged.map(itemKey));
    const plan = buildPlan(relatedId, row.entries.filter((entry) => keys.has(itemKey(entry))), current);
    const changedTitles = newest.filter((entry) => !keys.has(itemKey(entry))).map((entry) => entry.itemTitle);
    return finish(plan, { kind: 'partial', plan, changedTitles });
  }
  const chain = collectChain(row, entries);
  const rowIds = new Set(row.entries.map((entry) => entry.id));
  const rowKeys = new Set(row.entries.map(itemKey));
  const deletedLater = chain.find((entry) => entry.change === 'DELETED' || !current.has(itemKey(entry)));
  if (deletedLater) return { kind: 'blockedByDelete', title: deletedLater.itemTitle };
  const plan = buildPlan(relatedId, chain, current);
  const later = chain.filter((entry) => !rowIds.has(entry.id)).sort((a, b) => -newestFirst(a, b));
  const otherItemCount = new Set(chain.map(itemKey).filter((key) => !rowKeys.has(key))).size;
  return finish(plan, { kind: 'stacked', plan, later, otherItemCount });
}

/** Whether an undo can be put back: allowed while every item still reads as the undo left it. */
export function canPutBack(
  undoRow: UndoableRow,
  entries: TripHistoryEntry[],
  current: CurrentItems,
): PutBackStatus {
  const newest = [...newestPerItem(undoRow.entries).values()];
  const gone = newest.find((entry) => !current.has(itemKey(entry)));
  if (gone) return { kind: 'gone', title: gone.itemTitle };
  const changed = newest.filter((entry) => !isUnchangedSince(entry, current.get(itemKey(entry)) ?? {}));
  if (changed.length > 0) {
    const keys = new Set(changed.map(itemKey));
    const undoAt = Math.min(...undoRow.entries.map((entry) => entry.at));
    const latest = entries
      .filter((entry) => keys.has(itemKey(entry)) && entry.at > undoAt && !undoRow.entries.includes(entry))
      .sort(newestFirst)[0];
    return { kind: 'changed', by: latest?.by ?? '', at: latest?.at ?? undoAt };
  }
  const items = newest.flatMap((entry): UndoItemPlan[] => {
    const now = current.get(itemKey(entry)) ?? {};
    const write = Object.fromEntries(
      entry.changedFields
        .map((field) => [field, entry.before?.[field] ?? null] as const)
        .filter(([field, value]) => !isSame(now[field], value)),
    );
    return Object.keys(write).length === 0
      ? []
      : [{ itemKind: entry.itemKind, itemId: entry.itemId, title: entry.itemTitle, expected: now, write }];
  });
  return { kind: 'ok', plan: { relatedId: toRelatedId(undoRow), items } };
}

/** The Undo for a batch that changed events: each moved event goes back to its previous values for the fields that differ. */
export const toEventsUndoPlan = (
  batchId: string,
  previous: TimelineEvent[],
  next: TimelineEvent[],
  fields: readonly (keyof TimelineEvent & string)[],
): UndoPlan => ({
  relatedId: batchId,
  items: previous.map((event, index) => {
    const changed = fields.filter(
      (field) => (event[field] ?? null) !== (next[index][field] ?? null),
    );
    const after = pickTracked('EVENT', { ...next[index] });
    const before = pickTracked('EVENT', { ...event });
    const pick = (values: Fields) =>
      Object.fromEntries(changed.map((field) => [field, values[field] ?? null]));
    return {
      itemKind: 'EVENT' as const,
      itemId: event.id,
      title: event.title,
      expected: pick(after),
      write: pick(before),
    };
  }),
});
