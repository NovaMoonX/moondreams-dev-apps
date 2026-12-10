import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';

import {
  getChangeKind,
  getChangedFields,
  pickTracked,
  TRACKED_FIELDS,
} from './planAt.js';

if (getApps().length === 0) {
  initializeApp();
}

type ItemKind = 'EVENT' | 'STAY' | 'RENTAL' | 'TRAVEL';

const TRAVEL_TITLES: Record<string, string> = {
  THERE: 'Way there',
  HOME: 'Way home',
  BETWEEN: 'Flight or boat between stops',
};

const SERVER_AUTH_TYPES = new Set(['service_account', 'system', 'admin']);

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null;

const getTitle = (itemKind: ItemKind, data: Record<string, unknown> | undefined) => {
  if (itemKind === 'TRAVEL') {
    return TRAVEL_TITLES[text(data?.direction) ?? ''] ?? 'Travel';
  }
  return text(itemKind === 'EVENT' ? data?.title : data?.name) ?? '';
};

const recordChange = async (
  itemKind: ItemKind,
  event: {
    id: string;
    time: string;
    authType: string;
    authId?: string;
    params: Record<string, string>;
    data?: {
      before: { data(): Record<string, unknown> | undefined; exists: boolean };
      after: { data(): Record<string, unknown> | undefined; exists: boolean };
    };
  },
) => {
  // Writes from the server (seeds, scheduled jobs, other functions) are not a person's change;
  // the member check below is the real gate, since the SDK's list of auth types for Firestore
  // does not name a signed-in user.
  if (SERVER_AUTH_TYPES.has(event.authType) || !event.authId || !event.data) {
    return;
  }
  const authorId = event.authId;

  const before = event.data.before.exists
    ? event.data.before.data()
    : undefined;
  const after = event.data.after.exists ? event.data.after.data() : undefined;
  if (!before && !after) {
    return;
  }

  const change = getChangeKind(before, after);
  const changedFields =
    change === 'ADDED' || change === 'DELETED'
      ? [...TRACKED_FIELDS[itemKind]]
      : getChangedFields(itemKind, before, after);
  if (changedFields.length === 0) {
    return;
  }

  const { tripId, itemId } = event.params;
  const firestore = getFirestore();
  const tripRef = firestore.doc(`apps/waypoint/trips/${tripId}`);
  const entryRef = tripRef.collection('history').doc(event.id);
  const titled = after ?? before;
  // A stamp left from an earlier batch write would fold later edits into that batch.
  const isFreshStamp =
    text(after?.historyBatchId) !== null &&
    text(after?.historyBatchId) !== text(before?.historyBatchId);
  const stamp = (value: unknown) => (isFreshStamp ? text(value) : null);

  await firestore.runTransaction(async (transaction) => {
    const [trip, existing] = await Promise.all([
      transaction.get(tripRef),
      transaction.get(entryRef),
    ]);
    const members = trip.data()?.members as Record<string, unknown> | undefined;
    if (!trip.exists || existing.exists || !members?.[authorId]) {
      return;
    }
    transaction.create(entryRef, {
      id: event.id,
      tripId,
      itemKind,
      itemId,
      itemTitle: getTitle(itemKind, titled),
      change,
      changedFields,
      before: before ? pickTracked(itemKind, before) : null,
      after: after ? pickTracked(itemKind, after) : null,
      by: authorId,
      at: Date.parse(event.time),
      batchId: stamp(after?.historyBatchId),
      batchKind: stamp(after?.historyBatchKind),
      relatedId: stamp(after?.historyRelatedId),
    });
  });
};

const path = (collection: string) =>
  `apps/waypoint/trips/{tripId}/${collection}/{itemId}`;
const options = (collection: string) => ({
  document: path(collection),
  region: 'us-central1',
});

/** Keeps the trip's History: one entry per person's write to an event, stay, rental or journey, keyed by the CloudEvent id so a retry writes once. */
export const recordWaypointEventChange = onDocumentWrittenWithAuthContext(
  options('events'),
  (event) => recordChange('EVENT', event),
);

export const recordWaypointStayChange = onDocumentWrittenWithAuthContext(
  options('stays'),
  (event) => recordChange('STAY', event),
);

export const recordWaypointRentalChange = onDocumentWrittenWithAuthContext(
  options('rentals'),
  (event) => recordChange('RENTAL', event),
);

export const recordWaypointTravelChange = onDocumentWrittenWithAuthContext(
  options('travelInfo'),
  (event) => recordChange('TRAVEL', event),
);
