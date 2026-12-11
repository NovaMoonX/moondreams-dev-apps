import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

import { sendBudgetedPush } from '../../notifications/sendBudgetedPush.js';
import { APP_ORIGIN, toAppUrl } from '../../notifications/sendPush.js';
import { getIdeaPush, getMemberUids, getSafeName, getTripLink } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const STATE_PATH = 'apps/waypoint/pushState';
const ONE_PUSH_PER_MS = 60 * 60 * 1000;

/** Takes the adder's hour inside a transaction, so a burst of ideas from one person sends one push, and overlapping runs send one too. */
const claimIdeaPush = (firestore: Firestore, tripId: string, uid: string, now: number) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(`${STATE_PATH}/${tripId}`);
    const snapshot = await transaction.get(ref);
    const last = snapshot.get(new FieldPath('ideaPushes', uid));
    if (typeof last === 'number' && now - last < ONE_PUSH_PER_MS) {
      return false;
    }
    transaction.set(ref, { ideaPushes: { [uid]: now } }, { merge: true });
    return true;
  });

/** Pushes a new idea to everyone on the trip except the member who added it, once an hour per adder. */
export const notifyTripIdea = onDocumentCreated(
  { document: 'apps/waypoint/trips/{tripId}/ideas/{ideaId}', region: 'us-central1' },
  async (event) => {
    const idea = event.data?.data();
    if (!idea) {
      return;
    }

    const firestore = getFirestore();
    const tripSnapshot = await firestore.doc(`apps/waypoint/trips/${event.params.tripId}`).get();
    const trip = tripSnapshot.data();
    if (!trip) {
      return;
    }

    const targetUids = getMemberUids(trip).filter((uid) => uid !== idea.addedByUid);
    if (targetUids.length === 0) {
      return;
    }

    const now = Date.now();
    if (typeof idea.addedByUid === 'string' && !(await claimIdeaPush(firestore, event.params.tripId, idea.addedByUid, now))) {
      logger.info('Trip idea push skipped: this adder already pushed within the hour', { tripId: event.params.tripId });
      return;
    }

    try {
      const author = typeof idea.addedByUid === 'string' ? await firestore.doc(`users/${idea.addedByUid}`).get().catch(() => null) : null;
      const content = getIdeaPush(idea, getSafeName(author?.get('displayName')), trip.title);
      const result = await sendBudgetedPush(firestore, getMessaging(), {
        appId: 'waypoint',
        uids: targetUids,
        content: { ...content, url: toAppUrl(getTripLink(event.params.tripId, 'ideas')) ?? APP_ORIGIN },
        zone: typeof trip.timezone === 'string' ? trip.timezone : null,
        now,
      });
      logger.info('Trip idea pushed', result);
    } catch (error) {
      logger.error('Trip idea push failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

export default notifyTripIdea;
