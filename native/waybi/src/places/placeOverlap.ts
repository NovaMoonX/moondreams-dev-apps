/**
 * Places on the map with people and other places close by (docs/waybi/map-overlaps.md). People come first (Nova, Dec
 * 25), and nothing people care about hides (Nova, Dec 31): a place's icon that would sit under a person, a group or
 * another place moves just clear of it, and its circle stays where the place is. Android draws every map pin as a
 * picture in the map, in the order the pins were added, so an icon left where it was would be half covered.
 */

import { covers, type Reach } from '../map/groupShape.ts';
import { worldPoint, worldSpot } from '../map/pinPiles.ts';

/** A place's icon as drawn, in points: 32 across, with a little room around it. */
export const PLACE_REACH: Reach = { side: 18, up: 18, down: 18 };

/** A person's pin or a group's shape on the map, with how far it reaches. */
export type InTheWay = { lat: number; lon: number; reach: Reach };

/** How far an icon steps out while it looks for room, and in how many directions. */
const STEP_PT = 4;
const WAYS = 16;
/** Past this an icon would no longer read as its place's, so it takes the clearest spot it found. */
const FARTHEST_PT = 240;
/** A hair of map between an icon and what it stepped away from. */
const HAIR_PT = 0.5;

/**
 * Where each place's icon goes at this zoom: on the place, or the nearest spot clear of every person, group and icon
 * already placed, below first. The person's own places are placed first, then the oldest, so an icon keeps its spot as
 * others come and go. Every place gets one.
 */
export function placeIcons<T extends { lat: number; lng: number; isMine?: boolean; createdAt?: number }>(
  places: readonly T[],
  inTheWay: readonly InTheWay[],
  zoom: number,
): { place: T; lngLat: [number, number] }[] {
  const taken = inTheWay.map(({ lat, lon, reach }) => ({ at: worldPoint(lon, lat, zoom), reach }));
  const order = [...places].sort(
    (a, b) => Number(Boolean(b.isMine)) - Number(Boolean(a.isMine)) || (a.createdAt ?? 0) - (b.createdAt ?? 0),
  );
  const placed = new Map<T, [number, number]>();
  for (const place of order) {
    const home = worldPoint(place.lng, place.lat, zoom);
    // Only what's close enough to matter, so a map full of people stays quick.
    const near = taken.filter(
      ({ at, reach }) =>
        Math.abs(at[0] - home[0]) < FARTHEST_PT + reach.side + PLACE_REACH.side &&
        Math.abs(at[1] - home[1]) < FARTHEST_PT + Math.max(reach.up, reach.down) + PLACE_REACH.side,
    );
    const inTheWayAt = (at: [number, number]) => near.filter((one) => covers(at, PLACE_REACH, one.at, one.reach, HAIR_PT)).length;
    let best = home;
    let fewest = inTheWayAt(home);
    for (let out = STEP_PT; fewest > 0 && out <= FARTHEST_PT; out += STEP_PT) {
      for (let way = 0; fewest > 0 && way < WAYS; way++) {
        // Below, then by turns to each side of it, so a nudged icon sits under people where it can.
        const turn = Math.ceil(way / 2) * (way % 2 === 0 ? 1 : -1);
        const angle = Math.PI / 2 + (turn * 2 * Math.PI) / WAYS;
        const at: [number, number] = [home[0] + out * Math.cos(angle), home[1] + out * Math.sin(angle)];
        const count = inTheWayAt(at);
        if (count < fewest) [best, fewest] = [at, count];
      }
    }
    placed.set(place, best);
    taken.push({ at: best, reach: PLACE_REACH });
  }
  return places.map((place) => {
    const at = placed.get(place) as [number, number];
    const [x, y] = worldPoint(place.lng, place.lat, zoom);
    return { place, lngLat: at[0] === x && at[1] === y ? [place.lng, place.lat] : worldSpot(at[0], at[1], zoom) };
  });
}
