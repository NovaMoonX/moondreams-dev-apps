import { useEffect } from 'react';

import { setWatchedPlaces } from '../../modules/waybi-tracking';
import { watchArrivalsAnswer } from '@/data/arrivals';
import { watchPatiently } from '@/data/patientWatch';
import {
  watchCirclePlaces,
  watchMyPlaces,
  watchMyQuietPlaces,
} from '@/data/places';
import { watchMyCircleIds, watchMyMembership } from '@/data/sharing';

import type { WatchedPlace } from './watchList';
import { syncWatchedPlaces, type WatchSources } from './watchSync';

// Hands the phone the places to watch for arriving and leaving (#1605), for the person signed in, and keeps them in
// step: a place added or removed, a level, a break starting or ending, a circle joined or left, a place's "People can
// hear when I'm here" switch. Signed out, the phone watches nothing. Mounted once, in the app's root layout. The phone
// only puts the places up while tracking runs, which needs location all the time; without it nothing is watched.

/** The list last handed to the phone, for the development visits screen. */
export let lastWatched: WatchedPlace[] = [];
const listeners = new Set<(places: WatchedPlace[]) => void>();
export const onWatchedChange = (listener: (places: WatchedPlace[]) => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// The development visits screen (waybi://dev/visits) watches a made-up place of its own while it's open; the person's
// real list waits and goes back to the phone when that screen closes.
let heldForTest: WatchedPlace[] | null = null;
export function holdForTest(places: WatchedPlace[] | null) {
  heldForTest = places;
  setWatchedPlaces(places ?? lastWatched);
}

function hand(places: WatchedPlace[]) {
  lastWatched = places;
  if (heldForTest === null) setWatchedPlaces(places);
  listeners.forEach((listener) => listener(places));
}

// Each read starts again after a refusal (a circle just joined or left can refuse for a moment), as the map's reads do.
const patiently =
  <T,>(watch: (onValue: (v: T) => void, onError: (e: Error) => void) => () => void) =>
  (onValue: (v: T) => void, onError: (e: Error) => void) =>
    watchPatiently<T>(watch, onValue, onError);

const sources: WatchSources = {
  circleIds: (uid) => patiently((on, err) => watchMyCircleIds(uid, on, err)),
  myPlaces: (uid) => patiently((on, err) => watchMyPlaces(uid, on, err)),
  quiet: (uid) => patiently((on, err) => watchMyQuietPlaces(uid, on, err)),
  arrivals: (uid) => patiently((on, err) => watchArrivalsAnswer(uid, on, err)),
  circlePlaces: (cid) => patiently((on, err) => watchCirclePlaces(cid, on, err)),
  membership: (cid, uid) =>
    patiently((on, err) =>
      watchMyMembership(
        cid,
        uid,
        (member) => on(member ? { level: member.level, breakUntil: member.breakUntil } : null),
        err,
      ),
    ),
};

const timers = {
  now: () => Date.now(),
  setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
  clearTimeout: (timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

export function useWatchPlaces(uid: string | null) {
  useEffect(() => {
    if (uid === null) {
      hand([]);
      return;
    }
    // Signing in clears the phone's places on its own tracking thread (GeofenceController.reset), which can land just
    // after a list the app handed over from its cache. So the first list for this account goes again a few seconds on.
    let again: ReturnType<typeof setTimeout> | null = null;
    const stop = syncWatchedPlaces(
      uid,
      sources,
      (places) => {
        hand(places);
        if (again === null) again = setTimeout(() => hand(lastWatched), 5_000);
      },
      timers,
    );
    return () => {
      if (again !== null) clearTimeout(again);
      stop();
    };
  }, [uid]);
}
