// Open in maps (src/map/openInMaps.ts) and the map's shop and landmark names (src/map/storeLabels.ts): the person's
// name never reaches the link another app is handed, the spot is rounded to about a metre, an old spot says so, and
// the names stay off the map until street level with no icon the style can't draw. Run: npm run -s open-in-maps:check
import assert from 'node:assert/strict';

import { formatSeenAt } from '../src/data/clock.ts';
import { formatAge } from '../src/data/freshness.ts';
import { openInMapsAction } from '../src/map/openInMaps.ts';
import { STORE_LABEL_CLASSES, STORE_LABEL_MIN_ZOOM, storeLabelLayer } from '../src/map/storeLabels.ts';

const NOW = Date.UTC(2026, 11, 22, 15, 0);
const MINUTE = 60 * 1000;
const spot = { lat: 40.758012345, lon: -73.985512345 };

const action = (overrides = {}) => {
  const spotMs = overrides.spotMs ?? NOW - 4 * MINUTE;
  return openInMapsAction({
    name: 'Kai Moon',
    spot,
    freshness: 'recent',
    placeName: null,
    ageText: formatAge(spotMs, NOW),
    seenAtText: formatSeenAt(spotMs),
    platform: 'android',
    ...overrides,
  });
};

/** Every way a name could be written into a link: as typed, encoded, and each word. */
const nameForms = (name) => [name, encodeURIComponent(name), ...name.split(/\s+/)].map((form) => form.toLowerCase());

const cases = [
  ['the person’s name is in no link and no pin label, on either phone', () => {
    for (const name of ['Kai Moon', 'Ana-Lú Reyes', 'Robin']) {
      for (const platform of ['android', 'ios']) {
        for (const freshness of ['live', 'recent', 'gettingOld', 'lastKnown']) {
          const result = action({ name, platform, freshness });
          const handedOver = [result.url, result.fallbackUrl, result.label].join(' ').toLowerCase();
          for (const form of nameForms(name)) assert.ok(!handedOver.includes(form), `${form} in ${handedOver}`);
        }
      }
    }
  }],
  ['Waybi’s own line under the button may name them', () => {
    assert.match(action().subtitle, /Kai Moon’s spot, seen 4 min ago\./);
    assert.match(action({ name: null }).subtitle, /their spot, seen 4 min ago\./);
    assert.match(action({ spotMs: NOW - 20 * 1000 }).subtitle, /spot, seen just now\./);
  }],
  ['Android hands the default map app a geo link with a pin', () => {
    assert.equal(action().url, `geo:40.75801,-73.98551?q=40.75801,-73.98551(${encodeURIComponent(action().label)})`);
  }],
  ['iPhone opens Apple Maps at the spot with the pin label', () => {
    const { url, label } = action({ platform: 'ios' });
    assert.equal(url, `https://maps.apple.com/?ll=40.75801,-73.98551&q=${encodeURIComponent(label)}`);
  }],
  ['the spot is rounded to five decimals, about a metre', () => {
    const coords = action().url.match(/-?\d+\.\d+/g);
    assert.ok(coords.every((value) => value.split('.')[1].length <= 5), coords.join(','));
  }],
  ['a recent spot is a plain Waybi spot with when it was seen', () => {
    assert.match(action().label, /^Waybi spot · seen Dec 22, \d/);
  }],
  ['a last-known spot says so, in the pin and under the button', () => {
    const spotMs = NOW - 2 * 24 * 60 * MINUTE;
    const result = action({ freshness: 'lastKnown', spotMs });
    assert.match(result.label, /last seen/);
    assert.match(result.subtitle, /where Kai Moon was last seen, 2 days ago\./);
  }],
  ['a spot getting old says they may have moved', () => {
    const result = action({ freshness: 'gettingOld', spotMs: NOW - 90 * MINUTE });
    assert.match(result.subtitle, /seen 1 hr ago\. They may have moved since\./);
  }],
  ['at a saved place, the pin names the place, cleaned of brackets', () => {
    const result = action({ placeName: '  Grandma (side door) [home] ' });
    assert.match(result.label, /^Grandma side door home · seen /);
    assert.ok(!decodeURIComponent(result.url).replace(/\(Grandma[^)]*\)$/, '').includes('('), result.url);
  }],
  ['a saved place named after the person is left out of the label', () => {
    for (const placeName of ['Kai’s flat', "kai's flat", 'MOON house', 'Kai']) {
      assert.match(action({ placeName }).label, /^Waybi spot · /, placeName);
    }
    assert.match(action({ placeName: 'Kaiser Gym' }).label, /^Kaiser Gym · /);
  }],
  ['nothing to open on a break, with no spot, or a spot not on show', () => {
    assert.equal(action({ freshness: 'break' }), null);
    assert.equal(action({ freshness: 'none' }), null);
    assert.equal(action({ spot: null }), null);
    assert.equal(action({ spot: { lat: Number.NaN, lon: 1 } }), null);
  }],
  ['the browser fallback opens OpenStreetMap at the rounded spot, with no label', () => {
    assert.equal(action().fallbackUrl, 'https://www.openstreetmap.org/?mlat=40.75801&mlon=-73.98551#map=17/40.75801/-73.98551');
  }],
  ['shop and landmark names wait for street level and draw no icon', () => {
    const layer = storeLabelLayer({ label: '#625C6E', halo: '#F1EFF4' });
    assert.ok(STORE_LABEL_MIN_ZOOM >= 15 && layer.minzoom === STORE_LABEL_MIN_ZOOM, `minzoom ${layer.minzoom}`);
    assert.equal(layer['source-layer'], 'poi');
    assert.ok(!('icon-image' in layer.layout), 'the style has no sprite, so no icons');
    assert.ok(layer.layout['text-size'] <= 12, `text-size ${layer.layout['text-size']}`);
    assert.equal(layer.paint['text-color'], '#625C6E');
    assert.deepEqual(layer.layout['symbol-sort-key'], ['get', 'rank']);
  }],
  ['bus stops, entrances and cash machines stay off the map', () => {
    for (const noisy of ['bus', 'railway', 'entrance', 'atm', 'parking', 'toilets', 'office']) {
      assert.ok(!STORE_LABEL_CLASSES.includes(noisy), noisy);
    }
    for (const wanted of ['shop', 'cafe', 'restaurant', 'beer', 'school', 'attraction']) assert.ok(STORE_LABEL_CLASSES.includes(wanted), wanted);
  }],
];

const failures = cases.flatMap(([name, run]) => {
  try {
    run();
    return [];
  } catch (error) {
    return [`✗ ${name}\n  ${error.message}`];
  }
});
if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Open in maps and store labels: ${cases.length} checks passed.`);
