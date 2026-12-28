// Waybi's push messages to phones (#1606): each signed-in phone keeps its FCM token at `waybi/devices/{uid}/{installId}`
// (native/waybi/src/lib/notifications/deviceToken.ts), apart from the web apps' tokens in Firestore `userDevices`, so a
// Waybi alert never reaches a browser and another app's never reaches Waybi. Pure, with a store and a sender, so
// scripts/checks/waybiPush.ts runs it without Firebase.
//
// What a message says and who gets it is the caller's: an alert about a visit (#1606, with the places lane's visit
// events), Ask to check in (#1679). Every caller passes plain words and a screen path; this file only delivers.

import { DEAD_TOKEN_CODES } from '../../notifications/sendPush.js';

export type WaybiPush = {
  title: string;
  body: string;
  /** The app screen a tap opens, such as `/person/abc`. Only an in-app path; anything else is dropped. */
  path?: string;
  /** Messages with the same key replace each other on the phone, such as one per person and place. ASCII, ≤ 64. */
  collapseKey?: string;
  /** How long FCM keeps trying a phone that's off before dropping the message. Default an hour, at most 4 weeks. */
  ttlSeconds?: number;
  /**
   * Extra data the app reads without a tap, such as Look now's wake (#1784). Short ASCII keys and string values only,
   * at most 5; `path` is the tap's own and never taken from here.
   */
  data?: Record<string, string>;
};

/** A push after cleaning: words cut, tap and key checked, a lifetime always set. */
export type CleanPush = Omit<WaybiPush, 'ttlSeconds'> & { ttlSeconds: number };

export type WaybiDevice = {
  uid: string;
  installId: string;
  token: string;
  platform: 'android' | 'ios';
  /** The phone's Waybi version, as it saved it (lib/notifications/deviceToken.ts); null before 0.1.7. */
  appVersion: string | null;
};

export type PushStore = {
  devices(uid: string): Promise<Record<string, unknown> | null>;
  removeDevice(uid: string, installId: string): Promise<void>;
};

export type SendResult = { success: boolean; errorCode?: string };

export type PushSender = (
  tokens: string[],
  push: CleanPush,
) => Promise<SendResult[]>;

export const MAX_TITLE = 80;
export const MAX_BODY = 240;
export const DEFAULT_TTL_SECONDS = 60 * 60;
const MAX_TTL_SECONDS = 28 * 24 * 60 * 60;

/** An in-app path the app's router can open, or null: a push never opens a web address. */
export function appPath(path: unknown): string | null {
  return typeof path === 'string' &&
    /^\/[A-Za-z0-9/_\-[\]?=&.]{0,200}$/.test(path) &&
    !path.includes('//')
    ? path
    : null;
}

/** The devices kept under one account, skipping any row that isn't a usable token. */
export function readDevices(
  uid: string,
  rows: Record<string, unknown> | null,
): WaybiDevice[] {
  if (rows === null || typeof rows !== 'object') return [];
  return Object.entries(rows).flatMap(([installId, row]): WaybiDevice[] => {
    const r = row as { token?: unknown; platform?: unknown; appVersion?: unknown } | null;
    if (typeof r?.token !== 'string' || r.token.length === 0) return [];
    if (r.platform !== 'android' && r.platform !== 'ios') return [];
    const appVersion = typeof r.appVersion === 'string' ? r.appVersion : null;
    return [{ uid, installId, token: r.token, platform: r.platform, appVersion }];
  });
}

/** Data FCM and APNs both carry: keys of letters only, values up to 200 characters, at most 5 pairs. */
export function cleanData(
  data: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!data) return undefined;
  const kept = Object.entries(data)
    .filter(
      ([k, v]) =>
        /^[a-z][A-Za-z]{0,30}$/.test(k) &&
        k !== 'path' &&
        typeof v === 'string' &&
        v.length <= 200,
    )
    .slice(0, 5);
  return kept.length === 0 ? undefined : Object.fromEntries(kept);
}

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** A collapse key APNs and FCM both take: letters, digits and - _ . : only, at most 64. */
const cleanKey = (key: string | undefined) =>
  key && /^[A-Za-z0-9._:-]{1,64}$/.test(key) ? key : undefined;

export function cleanPush(push: WaybiPush): CleanPush {
  const path = appPath(push.path);
  const key = cleanKey(push.collapseKey);
  const data = cleanData(push.data);
  const ttl = push.ttlSeconds ?? DEFAULT_TTL_SECONDS;
  return {
    title: clip(push.title.trim(), MAX_TITLE),
    body: clip(push.body.trim(), MAX_BODY),
    ...(path ? { path } : {}),
    ...(key ? { collapseKey: key } : {}),
    ...(data ? { data } : {}),
    ttlSeconds: Number.isFinite(ttl)
      ? Math.min(Math.max(0, Math.floor(ttl)), MAX_TTL_SECONDS)
      : DEFAULT_TTL_SECONDS,
  };
}

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

type Outcome = { device: WaybiDevice; result: SendResult | undefined };

/**
 * Sends one push to every phone of every listed account, once per phone even when an account is listed twice, and
 * takes off any phone FCM says will never work again. Another failure (FCM busy) leaves the phone for next time.
 */
export async function sendWaybiPush(
  store: PushStore,
  send: PushSender,
  uids: string[],
  push: WaybiPush,
): Promise<{ sent: number; failed: number; removed: number }> {
  const clean = cleanPush(push);
  const none = { sent: 0, failed: 0, removed: 0 };
  if (clean.title.length === 0) return none;
  const perAccount = await Promise.all(
    [...new Set(uids)].map(async (uid) =>
      readDevices(uid, await store.devices(uid)),
    ),
  );
  const devices = [
    ...new Map(perAccount.flat().map((d) => [d.token, d])).values(),
  ];
  if (devices.length === 0) return none;
  // FCM takes at most 500 tokens a call.
  const outcomes = (
    await Promise.all(
      chunks(devices, 500).map(async (batch) => {
        const results = await send(
          batch.map((d) => d.token),
          clean,
        );
        return batch.map((device, k): Outcome => ({
          device,
          result: results[k],
        }));
      }),
    )
  ).flat();
  const dead = outcomes.filter(
    ({ result }) =>
      !result?.success &&
      result?.errorCode !== undefined &&
      DEAD_TOKEN_CODES.includes(result.errorCode),
  );
  await Promise.all(
    dead.map(({ device }) => store.removeDevice(device.uid, device.installId)),
  );
  const sent = outcomes.filter(({ result }) => result?.success).length;
  return { sent, failed: outcomes.length - sent, removed: dead.length };
}
