import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useMemo, useRef, useState } from 'react';

import { memberChangesAt } from '@/data/breakTimes';
import { useMyCircleIds } from '@/data/circles';
import { type MyCircleRecords, type MyShare, nextChangeAt, type ViewerGrant, whoSeesMe } from '@/data/shareTimes';
import {
  type CircleMember,
  type CircleMeta,
  type DirectShare,
  watchCircleMembers,
  watchCircleMeta,
  watchMyDirectShares,
} from '@/data/sharing';
import { watchServerTimeOffset } from '@/data/spots';

// Everything the Sharing tab reads, and only what the rules let the signed-in person read: their own circle list
// (`waybi/userCircles/{me}`), each circle's name and members (members only), the grants the server wrote for them
// (`waybi/access/{me}`, the owner may read it all) and their own one-to-one shares (`waybi/direct/{me}`).

export type MyCircle = { cid: string; meta: CircleMeta | null; members: CircleMember[] | null };
export type Person = { uid: string; name: string };
export type ReadFailure = { what: 'circles' | 'circle' | 'grants' | 'shares' | 'clock'; error: Error };

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

function readGrant(value: unknown): { via: string; from: number } | null {
  const { via, from } = asRecord(value);
  return typeof via === 'string' && typeof from === 'number' ? { via, from } : null;
}

/**
 * `waybi/access/{me}` with its Go Live part, which `watchWhoSeesMe` in src/data/sharing.ts leaves out; `whoSeesMe`
 * needs it to list a viewer as Live while that circle's Go Live runs.
 */
const watchMyGrants = (uid: string, onChange: (grants: ViewerGrant[]) => void, onError: (error: Error) => void) =>
  onValue(
    ref(getDatabase(), `waybi/access/${uid}`),
    (snapshot) =>
      onChange(
        Object.entries(asRecord(snapshot.val())).map(([viewerUid, grant]) => {
          const parts = asRecord(grant);
          return {
            viewerUid,
            stream: readGrant(parts.stream),
            spot: readGrant(parts.spot),
            places: readGrant(parts.places),
            goLive: readGrant(parts.goLive),
          };
        }),
      ),
    onError,
  );

/** A circle read refused just as the person leaves it is the leave, not a failure: it waits this long to tell. */
const LEFT_GRACE_MS = 3000;
/** The longest the screen waits to look at the clock again, so a far-off change is never a timer that overflows. */
const LONGEST_WAIT_MS = 60 * 60 * 1000;

export function useSharing(uid: string | null, onFailure: (failure: ReadFailure) => void) {
  const { cids, error: cidsError } = useMyCircleIds(uid);
  const [circles, setCircles] = useState<Record<string, Omit<MyCircle, 'cid'>>>({});
  const [grants, setGrants] = useState<ViewerGrant[] | null>(null);
  const [shares, setShares] = useState<DirectShare[] | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  // The phone's clock as of the last read or the last timed change; the server's is this plus `offsetMs`.
  const [clock, setClock] = useState(() => Date.now());
  const failure = useRef(onFailure);
  const listed = useRef<string[]>([]);
  useEffect(() => {
    failure.current = onFailure;
    listed.current = cids ?? [];
  });

  useEffect(() => {
    if (cidsError) failure.current({ what: 'circles', error: cidsError });
  }, [cidsError]);

  const cidKey = (cids ?? []).slice().sort().join(',');
  useEffect(() => {
    const ids = cidKey ? cidKey.split(',') : [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const change = (cid: string, part: Partial<Omit<MyCircle, 'cid'>>) =>
      setCircles((now) => ({ ...now, [cid]: { ...(now[cid] ?? { meta: null, members: null }), ...part } }));
    const failed = (cid: string) => (error: Error) => {
      timers.push(
        setTimeout(() => {
          if (listed.current.includes(cid)) failure.current({ what: 'circle', error });
        }, LEFT_GRACE_MS),
      );
    };
    const stops = ids.flatMap((cid) => [
      watchCircleMeta(cid, (meta) => change(cid, { meta }), failed(cid)),
      watchCircleMembers(cid, (members) => change(cid, { members }), failed(cid)),
    ]);
    return () => {
      stops.forEach((stop) => stop());
      timers.forEach(clearTimeout);
    };
  }, [cidKey]);

  useEffect(() => {
    if (!uid) return;
    const stopGrants = watchMyGrants(
      uid,
      (value) => {
        setClock(Date.now());
        setGrants(value);
      },
      (error) => failure.current({ what: 'grants', error }),
    );
    const stopShares = watchMyDirectShares(
      uid,
      (value) => {
        setClock(Date.now());
        setShares(value);
      },
      (error) => failure.current({ what: 'shares', error }),
    );
    const stopClock = watchServerTimeOffset(setOffsetMs, (error) => failure.current({ what: 'clock', error }));
    return () => {
      stopGrants();
      stopShares();
      stopClock();
    };
  }, [uid]);

  const nowMs = clock + offsetMs;

  const myCircles: MyCircle[] = useMemo(
    () =>
      (cids ?? [])
        .map((cid) => ({ cid, meta: circles[cid]?.meta ?? null, members: circles[cid]?.members ?? null }))
        .sort((a, b) => (a.meta?.name ?? '').localeCompare(b.meta?.name ?? '')),
    [cids, circles],
  );

  const mine: MyCircleRecords = useMemo(() => {
    const records: MyCircleRecords = {};
    for (const circle of myCircles) {
      const me = circle.members?.find((member) => member.uid === uid);
      if (me) records[circle.cid] = { goLiveUntil: me.goLive?.until ?? null, breakUntil: me.breakUntil };
    }
    return records;
  }, [myCircles, uid]);

  /** Everyone the person shares a circle with, by name, for the share picker and the rows' names. */
  const people: Person[] = useMemo(() => {
    const byUid = new Map<string, string>();
    for (const circle of myCircles)
      for (const member of circle.members ?? [])
        if (member.uid !== uid && !byUid.has(member.uid))
          byUid.set(member.uid, member.name ?? 'Someone without a name yet');
    return [...byUid].map(([id, name]) => ({ uid: id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [myCircles, uid]);

  const myShares: MyShare[] = useMemo(() => (shares ?? []).filter((share) => share.until > nowMs), [shares, nowMs]);
  const rows = useMemo(
    () => (grants === null ? null : whoSeesMe(grants, myShares, mine, nowMs)),
    [grants, myShares, mine, nowMs],
  );

  useEffect(() => {
    const times = [
      grants ? nextChangeAt(grants, myShares, mine, nowMs) : null,
      ...myCircles.flatMap((circle) => {
        const me = circle.members?.find((member) => member.uid === uid);
        return me ? [memberChangesAt(me, nowMs)] : [];
      }),
    ].filter((t): t is number => t !== null);
    if (times.length === 0) return;
    const wait = Math.min(Math.max(Math.min(...times) - nowMs + 500, 500), LONGEST_WAIT_MS);
    // Redraws the lists when a share, a break or a Go Live ends on its own, in the server's time.
    const timer = setTimeout(() => setClock(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [grants, myShares, mine, myCircles, nowMs, uid]);

  return {
    /** Null until the circle list is read. */
    cids,
    circles: myCircles,
    people,
    /** Running one-to-one shares, soonest ending first. */
    shares: shares === null ? null : [...myShares].sort((a, b) => a.until - b.until),
    /** Who sees the person now; null until the grants are read. */
    rows,
    nowMs,
    offsetMs,
  };
}
