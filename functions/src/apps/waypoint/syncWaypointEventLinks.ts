import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

if (getApps().length === 0) {
  initializeApp();
}

const BATCH_SIZE = 450;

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

/**
 * Keeps to-dos due before an event in step with it: they follow its day, and read "Event removed"
 * (keeping the last day) once it is archived or deleted. An edit that changes neither reads and
 * writes nothing.
 */
export const syncWaypointEventLinks = onDocumentWritten(
  {
    document: 'apps/waypoint/trips/{tripId}/events/{eventId}',
    region: 'us-central1',
  },
  async (change) => {
    const now = Date.now();
    const patch = planEventLinkSync(
      change.data?.before.data(),
      change.data?.after.data(),
      now,
    );
    if (!patch) {
      return;
    }

    const { tripId, eventId } = change.params;
    const firestore = getFirestore();
    const linked = await firestore
      .collection(`apps/waypoint/trips/${tripId}/checklist`)
      .where('linkedTo.kind', '==', 'EVENT')
      .where('linkedTo.id', '==', eventId)
      .where('dueRule', '==', 'BEFORE_EVENT')
      .get();
    const stale = linked.docs.filter((doc) => !isItemInSync(doc.data(), patch));

    await Array.from(
      { length: Math.ceil(stale.length / BATCH_SIZE) },
      (_, index) => stale.slice(index * BATCH_SIZE, (index + 1) * BATCH_SIZE),
    ).reduce(async (previous, docs) => {
      await previous;
      const batch = firestore.batch();
      docs.forEach((doc) =>
        batch.update(doc.ref, { ...patch, lastEditedAt: now }),
      );
      await batch.commit();
    }, Promise.resolve());
  },
);
