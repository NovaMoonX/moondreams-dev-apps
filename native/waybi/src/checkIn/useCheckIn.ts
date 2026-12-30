import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { type CheckInRecord, readCheckIn } from '@/data/checkIns';
import { isRefusal } from '@/data/patientWatch';
import { useShowError } from '@/debug/DebugDetails';

/**
 * `waybi/checkIns/{owner}/{asker}`, read by the asker (their own asks) or by the person asked (the ask to answer). The
 * functions write it and the rules let only those two read it, and not the asker once the person asked has blocked
 * them (owner, Dec 29). That refusal reads as no record, with nothing said, so a block looks like any quiet ask and
 * is never given away (src/blocks/blockModel.ts). `undefined` while it loads.
 */
export function useCheckIn(owner: string | null, asker: string | null): CheckInRecord | null | undefined {
  const showError = useShowError();
  const [record, setRecord] = useState<{ key: string; value: CheckInRecord | null } | null>(null);
  const key = `${owner ?? ''}/${asker ?? ''}`;
  useEffect(() => {
    if (!owner || !asker || owner === asker) return undefined;
    return onValue(
      ref(getDatabase(), `waybi/checkIns/${owner}/${asker}`),
      (snapshot) => {
        // In the phone checks' log: Check in stays greyed until this first answer comes (#2022's three-button runs).
        if (__DEV__) console.info(`[CheckIn] read ${snapshot.exists() ? 'a record' : 'nothing yet'}`);
        setRecord({ key: `${owner}/${asker}`, value: readCheckIn(snapshot.val()) });
      },
      (error) => {
        if (__DEV__) console.info(`[CheckIn] read refused: ${String(error)}`);
        if (isRefusal(error)) {
          setRecord({ key: `${owner}/${asker}`, value: null });
          return;
        }
        showError("Couldn't read this check-in.", error);
      },
    ) as () => void;
  }, [owner, asker, showError]);
  if (!owner || !asker) return null;
  return record?.key === key ? record.value : undefined;
}
