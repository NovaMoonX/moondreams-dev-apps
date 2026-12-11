import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  onDocumentUpdated,
  onDocumentWritten,
} from 'firebase-functions/v2/firestore';

import { getNextFlightCheckAt } from '../../flights/refreshSchedule.js';
import { getTripFlightLegs, type FlightLeg } from './flightLegs.js';

if (getApps().length === 0) {
  initializeApp();
}

const HOUR_MS = 3_600_000;

const tripPath = (tripId: string) => `apps/waypoint/trips/${tripId}`;

const hasMoved = (before: unknown, after: number | null) => {
  if (before === after) return false;
  return typeof before !== 'number' || after === null
    ? true
    : Math.abs(before - after) > HOUR_MS;
};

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
        failures: 0,
        lastFailure: null,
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
    if (
      hasMoved(data.legDepartAt, leg.legDepartAt) ||
      hasMoved(data.legArriveAt, leg.legArriveAt)
    ) {
      transaction.update(ref, {
        legDepartAt: leg.legDepartAt,
        legArriveAt: leg.legArriveAt,
        status: null,
        departAt: null,
        arriveAt: null,
        departDelayMinutes: null,
        arriveDelayMinutes: null,
        checks: 0,
        failures: 0,
        lastFailure: null,
        nextRefreshAt: getNextFlightCheckAt({
          departAt: leg.legDepartAt,
          arriveAt: leg.legArriveAt,
          checks: 0,
          status: null,
          now,
        }),
        updatedAt: now,
      });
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

/** Creates or updates the status documents for these legs. */
export const ensureTripFlightDocs = (
  firestore: Firestore,
  tripId: string,
  legs: FlightLeg[],
  now: number,
) =>
  Promise.all(legs.map((leg) => ensureFlightDoc(firestore, tripId, leg, now)));

/** Removes a status document unless a journey of the trip still uses it; the check and the delete are one transaction. */
export const removeFlightDocIfUnused = (
  firestore: Firestore,
  tripId: string,
  id: string,
) =>
  firestore.runTransaction(async (transaction) => {
    const [trip, travel] = await Promise.all([
      transaction.get(firestore.doc(tripPath(tripId))),
      transaction.get(firestore.collection(`${tripPath(tripId)}/travelInfo`)),
    ]);
    const tripData = trip.data();
    const isUsed =
      tripData !== undefined &&
      getTripFlightLegs(
        tripData,
        travel.docs.map((doc) => doc.data()),
      ).some((leg) => leg.id === id);
    if (isUsed) return false;
    transaction.delete(firestore.doc(`${tripPath(tripId)}/flights/${id}`));
    return true;
  });

const reconcileTripFlights = async (
  firestore: Firestore,
  tripId: string,
  now: number,
) => {
  const trip = (await firestore.doc(tripPath(tripId)).get()).data();
  if (!trip) return;
  const [travel, existing] = await Promise.all([
    firestore.collection(`${tripPath(tripId)}/travelInfo`).get(),
    firestore
      .collection(`${tripPath(tripId)}/flights`)
      .select()
      .get(),
  ]);
  const legs = getTripFlightLegs(
    trip,
    travel.docs.map((doc) => doc.data()),
  );
  await ensureTripFlightDocs(firestore, tripId, legs, now);
  const keep = new Set(legs.map((leg) => leg.id));
  const stale = existing.docs
    .map((doc) => doc.id)
    .filter((id) => !keep.has(id));
  const removed = await Promise.all(
    stale.map((id) => removeFlightDocIfUnused(firestore, tripId, id)),
  );
  const count = removed.filter(Boolean).length;
  if (count > 0) logger.info('waypoint.flights.removed', { count });
};

/** Keeps one status document per flight leg a trip holds, created when a journey names a flight and removed once no journey does. */
export const trackWaypointFlights = onDocumentWritten(
  {
    document: 'apps/waypoint/trips/{tripId}/travelInfo/{travelId}',
    region: 'us-central1',
  },
  async (event) => {
    await reconcileTripFlights(getFirestore(), event.params.tripId, Date.now());
  },
);

/** Re-times the tracked flights when a trip's first day or time zone moves, since every leg's day and clock follow them. */
export const trackWaypointFlightsOnTrip = onDocumentUpdated(
  { document: 'apps/waypoint/trips/{tripId}', region: 'us-central1' },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (
      !before ||
      !after ||
      (before.startDate === after.startDate &&
        before.timezone === after.timezone)
    ) {
      return;
    }
    await reconcileTripFlights(getFirestore(), event.params.tripId, Date.now());
  },
);

export default trackWaypointFlights;
