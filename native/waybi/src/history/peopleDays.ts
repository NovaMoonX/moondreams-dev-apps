import { watchPatiently } from '@/data/patientWatch';
import {
  get,
  getDatabase,
  limitToLast,
  orderByKey,
  query,
  ref,
} from '@react-native-firebase/database';
import { useEffect, useMemo, useState } from 'react';

import { useMyCircleIds } from '@/data/circles';
import { type CircleMember, watchCircleMembers } from '@/data/sharing';

import { readStoredDay, type StoredDay } from './dayRows';

// The people whose days the signed-in person might see: everyone in their circles, once each, with whether that
// person's day reaches them now (their own copy, `waybi/historyShared/{owner}/{me}`, written by the server and read by
// them alone). The read rule re-checks everything at read time, so this only decides what the screen offers.

export type DayPerson = { uid: string; name: string | null };

/** Everyone in the person's circles but themselves, once each, sorted by name; undefined until every circle is read. */
export function usePeopleInMyCircles(
  uid: string | null,
): DayPerson[] | undefined {
  const { cids } = useMyCircleIds(uid);
  const key = (cids ?? []).join(',');
  const [byCircle, setByCircle] = useState<{
    key: string;
    members: Record<string, CircleMember[]>;
  }>({
    key: '',
    members: {},
  });
  useEffect(() => {
    const list = key ? key.split(',') : [];
    const stops = list.map((cid) =>
      // Patient, like the map: a refused first read (a grant not written yet) is tried again before it counts.
      watchPatiently<CircleMember[]>(
        (onValue, onError) => watchCircleMembers(cid, onValue, onError),
        (members) =>
          setByCircle((now) => ({
            key,
            members: {
              ...(now.key === key ? now.members : {}),
              [cid]: members,
            },
          })),
        // A circle just left still refuses after the waits; the rest still list people.
        () =>
          setByCircle((now) => ({
            key,
            members: { ...(now.key === key ? now.members : {}), [cid]: [] },
          })),
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [key]);
  return useMemo(() => {
    if (cids === null) return undefined;
    const members = byCircle.key === key ? byCircle.members : {};
    if (Object.keys(members).length < cids.length) return undefined;
    const seen = new Map<string, DayPerson>();
    Object.values(members)
      .flat()
      .forEach((member) => {
        if (member.uid === uid) return;
        const was = seen.get(member.uid);
        if (!was || (!was.name && member.name))
          seen.set(member.uid, { uid: member.uid, name: member.name });
      });
    return [...seen.values()].sort((a, b) =>
      (a.name ?? '').localeCompare(b.name ?? ''),
    );
  }, [cids, byCircle, key, uid]);
}

/** The person's own copy of `owner`'s days (the server's historyShare.ts): only they can read it. */
const copyPath = (owner: string, me: string) =>
  `waybi/historyShared/${owner}/${me}/days`;

/**
 * Whether `owner`'s day reaches the person now: their copy holds at least one day. Reads only the newest day's key
 * once, not the days themselves. The rules refuse it while turned off for them or blocked, which reads as no.
 */
export function useDayReachesMe(
  uid: string | null,
  owner: string | null,
): boolean | undefined {
  const path = uid && owner ? copyPath(owner, uid) : null;
  const [state, setState] = useState<{
    path: string | null;
    value: boolean | undefined;
  }>({
    path: null,
    value: undefined,
  });
  useEffect(() => {
    if (path === null) return;
    let live = true;
    get(query(ref(getDatabase(), path), orderByKey(), limitToLast(1)))
      .then((snapshot) => live && setState({ path, value: snapshot.exists() }))
      .catch(() => live && setState({ path, value: false }));
    return () => {
      live = false;
    };
  }, [path]);
  return state.path === path ? state.value : undefined;
}

/** How often an open day of someone else's is read again: each read downloads the whole day, routes and all. */
export const THEIR_DAY_EVERY_MS = 2 * 60_000;

/**
 * One of `owner`'s days as the person's own copy has it: read once when opened, and again every two minutes while
 * the screen shows today. A copy is written again on each of the owner's uploads, so watching it would download the
 * whole day each time. Null when there's no day, `refused` when the rules say no.
 */
export function useTheirDay(
  me: string | null,
  owner: string | null,
  key: string | null,
  isToday: boolean,
): { value: StoredDay | null | 'refused' | undefined } {
  const path = me && owner && key ? `${copyPath(owner, me)}/${key}` : null;
  const [state, setState] = useState<{
    path: string | null;
    value: StoredDay | null | 'refused' | undefined;
  }>({
    path: null,
    value: undefined,
  });
  useEffect(() => {
    if (path === null) return;
    let live = true;
    const read = () =>
      get(ref(getDatabase(), path))
        .then(
          (snapshot) =>
            live && setState({ path, value: readStoredDay(snapshot.val()) }),
        )
        .catch(() => live && setState({ path, value: 'refused' }));
    void read();
    const timer = isToday ? setInterval(read, THEIR_DAY_EVERY_MS) : null;
    return () => {
      live = false;
      if (timer) clearInterval(timer);
    };
  }, [path, isToday]);
  return { value: state.path === path ? state.value : undefined };
}
