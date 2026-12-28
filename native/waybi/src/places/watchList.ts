import { type ArrivalsAnswer, sharesArrivals } from '../arrivals/arrivalsModel';
import type { CirclePlace, OwnPlace } from './placeModel';

// Which places this phone watches for arriving and leaving (#1605), as plain data the tracking code can register as
// geofences. Pure, so the choice of places is checked on its own (`npm run check:waybi-place-watch`). The phone's own
// geofence limit (100 on Android, 20 on iPhone) is the native side's: it picks the nearest places itself (#1701).

/** What the person shares with one circle, as far as places go. */
export type CircleSharing = {
  cid: string;
  /** Live (`stream`), On the map (`live`) and Arrive & leave (`places`) all include arriving and leaving; Nothing doesn't. */
  // The same values as `SharingLevel` in src/data/sharing.ts, spelled out so the repo's scripts can check this file
  // without the app's Firebase packages.
  level: 'stream' | 'live' | 'places' | 'nothing';
  /** While a break runs, the circle hears nothing. */
  breakUntil: number | null;
};

/** One place to watch, once however many circles it is in. */
/** In the shape the native side takes (`setWatchedPlaces` in modules/waybi-tracking), so `lon`, not `lng`. */
export type WatchedPlace = {
  lat: number;
  lon: number;
  /** Stable across re-picks: `own/{pid}` for the person's own, `{cid}/{createdBy}/{pid}` for someone else's. */
  id: string;
  name: string;
  radiusM: number;
  /** The circles that hear about it; empty for an own place no circle hears about (kept for the person's own day). */
  reportTo: string[];
};

/** Whether a circle hears about the person arriving and leaving right now, by its level, their answer and any break. */
export const circleHears = (sharing: CircleSharing, arrivals: ArrivalsAnswer, now: number) =>
  sharesArrivals(sharing.level, arrivals) &&
  (sharing.breakUntil === null || sharing.breakUntil <= now);

/**
 * Every place worth watching: the person's own places (reported to the circles each is in that hears them), and the
 * other places in circles that hear them, except the ones they turned "People can hear when I'm here" off for. A
 * place the person added shows once, though it has a copy in each circle.
 */
export function placesToWatch(input: {
  uid: string;
  own: OwnPlace[];
  byCircle: Record<string, CirclePlace[]>;
  sharing: CircleSharing[];
  /** Circle places the person turned "People can hear when I'm here" off for, by circle. */
  quiet: Record<string, string[]>;
  /** The person's answer to being asked about arrivals; no answer counts as no. */
  arrivals: ArrivalsAnswer;
  now: number;
}): WatchedPlace[] {
  const { uid, own, byCircle, sharing, quiet, arrivals, now } = input;
  const hearing = new Set(
    sharing.filter((circle) => circleHears(circle, arrivals, now)).map((c) => c.cid),
  );
  const isQuiet = (cid: string, pid: string) =>
    (quiet[cid] ?? []).includes(pid);
  // The circle copies of the person's own places, already watched as their own.
  const ownCopies = new Set(
    own.flatMap((place) => place.circleIds.map((cid) => `${cid}/${place.pid}`)),
  );

  const mine = own.map((place) => ({
    id: `own/${place.pid}`,
    name: place.name,
    lat: place.lat,
    lon: place.lng,
    radiusM: place.radiusM,
    reportTo: place.circleIds
      .filter((cid) => hearing.has(cid) && !isQuiet(cid, place.pid))
      .sort(),
  }));

  // Someone else's place, or one the person left with a circle and no longer has as their own.
  const others = new Map<string, WatchedPlace>();
  [...hearing].sort().forEach((cid) => {
    (byCircle[cid] ?? []).forEach((place) => {
      if (place.createdBy === uid && ownCopies.has(`${cid}/${place.pid}`))
        return;
      if (isQuiet(cid, place.pid)) return;
      const id = `${cid}/${place.createdBy}/${place.pid}`;
      others.set(id, {
        id,
        name: place.name,
        lat: place.lat,
        lon: place.lng,
        radiusM: place.radiusM,
        reportTo: [cid],
      });
    });
  });
  return [...mine, ...others.values()];
}
