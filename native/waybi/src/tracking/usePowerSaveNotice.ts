import { getApp } from '@react-native-firebase/app';
import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { getId, getInstallations } from '@react-native-firebase/installations';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { BREAK_TILL_BACK } from '@/data/breakTimes';
import {
  type CircleMember,
  watchMyCircleIds,
  watchMyDirectShares,
  watchMyMembership,
} from '@/data/sharing';

import {
  isTrackingAvailable,
  savePowerSaveNotice,
  setDevicePath,
  setSharingWindow,
  setWhoSees,
} from '../../modules/waybi-tracking';
import { sharingWindow, whoSees } from './sharingWindow';

/**
 * Keeps the phone told when the person shares with someone, so its quiet power-saving notification (Dec 29,
 * PowerSaveNotice.kt) never shows to someone Hidden everywhere or on a break everywhere, and what people see of them,
 * so the always-on notification says what's true now (docs/waybi/notifications.md). Kept on this phone only. Reads only the person's own
 * records: their circle list, their own member record in each, and their one-to-one shares. Android only.
 */
export function usePowerSaveNotice(uid: string | null): void {
  const [cids, setCids] = useState<string[] | null>(null);
  const [mine, setMine] = useState<Record<string, CircleMember | null>>({});
  const [untils, setUntils] = useState<number[] | null>(null);
  const [tick, setTick] = useState(0);
  const on = Platform.OS === 'android' && isTrackingAvailable && uid !== null;

  useEffect(() => {
    if (!on || uid === null) return;
    const fail = (error: Error) =>
      console.warn(
        'Could not read sharing for the power saving notification',
        error,
      );
    const stopIds = watchMyCircleIds(uid, setCids, fail);
    const stopShares = watchMyDirectShares(
      uid,
      (shares) => setUntils(shares.map((s) => s.until)),
      fail,
    );
    return () => {
      stopIds();
      stopShares();
    };
  }, [on, uid]);

  // This phone's row in `waybi/devices` (src/lib/notifications/deviceToken.ts), where tracking marks that it already
  // notified its person, so the server skips its next "quiet" notification (Nova's yes, Dec 29).
  useEffect(() => {
    if (!on) return;
    if (uid === null) {
      setDevicePath(null);
      return;
    }
    let live = true;
    getId(getInstallations(getApp()))
      .then((id) => {
        if (live) setDevicePath(`waybi/devices/${uid}/${id}`);
      })
      .catch((error) => console.warn('Could not read this phone\'s install id for power saving', error));
    return () => {
      live = false;
    };
  }, [on, uid]);

  // "Tell me right away" (`waybi/settings/{uid}/stopAlerts`, only the person and our server read it; missing means on).
  // Its row and rule come from the store pictures lane's screens PR; the phone only follows it.
  useEffect(() => {
    if (!on || uid === null) return;
    return onValue(
      ref(getDatabase(), `waybi/settings/${uid}/stopAlerts`),
      (snap) => savePowerSaveNotice(snap.val() !== false),
      (error) => console.warn('Could not read the stop notification setting', error),
    );
  }, [on, uid]);

  const key = (cids ?? []).slice().sort().join(',');
  useEffect(() => {
    if (!on || uid === null) return;
    const ids = key ? key.split(',') : [];
    const fail = (error: Error) =>
      console.warn(
        'Could not read a circle for the power saving notification',
        error,
      );
    const stops = ids.map((cid) =>
      watchMyMembership(
        cid,
        uid,
        (m) => setMine((now) => ({ ...now, [cid]: m })),
        fail,
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [on, uid, key]);

  useEffect(() => {
    // Told only once every read is in, so a half-read list never says "not sharing" or "sharing" by mistake.
    if (
      !on ||
      cids === null ||
      untils === null ||
      cids.some((cid) => !(cid in mine))
    )
      return;
    const members = cids.map((cid) => mine[cid] ?? null);
    const nowMs = Date.now();
    const w = sharingWindow(members, untils, nowMs);
    setSharingWindow(w.fromMs, w.untilMs);
    setWhoSees(whoSees(members, untils, nowMs, BREAK_TILL_BACK));
    // A break or a share that ends while nothing else changes: worked out again then (at most an hour apart).
    const next = [w.fromMs, w.untilMs].filter(
      (t) => t > nowMs && Number.isFinite(t),
    );
    if (next.length === 0) return;
    const timer = setTimeout(
      () => setTick((n) => n + 1),
      Math.min(Math.min(...next) - nowMs + 1000, 60 * 60 * 1000),
    );
    return () => clearTimeout(timer);
  }, [on, cids, mine, untils, tick]);
}
