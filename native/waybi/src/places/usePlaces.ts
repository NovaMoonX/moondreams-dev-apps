import { useEffect, useMemo, useState } from 'react';

import type { ArrivalsAnswer } from '@/arrivals/arrivalsModel';
import { useArrivalsAnswer } from '@/data/arrivals';
import { useMyCircleIds } from '@/data/circles';
import { watchPatiently } from '@/data/patientWatch';
import {
  watchCirclePlaces,
  watchMyPlaces,
  watchMyQuietPlaces,
} from '@/data/places';
import {
  type CircleMember,
  type CircleMeta,
  watchCircleMembers,
  watchCircleMeta,
} from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';

import {
  type CirclePlace,
  mergePlaces,
  type OwnPlace,
  type VisiblePlace,
} from './placeModel';

export type PlaceCircle = {
  cid: string;
  name: string;
  members: CircleMember[];
};

export type PlacesView = {
  /** False until the person's places and every circle's places have been read once. */
  loaded: boolean;
  circles: PlaceCircle[];
  own: OwnPlace[];
  byCircle: Record<string, CirclePlace[]>;
  /** Circle places the person turned "People can hear when I'm here" off for, by circle. */
  quiet: Record<string, string[]>;
  /** The person's answer to being asked about arrivals; null until they answer, and until it's read. */
  arrivals: ArrivalsAnswer;
  places: VisiblePlace[];
  myCircleIds: string[];
  /** Circles whose members or places couldn't be read; they're left out until they can. */
  failedCircleIds: string[];
};

/**
 * Everything Places needs, as it changes: the person's own places, their circles with names and members, each
 * circle's places and their own quiet switches. A refused or failed read says so once, through `useShowError`.
 * With `enabled` false (the map while the app isn't in front) nothing is read; reading starts again when it's true.
 */
export function usePlaces(
  uid: string,
  { enabled = true }: { enabled?: boolean } = {},
): PlacesView {
  const showError = useShowError();
  const reader = enabled ? uid : '';
  const { cids, error: circlesError } = useMyCircleIds(reader || null);
  const { answer } = useArrivalsAnswer(reader || null);
  const [own, setOwn] = useState<{ uid: string; list: OwnPlace[] } | null>(
    null,
  );
  const [quiet, setQuiet] = useState<Record<string, string[]>>({});
  const [metas, setMetas] = useState<Record<string, CircleMeta | null>>({});
  const [members, setMembers] = useState<Record<string, CircleMember[]>>({});
  const [byCircle, setByCircle] = useState<Record<string, CirclePlace[]>>({});
  const [failed, setFailed] = useState<Record<string, true>>({});
  const fail = (cid: string) => setFailed((all) => ({ ...all, [cid]: true }));

  useEffect(() => {
    if (circlesError) showError("Couldn't load your circles.", circlesError);
  }, [circlesError, showError]);

  useEffect(() => {
    if (!reader) return;
    const stopOwn = watchMyPlaces(
      reader,
      (list) => setOwn({ uid: reader, list }),
      (error) => showError("Couldn't load your places.", error),
    );
    const stopQuiet = watchMyQuietPlaces(reader, setQuiet, (error) =>
      showError("Couldn't load your place settings.", error),
    );
    return () => {
      stopOwn();
      stopQuiet();
    };
  }, [reader, showError]);

  const idsKey = (cids ?? []).slice().sort().join(',');
  // Leaving a circle, or being taken out of it, refuses its reads a moment before the person's circle list drops it.
  // Read patiently, as the map does: that change takes the reads down before anyone is told, and a refusal that lasts
  // in a circle that's still theirs shows once the waits run out.
  useEffect(() => {
    if (idsKey === '') return;
    const stops = idsKey.split(',').flatMap((cid) => [
      watchPatiently<CircleMeta | null>(
        (onValue, onError) => watchCircleMeta(cid, onValue, onError),
        (meta) => setMetas((all) => ({ ...all, [cid]: meta })),
        (error) => showError("Couldn't load one of your circles.", error),
      ),
      watchPatiently<CircleMember[]>(
        (onValue, onError) => watchCircleMembers(cid, onValue, onError),
        (list) => setMembers((all) => ({ ...all, [cid]: list })),
        (error) => {
          fail(cid);
          showError("Couldn't load who's in one of your circles.", error);
        },
      ),
      watchPatiently<CirclePlace[]>(
        (onValue, onError) => watchCirclePlaces(cid, onValue, onError),
        (list) => setByCircle((all) => ({ ...all, [cid]: list })),
        (error) => {
          fail(cid);
          showError("Couldn't load one of your circles' places.", error);
        },
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [idsKey, showError]);

  const ids = useMemo(() => (idsKey === '' ? [] : idsKey.split(',')), [idsKey]);
  const failedIds = ids.filter((cid) => failed[cid]);
  const ownList = own !== null && own.uid === uid ? own.list : null;
  const circles = useMemo(
    () =>
      ids
        .filter((cid) => cid in members && cid in byCircle && !failed[cid])
        .map((cid) => ({
          cid,
          name: metas[cid]?.name ?? '',
          members: members[cid],
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ids, metas, members, byCircle, failed],
  );
  const shared = useMemo(
    () =>
      Object.fromEntries(
        ids.filter((cid) => cid in byCircle).map((cid) => [cid, byCircle[cid]]),
      ),
    [ids, byCircle],
  );
  const places = useMemo(
    () =>
      mergePlaces(
        uid,
        ownList ?? [],
        circles.map(({ cid }) => shared[cid] ?? []),
        (cid) =>
          (circles.find((circle) => circle.cid === cid)?.members ?? []).map(
            (member) => member.uid,
          ),
      ),
    [uid, ownList, circles, shared],
  );
  return {
    loaded:
      ownList !== null &&
      cids !== null &&
      ids.every((cid) => failed[cid] || (cid in byCircle && cid in members)),
    circles,
    own: ownList ?? [],
    byCircle: shared,
    quiet,
    arrivals: answer ?? null,
    places,
    myCircleIds: ids,
    failedCircleIds: failedIds,
  };
}
