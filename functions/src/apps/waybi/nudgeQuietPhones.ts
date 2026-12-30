import { getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase, type Reference } from 'firebase-admin/database';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import {
  isSharing,
  planQuiet,
  QUIET_FROM_VERSION,
  quietPush,
  quietReady,
  type QuietState,
  showsSpot,
  versionAtLeast,
} from './quietPhones.js';
import { markJobDone } from './jobRunsDone.js';
import { pushToWaybi } from './waybiDevices.js';
import { readDevices } from './waybiPush.js';

if (getApps().length === 0) {
  initializeApp();
}

const keysOf = (value: unknown) => (value && typeof value === 'object' ? Object.keys(value) : []);

/** One sharer: works out the plan from what the database holds, then carries it out. */
async function checkOne(root: Reference, uid: string, live: unknown, nowMs: number) {
  const record = live as { atMs?: unknown; stopped?: unknown; saverAtMs?: unknown } | null;
  const spot =
    record && typeof record.atMs === 'number'
      ? {
          atMs: record.atMs,
          stopped: typeof record.stopped === 'string' ? record.stopped : null,
          saverAtMs: typeof record.saverAtMs === 'number' ? record.saverAtMs : null,
        }
      : null;
  const [circles, direct, devicesRaw, setting, stateRaw, deletion, zoneRaw] = await Promise.all([
    root.child(`waybi/userCircles/${uid}`).get(),
    root.child(`waybi/direct/${uid}`).get(),
    root.child(`waybi/devices/${uid}`).get(),
    root.child(`waybi/settings/${uid}/quietAlerts`).get(),
    root.child(`waybi/quietPhones/${uid}`).get(),
    root.child(`waybi/deletions/${uid}`).get(),
    // Already saved by the app for day history (native/waybi/src/history/timeZone.ts); nothing new is kept.
    root.child(`waybi/history/${uid}/zone`).get(),
  ]);
  const members = await Promise.all(
    keysOf(circles.val()).map(async (cid) => (await root.child(`waybi/circles/${cid}/members/${uid}`).get()).val()),
  );
  const directUntils = Object.values((direct.val() ?? {}) as Record<string, { until?: unknown }>).map((d) => d?.until);
  const devices = readDevices(uid, devicesRaw.val());
  // Only an Android phone on a version that answers the silent check is sent it, or counted as quiet: a phone on 0.1.6
  // can't answer, so its owner would be notified for nothing (Nova, Dec 28: "Yes to all").
  const answering = devices.filter((d) => d.platform === 'ios' || versionAtLeast(d.appVersion));
  const state = stateRaw.val() as QuietState | null;
  // When a phone said it notified its person that power saving paused sharing (`powerSaveAt` on its device row).
  // Only the person and our server read it; the phone clears it with its next spot sent with power saving off.
  const announcedAt = Object.values((devicesRaw.val() ?? {}) as Record<string, { powerSaveAt?: unknown } | null>).reduce<
    number | null
  >((at, row) => (typeof row?.powerSaveAt === 'number' && row.powerSaveAt > (at ?? 0) ? row.powerSaveAt : at), null);
  const plan = planQuiet({
    nowMs,
    spot,
    sharing: isSharing(members, directUntils, nowMs, deletion.exists()),
    platforms: answering.map((d) => d.platform),
    allPlatforms: devices.map((d) => d.platform),
    alertsOn: setting.val() !== false,
    announcedAt,
    zone: typeof zoneRaw.val() === 'string' ? (zoneRaw.val() as string) : null,
    state: state && typeof state.spotAt === 'number' ? state : null,
  });
  if (plan.silent) {
    const tokens = answering.filter((d) => d.platform === 'android').map((d) => d.token);
    // Data only: Android wakes Waybi for it and may let it start its tracking service. Nothing shows. The first is high
    // priority; the retries are normal, sent every hour for a day, each kept for an hour, so they keep a
    // longer life to wait for that.
    const priority = plan.priority ?? 'high';
    const answer = await getMessaging().sendEachForMulticast({
      tokens,
      data: { kind: 'waybi-quiet-check' },
      android: { priority, ttl: (priority === 'high' ? 15 : 60) * 60 * 1000, collapseKey: 'waybi-quiet-check' },
    });
    logger.info('waybi.quiet.silent', { priority, sent: answer.successCount, failed: answer.failureCount });
  }
  if (plan.notify) {
    await pushToWaybi(root, [uid], quietPush(plan.notify, showsSpot(members, directUntils, nowMs)));
    logger.info('waybi.quiet.notified', { kind: plan.notify, count: plan.next?.notified ?? 0 });
  }
  const ref = root.child(`waybi/quietPhones/${uid}`);
  if (plan.next === null) {
    if (state !== null) await ref.remove();
  } else if (JSON.stringify(plan.next) !== JSON.stringify(state)) {
    await ref.set(plan.next);
  }
}

/**
 * Every 15 minutes: a silent push to a sharer's quiet phone, sent again now and then while it stays quiet, and a
 * notification only if no spot follows (quietPhones.ts).
 */
export const nudgeQuietWaybiPhones = onSchedule(
  { schedule: 'every 15 minutes', region: 'us-central1', timeoutSeconds: 300 },
  async () => {
    // Off until Android phones are asked for the version that answers the silent push (quietReady).
    const gate = await getFirestore().collection('appConfig').doc('waybi').get();
    const nowMs = Date.now();
    const androidVersion = gate.get('androidVersion');
    const at = gate.get('androidVersionAt');
    // A release on a Play track with a review asks phones through androidPlayVersion instead (publishGate.ts).
    if (!quietReady(androidVersion, at, nowMs) && !quietReady(gate.get('androidPlayVersion'), at, nowMs)) {
      logger.info('waybi.quiet.waiting', { androidVersion: String(androidVersion), from: QUIET_FROM_VERSION });
      // Waiting for phones that answer the silent push is this job working as meant.
      await markJobDone('nudgeQuietWaybiPhones');
      return;
    }
    const root = getDatabase().ref();
    const [lives, kept] = await Promise.all([root.child('waybi/live').get(), root.child('waybi/quietPhones').get()]);
    const all = (lives.val() ?? {}) as Record<string, unknown>;
    // A person whose spot record is gone still has their kept state cleared.
    const uids = [...new Set([...Object.keys(all), ...keysOf(kept.val())])];
    let failed = 0;
    for (const uid of uids) {
      try {
        await checkOne(root, uid, all[uid] ?? null, nowMs);
      } catch (error) {
        failed += 1;
        logger.warn('waybi.quiet.failed', { error: String(error) });
      }
    }
    logger.info('waybi.quiet.checked', { people: uids.length, failed });
    if (failed === 0) await markJobDone('nudgeQuietWaybiPhones');
  },
);
