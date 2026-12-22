import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import { sendWaybiPush, type PushStore, type WaybiPush } from './waybiPush.js';

if (getApps().length === 0) {
  initializeApp();
}

/**
 * One phone belongs to one account: when an install's token is saved under a new account (someone signed out and
 * another signed in, and the sign-out couldn't remove it), the old account's row for that install goes, so the old
 * account's alerts stop reaching this phone. The owner of each install is kept at `waybi/meta/deviceOwners/{installId}`,
 * which only functions can read. No retry: the next save of the token runs it again.
 */
export const claimWaybiDevice = onValueWritten(
  {
    region: 'us-central1',
    maxInstances: 10,
    timeoutSeconds: 30,
    ref: '/waybi/devices/{uid}/{installId}',
  },
  async (event) => {
    const { uid, installId } = event.params;
    const root = event.data.after.ref.root;
    const owner = root.child(`waybi/meta/deviceOwners/${installId}`);
    if (!event.data.after.exists()) {
      await owner.transaction(
        (now: unknown) => (now === uid ? null : undefined),
        undefined,
        false,
      );
      return;
    }
    const before = (await owner.get()).val();
    await owner.set(uid);
    if (typeof before === 'string' && before !== uid) {
      await root.child(`waybi/devices/${before}/${installId}`).remove();
      logger.info('waybi.devices.moved', { installId });
    }
  },
);

const pushStore = (root: Reference): PushStore => ({
  devices: async (uid) =>
    (await root.child(`waybi/devices/${uid}`).get()).val(),
  removeDevice: async (uid, installId) => {
    await root.child(`waybi/devices/${uid}/${installId}`).remove();
  },
});

/** For Waybi's triggers: sends `push` to every phone of `uids` through FCM, on the database at `root`. */
export async function pushToWaybi(
  root: Reference,
  uids: string[],
  push: WaybiPush,
) {
  const messaging = getMessaging();
  const result = await sendWaybiPush(
    pushStore(root),
    async (tokens, p) => {
      const answer = await messaging.sendEachForMulticast({
        tokens,
        notification: { title: p.title, body: p.body },
        data: p.path ? { path: p.path } : {},
        android: {
          priority: 'high',
          ...(p.collapseKey ? { collapseKey: p.collapseKey } : {}),
        },
        apns: p.collapseKey
          ? { headers: { 'apns-collapse-id': p.collapseKey } }
          : undefined,
      });
      return answer.responses.map((r) => ({
        success: r.success,
        errorCode: r.error?.code,
      }));
    },
    uids,
    push,
  );
  if (result.failed > 0) logger.warn('waybi.push.failed', result);
  return result;
}
