import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Messaging, SendResponse } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';

export const APP_ORIGIN = 'https://apps.moondreams.dev';

/** An absolute URL on the app's own origin for a path-and-query, else null: a notification never opens another site. */
export function toAppUrl(path: unknown): string | null {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    return null;
  }

  try {
    const url = new URL(path, APP_ORIGIN);
    return url.origin === APP_ORIGIN ? url.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeUids(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((uid): uid is string => typeof uid === 'string');
}

export interface PushContent {
  title: string;
  body: string;
  /** Absolute, on the app's own origin: what a tap opens. */
  url: string;
  /** How long from now it still matters: a phone that is off or offline for longer never gets it. */
  usefulForMs: number;
  /** Shows it in the page when the site is in front, where the browser shows no notification; for a push with no other sign on screen. */
  isShownInPage?: boolean;
}

// FCM keeps a message for four weeks unless told otherwise, and refuses a longer time.
const MAX_PUSH_TTL_SECONDS = 28 * 24 * 60 * 60;

/** The whole seconds FCM keeps trying a push for, rounded up. Never zero, which would mean "now or never". */
export function toPushTtlSeconds(usefulForMs: number): number {
  return Math.min(
    MAX_PUSH_TTL_SECONDS,
    Math.max(1, Math.ceil(usefulForMs / 1000)),
  );
}

/** The error codes with which FCM says a device token will never work again: the app was removed, the browser's permission was withdrawn or the token was replaced. */
export const DEAD_TOKEN_CODES = [
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
];

export interface DeviceToken {
  uid: string;
  token: string;
}

/** The devices FCM reported as gone, from the answers `sendEachForMulticast` gives in the order the tokens were sent. Any other failure (a busy service, a bad message) leaves a token alone. */
export function getDeadTokens(
  devices: DeviceToken[],
  responses: Pick<SendResponse, 'success' | 'error'>[],
): DeviceToken[] {
  return devices.filter((_, index) => {
    const code = responses[index]?.error?.code;
    return code !== undefined && DEAD_TOKEN_CODES.includes(code);
  });
}

/** Takes dead tokens off the people they were registered under, so the next push doesn't try them and a device that is no longer theirs stops receiving the person's notifications. Never throws: a failed clean-up only leaves them for the next run. */
async function removeDeadTokens(
  firestore: Firestore,
  dead: DeviceToken[],
): Promise<void> {
  const byUid = dead.reduce<Map<string, string[]>>(
    (groups, { uid, token }) =>
      groups.set(uid, [...(groups.get(uid) ?? []), token]),
    new Map(),
  );

  await Promise.all(
    [...byUid].flatMap(([uid, tokens]) =>
      [`userDevices/${uid}`, `users/${uid}`].map((path) =>
        firestore
          .doc(path)
          .update({ fcmTokens: FieldValue.arrayRemove(...tokens) })
          .catch((error) => {
            if (error?.code === 5) return;
            logger.error('Removing dead device tokens failed', { error });
          }),
      ),
    ),
  );
}

export interface PushReport {
  /** Devices addressed. */
  devices: number;
  /** Devices the push service accepted it for. */
  reached: number;
  /** Every device that was still good failed; nothing reached the person, and trying again can help. */
  isFailure: boolean;
}

/** Sends one push to every device registered under the given people (`userDevices/{uid}.fcmTokens`, plus the legacy `users/{uid}.fcmTokens` until it is emptied) and reports how it went. Dead tokens are removed and don't count as a failure; zero devices is a success with nothing to retry. */
export async function sendPushReport(
  firestore: Firestore,
  messaging: Messaging,
  uids: string[],
  content: PushContent,
): Promise<PushReport> {
  const snapshots = await Promise.all(
    uids.map((uid) =>
      Promise.all([
        firestore.doc(`userDevices/${uid}`).get(),
        firestore.doc(`users/${uid}`).get(),
      ]),
    ),
  );
  const devices = snapshots.flatMap(([current, legacy], index) =>
    [
      ...new Set([
        ...normalizeUids(current.data()?.fcmTokens),
        ...normalizeUids(legacy.data()?.fcmTokens),
      ]),
    ].map((token) => ({ uid: uids[index], token })),
  );

  if (devices.length === 0) {
    return { devices: 0, reached: 0, isFailure: false };
  }

  const { responses } = await messaging.sendEachForMulticast({
    tokens: devices.map((device) => device.token),
    notification: { title: content.title, body: content.body },
    ...(content.isShownInPage ? { data: { showInPage: 'true' } } : {}),
    webpush: {
      headers: { TTL: String(toPushTtlSeconds(content.usefulForMs)) },
      fcmOptions: { link: content.url },
    },
  });
  const dead = getDeadTokens(devices, responses);

  if (dead.length > 0) {
    logger.info('Removing device tokens FCM no longer accepts', {
      count: dead.length,
    });
    await removeDeadTokens(firestore, dead);
  }

  const refusals = responses.flatMap(({ error }) =>
    error && !DEAD_TOKEN_CODES.includes(error.code) ? [error.code] : [],
  );
  if (refusals.length > 0) {
    logger.warn('Push not accepted for some devices', { codes: refusals });
  }

  const isFailure =
    dead.length < devices.length &&
    devices.every(
      (device, index) => dead.includes(device) || !responses[index]?.success,
    );
  return {
    devices: devices.length,
    reached: responses.filter(({ success }) => success).length,
    isFailure,
  };
}

/** Sends one push to every device registered under the given people (`userDevices/{uid}.fcmTokens`) and returns how many devices it addressed. The one sender both scheduled functions use. */
export async function sendPushToUsers(
  firestore: Firestore,
  messaging: Messaging,
  uids: string[],
  content: PushContent,
): Promise<number> {
  return (await sendPushReport(firestore, messaging, uids, content)).devices;
}
