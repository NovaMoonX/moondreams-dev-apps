// What helps someone get their bearings on a zoomed-out map: country and state lines, and names that change with the
// zoom (continents far out, then countries, then states, then cities by size, then towns and neighbourhoods). Every map in the app uses these.
// All of it comes from the tiles the map already loads (OpenMapTiles' `boundary` and `place` layers, served by
// OpenFreeMap), so there is no new map service or request. Pure, so `npm run check:waybi-map-bearings` checks it on
// Node. Why: Nova's feedback on 0.1.4, Dec 25 (docs/waybi/feedback-log.md).
//
// Label order matters: MapLibre places the names of later layers first, so a country's name wins over a city's where
// they would overlap. The lines sit under the roads and every name; people, places and their rings draw above all of
// it (docs/waybi/map-overlaps.md).

/** The colours the lines and names are drawn in: the map's label grey on its land colour. */
export type BearingColors = { label: string; halo: string };

type Layer = Record<string, unknown> & { id: string; type: string };

const SOURCE = 'openmaptiles';

/** Country lines show from far out; state lines a little closer, so a world view stays calm. */
export const STATE_LINE_MIN_ZOOM = 3;
/**
 * The usual map ladder (Nova, Dec 28: "follow map zoom level area label standards"): continents farthest out, then
 * countries, then states, then cities by size, then towns and neighbourhoods, each named only in its own band.
 */
export const CONTINENT_NAME_MAX_ZOOM = 2;
export const COUNTRY_NAME_MIN_ZOOM = 2;
/**
 * The seven continents as people learn them, named from our own list: the tiles name only some of them (North
 * America never showed in #2000's pictures, Afro-Eurasia did), and continents don't change. Each sits where its name
 * reads best on a world map. Countries always come from the tiles (owner's lane, Dec 28: names and borders there are
 * touchy and would drift).
 */
export const CONTINENTS = [
  { name: 'North America', lat: 45, lon: -100 },
  { name: 'South America', lat: -15, lon: -60 },
  { name: 'Europe', lat: 52, lon: 15 },
  { name: 'Africa', lat: 5, lon: 20 },
  { name: 'Asia', lat: 45, lon: 90 },
  { name: 'Australia', lat: -25, lon: 134 },
  { name: 'Antarctica', lat: -80, lon: 0 },
] as const;
/** The map source the continent names come from; every style that draws `placeNameLayers` adds it. */
export const CONTINENT_SOURCE = 'waybi-continents';
export const continentSource = () => ({
  type: 'geojson' as const,
  data: {
    type: 'FeatureCollection' as const,
    features: CONTINENTS.map((c) => ({
      type: 'Feature' as const,
      properties: { name: c.name },
      geometry: { type: 'Point' as const, coordinates: [c.lon, c.lat] },
    })),
  },
});
export const COUNTRY_NAME_MAX_ZOOM = 7;
export const STATE_NAME_MIN_ZOOM = 4;
export const STATE_NAME_MAX_ZOOM = 9;
/**
 * Cities come in by size (the tiles' `rank`, 1 for the largest): only the biggest once states are named, more as you
 * come closer, and every city from CITY_NAME_MIN_ZOOM. Before, every city showed from zoom 5, so a zoomed-out view of
 * the US was crowded with them (Nova, Dec 28).
 */
export const BIG_CITY_MIN_ZOOM = 5.5;
/**
 * Places (their rings and pictures) show only from zoom 11.5 in (Nova, Dec 25: places only from a certain zoom; Dec 28:
 * follow the usual map zoom standards). At the city step a city's name wins: there a family's places, a few streets
 * apart, lay on top of each other and pushed out "New York". 11.5 is where the test places in Brooklyn, from 280 m
 * apart (Work and the swim club, who touch until 11.2), no longer overlap; scripts/checks/waybiPlaceOverlap.ts. People
 * always show, at every zoom.
 */
export const PLACES_MIN_ZOOM = 11.5;
export const BIG_CITY_MAX_RANK = 2;
export const MID_CITY_MIN_ZOOM = 7;
export const MID_CITY_MAX_RANK = 5;
export const CITY_NAME_MIN_ZOOM = 8.5;
export const TOWN_NAME_MIN_ZOOM = 10;
export const NEIGHBOURHOOD_NAME_MIN_ZOOM = 12;

/**
 * The phone's language as the tiles name it (`name:en`, `name:es` …), or null when it can't be read. Only a plain
 * two or three letter code is used, so nothing odd ever reaches a style expression.
 */
export function mapLanguage(locale: string | undefined): string | null {
  const code = (locale ?? '').toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2,3}$/.test(code) ? code : null;
}

