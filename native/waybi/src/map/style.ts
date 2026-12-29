import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { useCSSVariable } from 'uniwind';

import {
  boundaryLayers,
  CONTINENT_SOURCE,
  continentSource,
  highwayLayer,
  nameIn,
  phoneMapLanguage,
  placeNameLayers,
} from './bearings';

// Waybi's map look, for every map in the app: OpenStreetMap's data in the canvas's calm colours, light and dark.
// Tiles and attribution: docs/decisions/2026-12-21-waybi-map.md.

const TILES_URL = 'https://tiles.openfreemap.org/planet';
const GLYPHS_URL =
  'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
/** The phone's language for the map's names, read once. */
const MAP_LANGUAGE = phoneMapLanguage();
export const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
/** The first label layer in `mapStyle`: rings and areas drawn on top of the map go under it, so names stay readable. */
export const FIRST_LABEL_LAYER = 'road-name';

type MapColors = {
  land: string;
  water: string;
  park: string;
  road: string;
  label: string;
  halo: string;
  building: string;
};

/** OpenStreetMap's data (OpenMapTiles layers, served by OpenFreeMap) in the canvas's calm map colours. */
export function mapStyle(c: MapColors): StyleSpecification {
  const roadWidth = (base: number) =>
    [
      'interpolate',
      ['exponential', 1.5],
      ['zoom'],
      8,
      base * 0.3,
      14,
      base * 2,
      18,
      base * 10,
    ] as never;
  return {
    version: 8,
    glyphs: GLYPHS_URL,
    sources: { openmaptiles: { type: 'vector', url: TILES_URL }, [CONTINENT_SOURCE]: continentSource() as never },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      {
        id: 'park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood']]],
        paint: { 'fill-color': c.park },
      },
      {
        id: 'parks',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        paint: { 'fill-color': c.park },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: { 'fill-color': c.water },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        paint: { 'line-color': c.water, 'line-width': 2 },
      },
      // Country and state lines under the roads and every name (./bearings.ts).
      ...(boundaryLayers({ label: c.label, halo: c.halo }) as never[]),
      highwayLayer({ label: c.label, halo: c.halo }) as never,
      {
        id: 'building',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 14,
        paint: { 'fill-color': c.building },
      },
      {
        id: 'minor-road',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: [
          'in',
          ['get', 'class'],
          ['literal', ['minor', 'service', 'track']],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.road, 'line-width': roadWidth(0.8) },
      },
      {
        id: 'main-road',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: [
          'in',
          ['get', 'class'],
          [
            'literal',
            ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'],
          ],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.road, 'line-width': roadWidth(1.4) },
      },
      {
        id: 'road-name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'text-field': nameIn(MAP_LANGUAGE) as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: {
          'text-color': c.label,
          'text-halo-color': c.halo,
          'text-halo-width': 1.5,
        },
      },
      // Names by zoom: countries far out, then states, cities, towns and neighbourhoods (./bearings.ts).
      ...(placeNameLayers(
        { label: c.label, halo: c.halo },
        MAP_LANGUAGE,
      ) as never[]),
    ],
  };
}

/** The credit OpenStreetMap and the tile servers ask for, shown on every map. */
export const MAP_CREDIT = '© OpenStreetMap · OpenMapTiles · OpenFreeMap';

/** The map style in the current theme's colours, rebuilt when the theme changes. */
export function useMapStyle(): StyleSpecification {
  const land = String(useCSSVariable('--color-land') ?? '');
  const water = String(useCSSVariable('--color-water') ?? '');
  const park = String(useCSSVariable('--color-park') ?? '');
  const road = String(useCSSVariable('--color-road') ?? '');
  const building = String(useCSSVariable('--color-muted') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  return useMemo(
    () =>
      mapStyle({ land, water, park, road, building, label: muted, halo: land }),
    [land, water, park, road, building, muted],
  );
}
