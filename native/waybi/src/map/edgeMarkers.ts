// People outside the part of the map you can see, shown at its edge in their direction (Nova, Dec 28: "they float on
// the edge of the map area based on their relative location and direction, with a subtle arrow to their current
// location. Clicking this pans the map over (smoothly, snapping) to viewing them."). Pure, so
// `npm run pin-piles:check` runs it on Node.

import { covers, reachOf } from './groupShape.ts';

export type ScreenPoint = { id: string; x: number; y: number };
/** The part of the map you can see: below the top row, above the sheet and the row riding on it. */
export type Area = { left: number; top: number; right: number; bottom: number };
/**
 * The part of the map on show for edge markers: under everything over the top of the map (the top row, and the new-place
 * card when it's up: `topCovered`), above the sheet and what rides on it (`bottomCovered`, measured from the bottom).
 */
export function visibleArea({ width, height, topCovered, bottomCovered }: { width: number; height: number; topCovered: number; bottomCovered: number }): Area {
  return { left: 0, top: topCovered, right: width, bottom: height - bottomCovered };
}

export type EdgeMarker = {
  /** Sorted and joined ids, so the same people keep the same marker. */
  key: string;
  ids: string[];
  /** Where the marker's middle sits, in the map's points. */
  x: number;
  y: number;
  /** Which way the arrow points, in radians (0 is east, positive is clockwise on screen). */
  angle: number;
};

/** A marker's middle stays this far inside the area, so its whole 48pt touch area is on show. */
export const EDGE_INSET_PT = 30;
/** People whose markers would land closer than this along the edge share one marker. */
export const EDGE_MERGE_PT = 64;

/** Where the line from the area's middle toward (x, y) meets the area shrunk by `inset`. */
function onEdge(area: Area, x: number, y: number, inset: number): [number, number] {
  const cx = (area.left + area.right) / 2;
  const cy = (area.top + area.bottom) / 2;
  const hw = Math.max(1, (area.right - area.left) / 2 - inset);
  const hh = Math.max(1, (area.bottom - area.top) / 2 - inset);
  const dx = x - cx;
  const dy = y - cy;
  const t = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
  return [cx + dx * t, cy + dy * t];
}

const inside = (area: Area, { x, y }: ScreenPoint) => x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;

/**
 * The markers for everyone outside `area`: each on the area's edge where the line from its middle to them crosses it,
 * the arrow along that true direction, and people in about the same direction sharing one marker (its arrow toward
 * the middle of them). Inside the area nobody gets one; you never get one either (the caller leaves you out). With the
 * people list pulled up too little map is left for a whole marker, so nobody gets one there: it would sit behind the
 * circle's button (you-row--01, Dec 29).
 */
export function edgeMarkers(points: ScreenPoint[], area: Area, inset = EDGE_INSET_PT, merge = EDGE_MERGE_PT): EdgeMarker[] {
  if (area.bottom - area.top < inset * 2) return [];
  const cx = (area.left + area.right) / 2;
  const cy = (area.top + area.bottom) / 2;
  const out = points
    .filter((point) => !inside(area, point))
    .map((point) => ({ point, at: onEdge(area, point.x, point.y, inset), angle: Math.atan2(point.y - cy, point.x - cx) }))
    .sort((a, b) => a.angle - b.angle);
  const groups: (typeof out)[] = [];
  for (const one of out) {
    const last = groups[groups.length - 1];
    const near = last?.some((other) => Math.hypot(other.at[0] - one.at[0], other.at[1] - one.at[1]) < merge);
    if (near) last.push(one);
    else groups.push([one]);
  }
  // The first and last groups can meet across the angle's wrap (due west).
  if (groups.length > 1) {
    const first = groups[0];
    const last = groups[groups.length - 1];
    if (first.some((a) => last.some((b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < merge))) {
      groups[0] = [...last, ...first];
      groups.pop();
    }
  }
  const markerOf = (group: typeof out): EdgeMarker => {
    const mx = group.reduce((sum, one) => sum + one.point.x, 0) / group.length;
    const my = group.reduce((sum, one) => sum + one.point.y, 0) / group.length;
    const [x, y] = onEdge(area, mx, my, inset);
    const ids = group.map((one) => one.point.id);
    return { key: [...ids].sort().join(','), ids, x, y, angle: Math.atan2(my - cy, mx - cx) };
  };
  // A shape with every picture whole is wider than one marker, so two that would cover each other become one.
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const [one, two] = [markerOf(groups[i]), markerOf(groups[j])];
      if (!covers([one.x, one.y], reachOf(one.ids.length), [two.x, two.y], reachOf(two.ids.length))) continue;
      groups[i] = [...groups[i], ...groups[j]];
      groups.splice(j, 1);
      i = -1;
      break;
    }
  }
  return groups.map(markerOf);
}

/** Room kept between an edge pill and the side of the map. */
export const EDGE_PILL_MARGIN_PT = 8;

/**
 * Where an edge marker's pill is centred so the whole pill stays on the map: at the marker, moved in just as far as its
 * width or height needs (a long "Kai and 4 more" pill was cut off by the left side, OnePlus 12, Dec 28), and clear of
 * every control over the map (`blocks`: the round buttons down the right side reach below the top row, and a pill to
 * the east sat under Report a problem with only its arrow showing, OnePlus 12 and folded Fold 8, #2022's third run).
 * A pill that would overlap one moves the shortest way out of it that keeps it on the map.
 */
export function pillCenter(
  marker: { x: number; y: number },
  size: { width: number; height: number },
  area: Area,
  margin = EDGE_PILL_MARGIN_PT,
  blocks: readonly Area[] = [],
): { x: number; y: number } {
  const fit = (value: number, low: number, high: number) => (low > high ? (low + high) / 2 : Math.min(Math.max(value, low), high));
  const inArea = (at: { x: number; y: number }) => ({
    x: fit(at.x, area.left + margin + size.width / 2, area.right - margin - size.width / 2),
    y: fit(at.y, area.top + margin + size.height / 2, area.bottom - margin - size.height / 2),
  });
  const first = inArea(marker);
  const hits = (at: { x: number; y: number }) =>
    blocks.some(
      (b) =>
        at.x - size.width / 2 < b.right + margin &&
        at.x + size.width / 2 > b.left - margin &&
        at.y - size.height / 2 < b.bottom + margin &&
        at.y + size.height / 2 > b.top - margin,
    );
  if (!hits(first)) return first;
  // Out of each block it meets: to its left, its right, below or above, kept on the map; the nearest that's clear.
  const tries = blocks.flatMap((b) => [
    { x: b.left - margin - size.width / 2, y: first.y },
    { x: b.right + margin + size.width / 2, y: first.y },
    { x: first.x, y: b.bottom + margin + size.height / 2 },
    { x: first.x, y: b.top - margin - size.height / 2 },
  ]);
  const clear = tries
    .map(inArea)
    .filter((at) => !hits(at))
    .sort((a, b) => Math.hypot(a.x - first.x, a.y - first.y) - Math.hypot(b.x - first.x, b.y - first.y));
  return clear[0] ?? first;
}
