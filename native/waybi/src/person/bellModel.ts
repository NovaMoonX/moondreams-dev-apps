// The bell in the corner of a person's page (Nova, Dec 29: "the bell is only solid/filled if alerts are on for the
// current place"), and where the alerts screen opens from it ("we should consider their intent"). Pure, with type
// imports only, so scripts/checkPersonPage.mjs runs it with Node.

import type { AlertChoice, FromSpot } from '../data/alertsModel';
import type { Freshness } from '../data/freshness';
import type { NotificationsState } from '../data/alerts';

/** The circle's place they're at, as the line under their name says it. */
export type PlaceNow = { pid: string; name: string };

/** An old spot is only where they were, so nothing here calls it now. */
export const isOldSpot = (freshness: Freshness) => freshness === 'gettingOld' || freshness === 'lastKnown';

export type BellInput = {
  /** Their name as the page shows it. */
  name: string;
  freshness: Freshness;
  /** The place under their name, or null: on the move, somewhere that isn't a place, or nothing to see. */
  place: PlaceNow | null;
  /** Their spot shows on this page. False on a break, Hidden, blocked, or Arrive & leave: the bell then says only what it opens. */
  seesSpot: boolean;
  /** What the viewer asked to hear about them at `place`; undefined until read. */
  choice: AlertChoice | undefined;
  /** Whether this phone can show the alert; null until read. */
  notifications: NotificationsState;
};

/**
 * Solid only when an alert is on for the place they're at now and this phone can show it. An outline everywhere else, and
 * the spoken label says which, since a screen reader can't see the fill. A break, Hidden and a block all read the same.
 */
export function alertsBell({ name, freshness, place, seesSpot, choice, notifications }: BellInput): {
  isOn: boolean;
  spoken: string;
} {
  const title = `Alerts about ${name}`;
  if (!seesSpot || (place === null && isOldSpot(freshness))) return { isOn: false, spoken: title };
  if (place === null) return { isOn: false, spoken: `${title}. They aren't at one of your circle's places now` };
  if (choice === undefined || notifications === null) return { isOn: false, spoken: title };
  const at = `${place.name}, where they ${isOldSpot(freshness) ? 'were last seen' : 'are now'}`;
  if (!choice.arrive && !choice.leave) return { isOn: false, spoken: `${title}. Off for ${at}` };
  if (notifications !== 'allowed') return { isOn: false, spoken: `${title}. Notifications are off on this phone` };
  return { isOn: true, spoken: `${title}. On for ${at}` };
}

/**
 * Where they are when it isn't a place yet, for **Add this place** on the alerts screen, or null when it can't be one
 * now: on the move, an old spot, a rough one (it can be a street away), or no spot at all. `words` is the line under
 * their name with nothing about you or how far away you are ("Near Halsey Street").
 */
export function somewhereNew(input: {
  cid: string | null;
  spot: { lat: number; lon: number; accuracyM?: number | null } | null;
  place: PlaceNow | null;
  freshness: Freshness;
  isMoving: boolean;
  roughM: number;
  words: string | null;
}): FromSpot | null {
  const { cid, spot, place, freshness, isMoving, roughM, words } = input;
  if (cid === null || spot === null || place !== null || isMoving) return null;
  if (freshness !== 'live' && freshness !== 'recent') return null;
  if ((spot.accuracyM ?? 0) > roughM) return null;
  return { cid, lat: spot.lat, lng: spot.lon, words: words ?? 'Their spot is on the map' };
}

/** What the bell hands the alerts screen: the person, and where they are, so it starts with what they came for. */
export const alertsParams = (
  uid: string,
  place: PlaceNow | null,
  freshness: Freshness,
  here: FromSpot | null = null,
) => {
  if (place !== null) return { uid, at: place.pid, seen: isOldSpot(freshness) ? 'last' : 'now' };
  if (here === null) return { uid };
  return { uid, cid: here.cid, lat: String(here.lat), lng: String(here.lng), words: here.words };
};

/** The same, read back on the alerts screen; null when any part is missing. */
export function readSomewhereNew(params: {
  cid?: string;
  lat?: string;
  lng?: string;
  words?: string;
}): FromSpot | null {
  const { cid, lat, lng, words } = params;
  if (!cid || !lat || !lng || !words) return null;
  const spot = { lat: Number(lat), lng: Number(lng) };
  return Number.isFinite(spot.lat) && Number.isFinite(spot.lng) ? { cid, ...spot, words } : null;
}
