import { useEffect, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { openRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { startChangesListener } from '@apps/runway/store/listeners/changeListeners';

type RecapPlanChange = { createdAt: number; summary: string | null };

const NONE: RecapPlanChange[] = [];

/** The plan changes made after `since`, for saying why a figure moved; null while they are read, empty when there is nothing to compare with or the read fails. */
export function useRecapChanges(since: number | null) {
  const uid = useAuth().user?.uid ?? null;
  const [read, setRead] = useState<{
    since: number;
    changes: RecapPlanChange[];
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
          (changes) =>
            setRead({
              since,
              // A payment's mark is already told by the bill it paid.
              changes: changes
                .filter((change) => !change.move?.bill)
                .map(({ createdAt, summary, isUnreadable }) => ({
                  createdAt,
                  summary: isUnreadable ? null : summary,
                })),
            }),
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
