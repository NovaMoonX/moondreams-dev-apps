import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import {
  updateHistory,
  type HistoryStore,
  type RawPoint,
} from './historyDays.js';

if (getApps().length === 0) {
  initializeApp();
}

const historyStore = (root: Reference): HistoryStore => ({
  readZone: async (uid) =>
    (await root.child(`waybi/history/${uid}/zone`).get()).val(),
  readCursor: async (uid) => {
    const v = (await root.child(`waybi/meta/historyCursor/${uid}`).get()).val();
    return typeof v === 'number' ? v : null;
  },
  writeCursor: async (uid, atMs) => {
    await root
      .child(`waybi/meta/historyCursor/${uid}`)
      .transaction(
        (now: unknown) =>
          typeof now === 'number' && now >= atMs ? undefined : atMs,
        undefined,
        false,
      );
  },
  firstPointAfter: async (uid, afterMs) => {
    // Point keys are 13-digit milliseconds, so key order is time order.
    const start = String(Math.max(0, afterMs + 1)).padStart(13, '0');
    const snap = await root
      .child(`waybi/points/${uid}`)
      .orderByKey()
      .startAt(start)
      .limitToFirst(1)
      .get();
    let found: number | null = null;
    snap.forEach((child) => {
      found = Number(child.key);
    });
    return found;
  },
  pointsBetween: async (uid, fromMs, toMs) => {
    const snap = await root
      .child(`waybi/points/${uid}`)
      .orderByKey()
      .startAt(String(Math.max(0, fromMs)).padStart(13, '0'))
      .endAt(String(toMs).padStart(13, '0'))
      .get();
    const out: Array<[number, RawPoint]> = [];
    snap.forEach((child) => {
      out.push([Number(child.key), child.val() as RawPoint]);
    });
    return out;
  },
  writeDay: async (uid, key, day) => {
    await root
      .child(`waybi/history/${uid}/days/${key}`)
      .transaction(
        (now: { zone?: unknown; throughKey?: unknown } | null) =>
          now !== null &&
          now.zone === day.zone &&
          typeof now.throughKey === 'number' &&
          now.throughKey > day.throughKey
            ? undefined
            : day,
        undefined,
        false,
      );
  },
  dayKeysBefore: async (uid, beforeKey) => {
    // Only the days past keeping are downloaded, not the 30 kept ones.
    const snap = await root
      .child(`waybi/history/${uid}/days`)
      .orderByKey()
      .endBefore(beforeKey)
      .get();
    const keys: string[] = [];
    snap.forEach((child) => {
      if (child.key) keys.push(child.key);
    });
    return keys;
  },
  removeDay: async (uid, key) => {
    await root.child(`waybi/history/${uid}/days/${key}`).remove();
  },
});

/**
 * Works out a person's days again whenever their phone uploads (each upload batch rewrites `waybi/live/{uid}` once),
 * or their time zone changes. No `retry`, as with the sharing triggers: a missed run is caught up by the next upload,
 * since the cursor only moves past points that were read.
 */
const OPTIONS = {
  region: 'us-central1',
  maxInstances: 20,
  timeoutSeconds: 120,
} as const;

async function run(root: Reference, uid: string): Promise<void> {
  const r = await updateHistory(historyStore(root), uid, Date.now());
  if (r.days.length > 0 || r.removed.length > 0) {
    logger.info('waybi.history.updated', {
      days: r.days.length,
      removed: r.removed.length,
    });
  }
}

export const updateWaybiHistoryOnUpload = onValueWritten(
  { ...OPTIONS, ref: '/waybi/live/{uid}' },
  async (event) => {
    if (!event.data.after.exists()) return;
    await run(event.data.after.ref.root, event.params.uid);
  },
);

export const updateWaybiHistoryOnZone = onValueWritten(
  { ...OPTIONS, ref: '/waybi/history/{uid}/zone' },
  async (event) => {
    if (
      !event.data.after.exists() ||
      event.data.before.val() === event.data.after.val()
    )
      return;
    // A new zone moves every midnight: the cursor is dropped so the kept days are worked out again in it.
    const root = event.data.after.ref.root;
    await root.child(`waybi/meta/historyCursor/${event.params.uid}`).remove();
    await root.child(`waybi/history/${event.params.uid}/days`).remove();
    await run(root, event.params.uid);
  },
);
