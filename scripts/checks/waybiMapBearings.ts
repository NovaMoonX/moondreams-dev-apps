import assert from 'node:assert/strict';

import {
  BIG_CITY_MAX_RANK,
  BIG_CITY_MIN_ZOOM,
  boundaryLayers,
  CONTINENT_NAME_MAX_ZOOM,
  CONTINENT_SOURCE,
  continentSource,
  COUNTRY_NAME_MAX_ZOOM,
  PLACES_MIN_ZOOM,
  COUNTRY_NAME_MIN_ZOOM,
  CITY_NAME_MIN_ZOOM,
  MID_CITY_MAX_RANK,
  MID_CITY_MIN_ZOOM,
  mapLanguage,
  nameIn,
  placeNameLayers,
  STATE_NAME_MIN_ZOOM,
} from '../../native/waybi/src/map/bearings.ts';

// Waybi's zoomed-out map (Nova's feedback on 0.1.4, Dec 25): country and state lines, and names that change with the
// zoom, countries winning over cities far out. native/waybi/src/map/bearings.ts.

const c = { label: '#777', halo: '#fff' };
let passed = 0;
const check = (name: string, run: () => void) => {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('the phone language reads as a plain code', () => {
  assert.equal(mapLanguage('en-US'), 'en');
  assert.equal(mapLanguage('es_MX'), 'es');
  assert.equal(mapLanguage('zh-Hant-TW'), 'zh');
  assert.equal(mapLanguage(''), null);
  assert.equal(mapLanguage(undefined), null);
  assert.equal(mapLanguage("en'];x"), null);
});

check(
  'names try the phone language, then Latin letters, then the local name',
  () => {
    assert.deepEqual(nameIn('en'), [
      'coalesce',
      ['get', 'name:en'],
      ['get', 'name:latin'],
      ['get', 'name'],
    ]);
    assert.deepEqual(nameIn(null), [
      'coalesce',
      ['get', 'name:latin'],
      ['get', 'name'],
    ]);
  },
);

check(
  'country and state lines leave out sea borders, all solid, disputed ones lighter and thinner',
  () => {
    const layers = boundaryLayers(c);
    assert.deepEqual(
      layers.map((l) => l.id),
      ['state-line', 'country-line', 'disputed-line'],
    );
    for (const layer of layers)
      assert.ok(JSON.stringify(layer.filter).includes('"maritime"]'), layer.id);
    const paint = (i: number) => layers[i].paint as Record<string, unknown>;
    for (const i of [0, 1, 2])
      assert.ok(!paint(i)['line-dasharray'], layers[i].id);
    assert.ok(
      (paint(2)['line-opacity'] as number) <
        (paint(1)['line-opacity'] as number),
    );
    const near = (i: number) =>
      (paint(i)['line-width'] as number[]).at(-1) as number;
    assert.ok(near(2) < near(1));
  },
);

check(
  'the ladder: continents, then countries, then states, then cities by size, then towns',
  () => {
    const layers = placeNameLayers(c, 'en');
    const ids = layers.map((l) => l.id);
    // Placed last wins: continents over countries over states over the cities, biggest first.
    assert.deepEqual(ids, [
      'neighbourhood-name',
      'town-name',
      'city-name',
      'mid-city-name',
      'big-city-name',
      'state-name',
      'country-name',
      'continent-name',
    ]);
    const at = (id: string) => layers.find((l) => l.id === id)!;
    assert.equal(at('continent-name').maxzoom, CONTINENT_NAME_MAX_ZOOM);
    assert.equal(at('country-name').minzoom, COUNTRY_NAME_MIN_ZOOM);
    assert.equal(at('country-name').maxzoom, COUNTRY_NAME_MAX_ZOOM);
    assert.ok(
      CONTINENT_NAME_MAX_ZOOM <= COUNTRY_NAME_MIN_ZOOM,
      'continents give way to countries',
    );
    assert.ok(STATE_NAME_MIN_ZOOM > COUNTRY_NAME_MIN_ZOOM);
  },
);

check(
  'cities come in by size: none with the countries, the biggest with the states, all only close in',
  () => {
    const layers = placeNameLayers(c, 'en');
    const at = (id: string) => layers.find((l) => l.id === id)!;
    assert.equal(at('big-city-name').minzoom, BIG_CITY_MIN_ZOOM);
    assert.equal(at('mid-city-name').minzoom, MID_CITY_MIN_ZOOM);
    assert.equal(at('city-name').minzoom, CITY_NAME_MIN_ZOOM);
    assert.ok(
      BIG_CITY_MIN_ZOOM > STATE_NAME_MIN_ZOOM && BIG_CITY_MIN_ZOOM >= 5,
    );
    assert.ok(
      BIG_CITY_MIN_ZOOM < MID_CITY_MIN_ZOOM &&
        MID_CITY_MIN_ZOOM < CITY_NAME_MIN_ZOOM,
    );
    // Each band takes its own ranks, so no city is named twice and an unranked one waits for the closest band.
    const f = (id: string) => JSON.stringify(at(id).filter);
    assert.ok(
      f('big-city-name').includes(
        `["<=",["coalesce",["get","rank"],99],${BIG_CITY_MAX_RANK}]`,
      ),
    );
    assert.ok(
      f('mid-city-name').includes(
        `[">",["coalesce",["get","rank"],99],${BIG_CITY_MAX_RANK}]`,
      ),
    );
    assert.ok(
      f('mid-city-name').includes(
        `["<=",["coalesce",["get","rank"],99],${MID_CITY_MAX_RANK}]`,
      ),
    );
    assert.ok(
      f('city-name').includes(
        `[">",["coalesce",["get","rank"],99],${MID_CITY_MAX_RANK}]`,
      ),
    );
    assert.ok(!f('city-name').includes('"<="'));
  },
);

check(
  'the seven continents come from our own list, so every one is named',
  () => {
    const layer = placeNameLayers(c, 'en').find(
      (l) => l.id === 'continent-name',
    );
    assert.equal(layer?.source, CONTINENT_SOURCE);
    const features = continentSource().data.features;
    assert.deepEqual(features.map((f) => f.properties.name).sort(), [
      'Africa',
      'Antarctica',
      'Asia',
      'Australia',
      'Europe',
      'North America',
      'South America',
    ]);
    for (const f of features) {
      const [lon, lat] = f.geometry.coordinates;
      assert.ok(Math.abs(lat) <= 85 && Math.abs(lon) <= 180, f.properties.name);
    }
  },
);

check(
  'every zoom from 0 to 18 has a name layer, so no step of the map is blank',
  () => {
    const layers = placeNameLayers(c, 'en') as {
      minzoom?: number;
      maxzoom?: number;
    }[];
    for (let z = 0; z <= 18; z += 0.25) {
      const on = layers.filter(
        (l) => (l.minzoom ?? 0) <= z && z < (l.maxzoom ?? 24),
      );
      assert.ok(on.length > 0, `nothing is named at zoom ${z}`);
    }
  },
);

check(
  'places show only from the city step in, so a place never hides a city name farther out',
  () => {
    assert.ok(
      PLACES_MIN_ZOOM >= CITY_NAME_MIN_ZOOM,
      `${PLACES_MIN_ZOOM} >= ${CITY_NAME_MIN_ZOOM}`,
    );
  },
);

check(
  'every name from the tiles uses the phone language (continents are our own list, in English)',
  () => {
    for (const layer of placeNameLayers(c, 'es').filter(
      (l) => l.id !== 'continent-name',
    )) {
      assert.ok(
        JSON.stringify(
          (layer.layout as Record<string, unknown>)['text-field'],
        ).includes('name:es'),
        layer.id,
      );
    }
  },
);

console.log(`${passed} checks passed`);
