import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

import { sendBudgetedPush } from '../../notifications/sendBudgetedPush.js';
import { APP_ORIGIN, toAppUrl } from '../../notifications/sendPush.js';
import { getAnnouncementPush, getMemberUids, getTripLink } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

/** For one with no end of its own. */
const ANNOUNCEMENT_USEFUL_FOR_MS = 24 * 60 * 60 * 1000;

/** Pushes a new announcement to everyone on the trip except the Admin who posted it. */
export const notifyTripAnnouncement = onDocumentCreated(
  { document: 'apps/waypoint/trips/{tripId}/announcements/{announcementId}', region: 'us-central1' },
  async (event) => {
    const announcement = event.data?.data();
    if (!announcement) {
      return;
    }
    if (typeof announcement.expiresAt === 'number' && announcement.expiresAt <= Date.now()) {
      return;
    }

    const firestore = getFirestore();
    const tripSnapshot = await firestore.doc(`apps/waypoint/trips/${event.params.tripId}`).get();
    const trip = tripSnapshot.data();
    if (!trip) {
      return;
    }

    const targetUids = getMemberUids(trip).filter((uid) => uid !== announcement.createdBy);
    if (targetUids.length === 0) {
      return;
    }

    const content = getAnnouncementPush(announcement, trip.title);
    const now = Date.now();
    const usefulForMs =
      typeof announcement.expiresAt === 'number'
        ? announcement.expiresAt - now
        : ANNOUNCEMENT_USEFUL_FOR_MS;
    try {
      const result = await sendBudgetedPush(firestore, getMessaging(), {
        appId: 'waypoint',
        uids: targetUids,
        content: { ...content, url: toAppUrl(getTripLink(event.params.tripId)) ?? APP_ORIGIN, usefulForMs },
        zone: typeof trip.timezone === 'string' ? trip.timezone : null,
        now,
      });
      logger.info('Trip announcement pushed', result);
    } catch (error) {
      logger.error('Trip announcement push failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

export default notifyTripAnnouncement;
