import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useMemo, useState } from 'react';

import { splitBlocked } from '@/blocks/blockModel';
import { useMyBlocks } from '@/data/blocks';
import { useMyCircleIds } from '@/data/circles';
import { watchPatiently } from '@/data/patientWatch';
import { type CircleMember, watchCircleMembers } from '@/data/sharing';

import { readSharedDay, type SharedDay } from './historySharing';

// The people whose days the signed-in person might see: everyone in their circles, once each, with whether that
// person's day reaches them now (`waybi/access/{owner}/{me}/history`, written by the server, read by the viewer
// alone). The read rule re-checks everything at read time, so this only decides what the screen offers.

/** `cid` is a circle shared with them, for their photo (one picture of a person everywhere, owner Dec 25). */
export type DayPerson = { uid: string; name: string | null; cid: string };

/**
 * Everyone in the person's circles but themselves and anyone they blocked, once each, sorted by name; undefined until
 * every circle and the blocks are read. Someone who blocked them stays, as someone who shares no day would.
 */
export function usePeopleInMyCircles(
  uid: string | null,
): DayPerson[] | undefined {
  const { cids } = useMyCircleIds(uid);
  const { blocks, error: blocksError } = useMyBlocks(uid);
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
      // Patient, like every circle read: a refusal right after being put back in a circle is tried again (#1782).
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
        // A circle just left refuses its members; the rest still list people.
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
    if (cids === null || (blocks === null && !blocksError)) return undefined;
    const members = byCircle.key === key ? byCircle.members : {};
    if (Object.keys(members).length < cids.length) return undefined;
    const seen = new Map<string, DayPerson>();
    Object.entries(members).forEach(([cid, list]) =>
      list.forEach((member) => {
        if (member.uid === uid) return;
        const was = seen.get(member.uid);
        if (!was || (!was.name && member.name))
          seen.set(member.uid, { uid: member.uid, name: member.name, cid: was?.cid ?? cid });
      }),
    );
    return splitBlocked([...seen.values()], blocks ?? {}).seen.sort((a, b) =>
      (a.name ?? '').localeCompare(b.name ?? ''),
    );
  }, [cids, byCircle, key, uid, blocks, blocksError]);
}

/** Whether `owner`'s day reaches the person now; undefined until read. */
export function useDayReachesMe(
  uid: string | null,
  owner: string | null,
): boolean | undefined {
  const path = uid && owner ? `waybi/access/${owner}/${uid}/history/via` : null;
  const [state, setState] = useState<{
    path: string | null;
    value: boolean | undefined;
  }>({
    path: null,
    value: undefined,
  });
  useEffect(() => {
    if (path === null) return;
    return onValue(
      ref(getDatabase(), path),
      (snapshot) =>
        setState({ path, value: typeof snapshot.val() === 'string' }),
      () => setState({ path, value: false }),
    );
  }, [path]);
  return state.path === path ? state.value : undefined;
}

/**
 * One of `owner`'s days as they let the person see it, kept current; null when there's no day, `refused` when the
 * rules say no (a day before their yes, a break that started since, a switch turned off).
 */
export function useTheirDay(
  owner: string | null,
  key: string | null,
): { value: SharedDay | null | 'refused' | undefined } {
  const path = owner && key ? `waybi/historyShared/${owner}/days/${key}` : null;
  const [state, setState] = useState<{
    path: string | null;
    value: SharedDay | null | 'refused' | undefined;
  }>({
    path: null,
    value: undefined,
  });
  useEffect(() => {
    if (path === null) return;
    return onValue(
      ref(getDatabase(), path),
      (snapshot) => setState({ path, value: readSharedDay(snapshot.val()) }),
      () => setState({ path, value: 'refused' }),
    );
  }, [path]);
  return { value: state.path === path ? state.value : undefined };
}
