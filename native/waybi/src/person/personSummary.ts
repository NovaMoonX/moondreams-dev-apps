// The facts at the top of a person's page (#1602; canvas "Person sheet"): how old their spot is, how close they are to
// the viewer, and how exact the spot is. The canvas labelled the exactness **How close**, which reads as the distance
// to them, so that card now holds the distance and the exactness has a line of its own. Pure, with type imports only,
// so scripts/checkPersonPage.mjs runs it. Distances follow the units rule (miles by default, kilometers when chosen).
// The line under **Directions to {name}** is Open in maps' own, through `src/lib/directions.ts`.

import type { Freshness } from '../data/freshness';

/** The steps "How close" rounds up to, so a 12 m fix reads "Within 50 ft", never a falsely exact figure. */
const STEPS_M = [10, 20, 50, 100, 200, 500];
const STEPS_FT = [30, 50, 100, 200, 500];
const FEET_PER_M = 1 / 0.3048;
const M_PER_MILE = 1609.344;

/**
 * "How close" for a fix's accuracy in meters (the radius the phone reports the spot is within, about two times in
 * three on Android): rounded up to a step, so the page never claims more than the phone knows. Feet, then miles by
 * default; meters (spelled out), then km for people who chose kilometers (the units rule). Null when unknown.
 */
export function howClose(accuracyM: number | null, units: 'imperial' | 'metric' = 'imperial'): string | null {
  if (accuracyM === null || !Number.isFinite(accuracyM) || accuracyM < 0) return null;
  if (units === 'metric') {
    const step = STEPS_M.find((s) => accuracyM <= s);
    return step !== undefined ? `Within ${step} meters` : `Within ${Math.ceil(accuracyM / 1000)} km`;
  }
  const feet = accuracyM * FEET_PER_M;
  const step = STEPS_FT.find((s) => feet <= s);
  if (step !== undefined) return `Within ${step} ft`;
  const miles = accuracyM / M_PER_MILE;
  return `Within ${miles < 10 ? Math.ceil(miles * 10 - 1e-9) / 10 : Math.ceil(miles)} mi`;
}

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

/** How exact the spot is, in a line of its own: "Most likely within 50 ft of this spot." Null when unknown. */
export function exactLine(accuracyM: number | null, units: 'imperial' | 'metric' = 'imperial'): string | null {
  const close = howClose(accuracyM, units);
  return close === null ? null : `Most likely ${close[0].toLowerCase()}${close.slice(1)} of this spot.`;
}
