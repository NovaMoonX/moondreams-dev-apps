// The facts at the top of a person's page (#1602; canvas "Person sheet"): how old their spot is, and how close they
// are to the viewer. How exact the spot is has no line here (Nova, Dec 29: it belongs in the help center); a rough spot
// says **Around** and **About** instead (`closeFact` below, src/map/whereLine.ts). Pure, with type imports only,
// so scripts/checkPersonPage.mjs runs it. Distances follow the units rule (miles by default, kilometers when chosen).
// The line under **Directions to {name}** is Open in maps' own, through `src/lib/directions.ts`.

import type { Freshness } from '../data/freshness';

/** The main button's words; someone with no name yet gets no stand-in ("Directions to Circle member"). */
export const directionsButton = (name: string | null) => (name === null ? 'Directions' : `Directions to ${name}`);

/** Closer than this, whatever the phones report, "20 ft away" would claim more than two phones can know. */
const RIGHT_BY_M = 30;
/** Past this a spot is rough (`ROUGH_M` in src/map/whereLine.ts): the distance reads "About", never "Right by you". */
const ROUGH_M = 100;

export type Fact = { label: string; value: string };

/**
 * **Updated** or, for an old spot, **Last seen**, as everywhere else; `Live` while Live shows. Null with no spot. The
 * age comes worded (`formatAge`), as the map's list says it.
 */
export function updatedFact(freshness: Freshness, ageText: string): Fact | null {
  if (freshness === 'none' || freshness === 'break') return null;
  if (freshness === 'live') return { label: 'Updated', value: 'Live' };
  const old = freshness === 'gettingOld' || freshness === 'lastKnown';
  return { label: old ? 'Last seen' : 'Updated', value: ageText };
}

/** The viewer's own spot, as a distance can lean on it: `still` where they are, `moving` a few minutes behind. */
export type MySpot = 'still' | 'moving';

/**
 * How far the person is from the viewer, or null when either spot is missing (the caller gives none for a viewer's
 * spot that has gone old). An old spot is only where they were, so its card says that spot is far, never that they
 * are; and while the viewer moves, their own phone's spots come minutes apart, so the card says it counts from the
 * last one. `distance` words meters (src/lib/units.ts).
 */
export function closeFact(
  {
    meters,
    accuracyM,
    freshness,
    mine,
  }: { meters: number | null; accuracyM: number | null; freshness: Freshness; mine: MySpot },
  distance: (meters: number) => string | null,
): Fact | null {
  if (meters === null || freshness === 'none' || freshness === 'break') return null;
  const old = freshness === 'gettingOld' || freshness === 'lastKnown';
  const label = old ? 'That spot is' : mine === 'moving' ? 'From your last spot' : 'How close';
  const accuracy = accuracyM ?? 0;
  const rough = accuracy > ROUGH_M;
  if (!rough && mine === 'still' && meters <= Math.max(RIGHT_BY_M, accuracy)) return { label, value: 'Right by you' };
  const words = distance(meters);
  if (words === null) return null;
  return { label, value: rough || mine === 'moving' ? `About ${words} away` : `${words} away` };
}
