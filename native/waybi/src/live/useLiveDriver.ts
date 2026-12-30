import { useEffect, useRef, useState } from 'react';

import {
  type CircleMember,
  type DirectShare,
  watchCircleMembers,
  watchMyCircleIds,
  watchMyDirectShares,
} from '@/data/sharing';
import { watchPatiently } from '@/data/patientWatch';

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
 * or a one-to-one share turns it on (src/live/liveState.ts). It renews the lease while Live holds and looks again
 * when a break, Go Live or share ends. Battery comes from tracking's own reading (Android), so Live slows at 20% or with Battery Saver and comes back at 25%.
 */
export function useLiveDriver(uid: string | null) {
  const [cids, setCids] = useState<string[]>([]);
  const [mine, setMine] = useState<Record<string, Mine>>({});
  const [shares, setShares] = useState<DirectShare[]>([]);
  const [tick, setTick] = useState(0);
  const last = useRef<LiveCall | null>(null);
  const wasBatteryLow = useRef(false);

  useEffect(() => {
    if (uid === null) return;
    const report = (what: string) => (error: Error) =>
      console.warn(`Live: couldn't read ${what}`, error);
    const stopIds = watchMyCircleIds(uid, setCids, report('your circles'));
    const stopShares = watchMyDirectShares(
      uid,
      setShares,
      report('your one-to-one shares'),
    );
    return () => {
      stopIds();
      stopShares();
      setCids([]);
      setShares([]);
      setMine({});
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
        },
        (error) => console.warn(`Live: couldn't read circle ${cid}`, error),
      ),
    );
    return () => {
      stops.forEach((stop) => stop());
      setMine((all) =>
        Object.fromEntries(
          Object.entries(all).filter(([cid]) => key.split(',').includes(cid)),
        ),
      );
    };
  }, [uid, key]);

  useEffect(() => {
    if (!isTrackingAvailable || uid === null) return;
    const inputs = {
      myCircles: Object.values(mine),
      myDirectShares: shares,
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
  }, [uid, mine, shares, tick]);

  // Signing out turns Live off, so this phone never keeps sending for the last account.
  useEffect(() => {
    if (uid !== null || !isTrackingAvailable || last.current === null) return;
    last.current = null;
    setTrackingLive('OFF', Date.now()).catch(() => undefined);
  }, [uid]);
}
