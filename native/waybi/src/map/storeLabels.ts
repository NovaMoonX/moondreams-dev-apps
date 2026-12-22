// Shops, cafes and landmarks on the map: the names already in the tiles' points-of-interest layer, drawn small and
// grey under the people's pins, from street level in. The style has no icon set, so they are names only. Pure, so
// `npm run open-in-maps:check` checks the layer on Node.

/** Below this zoom the map stays streets and neighbourhoods; a city view never fills with shop names. */
export const STORE_LABEL_MIN_ZOOM = 15;

/**
 * OpenMapTiles `poi` classes worth naming for "where is everyone": places to shop, eat and drink, and the landmarks
 * people give directions by. Bus stops, entrances, cash machines and the like are left out as clutter.
 */
export const STORE_LABEL_CLASSES = [
  'shop',
  'grocery',
  'bakery',
  'clothing_store',
  'alcohol_shop',
  'books',
  'hardware',
  'furniture',
  'jewelry',
  'gift',
  'florist',
  'shoe',
  'mobile_phone',
  'pharmacy',
  'fuel',
  'cafe',
  'restaurant',
  'fast_food',
  'ice_cream',
  'bar',
  'pub',
  'beer',
  'library',
  'school',
  'college',
  'hospital',
  'town_hall',
  'post',
  'place_of_worship',
  'museum',
  'art_gallery',
  'attraction',
  'castle',
  'monument',
  'theatre',
  'cinema',
  'stadium',
  'zoo',
  'lodging',
] as const;

export type StoreLabelColors = { label: string; halo: string };

/** The symbol layer for the OpenMapTiles schema (OpenFreeMap); the launch tiles' style adds its own `pois` twin. */
export function storeLabelLayer({ label, halo }: StoreLabelColors) {
  return {
    id: 'store-name',
    type: 'symbol' as const,
    source: 'openmaptiles',
    'source-layer': 'poi',
    minzoom: STORE_LABEL_MIN_ZOOM,
    filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', [...STORE_LABEL_CLASSES]]]],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      'text-max-width': 7,
      'text-padding': 8,
      'symbol-sort-key': ['get', 'rank'],
    },
    paint: { 'text-color': label, 'text-halo-color': halo, 'text-halo-width': 1.5, 'text-opacity': 0.85 },
  };
}
