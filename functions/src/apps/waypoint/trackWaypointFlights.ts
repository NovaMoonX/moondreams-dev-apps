import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

import { getNextFlightCheckAt } from '../../flights/refreshSchedule.js';
import { getFlightLegs, type FlightLeg } from './flightLegs.js';

if (getApps().length === 0) {
  initializeApp();
}

const tripPath = (tripId: string) => `apps/waypoint/trips/${tripId}`;

const ensureFlightDoc = (
  firestore: Firestore,
  tripId: string,
  leg: FlightLeg,
  now: number,
) => {
  const ref = firestore.doc(`${tripPath(tripId)}/flights/${leg.id}`);
  return firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) {
      transaction.set(ref, {
        id: leg.id,
        tripId,
        flightKey: leg.flightKey,
        airlineIata: leg.airlineIata,
        flightNumber: leg.flightNumber,
        date: leg.date,
        legDepartAt: leg.legDepartAt,
        legArriveAt: leg.legArriveAt,
        status: null,
        departAt: null,
        arriveAt: null,
        departDelayMinutes: null,
        arriveDelayMinutes: null,
        checks: 0,
        checkedAt: null,
        nextRefreshAt: getNextFlightCheckAt({
          departAt: leg.legDepartAt,
          arriveAt: leg.legArriveAt,
          checks: 0,
          status: null,
          now,
        }),
        createdAt: now,
        updatedAt: now,
      });
      return;
    }
    const data = snapshot.data() ?? {};
    if (
      data.legDepartAt === leg.legDepartAt &&
      data.legArriveAt === leg.legArriveAt
    ) {
      return;
    }
    const checks = typeof data.checks === 'number' ? data.checks : 0;
    transaction.update(ref, {
      legDepartAt: leg.legDepartAt,
      legArriveAt: leg.legArriveAt,
      nextRefreshAt: getNextFlightCheckAt({
        departAt: data.departAt ?? leg.legDepartAt,
        arriveAt: data.arriveAt ?? leg.legArriveAt,
        checks,
        status: data.status ?? null,
        now,
      }),
      updatedAt: now,
    });
  });
};

/** Keeps one status document per flight leg a trip holds, created when a journey names a flight and removed once no journey does. */
export const trackWaypointFlights = onDocumentWritten(
  {
    document: 'apps/waypoint/trips/{tripId}/travelInfo/{travelId}',
    region: 'us-central1',
  },
  async (event) => {
    const { tripId } = event.params;
    const firestore = getFirestore();
    const trip = (await firestore.doc(tripPath(tripId)).get()).data();
    if (!trip) return;

    const before = event.data?.before.data();
    const after = event.data?.after.data();
    const afterLegs = after ? getFlightLegs(trip, after) : [];
    const now = Date.now();
    const unique = afterLegs.filter(
      (leg, index) =>
        afterLegs.findIndex((other) => other.id === leg.id) === index,
    );
    await Promise.all(
      unique.map((leg) => ensureFlightDoc(firestore, tripId, leg, now)),
    );

    const afterIds = new Set(afterLegs.map((leg) => leg.id));
    const removed = (before ? getFlightLegs(trip, before) : [])
      .map((leg) => leg.id)
      .filter((id) => !afterIds.has(id));
    if (removed.length === 0) return;
    const travel = await firestore
      .collection(`${tripPath(tripId)}/travelInfo`)
      .get();
    const stillUsed = new Set(
      travel.docs.flatMap((doc) =>
        getFlightLegs(trip, doc.data()).map((leg) => leg.id),
      ),
    );
    const gone = Array.from(new Set(removed)).filter(
      (id) => !stillUsed.has(id),
    );
    await Promise.all(
      gone.map((id) =>
        firestore.doc(`${tripPath(tripId)}/flights/${id}`).delete(),
      ),
    );
    logger.info('waypoint.flights.removed', { count: gone.length });
  },
);

export default trackWaypointFlights;
