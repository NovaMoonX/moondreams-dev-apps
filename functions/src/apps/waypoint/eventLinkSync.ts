import type { DocumentData } from 'firebase-admin/firestore';

export interface EventLinkPatch {
  eventRemovedAt?: number | null;
  completeByDayIndex?: number;
}

/** What a change to an event does to the to-dos due before it: removed on archive or delete, restored with the day on unarchive, and the new day on a move. `null` for any other edit. */
export function planEventLinkSync(
  before: DocumentData | undefined,
  after: DocumentData | undefined,
  now: number = Date.now(),
): EventLinkPatch | null {
  if (!before) {
    return null;
  }
  if (!after || (before.isArchived !== true && after.isArchived === true)) {
    return { eventRemovedAt: now };
  }
  if (after.isArchived === true || typeof after.dayIndex !== 'number') {
    return null;
  }
  if (before.isArchived === true) {
    return { eventRemovedAt: null, completeByDayIndex: after.dayIndex };
  }
  return before.dayIndex === after.dayIndex
    ? null
    : { completeByDayIndex: after.dayIndex };
}

/** An item already in the state the patch asks for needs no write, so a repeated delivery writes nothing. */
export function isItemInSync(
  item: DocumentData,
  patch: EventLinkPatch,
): boolean {
  const removedAt = item.eventRemovedAt ?? null;
  const isRemovalSynced =
    patch.eventRemovedAt === undefined ||
    (patch.eventRemovedAt === null ? removedAt === null : removedAt !== null);
  return (
    isRemovalSynced &&
    (patch.completeByDayIndex === undefined ||
      item.completeByDayIndex === patch.completeByDayIndex)
  );
}

/** A delivery that arrives after a newer change to the event (an archive delivered after its unarchive) is dropped: the newer change brings its own. */
export function isPatchCurrent(
  patch: EventLinkPatch,
  current: DocumentData | undefined,
): boolean {
  const isArchived = current === undefined || current.isArchived === true;
  if (patch.eventRemovedAt !== undefined && (patch.eventRemovedAt !== null) !== isArchived) {
    return false;
  }
  return (
    patch.completeByDayIndex === undefined ||
    (!isArchived && current?.dayIndex === patch.completeByDayIndex)
  );
}
