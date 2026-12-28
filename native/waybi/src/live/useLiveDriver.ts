import { useEffect, useMemo, useRef, useState } from 'react';

import {
  type CircleMember,
  type DirectShare,
  watchCircleMembers,
  watchMyCircleIds,
  watchMyDirectShares,
} from '@/data/sharing';
import { watchPatiently } from '@/data/patientWatch';

import { useWaitingSet } from '@/data/pendingChoices';
import { type LookRecord, looksStillShared, type MyCircleForLooks, runningLooks, withWaitingBreaks } from '@/look/lookModel';
import { watchLooksAtMe } from '@/look/looks';
import { stopTrackingAfterLooks } from '@/look/lookTracking';

import {
  getTrackingStatus,
  isTrackingAvailable,
  setTrackingLive,
} from '../../modules/waybi-tracking';
import { liveLeaseMs } from './liveLease';
import {
  batteryInputs,
  callChanged,
  type LiveCall,
  nextLookAtMs,
  planLiveCall,
} from './liveState';

/** The phone's battery as tracking last read it; an unreadable status counts as unknown, so Live keeps its pace. */
function readBattery() {
  try {
    return batteryInputs(getTrackingStatus().battery);
  } catch {
    return batteryInputs(null);
  }
}

type Mine = Pick<CircleMember, 'level' | 'breakUntil' | 'goLive'>;

/**
 * Turns Live sending on and off for the signed-in person, from their own records: a circle on Live, a running Go Live
 * a one-to-one share or a running Look at them turns it on (src/live/liveState.ts). It renews the lease while Live holds and looks again
 * when a break, Go Live or share ends. Battery comes from tracking's own reading (Android), so Live slows at 20% or with Battery Saver and comes back at 25%.
 */
