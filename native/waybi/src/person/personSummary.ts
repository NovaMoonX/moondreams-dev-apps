// The words at the top of a person's page (#1602; canvas "Person sheet": "Updated 2 min ago · How close: Within 20 m").
// Pure, with no imports, so scripts/checkPersonPage.mjs runs it. Distances are in metres for the beta (the places
// lane's suggestion, waiting on the owner's pick on the morning list). The line under **Directions to {name}** is Open
// in maps' own, through `src/lib/directions.ts`.

/** The steps "How close" rounds up to, so a 12 m fix reads "Within 20 m", never a falsely exact figure. */
const STEPS_M = [10, 20, 50, 100, 200, 500, 1000];

/**
 * "How close" for a fix's accuracy in metres (the radius the phone reports the spot is within, about two times in
 * three on Android): rounded up to a step, so the page never claims more than the phone knows. Null when unknown.
 */
export function howClose(accuracyM: number | null): string | null {
  if (accuracyM === null || !Number.isFinite(accuracyM) || accuracyM < 0) return null;
  const step = STEPS_M.find((s) => accuracyM <= s);
  if (step !== undefined) return step >= 1000 ? 'Within 1 km' : `Within ${step} m`;
  return `Within ${Math.ceil(accuracyM / 1000)} km`;
}

/** The main button's words. */
export const directionsButton = (name: string) => `Directions to ${name}`;
