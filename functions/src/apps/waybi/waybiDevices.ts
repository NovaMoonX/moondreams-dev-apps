import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { getMessaging, type MulticastMessage } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import {
  QUIET_CHANNEL,
  sendWaybiPush,
  type PushStore,
  type WaybiPush,
} from './waybiPush.js';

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
    // A transaction's first pass runs on the cached value (null in a fresh instance), so "leave it" returns the value
    // it was given, never undefined, which would end the transaction before it reached the server.
    if (!event.data.after.exists()) {
      await owner.transaction(
        (now: unknown) => (now === uid ? null : now),
        undefined,
        false,
      );
      return;
    }
    let previous: unknown = null;
    await owner.transaction(
      (now: unknown) => {
        previous = now;
        return uid;
      },
      undefined,
      false,
    );
    if (typeof previous === 'string' && previous !== uid) {
      await root.child(`waybi/devices/${previous}/${installId}`).remove();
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

/**
 * For Waybi's functions: sends `push` to every phone of `uids` through FCM, on the database at `root`. `rehearse` runs
 * all of it as FCM's own dry run, so the result is a send's and no phone gets anything (blocks.ts).
 */
export async function pushToWaybi(
  root: Reference,
  uids: string[],
  push: WaybiPush,
  { rehearse = false }: { rehearse?: boolean } = {},
) {
  const messaging = getMessaging();
  const result = await sendWaybiPush(
    pushStore(root),
    async (tokens, p) => {
      const message: MulticastMessage = {
        tokens,
        notification: { title: p.title, body: p.body },
        data: p.path ? { path: p.path } : {},
        // An alert that couldn't reach the phone in time is dropped rather than shown late.
        android: {
          priority: 'high',
          ttl: p.ttlSeconds * 1000,
          ...(p.collapseKey ? { collapseKey: p.collapseKey } : {}),
          ...(p.quiet || p.tag
            ? {
                notification: {
                  ...(p.quiet ? { channelId: QUIET_CHANNEL } : {}),
                  ...(p.tag ? { tag: p.tag } : {}),
                },
              }
            : {}),
        },
        apns: {
          headers: {
            'apns-expiration': String(
              Math.floor(Date.now() / 1000) + p.ttlSeconds,
            ),
            ...(p.collapseKey ? { 'apns-collapse-id': p.collapseKey } : {}),
          },
          // Passive: added to the list without lighting up the screen.
          ...(p.quiet
            ? { payload: { aps: { 'interruption-level': 'passive' } } }
            : {}),
        },
      };
      const answer = await messaging.sendEachForMulticast(message, rehearse);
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
