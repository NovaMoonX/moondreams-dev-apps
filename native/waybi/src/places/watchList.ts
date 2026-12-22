import {
  type CirclePlace,
  distanceM,
  type OwnPlace,
  type Spot,
} from './placeModel';

// Which places this phone watches for arriving and leaving (#1605), as plain data the tracking code can register as
// geofences. Pure, so the choice of places is checked on its own (`npm run check:waybi-place-watch`) and the tracking
// side only registers what it is handed.

/** What the person shares with one circle, as far as places go. */
export type CircleSharing = {
  cid: string;
  /** Live and On the map both include arriving and leaving; Nothing doesn't. */
  level: 'live' | 'places' | 'nothing';
  /** While a break runs, the circle hears nothing. */
  breakUntil: number | null;
};

/** One place to watch, once however many circles it is in. */
export type WatchedPlace = Spot & {
  /** Stable across re-picks: `own/{pid}` for the person's own, `{cid}/{createdBy}/{pid}` for someone else's. */
  id: string;
  name: string;
  radiusM: number;
  /** The circles that hear about it; empty for an own place no circle hears about (kept for the person's own day). */
  reportTo: string[];
};

export type WatchPlan = {
  /** The places to register, nearest first. */
  places: WatchedPlace[];
  /**
   * When some places were left out for the phone's limit: a ring around the person, inside which none of the
   * left-out places can start. Leaving it means picking again. Null when every place fits.
   */
  ring: (Spot & { radiusM: number }) | null;
};

/** The most geofences each platform allows one app. iOS's 20 keeps one for the re-pick ring. */
export const GEOFENCE_LIMIT = { android: 100, ios: 20 } as const;

/** The smallest re-pick ring: phones don't notice a geofence much smaller than this reliably. */
export const MIN_RING_M = 100;

/** Whether a circle hears about the person arriving and leaving right now. */
export const circleHears = (sharing: CircleSharing, now: number) =>
  sharing.level !== 'nothing' &&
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
  now: number;
}): WatchedPlace[] {
  const { uid, own, byCircle, sharing, quiet, now } = input;
  const hearing = new Set(
    sharing.filter((circle) => circleHears(circle, now)).map((c) => c.cid),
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
    lng: place.lng,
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
        lng: place.lng,
        radiusM: place.radiusM,
        reportTo: [cid],
      });
    });
  });
  return [...mine, ...others.values()];
}

/**
 * The places to register when the phone allows `limit` geofences: all of them when they fit; otherwise the nearest
 * `limit - 1`, by distance to their edge, and a ring around the person that reaches no further than the nearest
 * left-out place's edge, so nothing left out can be arrived at before the phone picks again.
 */
export function planWatch(
  places: WatchedPlace[],
  spot: Spot | null,
  limit: number,
): WatchPlan {
  if (places.length <= limit || spot === null) {
    // With no spot yet, there is nothing to measure from: the first `limit` go in, and the next spot re-picks.
    return {
      places: places.slice(0, spot === null ? limit : places.length),
      ring: null,
    };
  }
  const byEdge = places
    .map((place) => ({
      place,
      edgeM: Math.max(0, distanceM(spot, place) - place.radiusM),
    }))
    .sort((a, b) => a.edgeM - b.edgeM || a.place.id.localeCompare(b.place.id));
  const kept = byEdge.slice(0, limit - 1);
  const firstLeft = byEdge[limit - 1];
  return {
    places: kept.map(({ place }) => place),
    // Never wider than the nearest left-out edge, so that place can't be reached unnoticed. Inside a crowd of places
    // it can be the smallest ring, and the phone picks again sooner.
    ring: {
      lat: spot.lat,
      lng: spot.lng,
      radiusM: Math.max(MIN_RING_M, firstLeft.edgeM),
    },
  };
}
