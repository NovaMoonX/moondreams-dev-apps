import { useEffect, useRef, useState } from 'react';

import { watchLiveRecord } from '@/data/liveRecord';
import { isRefusal, RETRY_WAITS_MS, watchPatiently } from '@/data/patientWatch';
import { useShowError } from '@/debug/DebugDetails';
import type { LiveRecord } from '@/live/liveDot';
import { markWaiting } from '@/map/waitingSpots';

/**
 * `refused`: the rules said no, which shows as Hidden and never as an error (src/blocks/blockModel.ts). `waiting`: a
 * record kept from before the map went out of view, not read again yet (src/map/waitingSpots.ts).
 */
export type LiveRead = { record: LiveRecord | null; failed: boolean; refused?: boolean; waiting?: boolean };

/**
 * The Live record of each person listed, as it changes while the map is up. A refused read shows as Hidden at once
 * (owner, Dec 29) and is tried again at 2, 5 and 15 seconds (a Live grant the server hasn't moved yet); a try that's
 * let in shows them again. Any other failure is reported once the tries run out, once per person. `onArrive` runs
 * with each record, so the screen moves its clock on and **Live** ends on time once the records stop.
 */
export function useLiveRecords(
  uids: string[],
  describe: (uid: string) => string,
  inFront: boolean,
  onArrive: () => void,
): Record<string, LiveRead> {
  const showError = useShowError();
  const [reads, setReads] = useState<Record<string, LiveRead>>({});
  const describeRef = useRef(describe);
  const onArriveRef = useRef(onArrive);
  useEffect(() => {
    describeRef.current = describe;
    onArriveRef.current = onArrive;
  });
  const key = [...uids].sort().join(',');
  // Only coming back to the map greys what's kept: a change in who is listed restarts the reads with nothing missed.
  const away = useRef(true);
  useEffect(() => {
    if (!inFront) away.current = true;
  }, [inFront]);

  useEffect(() => {
    if (key === '' || !inFront) return;
    const ids = key.split(',');
    if (away.current) setReads((all) => markWaiting(all, ids));
    away.current = false;
    const stops = ids.map((uid) => {
      const refuse = (error: Error) => {
        const refused = isRefusal(error);
        if (refused) setReads((all) => ({ ...all, [uid]: { record: null, failed: false, refused } }));
        return refused;
      };
      return watchPatiently<LiveRecord | null>(
        (onValue, onError) => watchLiveRecord(uid, onValue, onError),
        (record) => {
          onArriveRef.current();
          setReads((all) => ({ ...all, [uid]: { record, failed: false } }));
        },
        (error) => {
          if (refuse(error)) return;
          setReads((all) => ({ ...all, [uid]: { record: null, failed: true } }));
          showError(`Couldn't load ${describeRef.current(uid)}'s Live updates.`, error);
        },
        RETRY_WAITS_MS,
        undefined,
        refuse,
      );
    });
    return () => stops.forEach((stop) => stop());
  }, [key, inFront, showError]);

  return reads;
}