/** The phone's language from the platform's own locale, read once. */
export function phoneMapLanguage(): string | null {
  try {
    return mapLanguage(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return null;
  }
}

/**
 * A feature's name in the phone's language when the tiles have it, else its name in Latin letters, else its local
 * name. On an English phone that is "Mexico City", never "Ciudad de México".
 */
export function nameIn(language: string | null): unknown[] {
  return [
    'coalesce',
    ...(language ? [['get', `name:${language}`]] : []),
    ['get', 'name:latin'],
    ['get', 'name'],
  ];
}

/**
 * Country and state lines, light but easy to see in light and dark: drawn in the label grey, so they follow the
 * theme. Sea borders are left out. Every line is solid (the owner, Dec 25: "dashed would look horrible"). A border the
 * tiles mark as disputed is drawn lighter and a touch thinner than a country's own, so it shows without taking a side.
 */
export function boundaryLayers(c: BearingColors): Layer[] {
  const onLand = ['==', ['get', 'maritime'], 0];
  const width = (far: number, near: number) => [
    'interpolate',
    ['linear'],
    ['zoom'],
    2,
    far,
    10,
    near,
  ];
  return [
    {
      id: 'state-line',
      type: 'line',
      source: SOURCE,
      'source-layer': 'boundary',
      minzoom: STATE_LINE_MIN_ZOOM,
      filter: ['all', ['==', ['get', 'admin_level'], 4], onLand],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': c.label,
        'line-opacity': 0.3,
        'line-width': width(0.4, 1),
      },
    },
    {
      id: 'country-line',
      type: 'line',
      source: SOURCE,
      'source-layer': 'boundary',
      filter: [
        'all',
        ['==', ['get', 'admin_level'], 2],
        onLand,
        ['==', ['get', 'disputed'], 0],
      ],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': c.label,
        'line-opacity': 0.6,
        'line-width': width(0.8, 2),
      },
    },
    {
      id: 'disputed-line',
      type: 'line',
      source: SOURCE,
      'source-layer': 'boundary',
      filter: [
        'all',
        ['==', ['get', 'admin_level'], 2],
        onLand,
        ['==', ['get', 'disputed'], 1],
      ],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': c.label,
        'line-opacity': 0.35,
        'line-width': width(0.6, 1.5),
      },
    },
  ];
}

/** Highways between cities, faint, for the zooms where the street layers are still too thin to see (5 to 9). */
export const HIGHWAY_MAX_ZOOM = 9;
export function highwayLayer(c: BearingColors): Layer {
  return {
    id: 'highway-far',
    type: 'line',
    source: SOURCE,
    'source-layer': 'transportation',
    minzoom: 5,
    maxzoom: HIGHWAY_MAX_ZOOM,
    filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': c.label,
      'line-opacity': [
        'interpolate',
        ['linear'],
        ['zoom'],
        5,
        0.18,
        8,
        0.28,
        9,
        0,
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 9, 1.2],
    },
  };
}

const halo = (c: BearingColors) => ({
  'text-color': c.label,
  'text-halo-color': c.halo,
  'text-halo-width': 1.5,
});

/**
 * Place names by zoom, smallest first and countries last, so a country's name is placed first and wins. Replaces the
 * single `place-name` layer, which named every city at every zoom (two cities in place of "Mexico" far out).
 */
export function placeNameLayers(
  c: BearingColors,
  language: string | null,
): Layer[] {
  const name = nameIn(language);
  const placeIs = (classes: string[]) => [
    'in',
    ['get', 'class'],
    ['literal', classes],
  ];
  // A city without a rank counts as small, so it waits for the closest band.
  const rank = ['coalesce', ['get', 'rank'], 99];
  /** Cities whose rank is at most `maxRank` and above `aboveRank` (null for no bound), from `minzoom`. */
  const city = (
    id: string,
    minzoom: number,
    maxRank: number | null,
    aboveRank: number | null,
  ): Layer => ({
    id,
    type: 'symbol',
    source: SOURCE,
    'source-layer': 'place',
    minzoom,
    filter: [
      'all',
      placeIs(['city']),
      ...(maxRank === null ? [] : [['<=', rank, maxRank]]),
      ...(aboveRank === null ? [] : [['>', rank, aboveRank]]),
    ],
    layout: {
      'text-field': name,
      'text-font': ['Noto Sans Bold'],
      'text-size': [
        'interpolate',
        ['linear'],
        ['zoom'],
        BIG_CITY_MIN_ZOOM,
        12,
        10,
        14,
      ],
      'symbol-sort-key': rank,
    },
    paint: halo(c),
  });
  return [
    {
      id: 'neighbourhood-name',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'place',
      minzoom: NEIGHBOURHOOD_NAME_MIN_ZOOM,
      filter: placeIs([
        'village',
        'suburb',
        'neighbourhood',
        'quarter',
        'hamlet',
      ]),
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Bold'],
        'text-size': 12,
      },
      paint: halo(c),
    },
    {
      id: 'town-name',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'place',
      minzoom: TOWN_NAME_MIN_ZOOM,
      filter: placeIs(['town']),
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Bold'],
        'text-size': 13,
      },
      paint: halo(c),
    },
    // Every city, closest in; then the middle-sized; then the biggest, placed first of the three where they crowd.
    city('city-name', CITY_NAME_MIN_ZOOM, null, MID_CITY_MAX_RANK),
    city(
      'mid-city-name',
      MID_CITY_MIN_ZOOM,
      MID_CITY_MAX_RANK,
      BIG_CITY_MAX_RANK,
    ),
    city('big-city-name', BIG_CITY_MIN_ZOOM, BIG_CITY_MAX_RANK, null),
    {
      id: 'state-name',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'place',
      minzoom: STATE_NAME_MIN_ZOOM,
      maxzoom: STATE_NAME_MAX_ZOOM,
      filter: placeIs(['state', 'province']),
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Regular'],
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          STATE_NAME_MIN_ZOOM,
          10,
          7,
          13,
        ],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.1,
        'text-max-width': 7,
      },
      paint: { ...halo(c), 'text-opacity': 0.85 },
    },
    {
      id: 'country-name',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'place',
      minzoom: COUNTRY_NAME_MIN_ZOOM,
      maxzoom: COUNTRY_NAME_MAX_ZOOM,
      filter: placeIs(['country']),
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 11, 5, 16],
        'text-letter-spacing': 0.05,
        'text-max-width': 8,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: halo(c),
    },
    // Continents, farthest out only, placed first of all.
    {
      id: 'continent-name',
      type: 'symbol',
      source: CONTINENT_SOURCE,
      maxzoom: CONTINENT_NAME_MAX_ZOOM,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': 14,
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.15,
        'text-max-width': 8,
      },
      paint: { ...halo(c), 'text-opacity': 0.85 },
    },
  ];
}
