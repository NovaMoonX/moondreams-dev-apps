import assert from 'node:assert/strict';

import {
  boundaryLayers,
  COUNTRY_NAME_MAX_ZOOM,
  CITY_NAME_MIN_ZOOM,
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

check('countries are named last so they win, and only far out', () => {
  const layers = placeNameLayers(c, 'en');
  const ids = layers.map((l) => l.id);
  assert.equal(ids.at(-1), 'country-name');
  assert.ok(ids.indexOf('state-name') > ids.indexOf('place-name'));
  assert.equal(layers.at(-1)?.maxzoom, COUNTRY_NAME_MAX_ZOOM);
});

check('cities are not named at the far zoom where countries are', () => {
  const city = placeNameLayers(c, 'en').find((l) => l.id === 'place-name');
  assert.equal(city?.minzoom, CITY_NAME_MIN_ZOOM);
  assert.ok(CITY_NAME_MIN_ZOOM > STATE_NAME_MIN_ZOOM);
  assert.ok(CITY_NAME_MIN_ZOOM >= 5);
});

check('every name layer uses the phone language', () => {
  for (const layer of placeNameLayers(c, 'es')) {
    assert.ok(
      JSON.stringify(
        (layer.layout as Record<string, unknown>)['text-field'],
      ).includes('name:es'),
      layer.id,
    );
  }
});

console.log(`${passed} checks passed`);
