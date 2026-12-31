// The speed under a moving person's picture on the map (Nova, Dec 31: "show it on their avatar in some way", because
// "that's where a user will look"). Pure, with type imports only, so scripts/checkSpeedMark.mjs runs it with Node.

import type { Freshness } from '../data/freshness';

type Units = 'imperial' | 'metric';
type Spot = { lat: number; lon: number };
export type Mover = {
  freshness: Freshness;
  /** Their Live is slowed: a speed from minutes ago isn't how fast they go now. */
  slowed: boolean;
  /** `isMoving` (src/map/whereLine.ts). */
  isMoving: boolean;
  speedMps: number | null;
};

const PER_MPS = { imperial: 2.236936, metric: 3.6 } as const;
const inUnits = (mps: number, units: Units) => Math.round(mps * PER_MPS[units]);

/** "62 mph" or "100 km/h", with the number held to its unit. */
export const formatSpeed = (mps: number, units: Units): string =>
  `${inUnits(mps, units)}\u00a0${units === 'metric' ? 'km/h' : 'mph'}`;

/** What a screen reader says: "62 miles per hour". */
export function spokenSpeed(mps: number, units: Units): string {
  const count = inUnits(mps, units);
  const unit = units === 'metric' ? 'kilometer' : 'mile';
  return `${count} ${unit}${count === 1 ? '' : 's'} per hour`;
}

/** How fast someone goes right now, or null: only on a fresh Live, while they move, and never "0". */
export function speedOf({ freshness, slowed, isMoving, speedMps }: Mover): number | null {
  if (freshness !== 'live' || slowed || !isMoving || speedMps === null) return null;
  return inUnits(speedMps, 'imperial') >= 1 ? speedMps : null;
}

/** Two speeds this close (about 5 mph) are the same ride. */
export const TOGETHER_MPS = 2.3;

/**
 * One speed for people who share a pin: only when every one of them moves at about the same speed, so it never says
 * someone standing still is moving. Yours isn't known here, so with you among them it shows only while you move too.
 */
export function sharedSpeed(speeds: (number | null)[], me: 'moving' | 'still' | 'absent'): number | null {
  if (speeds.length === 0 || me === 'still') return null;
  const known = speeds.filter((speed): speed is number => speed !== null);
  if (known.length !== speeds.length) return null;
  if (Math.max(...known) - Math.min(...known) > TOGETHER_MPS) return null;
  return known.reduce((sum, speed) => sum + speed, 0) / known.length;
}

/** A shown speed stays this long, since Android pictures the pin again for each new one. */
export const SPEED_HOLD_MS = 3000;
/** How long until a new speed may show, given when the one on show came up. */
export const holdFor = (shownAtMs: number, nowMs: number): number =>
  Math.max(0, Math.min(SPEED_HOLD_MS, shownAtMs + SPEED_HOLD_MS - nowMs));

/** The mark's height at a text size, which it follows up to 1.3. */
export const markHeight = (fontScale: number): number => Math.round(22 * Math.min(Math.max(fontScale, 1), 1.3));
/** How far the mark tucks under the picture. */
export const MARK_TUCK_PT = 8;

/** The widest mark is about 100 points; it reaches this far under the pin's middle at the largest text. */
const REACH = { half: 50, from: 16, to: 72 } as const;

/**
 * Whether the mark goes above the picture instead of under it: only when someone's pin sits where it would be and
 * nobody's sits above, so it never covers a person who is near.
 */
export function markAbove(at: Spot, others: readonly Spot[], zoom: number): boolean {
  const scale = (512 * 2 ** zoom) / 360;
  const squeeze = Math.cos((at.lat * Math.PI) / 180);
  const taken = (from: number, to: number) =>
    others.some((other) => {
      const x = (other.lon - at.lon) * scale;
      const y = (-(other.lat - at.lat) * scale) / squeeze;
      return Math.abs(x) <= REACH.half && y >= from && y <= to;
    });
  return taken(REACH.from, REACH.to) && !taken(-REACH.to, -REACH.from);
}
