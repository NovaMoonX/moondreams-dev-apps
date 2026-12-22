import { useEffect, useRef } from 'react';

import type { SharingLevel } from '@/data/sharing';
import type { LiveSpot } from '@/data/spots';
import { useCanSeeDebugDetails } from '@/debug/debugAccess';
import type { LiveRead } from '@/map/useLiveRecords';

import { receivedEntry } from './receivedLog';
import { addReceived } from './receivedStore';

type Person = { uid: string; name: string | null; level: SharingLevel | null };

/**
 * For debug viewers, adds each new Live record and On the map spot the map receives from someone else to the run
 * log's received part. A value read again unchanged (a re-render, a reconnect) is not added twice.
 */
export function useReceivedLog(
  people: Person[],
  spots: Record<string, { spot: LiveSpot | null } | undefined>,
  lives: Record<string, LiveRead | undefined>,
  serverOffsetMs: number,
) {
  const canSee = useCanSeeDebugDetails();
  const seen = useRef(new Map<string, string>());

  useEffect(() => {
    if (!canSee) return;
    const arrivedMs = Date.now() + serverOffsetMs;
    for (const { uid, name, level } of people) {
      const spot = spots[uid]?.spot ?? null;
      if (spot !== null) {
        const { key, entry } = receivedEntry({ arrivedMs, from: uid, name, kind: 'spot', level, spot });
        if (seen.current.get(`spot|${uid}`) !== key) {
          seen.current.set(`spot|${uid}`, key);
          addReceived(entry);
        }
      }
      const record = lives[uid]?.record ?? null;
      if (record !== null) {
        const { key, entry } = receivedEntry({
          arrivedMs,
          from: uid,
          name,
          kind: 'live',
          level,
          spot: record.spot,
          moving: record.moving,
          pause: record.pause,
          updatedAt: record.updatedAt,
        });
        if (seen.current.get(`live|${uid}`) !== key) {
          seen.current.set(`live|${uid}`, key);
          addReceived(entry);
        }
      }
    }
    // Only a new read is news; the people list and the offset change with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spots, lives, canSee]);
}
