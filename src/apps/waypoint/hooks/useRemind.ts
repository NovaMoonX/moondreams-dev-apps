import { useEffect, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { collection, onSnapshot, query, where } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { useNow } from '@/hooks/useNow';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  remindMember,
  type RemindFrom,
} from '@apps/waypoint/store/actions/remindActions';

/** The trip's own calendar day ("YYYY-MM-DD"), the one the server counts a reminder against. */
const getTripDay = (now: number, timeZone: string | null) => {
  const read = (zone: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now);
  try {
    return read(timeZone ?? 'UTC');
  } catch {
    return read('UTC');
  }
};

interface Reminded {
  key: string;
  uids: string[];
}

/** Who the viewer has already reminded today, from the log while `isEnabled` (a sheet is open) and from this session's own sends, so a button never flips back. */
export function useRemind(
  trip: { id: string; timezone: string | null },
  currentUserId: string,
  isEnabled: boolean,
) {
  const { addToast } = useToast();
  const now = useNow();
  const day = getTripDay(now, trip.timezone);
  const key = `${trip.id}|${currentUserId}|${day}`;
  const [logged, setLogged] = useState<Reminded>({ key, uids: [] });
  const [sent, setSent] = useState<Reminded>({ key, uids: [] });
  const [busyUid, setBusyUid] = useState<string | null>(null);

  useEffect(() => {
    if (!isEnabled) {
      return undefined;
    }
    return onSnapshot(
      query(
        collection(db, 'apps', 'waypoint', 'remindLog'),
        where('tripId', '==', trip.id),
        where('senderUid', '==', currentUserId),
        where('day', '==', day),
      ),
      (snapshot) =>
        setLogged({
          key,
          uids: snapshot.docs.map((entry) => String(entry.get('targetUid'))),
        }),
      (error) => console.error('Waypoint remind log listener failed', error),
    );
  }, [isEnabled, trip.id, currentUserId, day, key]);

  const reminded = new Set([
    ...(logged.key === key ? logged.uids : []),
    ...(sent.key === key ? sent.uids : []),
  ]);

  const remind = async (
    targetUid: string,
    firstName: string,
    from: RemindFrom,
    itemId: string | null,
  ) => {
    setBusyUid(targetUid);
    try {
      const outcome = await remindMember({
        tripId: trip.id,
        targetUid,
        from,
        itemId,
      });
      setSent((current) => ({
        key,
        uids: [...(current.key === key ? current.uids : []), targetUid],
      }));
      addToast(
        outcome === 'ALREADY'
          ? { title: `You already reminded ${firstName} today`, type: 'info' }
          : outcome === 'HELD'
            ? {
                title: `Reminded ${firstName}`,
                description: 'It may not buzz right away.',
                type: 'success',
              }
            : { title: `Reminded ${firstName}`, type: 'success' },
      );
    } catch (error) {
      addToast({
        title: 'Unable to send that reminder',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setBusyUid(null);
    }
  };

  return { isReminded: (uid: string) => reminded.has(uid), busyUid, remind };
}
