import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueCreated } from 'firebase-functions/v2/database';

import {
  planVisitAlert,
  readVisit,
  visitPush,
  type VisitAlertStore,
} from './visitAlerts.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const keysOf = (value: unknown) =>
  value && typeof value === 'object' ? Object.keys(value) : [];

const visitStore = (root: Reference): VisitAlertStore => ({
  circlesOf: async (uid) =>
    keysOf((await root.child(`waybi/userCircles/${uid}`).get()).val()),
  member: async (cid, uid) =>
    (await root.child(`waybi/circles/${cid}/members/${uid}`).get()).val(),
  memberIds: async (cid) =>
    // Shallow would be lighter, but member records are small and a circle holds at most 50 people.
    keysOf((await root.child(`waybi/circles/${cid}/members`).get()).val()),
  circlePlace: async (cid, pid) =>
    (await root.child(`waybi/circlePlaces/${cid}/${pid}`).get()).val(),
  isQuiet: async (uid, cid, pid) =>
    (await root.child(`waybi/placeQuiet/${uid}/${cid}/${pid}`).get()).val() ===
    true,
  alertChoice: async (viewer, owner, pid) =>
    (await root.child(`waybi/alertsFor/${viewer}/${owner}/${pid}`).get()).val(),
});

async function personName(uid: string): Promise<string> {
  try {
    return (await getAuth().getUser(uid)).displayName?.split(' ')[0] ?? '';
  } catch {
    return '';
  }
}

/**
 * Sends the arrive and leave alerts for a visit as soon as the phone records it (#1606, visits from #1707). Fires on
 * creation only, and the rules let a visit be written once, so a retried upload never alerts twice. No retry: a
 * missed alert is better than a late one.
 */
export const sendWaybiVisitAlerts = onValueCreated(
  {
    region: 'us-central1',
    maxInstances: 20,
    timeoutSeconds: 60,
    ref: '/waybi/visits/{uid}/{visitId}',
  },
  async (event) => {
    const { uid } = event.params;
    const root = event.data.ref.root;
    const raw = event.data.val();
    const plan = await planVisitAlert(visitStore(root), uid, raw, Date.now());
    if (!plan.send) {
      logger.info('waybi.visitAlert.skipped', { reason: plan.reason });
      return;
    }
    const visit = readVisit(raw);
    if (!visit) return;
    const result = await pushToWaybi(
      root,
      plan.to,
      visitPush(await personName(uid), uid, visit, plan.placeName),
    );
    logger.info('waybi.visitAlert.sent', { people: plan.to.length, ...result });
  },
);
