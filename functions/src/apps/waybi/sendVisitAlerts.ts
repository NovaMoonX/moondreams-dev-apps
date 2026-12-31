import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueCreated } from 'firebase-functions/v2/database';

import { mayHearAbout } from './blocks.js';
import { nameForOthers } from './invites.js';
import {
  byWording,
  planVisitAlert,
  readVisit,
  stalePlaceQuietPaths,
  staleQuietPaths,
  visitAgeMs,
  visitPush,
  type VisitAlertStore,
} from './visitAlerts.js';
import { arrivalsAnswerPath } from './arrivalsShared.js';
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
  arrivalsAnswer: async (uid) =>
    (await root.child(arrivalsAnswerPath(uid)).get()).val(),
  memberIds: async (cid) =>
    // Shallow would be lighter, but member records are small and a circle holds at most 50 people.
    keysOf((await root.child(`waybi/circles/${cid}/members`).get()).val()),
  quietUntil: async (uid, cid) => {
    const path = `waybi/visitQuiet/${uid}/${cid}`;
    const at = (await root.child(path).get()).val();
    // Past the latest an alert can be, it keeps nothing quiet: removed now rather than at the daily cleanup.
    if (staleQuietPaths({ [uid]: { [cid]: at } }, Date.now()).length > 0 && at !== null) {
      await root.child(path).remove();
      return null;
    }
    return at;
  },
  placeQuietUntil: async (uid, cid, pid) => {
    const path = `waybi/placeQuietEnded/${uid}/${cid}/${pid}`;
    const at = (await root.child(path).get()).val();
    if (at !== null && stalePlaceQuietPaths({ [uid]: { [cid]: { [pid]: at } } }, Date.now()).length > 0) {
      await root.child(path).remove();
      return null;
    }
    return at;
  },
  circlePlace: async (cid, pid) =>
    (await root.child(`waybi/circlePlaces/${cid}/${pid}`).get()).val(),
  isQuiet: async (uid, cid, pid) =>
    (await root.child(`waybi/placeQuiet/${uid}/${cid}/${pid}`).get()).val() ===
    true,
  alertChoice: async (viewer, owner, pid) =>
    (await root.child(`waybi/alertsFor/${viewer}/${owner}/${pid}`).get()).val(),
  unblocked: (owner, viewers) =>
    mayHearAbout(
      { read: async (path) => (await root.child(path).get()).val() },
      owner,
      viewers,
    ),
  visitsAfter: async (uid, visitId) => {
    // Read only for a late visit; a person records a few dozen visits a day, so 50 reaches well past 3 hours.
    const later = await root
      .child(`waybi/visits/${uid}`)
      .orderByKey()
      .startAfter(visitId)
      .limitToFirst(50)
      .get();
    return Object.values((later.val() as Record<string, unknown>) ?? {});
  },
  zoneOf: async (uid) =>
    (await root.child(`waybi/history/${uid}/zone`).get()).val(),
});

async function personName(uid: string): Promise<string> {
  try {
    const name =
      nameForOthers((await getAuth().getUser(uid)).displayName)?.split(
        ' ',
      )[0] ?? '';
    if (!name) logger.info('waybi.visitAlert.noName');
    return name;
  } catch (error) {
    logger.warn('waybi.visitAlert.nameFailed', { error: String(error) });
    return '';
  }
}

/**
 * Sends the arrive and leave alerts for a visit as soon as the phone records it (#1606, visits from #1707). Fires on
 * creation only, and the rules let a visit be written once, so a retried upload never alerts twice. A visit 30
 * minutes to 3 hours late still alerts, with its time; later than that, or once a later visit to the same place is
 * recorded, it doesn't (the visit stays in their day either way). No retry: a missed alert is better than a late one.
 */
export const sendWaybiVisitAlerts = onValueCreated(
  {
    region: 'us-central1',
    maxInstances: 20,
    timeoutSeconds: 60,
    ref: '/waybi/visits/{uid}/{visitId}',
  },
  async (event) => {
    const { uid, visitId } = event.params;
    const root = event.data.ref.root;
    const raw = event.data.val();
    const nowMs = Date.now();
    const plan = await planVisitAlert(
      visitStore(root),
      uid,
      visitId,
      raw,
      nowMs,
    );
    if (!plan.send) {
      logger.info('waybi.visitAlert.skipped', { reason: plan.reason, visitId });
      return;
    }
    const visit = readVisit(raw);
    if (!visit) return;
    // An event can be delivered twice; only the run that claims the visit first sends. Only functions read this.
    let first = false;
    await root
      .child(`waybi/meta/visitAlertsSent/${uid}/${visitId}`)
      .transaction(
        (now: unknown) => {
          first = now === null;
          return now === null ? Date.now() : now;
        },
        undefined,
        false,
      );
    if (!first) {
      logger.info('waybi.visitAlert.duplicate', { visitId });
      return;
    }
    const name = await personName(uid);
    const results = await Promise.all(
      byWording(plan.to).map(({ placeName, at, uids }) =>
        pushToWaybi(
          root,
          uids,
          visitPush(
            name,
            uid,
            visit,
            placeName,
            at,
            visitAgeMs(visit, nowMs),
          ),
        ),
      ),
    );
    const total = results.reduce(
      (t, r) => ({
        sent: t.sent + r.sent,
        failed: t.failed + r.failed,
        removed: t.removed + r.removed,
      }),
      { sent: 0, failed: 0, removed: 0 },
    );
    logger.info('waybi.visitAlert.sent', {
      visitId,
      people: plan.to.length,
      ...total,
    });
  },
);