export function useLiveDriver(uid: string | null) {
  const [cids, setCids] = useState<string[]>([]);
  const [mine, setMine] = useState<Record<string, Mine>>({});
  // Each circle's members, beside this person's own break there, so a break stops a Look's Live on the phone at once.
  const [forLooks, setForLooks] = useState<Record<string, MyCircleForLooks>>({});
  const levels = useRef<Record<string, string>>({});
  const hiddenSince = useRef<Record<string, number>>({});
  const [shares, setShares] = useState<DirectShare[]>([]);
  const [looks, setLooks] = useState<Record<string, LookRecord>>({});
  const [tick, setTick] = useState(0);
  // Breaks picked with no signal and not sent yet count at once, also after a restart (#1833's saved picks).
  const waitingSet = useWaitingSet(uid ?? '');
  const waitingBreaks = useMemo(
    () =>
      Object.fromEntries(
        Object.values(waitingSet).flatMap((pick) => (pick.field === 'breakUntil' ? [[pick.cid, pick.value]] : [])),
      ) as Record<string, number | null>,
    [waitingSet],
  );
  const waitingHidden = useMemo(
    () =>
      Object.fromEntries(
        Object.values(waitingSet).flatMap((pick) =>
          pick.field === 'level' && pick.value === 'nothing' && pick.was !== 'nothing' ? [[pick.cid, pick.atMs]] : [],
        ),
      ) as Record<string, number>,
    [waitingSet],
  );
  const lookCircles = useMemo(
    () => withWaitingBreaks(forLooks, waitingBreaks, waitingHidden),
    [forLooks, waitingBreaks, waitingHidden],
  );
  const last = useRef<LiveCall | null>(null);
  const wasBatteryLow = useRef(false);

  useEffect(() => {
    if (uid === null) return;
    const report = (what: string) => (error: Error) =>
      console.warn(`Live: couldn't read ${what}`, error);
    const stopIds = watchMyCircleIds(uid, setCids, report('your circles'));
    const stopShares = watchMyDirectShares(uid, setShares, report('your one-to-one shares'));
    const stopLooks = watchLooksAtMe(uid, setLooks, report('who is looking at you'));
    return () => {
      stopIds();
      stopShares();
      stopLooks();
      setCids([]);
      setShares([]);
      setLooks({});
      setMine({});
      setForLooks({});
      levels.current = {};
      hiddenSince.current = {};
    };
  }, [uid]);

  const key = [...cids].sort().join(',');
  useEffect(() => {
    if (uid === null || key === '') return;
    const stops = key.split(',').map((cid) =>
      // Patient: taken out of a circle and put back, the first read is refused; a plain listener stopped for good.
      watchPatiently<CircleMember[]>(
        (onValue, onError) => watchCircleMembers(cid, onValue, onError),
        (members) => {
          const me = members.find((member) => member.uid === uid);
          setMine((all) => {
            const next = { ...all };
            if (me)
              next[cid] = {
                level: me.level,
                breakUntil: me.breakUntil,
                goLive: me.goLive,
              };
            else delete next[cid];
            return next;
          });
          // Hidden picked while this circle showed them: remembered from the moment the phone saw it (#1795).
          const before = levels.current[cid];
          if (me?.level === 'nothing') {
            if (before !== undefined && before !== 'nothing') hiddenSince.current[cid] = Date.now();
          } else delete hiddenSince.current[cid];
          if (me) levels.current[cid] = me.level;
          else delete levels.current[cid];
          const hiddenAt = hiddenSince.current[cid] ?? null;
          setForLooks((all) => {
            const next = { ...all };
            if (me) next[cid] = { breakUntil: me.breakUntil, members: members.map((member) => member.uid), hiddenAt };
            else delete next[cid];
            return next;
          });
        },
        (error) => console.warn(`Live: couldn't read circle ${cid}`, error),
      ),
    );
    return () => {
      stops.forEach((stop) => stop());
      setMine((all) => Object.fromEntries(Object.entries(all).filter(([cid]) => key.split(',').includes(cid))));
      setForLooks((all) => Object.fromEntries(Object.entries(all).filter(([cid]) => key.split(',').includes(cid))));
    };
  }, [uid, key]);

  // Tracking that started only for a Look (someone on Watch only said yes) stops once no Look at them is running.
  // Checked in the effect (not during render, which must not read the clock) on each change to the Looks and each tick.
  useEffect(() => {
    const now = Date.now();
    if (uid === null || runningLooks(looksStillShared(looks, lookCircles, now), now).length > 0) return;
    stopTrackingAfterLooks().catch((error: unknown) => console.warn("Live: couldn't stop tracking after a Look", error));
  }, [uid, looks, lookCircles, tick]);

  useEffect(() => {
    if (!isTrackingAvailable || uid === null) return;
    const inputs = {
      myCircles: Object.values(mine),
      myDirectShares: shares,
      myLooks: runningLooks(looksStillShared(looks, lookCircles, Date.now()), Date.now()),
      ...readBattery(),
      wasBatteryLow: wasBatteryLow.current,
      nowMs: Date.now(),
    };
    const { state, call } = planLiveCall(inputs, liveLeaseMs());
    wasBatteryLow.current = state.batteryLow;
    if (callChanged(last.current, call)) {
      last.current = call;
      setTrackingLive(call.mode, call.untilMs, call.pausedReason).catch(
        (error: unknown) =>
          console.warn('Live: tracking refused the change', error),
      );
    }
    const timer = setTimeout(
      () => setTick((n) => n + 1),
      Math.max(1000, nextLookAtMs(inputs) - inputs.nowMs),
    );
    return () => clearTimeout(timer);
  }, [uid, mine, shares, looks, lookCircles, tick]);

  // Signing out turns Live off, so this phone never keeps sending for the last account.
  useEffect(() => {
    if (uid !== null || !isTrackingAvailable || last.current === null) return;
    last.current = null;
    setTrackingLive('OFF', Date.now()).catch(() => undefined);
  }, [uid]);
}
