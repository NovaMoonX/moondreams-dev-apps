// How the map frames a circle: one box around every spot on show, kept clear of the top controls and of the people
// sheet at its current height, and when to frame it (on show, once its first spots are in, never after the person
// moves the map). Pure, so `npm run map-frame:check` runs it on Node.

export type FrameSpot = { lat: number; lon: number };
export type FramePadding = { top: number; right: number; bottom: number; left: number };
export type CameraFrame =
  | { kind: 'fit'; bounds: [number, number, number, number]; padding: FramePadding }
  | { kind: 'center'; center: [number, number]; zoom: number; padding: FramePadding };

/** One person, or people standing together: street level rather than the closest zoom the map has. */
export const SINGLE_SPOT_ZOOM = 15;
/** Spots closer than this (in degrees, about 100 m) are framed as one. */
const TOGETHER_DEG = 0.001;
/** Room around the box for a pin's own size, past the top controls and the sheet. */
const EDGE = 32;
const SIDE = 48;
/** The right side past the round buttons (44, 16 from the edge) and half a pin, so nobody's pin is under one of them. */
const BUTTONS_SIDE = 16 + 44 + 8 + 30;
/**
 * The framed area never gets shorter than this (a pin and a little room); the sheet is allowed to cover the rest when
 * it's opened up. It was 160, which on a folded Galaxy Fold's short cover screen won over the room kept for the map
 * credit, so a pin at the bottom of the frame sat half under the credit (Dec 24).
 */
const MIN_VISIBLE = 96;

/**
 * The padding that keeps a framed spot in the part of the map the person can see: below the top controls, above
 * the sheet at `sheetHeight` (and whatever rides on it), with at least MIN_VISIBLE left between.
 */
export function framePadding(layout: { areaHeight: number; topCovered: number; bottomCovered: number }): FramePadding {
  const top = layout.topCovered + EDGE;
  const roomForBottom = Math.max(EDGE, layout.areaHeight - top - MIN_VISIBLE);
  return { top, right: SIDE, bottom: Math.min(layout.bottomCovered + EDGE, roomForBottom), left: SIDE };
}

/** The middle rest of the sheet stays at least this much taller than folded, however tall the card is. */
const ABOVE_FOLDED = 24;

/**
 * How tall the people sheet is at its middle rest. With the What's new card up the list gives up the card's room, so
 * the map keeps its height and its people stay as far apart as before (a map shortened by the card drew two people on
 * top of each other at the owner's text size).
 */
export function middleSheetHeight(areaHeight: number, shares: readonly number[], cardRoom: number): number {
  return Math.max(areaHeight * shares[1] - cardRoom, Math.min(areaHeight * shares[1], areaHeight * shares[0] + ABOVE_FOLDED));
}

/**
 * Who the map frames: the other people on show, never you as well, since you know where you are and open Waybi to see
 * where they are (Nova, Dec 28: "We should always have that consideration for Waybi"). You're in view anyway when
 * you're near them, and Center on me goes to you. With nobody else on show (alone, or everyone Hidden or on a break),
 * it frames you.
 */
export function whoToFrame<T>(me: T | null, others: readonly T[]): T[] {
  if (others.length > 0) return [...others];
  return me === null ? [] : [me];
}

/**
 * Whether **See everyone** shows: two or more others on the map, and someone out of the part of it on show. With one
 * other person, their own marker at the map's edge already takes you to them.
 */
export const offersEveryone = (othersOnMap: number, outOfView: number): boolean => othersOnMap > 1 && outOfView > 0;

/** Where the camera goes to show every spot, or null when there is none. */
export function cameraFrame(spots: FrameSpot[], padding: FramePadding): CameraFrame | null {
  if (spots.length === 0) return null;
  const lons = spots.map((spot) => spot.lon);
  const lats = spots.map((spot) => spot.lat);
  const west = Math.min(...lons);
  const east = Math.max(...lons);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  if (east - west < TOGETHER_DEG && north - south < TOGETHER_DEG) {
    return { kind: 'center', center: [(west + east) / 2, (south + north) / 2], zoom: SINGLE_SPOT_ZOOM, padding };
  }
  return { kind: 'fit', bounds: [west, south, east, north], padding: { ...padding, right: BUTTONS_SIDE } };
}

/** What framing has done for the circle on show. */
export type FrameState = { cid: string | null; holders: string; done: boolean };
export type FrameInput = {
  cid: string | null;
  /** Everyone whose spot is on show, sorted and joined: only a new face changes it, never a spot moving. */
  holders: string;
  /** Every spot this circle reads has answered (a spot, none, or a failure). */
  allRead: boolean;
  /** Long enough has passed since the first spot came in to stop waiting for a slow one. */
  waited: boolean;
  /** The person has moved the map, or tapped someone to go to them, since this circle came on show. */
  touched: boolean;
};

export const FRAME_START: FrameState = { cid: null, holders: '', done: false };

/**
 * Whether to frame now, and what framing has done after. A circle is framed when it comes on show, once its first
 * batch of spots is in (or a slow one has kept it waiting), and once more if a slow spot then adds someone; never
 * again after that or after the person has moved the map, so updates don't fight their panning.
 */
export function nextFrameStep(prev: FrameState, input: FrameInput): { frame: boolean; state: FrameState } {
  const state = prev.cid === input.cid ? prev : { cid: input.cid, holders: '', done: false };
  if (state.done || input.holders === '') return { frame: false, state };
  if (input.touched) return { frame: false, state: { ...state, done: true } };
  if (!input.allRead && !input.waited) return { frame: false, state };
  if (input.holders === state.holders) return { frame: false, state: { ...state, done: input.allRead } };
  return { frame: true, state: { cid: input.cid, holders: input.holders, done: input.allRead } };
}
