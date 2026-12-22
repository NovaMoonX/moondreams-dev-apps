// How far and how long, worded the one way every screen uses (owner, Dec 22): miles by default, kilometres for people
// who choose them, feet or metres up close, and minutes always "min", so a bare "m" never reads as minutes or miles.

export type Units = 'imperial' | 'metric';

export const DEFAULT_UNITS: Units = 'imperial';

const FEET_PER_METER = 1 / 0.3048;
const METERS_PER_MILE = 1609.344;
const FEET_PER_MILE = 5280;
const FEET_UNDER = FEET_PER_MILE / 10;
// A float like 30.000000001 must not step up to the next 10 when rounding up.
const EPSILON = 1e-9;

type Options = { long?: boolean };

const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const ceilTo = (value: number, step: number) => Math.ceil(value / step - EPSILON) * step;
const oneDecimal = (value: number) => String(Math.round(value * 10) / 10);

function unitWord(unit: 'ft' | 'mi' | 'm' | 'km', value: number, long: boolean) {
  if (!long) return unit;
  const one = value === 1;
  if (unit === 'ft') return one ? 'foot' : 'feet';
  if (unit === 'mi') return one ? 'mile' : 'miles';
  if (unit === 'km') return one ? 'kilometre' : 'kilometres';
  return one ? 'metre' : 'metres';
}

const show = (value: number, text: string, unit: 'ft' | 'mi' | 'm' | 'km', long: boolean) =>
  `${text} ${unitWord(unit, value, long)}`;

function far(value: number, unit: 'mi' | 'km', up: boolean, long: boolean) {
  const tenth = up ? ceilTo(value, 0.1) : Math.round(value * 10) / 10;
  if (tenth < 10) return show(tenth, oneDecimal(tenth), unit, long);
  const whole = up ? ceilTo(value, 1) : Math.round(value);
  return show(whole, String(whole), unit, long);
}

/**
 * A distance between two spots: feet under about 0.1 mi, then miles (metres under 1 km, then kilometres for metric).
 * null for a distance that isn't a number or is below zero.
 */
export function formatDistance(meters: number, units: Units, options: Options = {}): string | null {
  if (!Number.isFinite(meters) || meters < 0) return null;
  const long = options.long ?? false;
  if (units === 'metric') {
    const near = meters === 0 ? 0 : Math.max(10, roundTo(meters, 10));
    if (near < 1000) return show(near, String(near), 'm', long);
    return far(meters / 1000, 'km', false, long);
  }
  const feet = meters * FEET_PER_METER;
  const near = feet === 0 ? 0 : Math.max(10, roundTo(feet, feet < 100 ? 10 : 50));
  if (near < FEET_UNDER) return show(near, String(near), 'ft', long);
  return far(meters / METERS_PER_MILE, 'mi', false, long);
}

/**
 * How exact a spot is, rounded up so it never claims more than the phone knows: "About 70 ft", "About 20 m".
 * null for an accuracy that isn't a number or is below zero.
 */
export function formatAccuracy(meters: number, units: Units, options: Options = {}): string | null {
  if (!Number.isFinite(meters) || meters < 0) return null;
  const long = options.long ?? false;
  if (units === 'metric') {
    const near = Math.max(5, ceilTo(meters, meters < 100 ? 5 : 10));
    if (near < 1000) return `About ${show(near, String(near), 'm', long)}`;
    return `About ${far(meters / 1000, 'km', true, long)}`;
  }
  const feet = meters * FEET_PER_METER;
  const near = Math.max(10, ceilTo(feet, feet < 100 ? 10 : 50));
  if (near < FEET_UNDER) return `About ${show(near, String(near), 'ft', long)}`;
  return `About ${far(meters / METERS_PER_MILE, 'mi', true, long)}`;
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
