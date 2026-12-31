// Pins that sit on top of each other on the map, gathered into piles (Nova, Dec 23: "how do we handle pins that are
// overlapped to the point where it's difficult to view them individually?"). Pure, so `npm run pin-piles:check` runs
// it on Node, and the all-circles map (#1772) can use the same piles.
//
// What a tap on a pile does:
// - The pins come apart by zooming in: the map zooms to the first level where they no longer touch.
// - They don't (two people at home, or apart only past the map's closest zoom): the pile opens out into a small ring
//   around the spot, one pin each, and each can be tapped.

import { covers, reachOf } from './groupShape.ts';

export type PilePin = { id: string; lon: number; lat: number };
export type Pile = {
  /** Sorted and joined ids: the same people make the same key whatever the order. */
  key: string;
  ids: string[];
  center: [number, number];
};

/** MapLibre's tiles are 512 points wide at zoom 0. */
const TILE = 512;
/** Two pins closer than this many points on the screen touch (a pin is 40 to 44 points across). */
export const PIN_TOUCH_PT = 44;
/**
 * Room left between two pins once a tap has pulled them apart: touching at the edge still read as overlapping on the
 * Mac's emulator (Dec 25), and Nova's rule is that dots never overlap.
 */
export const APART_GAP_PT = 12;
/** The closest the map zooms when it pulls a pile apart; past this, streets lose their names. */
export const PILE_MAX_ZOOM = 18;
/** How far from the spot each pin of an opened pile sits, in points. */
export const RING_PT = 52;
/** The same around a place's icon and name: wider than tall, since a name is. */
export const PLACE_RING_PT = { across: 104, down: 84 } as const;
/** Two people beside a place's name. */
export const PLACE_PAIR_PT = 84;
/** The widest a place's name is drawn between them. */
export const PLACE_NAME_PT = { pair: 110, ring: 128 } as const;
/** At most this many pins open out in the first ring; the next ones go around it, so no pin sits on another. */
const RING_FIRST = 8;
/** Fewer around a place, so nobody sits on the ends of its name. */
const PLACE_RING_FIRST = 6;
/** From one opened pin's middle to the next. */
const RING_STEP_PT = 50;

