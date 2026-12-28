import { useEffect, useState } from 'react';

import { asSeen } from '@/blocks/blockModel';
import { memberShows } from '@/data/breakTimes';
import { watchPatiently } from '@/data/patientWatch';
import { type CircleMember, watchCircleMembers, watchMyCircleIds } from '@/data/sharing';

import { canAsk, type LookRecord, type LookSetting } from './lookModel';
import { watchLookFrom, watchLookSetting, watchMyLooks } from './looks';

/** The other person as the signed-in person's circles have them: a name, and their record in each shared circle. */
export function useOtherPerson(me: string | null, other: string) {
  const [cids, setCids] = useState<string[]>([]);
  const [records, setRecords] = useState<Record<string, CircleMember>>({});
  useEffect(() => {
    if (me === null) return;
    return watchMyCircleIds(me, setCids, (error) => console.warn("Look: couldn't read your circles", error));
  }, [me]);
  const key = [...cids].sort().join(',');
  useEffect(() => {
    if (key === '') return;
    const stops = key.split(',').map((cid) =>
      // Patient, like every circle read: a refusal right after being put back in a circle is tried again (#1782).
      watchPatiently<CircleMember[]>(
        (onValue, onError) => watchCircleMembers(cid, onValue, onError),
        (members) =>
          setRecords((all) => {
            const next = { ...all };
            const them = members.find((member) => member.uid === other);
            if (them && members.some((member) => member.uid === me)) next[cid] = them;
            else delete next[cid];
            return next;
          }),
        (error) => console.warn(`Look: couldn't read circle ${cid}`, error),
      ),
    );
    return () => {
      stops.forEach((stop) => stop());
      setRecords((all) => Object.fromEntries(Object.entries(all).filter(([cid]) => key.split(',').includes(cid))));
    };
  }, [key, me, other]);
  const shared = Object.values(records);
  const name = shared.find((member) => member.name)?.name ?? null;
  return { name, shared, inCircle: shared.length > 0 };
}

/**
 * Whether the signed-in person may ask to look at someone, from what each shared circle shows them now, as the map
 * shows it (`asSeen`): with no grant they read as Hidden, so someone who blocked them is never "already Live". Null
 * until the grant is read.
 */
export const askableNow = (shared: CircleMember[], granted: boolean | undefined, nowMs: number) =>
  granted === undefined ? null : canAsk(shared.map((member) => memberShows(asSeen(member, granted), nowMs)));

/** The signed-in person's ask to `other`, as the server last wrote it. */
export function useMyLook(me: string | null, other: string): LookRecord | null {
  const [mine, setMine] = useState<Record<string, LookRecord>>({});
  useEffect(() => {
    if (me === null) return;
    return watchMyLooks(me, setMine, (error) => console.warn("Look: couldn't read your looks", error));
  }, [me]);
  return mine[other] ?? null;
}

/** The Look at the signed-in person from `viewer`, as the server last wrote it; undefined until it's read. */
export function useLookFrom(me: string | null, viewer: string): LookRecord | null | undefined {
  const [look, setLook] = useState<LookRecord | null | undefined>(undefined);
  useEffect(() => {
    if (me === null) return;
    return watchLookFrom(me, viewer, setLook, (error) => console.warn("Look: couldn't read this ask", error));
  }, [me, viewer]);
  return look;
}

/** The signed-in person's Looking choice for `viewer`; null until it's read. */
export function useLookSetting(me: string | null, viewer: string): LookSetting | null {
  const [setting, setSetting] = useState<LookSetting | null>(null);
  useEffect(() => {
    if (me === null) return;
    return watchLookSetting(me, viewer, setSetting, (error) =>
      console.warn("Look: couldn't read your Looking choice", error),
    );
  }, [me, viewer]);
  return setting;
}

/**
 * The time a Look screen draws with: read again at `nextAt(now)` (a countdown, or an ask or Look ending), every 30
 * seconds at most, and as soon as `record` changes, so an ended Look shows without a new value from the database.
 */
export function useLookClock(nextAt: (nowMs: number) => number | null, record: unknown): number {
  const [now, setNow] = useState(() => Date.now());
  const at = nextAt(now);
  useEffect(() => {
    const wait = at === null ? 30_000 : Math.min(30_000, Math.max(250, at - now));
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [at, now]);
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(timer);
  }, [record]);
  return now;
}
