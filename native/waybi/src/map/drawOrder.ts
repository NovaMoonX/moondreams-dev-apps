// What wins when things overlap on the map (owner, Dec 25: "we should always evaluate what's... a priority when it
// comes to overlapping content"), bottom to top. docs/waybi/map-overlaps.md explains it for design review.

import { distanceM, type Spot } from '../places/placeModel';

/** Bottom to top: the map's streets, place circles, empty places' icons, people (with their place's icon), what's tapped. */
export const DRAW_RANK = {
  streets: 0,
  placeCircle: 1,
  emptyPlace: 2,
  person: 3,
  tapped: 4,
} as const;
export type DrawRank = (typeof DRAW_RANK)[keyof typeof DRAW_RANK];

/**
 * Items in the order they are added to the map, lowest rank first, so the highest is drawn on top: a pin added later
 * is drawn over one added earlier on both platforms. Items of the same rank keep their order.
 */
export function drawOrder<T>(
  items: readonly T[],
  rank: (item: T) => DrawRank,
): T[] {
  return items
    .map((item, index) => ({ item, index, at: rank(item) }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map(({ item }) => item);
}

/** The tapped pin's label: how far it reaches above the pin's centre and to each side, in points. */
const LABEL = { above: 84, below: 24, half: 100 } as const;

/** Points per meter at a zoom and latitude (MapLibre's 512-point tiles). */
const pointsPerMeter = (zoom: number, lat: number) =>
  2 ** zoom / (78_271.517 * Math.cos((lat * Math.PI) / 180));

/**
 * Whether the tapped pin's label goes under it instead of above: only when another pin sits where the label would
 * cover it above and nothing would be covered below, so the label stays clear of other people where it can.
 */
export function labelBelow(
  tapped: Spot,
  others: readonly Spot[],
  zoom: number,
): boolean {
  const scale = pointsPerMeter(zoom, tapped.lat);
  const offsets = others.map((other) => {
    const east =
      distanceM(tapped, { lat: tapped.lat, lng: other.lng }) *
      Math.sign(other.lng - tapped.lng);
    const north =
      distanceM(tapped, { lat: other.lat, lng: tapped.lng }) *
      Math.sign(other.lat - tapped.lat);
    return { x: east * scale, y: -north * scale };
  });
  const covered = (from: number, to: number) =>
    offsets.some(
      ({ x, y }) => Math.abs(x) <= LABEL.half && y >= from && y <= to,
    );
  return (
    covered(-LABEL.above, -LABEL.below) && !covered(LABEL.below, LABEL.above)
  );
}
