import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

import {
  isItemInSync,
  isPatchCurrent,
  planEventLinkSync,
} from './eventLinkSync.js';

if (getApps().length === 0) {
  initializeApp();
}

const BATCH_SIZE = 450;
const NOT_FOUND = 5;

/** Keeps to-dos due before an event on its day, and marks them "Event removed" once it is archived or deleted. */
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
    const current = await firestore
      .doc(`apps/waypoint/trips/${tripId}/events/${eventId}`)
      .get();
    if (!isPatchCurrent(patch, current.data())) {
      return;
    }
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
      await batch.commit().catch((error: { code?: unknown }) => {
        if (error.code !== NOT_FOUND) {
          throw error;
        }
      });
    }, Promise.resolve());
  },
);
