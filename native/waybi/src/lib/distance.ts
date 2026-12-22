// How Waybi writes a distance (owner, Dec 22): miles by default, kilometers for people who pick them, and the smaller
// unit when it's close (feet under a tenth of a mile, meters under a kilometer). Never a bare "m", which reads as
// minutes or miles: small metric distances say "meters". No React or Firebase here, so the checks run it with Node.

export type DistanceUnit = 'mi' | 'km';
export const DEFAULT_DISTANCE_UNIT: DistanceUnit = 'mi';

const FEET_PER_METER = 3.28084;
const METERS_PER_MILE = 1609.344;
/** Under a tenth of a mile shows in feet, as US map apps do. */
const FEET_UNTIL_M = METERS_PER_MILE / 10;

const grouped = (value: number) =>
  Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Two places at most after the point, with trailing zeros dropped: 0.2, 0.25, 1.5, 12. */
const short = (value: number, places: number) =>
  String(Number(value.toFixed(places)));

/**
 * A distance in the person's unit. `spoken` writes the unit out for a screen reader ("350 feet", "0.2 miles"), and is
 * what a metric distance under a kilometer always uses on screen too.
 */
export function formatDistance(
  meters: number,
  unit: DistanceUnit,
  { spoken = false }: { spoken?: boolean } = {},
): string {
  if (unit === 'mi') {
    if (meters < FEET_UNTIL_M) {
      // To the nearest 10 feet, since a place's ring isn't drawn finer than that.
      const feet = Math.round((meters * FEET_PER_METER) / 10) * 10;
      return `${grouped(feet)} ${spoken ? 'feet' : 'ft'}`;
    }
    const miles = meters / METERS_PER_MILE;
    const text = short(miles, miles < 10 ? 2 : 0);
    return `${text} ${spoken ? (text === '1' ? 'mile' : 'miles') : 'mi'}`;
  }
  if (meters < 1000) {
    const whole = Math.round(meters);
    return `${grouped(whole)} ${whole === 1 ? 'meter' : 'meters'}`;
  }
  const km = meters / 1000;
  const text = short(km, km < 10 ? 1 : 0);
  return `${text} ${spoken ? (text === '1' ? 'kilometer' : 'kilometers') : 'km'}`;
}
