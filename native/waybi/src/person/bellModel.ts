// The bell in the corner of a person's page (Nova, Dec 29: "the bell is only solid/filled if alerts are on for the
// current place"), and where the alerts screen opens from it ("we should consider their intent"). Pure, with type
// imports only, so scripts/checkPersonPage.mjs runs it with Node.

import type { AlertChoice } from '../data/alertsModel';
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

/** What the bell hands the alerts screen: the person, and the place to open on, so it starts with what they came for. */
export const alertsParams = (uid: string, place: PlaceNow | null, freshness: Freshness) =>
  place === null ? { uid } : { uid, at: place.pid, seen: isOldSpot(freshness) ? 'last' : 'now' };