/** Where a spot is on the whole world's picture at `zoom`, in points. */
export function worldPoint(lon: number, lat: number, zoom: number): [number, number] {
  const size = TILE * 2 ** zoom;
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return [((lon + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}

/** The spot at a point on the whole world's picture at `zoom`. */
export function worldSpot(x: number, y: number, zoom: number): [number, number] {
  const size = TILE * 2 ** zoom;
  const lon = (x / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return [lon, (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))];
}

/**
 * The piles at `zoom`: pins that touch share a pile, and so does anyone the pile's own white shape would cover, since
 * a shape is bigger than a pin and nobody may end up behind it (docs/waybi/map-overlaps.md). A pin alone is a pile of
 * one. Piles come in the order of their first pin, so a pile keeps its place as pins move. Two piles become one until
 * no two cover each other, so it always ends.
 */
export function pilesAt(pins: PilePin[], zoom: number, touchPt = PIN_TOUCH_PT, held: readonly string[] = []): Pile[] {
  // Which pile each pin was in last time, so pins that were together hold together a little longer (HOLD_PT).
  const heldIn = new Map<string, number>();
  held.forEach((key, n) => key.split(',').forEach((id) => heldIn.set(id, n)));
  type Group = { members: number[]; at: [number, number]; held: number | null };
  const points = pins.map((pin) => worldPoint(pin.lon, pin.lat, zoom));
  const groups: Group[] = pins.map((pin, i) => ({ members: [i], at: points[i], held: heldIn.get(pin.id) ?? null }));
  const together = (a: Group, b: Group): boolean => {
    const hold = a.held !== null && a.held === b.held ? HOLD_PT : 0;
    if (a.members.length === 1 && b.members.length === 1)
      return Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < touchPt + hold;
    const reach = (group: Group) => reachOf(group.members.length, group.members.length > 1);
    return covers(a.at, reach(a), b.at, reach(b), hold + touchPt - PIN_TOUCH_PT);
  };
  const join = (a: Group, b: Group): Group => {
    const members = [...a.members, ...b.members].sort((x, y) => x - y);
    const middle = (axis: 0 | 1) => members.reduce((sum, i) => sum + points[i][axis], 0) / members.length;
    return { members, at: [middle(0), middle(1)], held: a.held === b.held ? a.held : null };
  };
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      if (!together(groups[i], groups[j])) continue;
      groups[i] = join(groups[i], groups[j]);
      groups.splice(j, 1);
      // The new shape can reach someone the smaller one didn't, so look at everyone again.
      i = -1;
      break;
    }
  }
  return groups.map(({ members }) => {
    const ids = members.map((i) => pins[i].id);
    const lon = members.reduce((sum, i) => sum + pins[i].lon, 0) / members.length;
    const lat = members.reduce((sum, i) => sum + pins[i].lat, 0) / members.length;
    return { key: [...ids].sort().join(','), ids, center: [lon, lat] };
  });
}

/**
 * The zoom where a pile comes apart as far as the map can pull it, or null when even the closest zoom keeps everyone
 * together: then the pile opens out instead. People at one spot stay a pile of their own there, so someone down the
 * street is never drawn beside them. Whole steps of a quarter, from just past `fromZoom`.
 */
export function zoomToSeparate(pins: PilePin[], fromZoom: number, maxZoom = PILE_MAX_ZOOM): number | null {
  if (pins.length < 2) return null;
  const parts = (zoom: number) => pilesAt(pins, zoom, PIN_TOUCH_PT + APART_GAP_PT).length;
  const most = parts(maxZoom);
  if (most < 2) return null;
  for (let zoom = Math.ceil(fromZoom * 4) / 4 + 0.25; zoom <= maxZoom + 1e-9; zoom += 0.25) {
    if (parts(zoom) >= most) return zoom;
  }
  return null;
}

/** What a tap on a pile does: zoom in to pull it apart, or open it out where zooming can't. */
export type PileTap = { kind: 'zoom'; center: [number, number]; zoom: number } | { kind: 'open'; key: string };

export function pileTap(pile: Pile, pins: PilePin[], zoom: number): PileTap {
  const members = pins.filter((pin) => pile.ids.includes(pin.id));
  const apart = zoomToSeparate(members, zoom);
  return apart === null ? { kind: 'open', key: pile.key } : { kind: 'zoom', center: pile.center, zoom: apart };
}

/**
 * Where each pin of an opened pile sits: a ring around the pile's spot, in the pile's own order. Two people sit side by
 * side, left then right (what Nova was shown); three or more start at the top and go clockwise. Eight in the first ring
 * (six around a place), and as many as fit in each one around it, so pins never cover each other. With a place in the middle the ring leaves
 * room for its icon and name.
 */
export function ringSpots(pile: Pile, zoom: number, atPlace = false, bottom = 'me'): Record<string, [number, number]> {
  const [cx, cy] = worldPoint(pile.center[0], pile.center[1], zoom);
  const spots: Record<string, [number, number]> = {};
  // Your own pin takes the lowest place on the first ring, so its "You" tag sits under nobody's face (the coordinator,
  // Dec 28). With two people side by side nothing is above either.
  const ids = [...pile.ids];
  const first = Math.min(atPlace ? PLACE_RING_FIRST : RING_FIRST, ids.length);
  const mine = ids.indexOf(bottom);
  if (first >= 3 && mine >= 0 && mine < first) {
    const lowest = Array.from({ length: first }, (_, i) => i).reduce((best, i) =>
      Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / first) > Math.sin(-Math.PI / 2 + (best * 2 * Math.PI) / first) + 1e-9 ? i : best,
    );
    [ids[mine], ids[lowest]] = [ids[lowest], ids[mine]];
  }
  const round = Math.max(RING_PT, RING_STEP_PT / (2 * Math.sin(Math.PI / Math.max(2, first))));
  let across = !atPlace ? round : first === 2 ? PLACE_PAIR_PT : PLACE_RING_PT.across;
  let down = atPlace ? PLACE_RING_PT.down : round;
  let from = 0;
  let room = first;
  while (from < ids.length) {
    const ring = ids.slice(from, from + room);
    const start = ring.length === 2 ? Math.PI : -Math.PI / 2;
    ring.forEach((id, i) => {
      const angle = start + (i * 2 * Math.PI) / ring.length;
      spots[id] = worldSpot(cx + across * Math.cos(angle), cy + down * Math.sin(angle), zoom);
    });
    from += ring.length;
    across += RING_STEP_PT;
    down += RING_STEP_PT;
    room = Math.floor((2 * Math.PI * down) / (RING_STEP_PT + 4));
  }
  return spots;
}

