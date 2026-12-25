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
/**
 * The framed area never gets shorter than this (a pin and a little room); the sheet is allowed to cover the rest when
 * it's opened up. It was 160, which on a folded Galaxy Fold's short cover screen won over the room kept for the map
 * credit, so a pin at the bottom of the frame sat half under the credit (Dec 24).
 */
const MIN_VISIBLE = 96;
/** With the What's new card up the map is shorter: room for the pins between the top controls and the row above it. */
const MIN_VISIBLE_WITH_CARD = 30;
/** Half a pin: a pin framed at the bottom edge reaches this far below it. */
const PIN_RADIUS = 18;

/**
 * The padding that keeps a framed spot in the part of the map the person can see: below the top controls, above
 * the sheet at `sheetHeight` (and whatever rides on it), with at least MIN_VISIBLE left between (less with the card up).
 */
export function framePadding(layout: {
  areaHeight: number;
  topCovered: number;
  bottomCovered: number;
  withCard?: boolean;
}): FramePadding {
  const top = layout.topCovered + EDGE;
  const roomForBottom = Math.max(EDGE, layout.areaHeight - top - (layout.withCard ? MIN_VISIBLE_WITH_CARD : MIN_VISIBLE));
  return { top, right: SIDE, bottom: Math.min(layout.bottomCovered + EDGE, roomForBottom), left: SIDE };
}

/**
 * Whether the What's new card can sit on the map: under the top controls there must still be room to frame the pins
 * clear of the card and of the row above it. On a screen too short for that it goes at the top of the list instead.
 */
export function cardFitsOnMap(layout: { areaHeight: number; topCovered: number; bottomCovered: number }): boolean {
  return layout.areaHeight - layout.topCovered - layout.bottomCovered >= EDGE + MIN_VISIBLE_WITH_CARD + PIN_RADIUS;
}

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
  return { kind: 'fit', bounds: [west, south, east, north], padding };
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
