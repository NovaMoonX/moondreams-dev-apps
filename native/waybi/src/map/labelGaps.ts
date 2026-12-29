// How often the map's labels leave a spot with no kind, for the place offer's skip rule (src/places/suggestions.ts,
// #2012's "Map labels have gaps"). Development builds read it at three sample areas through src/app/dev/label-gaps.tsx,
// with the same map data and the same rule the offer uses. The samples are public spots, nobody's places.

import { kindsAround, type TileFeatures } from './whereLine';

import { spotKind, type Spot } from '../places/suggestions';

export type LabelSample = { key: string; name: string } & Spot;

/** A busy downtown, a street of homes, and a mall: where the skip rule should say "skip", "unknown", "skip". */
export const LABEL_SAMPLES: readonly LabelSample[] = [
  { key: 'downtown', name: 'Midtown Manhattan', lat: 40.7549, lng: -73.984 },
  { key: 'suburb', name: 'Levittown, New York', lat: 40.7259, lng: -73.5143 },
  { key: 'mall', name: 'Roosevelt Field mall', lat: 40.7386, lng: -73.6136 },
];

/** The spots read in each area: a square of GRID_SIDE by GRID_SIDE, GRID_STEP_M apart, around the sample. */
export const GRID_SIDE = 7;
export const GRID_STEP_M = 50;
/** How far the grid reaches from the middle, so the map data read covers all of it. */
export const GRID_REACH_M = ((GRID_SIDE - 1) / 2) * GRID_STEP_M * Math.SQRT2;

const M_PER_DEG_LAT = 111_320;

export function gridAround(
  center: Spot,
  side: number = GRID_SIDE,
  stepM: number = GRID_STEP_M,
): Spot[] {
  const half = (side - 1) / 2;
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((center.lat * Math.PI) / 180);
  const out: Spot[] = [];
  for (let row = -half; row <= half; row += 1)
    for (let col = -half; col <= half; col += 1)
      out.push({
        lat: center.lat + (row * stepM) / M_PER_DEG_LAT,
        lng: center.lng + (col * stepM) / mPerDegLng,
      });
  return out;
}

export type LabelGaps = {
  /** Spots read. */
  spots: number;
  /** Spots the rule skips: a shop, place to eat or the like within reach, or inside a shopping or hospital area. */
  skipped: number;
  /** Spots the map says nothing useful about: the offer goes by time alone there. */
  noKind: number;
  /** Named spots (the map's `poi` points) in the data read. */
  namedSpots: number;
};

/** Reads every spot of the grid with the offer's own rule (spotKind) against the same map data. */
export function labelGaps(
  center: Spot,
  tiles: readonly TileFeatures[],
): LabelGaps {
  const grid = gridAround(center);
  let skipped = 0;
  for (const spot of grid) {
    const kinds = kindsAround({ lat: spot.lat, lon: spot.lng }, tiles);
    if (spotKind(spot, kinds.points, kinds.areas) === 'skip') skipped += 1;
  }
  return {
    spots: grid.length,
    skipped,
    noKind: grid.length - skipped,
    namedSpots: tiles.reduce((sum, tile) => sum + tile.spots.length, 0),
  };
}

/** Whether the map data names a country (class `country`), in English or its own name. */
export function namesCountry(
  tiles: readonly TileFeatures[],
  name: string,
): boolean {
  return tiles.some((tile) =>
    tile.places.some(
      (feature) =>
        feature.properties?.class === 'country' &&
        (feature.properties?.['name:en'] === name ||
          feature.properties?.name === name),
    ),
  );
}

/** One line for the readout and the phone log. */
export function gapsLine(sample: LabelSample, gaps: LabelGaps | null): string {
  if (!gaps) return `${sample.name}: no map data`;
  const share = Math.round((gaps.noKind / gaps.spots) * 100);
  return `${sample.name}: ${gaps.noKind} of ${gaps.spots} spots have no kind (${share}%), ${gaps.namedSpots} named spots`;
}
