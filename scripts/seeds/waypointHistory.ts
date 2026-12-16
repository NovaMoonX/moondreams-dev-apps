import type {
  HistoryBatchKind,
  HistoryChangeKind,
  HistoryItemKind,
  TrackedValue,
} from '../../src/apps/waypoint/types.ts';
import {
  TRACKED_FIELDS,
  getChangedFields,
  pickTracked,
} from '../../src/apps/waypoint/utils/planAt.ts';

type Doc = Record<string, unknown>;
type Fields = Record<string, TrackedValue>;

export interface HistoryStep {
  change: HistoryChangeKind;
  at: number;
  by: string;
  /** The tracked fields as they were before this step (ignored for an add); a function reads the state after it. */
  back?: Doc | ((after: Fields) => Doc);
  /** A delete's item as it stood when it went. */
  gone?: Doc;
  batch?: { id: string; kind: HistoryBatchKind };
  /** A fixed entry id, for a later undo or put-back to name. */
  entryId?: string;
  /** The row an undo or put-back takes back. */
  relatedId?: string;
}

interface HistoryItem {
  itemKind: HistoryItemKind;
  itemId: string;
  /** The document as it is now; `null` for an item that was deleted. */
  current: Doc | null;
  /** Oldest first. The last step's `after` is the item as it is now, so earlier states are worked out backwards from it. */
  steps: HistoryStep[];
}

const titleOf = (itemKind: HistoryItemKind, fields: Fields) => {
  if (itemKind === 'TRAVEL') {
    return fields.direction === 'HOME' ? 'Way home' : 'Way there';
  }
  return String((itemKind === 'EVENT' ? fields.title : fields.name) ?? '');
};

/** The entries the history trigger would have written for these items, built with the same tracked-field helpers. */
export function buildHistoryEntries(
  tripId: string,
  items: HistoryItem[],
  idOf: (index: number) => string,
) {
  const entries = items.flatMap(
    ({ itemKind, itemId, current, steps }) =>
      [...steps].reverse().reduce<{ state: Fields | null; rows: Doc[] }>(
        ({ state, rows }, step) => {
          const after = step.change === 'DELETED' ? null : state;
          const gone =
            step.change === 'DELETED' ? pickTracked(itemKind, step.gone) : null;
          const now = gone ?? state ?? {};
          const before =
            step.change === 'ADDED'
              ? null
              : step.change === 'DELETED'
                ? gone
                : pickTracked(itemKind, {
                    ...now,
                    ...(typeof step.back === 'function'
                      ? step.back(now)
                      : step.back),
                  });
          const row = {
            tripId,
            itemKind,
            itemId,
            itemTitle: titleOf(itemKind, (after ?? before ?? now) as Fields),
            change: step.change,
            changedFields:
              step.change === 'ADDED' || step.change === 'DELETED'
                ? [...TRACKED_FIELDS[itemKind]]
                : getChangedFields(itemKind, before as Doc, after as Doc),
            before,
            after,
            by: step.by,
            at: step.at,
            batchId: step.batch?.id ?? null,
            batchKind: step.batch?.kind ?? null,
            relatedId: step.relatedId ?? null,
            fixedId: step.entryId ?? null,
          };
          return { state: before ?? state, rows: [...rows, row] };
        },
        { state: current ? pickTracked(itemKind, current) : null, rows: [] },
      ).rows,
  );
  return entries
    .sort((a, b) => (a.at as number) - (b.at as number))
    .reduce<{ rows: (Doc & { id: string })[]; next: number }>(
      ({ rows, next }, { fixedId, ...entry }) =>
        typeof fixedId === 'string'
          ? { rows: [...rows, { ...entry, id: fixedId }], next }
          : { rows: [...rows, { ...entry, id: idOf(next) }], next: next + 1 },
      { rows: [], next: 0 },
    ).rows;
}