/**
 * How far to move an opened pile's pins, all together, so every one is in the part of the map on show: a pile near the
 * side would otherwise open past it. Too big for the space, it sits in the middle of it.
 */
export function intoView(points: readonly (readonly [number, number])[], area: Box, half = PIN_DRAWN_PT / 2 + 8): [number, number] {
  const shift = (axis: 0 | 1, low: number, high: number) => {
    const values = points.map((point) => point[axis]);
    const from = Math.min(...values) - half;
    const to = Math.max(...values) + half;
    if (to - from > high - low) return (low + high) / 2 - (from + to) / 2;
    return from < low ? low - from : to > high ? high - to : 0;
  };
  return points.length === 0 ? [0, 0] : [shift(0, area.left, area.right), shift(1, area.top, area.bottom)];
}

/**
 * The opened pile after pins move: the pile now holding the first person of the one that was open, while it still
 * holds two or more. Null closes it (everyone moved apart, or the people in it changed so much that it is a new pile).
 */
export function stillOpen(open: string | null, piles: Pile[]): Pile | null {
  if (open === null) return null;
  const first = open.split(',');
  const pile = piles.find((candidate) => candidate.ids.some((id) => first.includes(id)));
  if (!pile || pile.ids.length < 2) return null;
  const kept = pile.ids.filter((id) => first.includes(id)).length;
  return kept >= Math.min(2, first.length) ? pile : null;
}

/** A pin's drawn size: the 44pt picture and its 3pt border. Its whole circle must be in reach, not only its middle. */
export const PIN_DRAWN_PT = PIN_TOUCH_PT + 6;

/**
 * Groups open into separate people by themselves once the map is zoomed in this far, and close again below the
 * lower level, so a map resting near the line doesn't flicker between the two (Nova, Dec 28: "automatically expand
 * and collapse the grouping based on zoom level").
 */
export const OPEN_FROM_ZOOM = 17;
export const CLOSE_BELOW_ZOOM = 16.5;
export function openByZoom(wasOpen: boolean, zoom: number): boolean {
  return wasOpen ? zoom >= CLOSE_BELOW_ZOOM : zoom >= OPEN_FROM_ZOOM;
}
/**
 * Pins already in a pile stay together until they are this much further apart than touching, so a Live pin moving
 * along the line doesn't make the pile split and join over and over.
 */
export const HOLD_PT = 8;

/** Who shows first in a pile: anyone on Live, then the others in the pile's order, and you last. */
export function faceOrder(ids: string[], isLive: (id: string) => boolean, me: string): string[] {
  const rank = (id: string) => (id === me ? 2 : isLive(id) ? 0 : 1);
  return ids.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map(({ id }) => id);
}

export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Whether every pin on show sits fully on the map and clear of what lies over it: the circle button row at the top,
 * Center on me, and the people sheet. `points` are each pin's middle in the map's own points; `covers` are the boxes
 * over the map, in the same points. Answers "clear:yes", or "clear:no" with the first pin that isn't and what's over
 * it, for a screens flow to read (the coordinator, Dec 28: a framed pin sat at the right edge on three phone sizes).
 */
export function pinsClear(
  points: { label: string; x: number; y: number; width?: number; height?: number }[],
  map: { width: number; height: number },
  covers: { name: string; box: Box }[],
): string {
  for (const { label, x, y, width, height } of points) {
    // A pile is bigger than one pin: its whole shape must be clear.
    const half = (height ?? PIN_DRAWN_PT) / 2;
    const halfWide = (width ?? PIN_DRAWN_PT) / 2;
    const pin = { left: x - halfWide, top: y - half, right: x + halfWide, bottom: y + half };
    if (pin.left < 0 || pin.top < 0 || pin.right > map.width || pin.bottom > map.height) return `clear:no ${label} off-screen`;
    const over = covers.find(
      ({ box }) => pin.left < box.right && pin.right > box.left && pin.top < box.bottom && pin.bottom > box.top,
    );
    if (over) return `clear:no ${label} under ${over.name}`;
  }
  return 'clear:yes';
}
