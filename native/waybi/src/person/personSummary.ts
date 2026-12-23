// The words at the top of a person's page (#1602; canvas "Person sheet": "Updated 2 min ago · How close: Within 50 ft").
// Pure, with no imports, so scripts/checkPersonPage.mjs runs it. Distances follow the units rule (miles by default,
// kilometers when chosen). The line under **Directions to {name}** is Open
// in maps' own, through `src/lib/directions.ts`.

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

/** The main button's words. */
export const directionsButton = (name: string) => `Directions to ${name}`;
