import { getApps, initializeApp } from 'firebase-admin/app';
import type { Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';

import { readBreaks } from './breakIntervals.js';
import {
  reshareAfterBreak,
  reshareFromStart,
  updateHistory,
  type HistoryStore,
  type RawPoint,
  type StoredDay,
} from './historyDays.js';
import { isDayChoice } from './sharingGrants.js';
import { readClockMarks } from './phoneClock.js';

if (getApps().length === 0) {
  initializeApp();
}

// The database drops nulls and empty lists, so a stored day comes back without an open stop's `toMs` or with no
// `entries` at all: both are put back as the day was written.
function readStored(value: unknown): StoredDay | null {
  if (typeof value !== 'object' || value === null) return null;
  const day = value as Record<string, unknown>;
  if (
    typeof day.zone !== 'string' ||
    typeof day.computedAt !== 'number' ||
    typeof day.throughKey !== 'number'
  )
    return null;
  const raw = day.entries;
  const list =
    typeof raw === 'object' && raw !== null ? Object.values(raw) : [];
  const entries = list.flatMap((entry): StoredDay['entries'] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const e = entry as Record<string, unknown>;
    if (typeof e.fromMs !== 'number') return [];
    if (
      e.kind === 'stop' &&
      typeof e.lat === 'number' &&
      typeof e.lon === 'number'
    )
      return [
        {
          kind: 'stop',
          lat: e.lat,
          lon: e.lon,
          fromMs: e.fromMs,
          toMs: typeof e.toMs === 'number' ? e.toMs : null,
        },
      ];
    if (typeof e.toMs !== 'number') return [];
    if (e.kind === 'trip')
      return [
        {
          kind: 'trip',
          fromMs: e.fromMs,
          toMs: e.toMs,
          distanceM: typeof e.distanceM === 'number' ? e.distanceM : 0,
          ongoing: e.ongoing === true,
        },
      ];
    return e.kind === 'unknown'
      ? [{ kind: 'unknown', fromMs: e.fromMs, toMs: e.toMs }]
      : [];
  });
  return {
    zone: day.zone,
    entries,
    computedAt: day.computedAt,
    throughKey: day.throughKey,
  };
}

// Writes a day unless one in the same zone was worked out from newer points (concurrent runs).
const writeGuarded = async (at: Reference, day: StoredDay) => {
  await at.transaction(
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
};

// Only the days past keeping are downloaded, not the 30 kept ones.
const keysBefore = async (at: Reference, beforeKey: string) => {
  const snap = await at.orderByKey().endBefore(beforeKey).get();
  const keys: string[] = [];
  snap.forEach((child) => {
    if (child.key) keys.push(child.key);
  });
  return keys;
};

export const historyStore = (root: Reference): HistoryStore => ({
  readZone: async (uid) =>
    (await root.child(`waybi/history/${uid}/zone`).get()).val(),
  readClock: async (uid) =>
    readClockMarks((await root.child(`waybi/clock/${uid}`).get()).val()),
  removeClockBefore: async (uid, beforeMs) => {
    const old = await root
      .child(`waybi/clock/${uid}`)
      .orderByKey()
      .endAt(String(beforeMs))
      .get();
    const gone: Record<string, null> = {};
    old.forEach((child) => {
      if (child.key !== null) gone[child.key] = null;
    });
    if (Object.keys(gone).length > 0)
      await root.child(`waybi/clock/${uid}`).update(gone);
  },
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
  writeDay: async (uid, key, day) =>
    writeGuarded(root.child(`waybi/history/${uid}/days/${key}`), day),
  dayKeysBefore: async (uid, beforeKey) =>
    keysBefore(root.child(`waybi/history/${uid}/days`), beforeKey),
  removeDay: async (uid, key) => {
    await root.child(`waybi/history/${uid}/days/${key}`).remove();
  },
  readStoredDay: async (uid, key) =>
    readStored(
      (await root.child(`waybi/history/${uid}/days/${key}`).get()).val(),
    ),
  readBreaks: async (uid) =>
    readBreaks((await root.child(`waybi/breaks/${uid}`).get()).val()),
  removeBreak: async (uid, cid, startMs) => {
    await root.child(`waybi/breaks/${uid}/${cid}/${startMs}`).remove();
  },
  writeSharedDay: async (uid, key, day) =>
    writeGuarded(root.child(`waybi/historyShared/${uid}/days/${key}`), day),
  sharedDayKeysBefore: async (uid, beforeKey) =>
    keysBefore(root.child(`waybi/historyShared/${uid}/days`), beforeKey),
  removeSharedDay: async (uid, key) => {
    await root.child(`waybi/historyShared/${uid}/days/${key}`).remove();
  },
  readShareStart: async (uid) => {
    const start = (await root.child(`waybi/historyStart/${uid}`).get()).val();
    return isDayChoice(start) ? (start as { day: string }).day : null;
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
    await root.child(`waybi/historyShared/${event.params.uid}/days`).remove();
    await run(root, event.params.uid);
  },
);

/**
 * A break started, moved or ended (the sharing trigger writes `waybi/breaks`): the shared copy of each day it touches
 * is cut again, so what others read never shows that time. A break removed as past keeping changes no kept day.
 */
export const shareWaybiHistoryOnBreak = onValueWritten(
  { ...OPTIONS, ref: '/waybi/breaks/{uid}/{cid}/{startMs}' },
  async (event) => {
    const fromMs = Number(event.params.startMs);
    const ends = [event.data.before.val(), event.data.after.val()].filter(
      (end): end is number => typeof end === 'number',
    );
    if (
      !event.data.after.exists() ||
      !Number.isFinite(fromMs) ||
      ends.length === 0
    )
      return;
    const days = await reshareAfterBreak(
      historyStore(event.data.after.ref.root),
      event.params.uid,
      fromMs,
      Math.max(...ends),
      Date.now(),
    );
    if (days.length > 0)
      logger.info('waybi.history.reshared', { days: days.length });
  },
);

/**
 * After the person first says yes to sharing their day, or takes it back (`waybi/historyStart/{uid}`): shares their
 * kept days from that day on, or removes the shared copy. Their grants move in syncSharing.ts.
 */
export const reshareWaybiHistoryOnStart = onValueWritten(
  { ...OPTIONS, ref: '/waybi/historyStart/{uid}' },
  async (event) => {
    const days = await reshareFromStart(
      historyStore(event.data.after.ref.root),
      event.params.uid,
      Date.now(),
    );
    logger.info('waybi.history.shareStart', { days: days.length });
  },
);
