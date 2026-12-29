import { useEffect, useRef, useState } from 'react';

import { watchLiveRecord } from '@/data/liveRecord';
import { isRefusal, watchPatiently } from '@/data/patientWatch';
import { useShowError } from '@/debug/DebugDetails';
import type { LiveRecord } from '@/live/liveDot';

/** `refused`: the rules said no to the end, which shows as Hidden and never as an error (src/blocks/blockModel.ts). */
export type LiveRead = { record: LiveRecord | null; failed: boolean; refused?: boolean };

/**
 * The Live record of each person listed, as it changes while the map is up. A refused read is tried again at 2, 5
 * and 15 seconds (a Live grant the server hasn't moved yet); one still refused then shows as Hidden, and any other
 * failure is reported, once per person. `onArrive` runs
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

  useEffect(() => {
    if (key === '' || !inFront) return;
    const stops = key.split(',').map((uid) =>
      watchPatiently<LiveRecord | null>(
        (onValue, onError) => watchLiveRecord(uid, onValue, onError),
        (record) => {
          onArriveRef.current();
          setReads((all) => ({ ...all, [uid]: { record, failed: false } }));
        },
        (error) => {
          const refused = isRefusal(error);
          setReads((all) => ({ ...all, [uid]: { record: null, failed: !refused, refused } }));
          if (refused) return;
          showError(`Couldn't load ${describeRef.current(uid)}'s Live updates.`, error);
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [key, inFront, showError]);

  return reads;
}
