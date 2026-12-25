import { getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueCreated, onValueWritten } from 'firebase-functions/v2/database';

import { planPlaceNow, stillShared, type PlaceNowStore } from './placeNow.js';
import { visitStore } from './sendVisitAlerts.js';

if (getApps().length === 0) {
  initializeApp();
}

/** Keeps `waybi/placeNow/{cid}/{uid}` from each visit as it's recorded (see placeNow.ts). */
export const keepWaybiPlaceNow = onValueCreated(
  {
    region: 'us-central1',
    maxInstances: 20,
    timeoutSeconds: 60,
    ref: '/waybi/visits/{uid}/{visitId}',
  },
  async (event) => {
    const { uid, visitId } = event.params;
    const root = getDatabase().ref();
    const store: PlaceNowStore = {
      ...visitStore(root),
      placeNow: async (cid, who) =>
        (await root.child(`waybi/placeNow/${cid}/${who}`).get()).val(),
    };
    const writes = await planPlaceNow(
      store,
      uid,
      visitId,
      event.data.val(),
      Date.now(),
    );
    const update = Object.fromEntries(
      Object.entries(writes).map(([cid, value]) => [
        `waybi/placeNow/${cid}/${uid}`,
        value,
      ]),
    );
    if (Object.keys(update).length === 0) return;
    await root.update(update);
    logger.info('waybi.placeNow.kept', { circles: Object.keys(update).length });
  },
);

/** A break, going to Nothing, leaving the circle or deleting the account removes where the person is from that circle. */
export const dropWaybiPlaceNow = onValueWritten(
  {
    region: 'us-central1',
    maxInstances: 20,
    timeoutSeconds: 60,
    ref: '/waybi/circles/{cid}/members/{uid}',
  },
  async (event) => {
    const { cid, uid } = event.params;
    if (stillShared(event.data.after.val(), Date.now())) return;
    await getDatabase().ref(`waybi/placeNow/${cid}/${uid}`).remove();
  },
);
