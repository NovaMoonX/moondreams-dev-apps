// How far and how long, worded the one way every screen uses (owner, Dec 22): miles by default, kilometers for people
// who choose them, feet or meters (spelled out) up close, and minutes always "min", so a bare "m" never reads as minutes or miles.
// Every function takes meters (a place keeps its size in meters whichever unit made it); a radius, a distance between
// two spots and a slider's readout all go through formatDistance.

export type Units = 'imperial' | 'metric';

export const DEFAULT_UNITS: Units = 'imperial';

const FEET_PER_METER = 1 / 0.3048;
const METERS_PER_MILE = 1609.344;
const FEET_PER_MILE = 5280;
// Feet under a tenth of a mile (528 ft), meters under a kilometer: where maps switch to the bigger unit.
const FEET_UNDER = FEET_PER_MILE / 10;
const METERS_UNDER = 1000;
// A float like 30.000000001 must not step up to the next 10 when rounding up.
const EPSILON = 1e-9;

type Unit = 'ft' | 'mi' | 'm' | 'km';
export type FormatOptions = {
  /** Whole words ("300 feet", "1 mile") for screen readers and roomy lines. */
  long?: boolean;
  /**
   * Steps of 0.05 under 1 mi or 1 km ("0.25 mi"), for a readout that follows a slider and must move as it moves.
   * Everything else is worded the same.
   */
  fine?: boolean;
};

const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const ceilTo = (value: number, step: number) => Math.ceil(value / step - EPSILON) * step;
// Drops float noise (0.30000000000000004) and trailing zeros ("1", "0.25").
const tidy = (value: number) => Math.round(value * 100) / 100;

function unitWord(unit: Unit, value: number, long: boolean) {
  const one = value === 1;
  // Meters are always spelled out: the owner read "20 m" as minutes or miles (Dec 22). "km" is clear enough short.
  if (unit === 'm') return one ? 'meter' : 'meters';
  if (!long) return unit;
  if (unit === 'ft') return one ? 'foot' : 'feet';
  if (unit === 'mi') return one ? 'mile' : 'miles';
  return one ? 'kilometer' : 'kilometers';
}

const show = (value: number, unit: Unit, long: boolean) => {
  const shown = tidy(value);
  // "2,573 mi", so a far spot is read at a glance.
  return `${String(shown).replace(/\B(?=(\d{3})+$)/, ',')} ${unitWord(unit, shown, long)}`;
};

// Miles or kilometers: one decimal under 10 (two steps of 0.05 under 1 when fine), whole numbers from 10.
function far(value: number, unit: 'mi' | 'km', up: boolean, { long = false, fine = false }: FormatOptions) {
  const step = fine && value < 1 ? 0.05 : 0.1;
  const stepped = up ? ceilTo(value, step) : roundTo(value, step);
  if (tidy(stepped) < 10) return show(stepped, unit, long);
  return show(up ? ceilTo(value, 1) : Math.round(value), unit, long);
}

/**
 * A distance or a radius: feet under about 0.1 mi, then miles; for metric, meters under 1 km, then kilometers.
 * Feet go in steps of 10 under 100 ft and 50 after it ("350 ft"), meters in steps of 10 ("150 meters").
 * null for a distance that isn't a number or is below zero.
 */
export function formatDistance(meters: number, units: Units, options: FormatOptions = {}): string | null {
  if (!Number.isFinite(meters) || meters < 0) return null;
  const long = options.long ?? false;
  if (units === 'metric') {
    const near = meters === 0 ? 0 : Math.max(10, roundTo(meters, 10));
    if (near < METERS_UNDER) return show(near, 'm', long);
    return far(meters / 1000, 'km', false, options);
  }
  const feet = meters * FEET_PER_METER;
  const near = feet === 0 ? 0 : Math.max(10, roundTo(feet, feet < 100 ? 10 : 50));
  if (near < FEET_UNDER) return show(near, 'ft', long);
  return far(meters / METERS_PER_MILE, 'mi', false, options);
}

/**
 * How exact a spot is, rounded up so it never claims more than the phone knows: "About 70 ft", "About 20 meters".
 * null for an accuracy that isn't a number or is below zero.
 */
export function formatAccuracy(meters: number, units: Units, options: FormatOptions = {}): string | null {
  if (!Number.isFinite(meters) || meters < 0) return null;
  const long = options.long ?? false;
  if (units === 'metric') {
    const near = Math.max(5, ceilTo(meters, meters < 100 ? 5 : 10));
    if (near < METERS_UNDER) return `About ${show(near, 'm', long)}`;
    return `About ${far(meters / 1000, 'km', true, options)}`;
  }
  const feet = meters * FEET_PER_METER;
  const near = Math.max(10, ceilTo(feet, feet < 100 ? 10 : 50));
  if (near < FEET_UNDER) return `About ${show(near, 'ft', long)}`;
  return `About ${far(meters / METERS_PER_MILE, 'mi', true, options)}`;
}

/** A length of time in minutes, worded "18 min" or "1 hr 5 min", never a bare "m". Under a minute is "Under 1 min". */
export function formatMinutes(minutes: number): string | null {
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  const whole = Math.round(minutes);
  if (whole < 1) return 'Under 1 min';
  if (whole < 60) return `${whole} min`;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}
