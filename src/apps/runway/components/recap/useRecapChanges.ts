import { useEffect, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { openRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { startChangesListener } from '@apps/runway/store/listeners/changeListeners';
import type { OpenChange } from '@apps/runway/types';

const NONE: OpenChange[] = [];

/** The plan changes made after `since`, for saying why a figure moved; null while they are read, empty when there is nothing to compare with or the read fails. */
export function useRecapChanges(since: number | null) {
  const uid = useAuth().user?.uid ?? null;
  const [read, setRead] = useState<{
    since: number;
    changes: OpenChange[];
  } | null>(null);

  useEffect(() => {
    if (!uid || since === null) return;
    const run = { isCurrent: true };
    const stop: { current: (() => void) | null } = { current: null };
    const fail = (error: unknown) => {
      console.error('The recap did not read the history', error);
      if (run.isCurrent) setRead({ since, changes: NONE });
    };
    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startChangesListener(
          uid,
          encryption,
          { from: since, to: Number.MAX_SAFE_INTEGER, itemId: null },
          (changes) => setRead({ since, changes }),
          fail,
        );
      })
      .catch(fail);
    return () => {
      run.isCurrent = false;
      stop.current?.();
    };
  }, [uid, since]);

  if (since === null) return NONE;
  return read?.since === since ? read.changes : null;
}
