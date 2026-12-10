import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

import { getMemberUids } from '../tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const WALLET_CARDS_PATH = 'apps/waypoint/walletCards';

/** Marks every live card of a trip as changed, so the refresher rebuilds it once edits have settled. A trip write also voids the cards of people who are no longer members, and a deleted trip voids them all. Writing the same marks again changes nothing, so a retry is safe. */
const markTripCards = async (
  tripId: string,
  trip: DocumentData | null | undefined,
  isTripWrite: boolean,
) => {
  const db = getFirestore();
  const cards = await db
    .collection(WALLET_CARDS_PATH)
    .where('tripId', '==', tripId)
    .get();
  if (cards.empty) return;
  const now = Date.now();
  const members = isTripWrite && trip ? getMemberUids(trip) : null;
  const batch = db.batch();
  const writes = cards.docs.reduce((count, doc) => {
    const data = doc.data();
    if (data.voidedAt != null) return count;
    const isGone =
      isTripWrite && (members === null || !members.includes(data.uid));
    if (isGone) {
      batch.update(doc.ref, {
        voidedAt: now,
        dirtySince: now,
        lastEditAt: now,
      });
      return count + 1;
    }
    batch.update(
      doc.ref,
      data.dirtySince != null
        ? { lastEditAt: now }
        : { dirtySince: now, lastEditAt: now },
    );
    return count + 1;
  }, 0);
  if (writes > 0) await batch.commit();
};

const options = (path: string) => ({
  document: `apps/waypoint/trips/{tripId}${path}`,
  region: 'us-central1',
});

export const markWalletCardsDirtyOnTrip = onDocumentWritten(
  options(''),
  (event) => markTripCards(event.params.tripId, event.data?.after.data(), true),
);

export const markWalletCardsDirtyOnEvent = onDocumentWritten(
  options('/events/{itemId}'),
  (event) => markTripCards(event.params.tripId, null, false),
);

export const markWalletCardsDirtyOnStay = onDocumentWritten(
  options('/stays/{itemId}'),
  (event) => markTripCards(event.params.tripId, null, false),
);

export const markWalletCardsDirtyOnRental = onDocumentWritten(
  options('/rentals/{itemId}'),
  (event) => markTripCards(event.params.tripId, null, false),
);

export const markWalletCardsDirtyOnTravel = onDocumentWritten(
  options('/travelInfo/{itemId}'),
  (event) => markTripCards(event.params.tripId, null, false),
);
