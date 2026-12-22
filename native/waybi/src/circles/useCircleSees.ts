import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { type BreakChoice, breakEnd, memberChangesAt, nextLocalMorning } from '@/data/breakTimes';
import { OfflineError, setMyLevel } from '@/data/circles';
import { endBreak, takeBreak } from '@/data/levels';
import { watchMyPlaces, watchMyQuietPlaces } from '@/data/places';
import { type CircleMember, type SharingLevel, watchCircleMembers, watchCircleMeta } from '@/data/sharing';
import type { OwnPlace } from '@/places/placeModel';

import type { OtherCircle } from './breakCopy';

// The reads **What a circle sees** needs beyond the circle itself: the person's record in each of their other
// circles (for "Us two still sees you on the map") and their own places with their quiet switches (for the count).

/** The person's other circles with their own record in each; circles not read yet are left out. */
export function useOtherCircles(
  uid: string,
  cids: string[] | null,
  except: string,
): { others: OtherCircle[]; error: Error | null } {
  const [state, setState] = useState<{
    names: Record<string, string>;
    members: Record<string, CircleMember[]>;
    error: Error | null;
  }>({ names: {}, members: {}, error: null });
  const key = (cids ?? []).filter((cid) => cid !== except).join(',');

  useEffect(() => {
    if (!uid || key === '') return;
    const failed = (error: Error) => setState((now) => ({ ...now, error }));
    const stops = key
      .split(',')
      .flatMap((cid) => [
        watchCircleMeta(
          cid,
          (meta) => setState((now) => ({ ...now, names: { ...now.names, [cid]: meta?.name ?? '' } })),
          failed,
        ),
        watchCircleMembers(
          cid,
          (members) => setState((now) => ({ ...now, members: { ...now.members, [cid]: members } })),
          failed,
        ),
      ]);
    return () => stops.forEach((stop) => stop());
  }, [uid, key]);

  const others = useMemo(
    () =>
      key === ''
        ? []
        : key.split(',').flatMap((cid) => {
            const members = state.members[cid] ?? [];
            const me = members.find((member) => member.uid === uid);
            const name = state.names[cid];
            return me && name ? [{ cid, name, me, members }] : [];
          }),
    [key, uid, state.members, state.names],
  );
  return { others, error: state.error };
}

/** The person's own places that `cid` hears about (in that circle, with their quiet switch left on), and the total. */
export function useHeardPlaces(
  uid: string,
  cid: string,
): { heard: OwnPlace[]; total: number } | { heard: null; total: null; error: Error | null } {
  const [places, setPlaces] = useState<OwnPlace[] | null>(null);
  const [quiet, setQuiet] = useState<Record<string, string[]> | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!uid) return;
    const stopPlaces = watchMyPlaces(uid, setPlaces, setError);
    const stopQuiet = watchMyQuietPlaces(uid, setQuiet, setError);
    return () => {
      stopPlaces();
      stopQuiet();
    };
  }, [uid]);

  // Memoized, so a screen that depends on the result (or its error) sees a change only when a read changes.
  return useMemo(() => {
    if (places === null || quiet === null) return { heard: null, total: null, error };
    const silent = new Set(quiet[cid] ?? []);
    const heard = places.filter((place) => place.circleIds.includes(cid) && !silent.has(place.pid));
    return { heard, total: places.length };
  }, [places, quiet, error, cid]);
}

/**
 * The clock the screen reads, moved on when a break or a Go Live of `members` ends by itself and by `refresh` after
 * the person changes something, so "until 7 AM" and **I'm back** never outlive the break.
 */
export function useNowUntil(members: (CircleMember | null)[]): [number, () => void] {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refresh = useCallback(() => setNowMs(Date.now()), []);
  const times = members.flatMap((member) => (member ? [memberChangesAt(member, nowMs)] : []));
  const next = times.filter((time): time is number => time !== null);
  const changesAt = next.length === 0 ? null : Math.min(...next);
  useEffect(() => {
    if (changesAt === null) return;
    const timer = setTimeout(refresh, Math.max(0, changesAt - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [changesAt, refresh]);
  return [nowMs, refresh];
}

const CONNECT_WAIT_MS = 5_000;
const WRITE_WAIT_MS = 15_000;

/**
 * Runs `write` only once the phone is connected to the database, and gives up with an `OfflineError` when it isn't
 * within a few seconds or the write goes unconfirmed for a while, so the screen's buttons never stay waiting offline.
 * The same pattern as `leaveCircle` in src/data/circles.ts (whose helpers that file keeps to itself).
 */
async function whileConnected(write: () => Promise<void>, what: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let stop = () => {};
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stop();
      finish();
    };
    const timer = setTimeout(
      () => settle(() => reject(new OfflineError(`Not connected to the database after ${CONNECT_WAIT_MS / 1000} s`))),
      CONNECT_WAIT_MS,
    );
    stop = onValue(ref(getDatabase(), '.info/connected'), (snapshot) => {
      if (snapshot.val() === true) settle(resolve);
    });
    if (settled) stop();
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new OfflineError(`${what} wasn't confirmed within ${WRITE_WAIT_MS / 1000} s`)),
      WRITE_WAIT_MS,
    );
    write().then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Changes what `cid` sees of the person; refused offline. */
export const changeLevel = (uid: string, cid: string, level: SharingLevel) =>
  whileConnected(() => setMyLevel(uid, cid, level), 'Changing what the circle sees');

/** Takes a break from `cid` for the picked time, counted from now (`breakEnd`); refused offline. */
export function startBreak(cid: string, uid: string, choice: BreakChoice): Promise<void> {
  return whileConnected(() => {
    const now = Date.now();
    return takeBreak(cid, uid, breakEnd(choice, now, nextLocalMorning(now)));
  }, 'Taking a break');
}

/** **I'm back**: ends the break from `cid` now; refused offline. */
export const stopBreak = (cid: string, uid: string) => whileConnected(() => endBreak(cid, uid), 'Ending the break');
