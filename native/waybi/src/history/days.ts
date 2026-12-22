import { getDatabase, limitToLast, onValue, orderByKey, query, ref } from '@react-native-firebase/database';
import { useEffect, useMemo, useState } from 'react';

import { useMyCircleIds } from '@/data/circles';
import { watchCirclePlaces, watchMyPlaces } from '@/data/places';
import type { CirclePlace, OwnPlace } from '@/places/placeModel';

import { type NamedPlace, readStoredDay, type StoredDay, zoneOrUtc } from './dayRows';
import { phoneTimeZone } from './timeZone';

// Reading the signed-in person's own days for the History tab. The server works them out and keeps them at
// `waybi/history/{uid}/days/{YYYY-MM-DD}` for 30 days (functions/src/apps/waybi/historyDays.ts); only the owner can
// read them (database.rules.json). Who else may see a day waits on the owner's decision, so nothing here reads anyone
// else's.

type Watched<T> = { value: T | undefined; error: Error | null };

function useWatch<T>(path: string | null, read: (value: unknown) => T, latestOnly = false): Watched<T> {
  const [state, setState] = useState<{ path: string | null } & Watched<T>>({
    path: null,
    value: undefined,
    error: null,
  });
  useEffect(() => {
    if (path === null) return;
    const at = ref(getDatabase(), path);
    return onValue(
      latestOnly ? query(at, orderByKey(), limitToLast(1)) : at,
      (snapshot) => setState({ path, value: read(snapshot.val()), error: null }),
      (error) => setState({ path, value: undefined, error }),
    );
    // `read` is a module-level function at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, latestOnly]);
  return state.path === path ? state : { value: undefined, error: null };
}

const readZone = (value: unknown) => (typeof value === 'string' ? value : null);
const readHasAny = (value: unknown) => value !== null && typeof value === 'object' && Object.keys(value).length > 0;

/**
 * The zone the person's days are worked out in (what the phone last wrote), falling back to the phone's own zone and
 * then UTC, as the server does; undefined until read.
 */
export function useHistoryZone(uid: string | null): Watched<string> {
  const { value, error } = useWatch(uid ? `waybi/history/${uid}/zone` : null, readZone);
  // zoneOrUtc: a zone this phone's runtime doesn't know would make every Intl call throw a RangeError.
  return { value: value === undefined ? undefined : zoneOrUtc(value ?? phoneTimeZone()), error };
}

/** Whether the person has any day kept at all (only the newest key is read); undefined until read. */
export const useHasAnyDay = (uid: string | null) =>
  useWatch(uid ? `waybi/history/${uid}/days` : null, readHasAny, true);

/** One of the person's days, kept up to date as the server works it out again; null when nothing is kept for it. */
export const useStoredDay = (uid: string | null, key: string | null): Watched<StoredDay | null> =>
  useWatch(uid && key ? `waybi/history/${uid}/days/${key}` : null, readStoredDay);

const named = ({ name, lat, lng, radiusM }: OwnPlace | CirclePlace): NamedPlace => ({ name, lat, lng, radiusM });

/**
 * The places a stop can take its name from: the person's own and those of every circle they're in. A failed read
 * only leaves stops unnamed, so it comes back as an error for the screen to mention once.
 */
export function useNamedPlaces(uid: string | null): { places: NamedPlace[]; error: Error | null } {
  const { cids, error: circlesError } = useMyCircleIds(uid);
  const [own, setOwn] = useState<{ uid: string | null; places: NamedPlace[]; error: Error | null }>({
    uid: null,
    places: [],
    error: null,
  });
  const [byCircle, setByCircle] = useState<{ key: string; places: Record<string, NamedPlace[]> }>({
    key: '',
    places: {},
  });
  const [circleError, setCircleError] = useState<Error | null>(null);

  useEffect(() => {
    if (!uid) return;
    return watchMyPlaces(
      uid,
      (places) => setOwn({ uid, places: places.map(named), error: null }),
      (error) => setOwn({ uid, places: [], error }),
    );
  }, [uid]);

  const cidKey = (cids ?? []).join(',');
  useEffect(() => {
    const list = cidKey ? cidKey.split(',') : [];
    const stops = list.map((cid) =>
      watchCirclePlaces(
        cid,
        (places) =>
          setByCircle((now) => ({
            key: cidKey,
            places: { ...(now.key === cidKey ? now.places : {}), [cid]: places.map(named) },
          })),
        // A circle just left refuses its places; the rest still name stops.
        (error) => setCircleError(error),
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [cidKey]);

  const ownPlaces = own.uid === uid ? own.places : null;
  const circlePlaces = byCircle.key === cidKey ? byCircle.places : null;
  const places = useMemo(
    () => [...(ownPlaces ?? []), ...Object.values(circlePlaces ?? {}).flat()],
    [ownPlaces, circlePlaces],
  );
  return { places, error: (own.uid === uid ? own.error : null) ?? circlesError ?? circleError };
}

/** The clock, moved on every `everyMs`, so "Here now" and "so far" stay true while the screen is open. */
export function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
