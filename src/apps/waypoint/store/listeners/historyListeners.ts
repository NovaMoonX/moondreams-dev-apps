import {
  collection,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { TripHistoryEntry, TripVersion } from '@apps/waypoint/types';

const historyCollection = (tripId: string) =>
  collection(db, 'apps', 'waypoint', 'trips', tripId, 'history');

export function startTripHistoryListener(
  tripId: string,
  since: number,
  onChange: (entries: TripHistoryEntry[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const historyQuery = query(
    historyCollection(tripId),
    where('at', '>=', since),
    orderBy('at', 'desc'),
  );

  return onSnapshot(
    historyQuery,
    (snapshot) => {
      onChange(
        snapshot.docs.map((entrySnapshot) => ({
          ...(entrySnapshot.data() as Omit<TripHistoryEntry, 'id'>),
          id: entrySnapshot.id,
        })),
      );
    },
    (error) => onError?.(error),
  );
}

export function startTripVersionsListener(
  tripId: string,
  onChange: (versions: TripVersion[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const versionsQuery = query(
    collection(db, 'apps', 'waypoint', 'trips', tripId, 'versions'),
  );

  return onSnapshot(
    versionsQuery,
    (snapshot) => {
      onChange(
        snapshot.docs.map((versionSnapshot) => ({
          ...(versionSnapshot.data() as Omit<TripVersion, 'id'>),
          id: versionSnapshot.id,
        })),
      );
    },
    onError,
  );
}

/** One window of older entries, read once: `from` up to but not including `until`. */
export async function getTripHistoryBetween(
  tripId: string,
  from: number,
  until: number,
): Promise<TripHistoryEntry[]> {
  const snapshot = await getDocs(
    query(
      historyCollection(tripId),
      where('at', '>=', from),
      where('at', '<', until),
      orderBy('at', 'desc'),
    ),
  );
  return snapshot.docs.map((entrySnapshot) => ({
    ...(entrySnapshot.data() as Omit<TripHistoryEntry, 'id'>),
    id: entrySnapshot.id,
  }));
}

/** Every entry written after `at`, for working out how the plan looked then. */
export async function getTripHistorySince(
  tripId: string,
  at: number,
): Promise<TripHistoryEntry[]> {
  const snapshot = await getDocs(
    query(
      historyCollection(tripId),
      where('at', '>', at),
      orderBy('at', 'desc'),
    ),
  );
  return snapshot.docs.map((entrySnapshot) => ({
    ...(entrySnapshot.data() as Omit<TripHistoryEntry, 'id'>),
    id: entrySnapshot.id,
  }));
}
