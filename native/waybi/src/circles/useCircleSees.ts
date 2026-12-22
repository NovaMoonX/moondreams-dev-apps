import { useCallback, useEffect, useState } from 'react';

import { type BreakChoice, breakEnd, memberChangesAt, nextLocalMorning } from '@/data/breakTimes';
import { endBreak, takeBreak } from '@/data/levels';
import { watchMyPlaces, watchMyQuietPlaces } from '@/data/places';
import { type CircleMember, watchCircleMembers, watchCircleMeta } from '@/data/sharing';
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
    mine: Record<string, CircleMember>;
    error: Error | null;
  }>({ names: {}, mine: {}, error: null });
  const key = (cids ?? []).filter((cid) => cid !== except).join(',');

  useEffect(() => {
    if (!uid || key === '') return;
    const failed = (error: Error) => setState((now) => ({ ...now, error }));
    const stops = key.split(',').flatMap((cid) => [
      watchCircleMeta(
        cid,
        (meta) => setState((now) => ({ ...now, names: { ...now.names, [cid]: meta?.name ?? '' } })),
        failed,
      ),
      watchCircleMembers(
        cid,
        (members) => {
          const me = members.find((member) => member.uid === uid);
          setState((now) => {
            const mine = { ...now.mine };
            if (me) mine[cid] = me;
            else delete mine[cid];
            return { ...now, mine };
          });
        },
        failed,
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [uid, key]);

  const others =
    key === ''
      ? []
      : key.split(',').flatMap((cid) => {
          const me = state.mine[cid];
          const name = state.names[cid];
          return me && name ? [{ cid, name, me }] : [];
        });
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

  if (places === null || quiet === null) return { heard: null, total: null, error };
  const silent = new Set(quiet[cid] ?? []);
  const heard = places.filter((place) => place.circleIds.includes(cid) && !silent.has(place.pid));
  return { heard, total: places.length };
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

/** Takes a break from `cid` for the picked time, counted from now (`breakEnd`). */
export function startBreak(cid: string, uid: string, choice: BreakChoice): Promise<void> {
  const now = Date.now();
  return takeBreak(cid, uid, breakEnd(choice, now, nextLocalMorning(now)));
}

/** **I'm back**: ends the break from `cid` now. */
export const stopBreak = (cid: string, uid: string) => endBreak(cid, uid);
