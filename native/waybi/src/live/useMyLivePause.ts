import { useEffect, useState } from 'react';

import { watchMyLivePause } from '@/data/liveRecord';
import { watchPatiently } from '@/data/patientWatch';
import { useShowError } from '@/debug/DebugDetails';

import type { LivePause } from './liveDot';

/**
 * Why this phone's own Live isn't at full pace, read only while one of the circles gets Live: the same value those
 * circles read, so the badge can't say more than they see. Undefined until it is read.
 */
export function useMyLivePause(uid: string | null, wanted: boolean): LivePause | null | undefined {
  const showError = useShowError();
  const [read, setRead] = useState<{ uid: string; pause: LivePause | null } | null>(null);
  useEffect(() => {
    if (uid === null || !wanted) return;
    const stop = watchPatiently<LivePause | null>(
      (onValue, onError) => watchMyLivePause(uid, onValue, onError),
      (pause) => setRead({ uid, pause }),
      (error) => showError("Couldn't check whether your Live is slowed.", error),
    );
    return () => {
      stop();
      setRead(null);
    };
  }, [uid, wanted, showError]);
  return read !== null && read.uid === uid ? read.pause : undefined;
}
