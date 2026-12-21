import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentUpdated } from 'firebase-functions/v2/firestore';

import { syncEventReminders } from './reminders/syncEventReminders.js';

if (getApps().length === 0) {
  initializeApp();
}

const WATCHED_TRIP_FIELDS = ['startDate', 'endDate', 'timezone'] as const;

/**
 * Re-times every event reminder when a relative trip's dates or time zone change. Reminders are
 * absolute instants (that's all the delivery function understands), so they have to follow the
 * trip: moved when the event is still on the calendar, cancelled when it has fallen more than a few days outside the
 * trip's dates or has no day, and re-created if an event comes back into range after its reminder
 * was cancelled or already sent. Everything is re-derived from the stored events, so a concurrent
 * event edit simply converges on the same answer.
 */
export const rescheduleTripReminders = onDocumentUpdated(
  { document: 'apps/waypoint/trips/{tripId}', region: 'us-central1' },
  async (change) => {
    const before = change.data?.before.data();
    const after = change.data?.after.data();
    if (!before || !after || after.timeModel !== 'RELATIVE') {
      return;
    }
    if (WATCHED_TRIP_FIELDS.every((field) => before[field] === after[field])) {
      return;
    }

    const firestore = getFirestore();
    const tripRef = change.data!.after.ref;
    const eventsSnapshot = await tripRef.collection('events').get();
    await syncEventReminders(firestore, tripRef, after, eventsSnapshot.docs);
  },
);
