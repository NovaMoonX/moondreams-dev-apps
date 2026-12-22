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
  /** Messages with the same key replace each other on the phone, such as one per person and place. */
  collapseKey?: string;
};

export type WaybiDevice = {
  uid: string;
  installId: string;
  token: string;
  platform: 'android' | 'ios';
};

export type PushStore = {
  devices(uid: string): Promise<Record<string, unknown> | null>;
  removeDevice(uid: string, installId: string): Promise<void>;
};

export type SendResult = { success: boolean; errorCode?: string };

export type PushSender = (
  tokens: string[],
  push: WaybiPush,
) => Promise<SendResult[]>;

export const MAX_TITLE = 80;
export const MAX_BODY = 240;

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
  const out: WaybiDevice[] = [];
  for (const [installId, row] of Object.entries(rows)) {
    const r = row as { token?: unknown; platform?: unknown } | null;
    if (typeof r?.token !== 'string' || r.token.length === 0) continue;
    if (r.platform !== 'android' && r.platform !== 'ios') continue;
    out.push({ uid, installId, token: r.token, platform: r.platform });
  }
  return out;
}

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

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
  const clean: WaybiPush = {
    title: clip(push.title.trim(), MAX_TITLE),
    body: clip(push.body.trim(), MAX_BODY),
    ...(appPath(push.path) ? { path: push.path } : {}),
    ...(push.collapseKey ? { collapseKey: push.collapseKey.slice(0, 64) } : {}),
  };
  if (clean.title.length === 0) return { sent: 0, failed: 0, removed: 0 };
  const devices: WaybiDevice[] = [];
  const seen = new Set<string>();
  for (const uid of new Set(uids)) {
    for (const d of readDevices(uid, await store.devices(uid))) {
      if (seen.has(d.token)) continue;
      seen.add(d.token);
      devices.push(d);
    }
  }
  if (devices.length === 0) return { sent: 0, failed: 0, removed: 0 };
  let sent = 0;
  let failed = 0;
  let removed = 0;
  // FCM takes at most 500 tokens a call.
  for (let i = 0; i < devices.length; i += 500) {
    const batch = devices.slice(i, i + 500);
    const results = await send(
      batch.map((d) => d.token),
      clean,
    );
    for (const [k, d] of batch.entries()) {
      const r = results[k];
      if (r?.success) {
        sent += 1;
        continue;
      }
      failed += 1;
      if (r?.errorCode && DEAD_TOKEN_CODES.includes(r.errorCode)) {
        await store.removeDevice(d.uid, d.installId);
        removed += 1;
      }
    }
  }
  return { sent, failed, removed };
}
