// People outside the part of the map you can see, shown at its edge in their direction (Nova, Dec 28: "they float on
// the edge of the map area based on their relative location and direction, with a subtle arrow to their current
// location. Clicking this pans the map over (smoothly, snapping) to viewing them."). Pure, so
// `npm run pin-piles:check` runs it on Node.

export type ScreenPoint = { id: string; x: number; y: number };
/** The part of the map you can see: below the top row, above the sheet and the row riding on it. */
export type Area = { left: number; top: number; right: number; bottom: number };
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
 * the middle of them). Inside the area nobody gets one; you never get one either (the caller leaves you out).
 */
export function edgeMarkers(points: ScreenPoint[], area: Area, inset = EDGE_INSET_PT, merge = EDGE_MERGE_PT): EdgeMarker[] {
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
  return groups.map((group) => {
    const mx = group.reduce((sum, one) => sum + one.point.x, 0) / group.length;
    const my = group.reduce((sum, one) => sum + one.point.y, 0) / group.length;
    const [x, y] = onEdge(area, mx, my, inset);
    const ids = group.map((one) => one.point.id);
    return { key: [...ids].sort().join(','), ids, x, y, angle: Math.atan2(my - cy, mx - cx) };
  });
}
