// The line under a person's name on the map's list (src/map/whereLine.ts, #1791): at a place first, then the road
// they're moving along (with speed on Live), then the street or named spot near them; "Near you" up close, the town
// only when it isn't the viewer's, "· 3.2 mi away" only past 1 mile and never at a place; what each level may see;
// names read from the map's features; and how often the server is asked. The app has no test runner, so this runs the
// pure functions with Node's type stripping. Run: npm run -s where-line:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { formatDistance } from '../src/lib/units.ts';
import {
  formatSpeed,
  isMoving,
  metersBetween,
  namesFromTiles,
  NAME_ZOOM,
  tileAt,
  tilesFor,
  namesFromFeatures,
  placeAt,
  roadName,
  roadRef,
  whereLine,
} from '../src/map/whereLine.ts';

let passed = 0;
let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n${error.message}`);
  }
};

// Austin: the viewer downtown, the person a few spots around it. 0.001° of latitude is about 111 m.
const VIEWER = { lat: 30.2672, lon: -97.7431 };
const north = (meters) => ({ lat: VIEWER.lat + meters / 111195, lon: VIEWER.lon });
const names = (extra = {}) => ({ road: null, spot: null, town: null, ...extra });
const line = (extra = {}) =>
  whereLine({
    access: 'street',
    spot: north(800),
    freshness: 'recent',
    moving: null,
    speedMps: null,
    names: names({ road: '2nd Street', town: 'Austin' }),
    places: [],
    atPlaceName: null,
    viewer: { spot: VIEWER, town: 'Austin' },
    units: 'imperial',
    distance: (meters) => formatDistance(meters, extra.units ?? 'imperial'),
    ...extra,
  });
const HOME = { name: 'Home', lat: north(800).lat, lng: VIEWER.lon, radiusM: 150 };

check('at a place the circle can see: "At Home", with no town or distance', () => {
  assert.equal(line({ places: [HOME] }), 'At Home');
  assert.equal(line({ places: [HOME], spot: north(800 + 120) }), 'At Home');
  assert.equal(line({ places: [HOME], spot: north(5000), names: names({ road: 'Lamar', town: 'Austin' }) }), 'Near Lamar · 3.1 mi away');
  assert.equal(line({ places: [HOME], moving: true, freshness: 'live', speedMps: 3 }), 'At Home');
});

check('two places that overlap: the nearer one', () => {
  const work = { name: 'Work', lat: north(900).lat, lng: VIEWER.lon, radiusM: 200 };
  assert.equal(placeAt(north(880), [HOME, work])?.name, 'Work');
  assert.equal(placeAt(north(810), [HOME, work])?.name, 'Home');
  assert.equal(placeAt(north(2000), [HOME, work]), null);
});

check('moving: "On I-35", with speed only while Live shows, in mph or km/h', () => {
  const driving = { freshness: 'live', moving: true, speedMps: 27.7, names: names({ road: 'I-35', town: 'Austin' }) };
  assert.equal(line(driving), 'On I-35 · 62 mph');
  assert.equal(line({ ...driving, units: 'metric' }), 'On I-35 · 100 km/h');
  assert.equal(line({ ...driving, speedMps: null }), 'On I-35');
  assert.equal(line({ ...driving, freshness: 'recent' }), 'On I-35', 'no speed once Live gives way to the age');
  assert.equal(formatSpeed(0, 'imperial'), '0 mph');
});

check('moving with no road name yet: "On the move", never a road they aren\'t on', () => {
  assert.equal(line({ freshness: 'live', moving: true, speedMps: 12, names: names() }), 'On the move · 27 mph');
  assert.equal(line({ freshness: 'live', moving: true, speedMps: null, names: null }), 'On the move');
});

check('moving with a rough spot names no road: it can be a street away (Nova, Dec 29: no exactness line says so now)', () => {
  const rough = { freshness: 'live', moving: true, speedMps: 12, accuracyM: 180, names: names({ road: 'Elm Street' }) };
  assert.equal(line(rough), 'On the move · 27 mph');
  assert.equal(line({ ...rough, accuracyM: 20 }), 'On Elm Street · 27 mph');
});

check('speed above a walk counts as moving even when the record doesn\'t say so; an old spot never moves', () => {
  assert.equal(isMoving({ freshness: 'live', moving: null, speedMps: 3 }), true);
  assert.equal(isMoving({ freshness: 'recent', moving: false, speedMps: 1.4 }), false);
  assert.equal(isMoving({ freshness: 'gettingOld', moving: true, speedMps: 30 }), false);
  assert.equal(isMoving({ freshness: 'lastKnown', moving: true, speedMps: 30 }), false);
  assert.equal(line({ freshness: 'recent', moving: null, speedMps: 13.4, names: names({ road: 'Lamar Boulevard' }) }), 'On Lamar Boulevard');
});

check('still: "Near 2nd Street", or a named spot first', () => {
  assert.equal(line(), 'Near 2nd Street');
  assert.equal(line({ names: names({ road: '2nd Street', spot: 'Zilker Park', town: 'Austin' }) }), 'At Zilker Park');
  assert.equal(line({ names: names({ town: 'Austin' }) }), 'In Austin');
});

check('the town shows only when it isn\'t the viewer\'s own (or the viewer\'s is unknown)', () => {
  const roundRock = names({ road: 'Main Street', town: 'Round Rock' });
  assert.equal(line({ names: roundRock }), 'Near Main Street, Round Rock');
  assert.equal(line({ names: names({ road: 'Main Street', town: 'Austin' }) }), 'Near Main Street');
  assert.equal(line({ names: roundRock, viewer: { spot: VIEWER, town: null } }), 'Near Main Street, Round Rock');
  assert.equal(
    line({ freshness: 'live', moving: true, speedMps: 27.7, names: names({ road: 'I-35', town: 'Round Rock' }) }),
    'On I-35, Round Rock · 62 mph',
  );
});

check('moving: the speed comes after the street and town, never between them', () => {
  const moving = { freshness: 'live', moving: true, speedMps: 1.34, names: names({ road: 'Brooklyn Avenue', town: 'New York' }) };
  assert.equal(line(moving), 'On Brooklyn Avenue, New York · 3 mph');
  assert.equal(line({ ...moving, names: names({ road: null, town: 'New York' }) }), 'On the move, New York · 3 mph');
});

check('"Near you" within about 0.2 miles; nothing about distance up to 1 mile', () => {
  assert.equal(line({ spot: north(150) }), 'Near you');
  assert.equal(line({ spot: north(300) }), 'Near you');
  assert.equal(line({ spot: north(400) }), 'Near 2nd Street');
  assert.equal(line({ spot: north(1500) }), 'Near 2nd Street');
  assert.equal(line({ spot: north(150), places: [{ ...HOME, lat: north(150).lat }] }), 'At Home', 'a place wins');
});

check('miles away only past 1 mile, in the viewer\'s units, never a bare "m"', () => {
  assert.equal(line({ spot: north(1700) }), 'Near 2nd Street · 1.1 mi away');
  assert.equal(line({ spot: north(5150) }), 'Near 2nd Street · 3.2 mi away');
  assert.equal(line({ spot: north(5200), units: 'metric' }), 'Near 2nd Street · 5.2 km away');
  assert.equal(line({ spot: north(5150), names: names({ road: 'Main Street', town: 'Round Rock' }) }), 'Near Main Street, Round Rock · 3.2 mi away');
  assert.equal(line({ spot: north(5150), viewer: { spot: null, town: null } }), 'Near 2nd Street, Austin');
  for (const shown of [line({ spot: north(5150), units: 'metric' }), line({ spot: north(1200), units: 'metric' })])
    assert.doesNotMatch(shown, /\d m\b/);
});

check('names not here yet, or no name: the distance or a plain line, never "Finding" (no signal can last hours)', () => {
  assert.equal(line({ names: null, spot: north(700) }), '0.4 mi away');
  assert.equal(line({ names: null, viewer: { spot: null, town: null } }), 'Their spot is on the map');
  assert.equal(line({ names: null, waiting: 'Staying put' }), 'Staying put');
  assert.equal(line({ names: null, waiting: 'Staying put', places: [HOME] }), 'At Home');
  assert.equal(line({ names: names(), spot: north(700) }), '0.4 mi away');
  assert.equal(line({ names: names(), viewer: { spot: null, town: null } }), 'Their spot is on the map');
  for (const shown of [line({ names: null }), line({ names: names() })]) assert.doesNotMatch(shown, /^Tap to/);
});

check('an old spot says "Last seen", so it never reads as where they are now', () => {
  assert.equal(line({ freshness: 'lastKnown' }), 'Last seen near 2nd Street');
  assert.equal(line({ freshness: 'lastKnown', places: [HOME] }), 'Last seen at Home');
  assert.equal(line({ freshness: 'lastKnown', spot: north(100) }), 'Last seen near you');
  // Dec 24: 45 minutes with no spot already means the phone went quiet (src/data/freshness.ts).
  assert.equal(line({ freshness: 'gettingOld' }), 'Last seen near 2nd Street');
});

check('a rough spot says "Around", never At a shop it may not be at', () => {
  assert.equal(line({ accuracyM: 900 }), 'Around 2nd Street');
  assert.equal(line({ accuracyM: 900, freshness: 'lastKnown' }), 'Last seen around 2nd Street');
  assert.equal(line({ accuracyM: 900, places: [HOME] }), 'Around Home');
  assert.equal(line({ accuracyM: 60 }), 'Near 2nd Street', 'a good spot keeps its words');
});

check('levels: Live and On the map get the street and town; Arrive & leave only "At <Place>"; Hidden nothing', () => {
  assert.equal(line({ access: 'places', atPlaceName: 'Home' }), 'At Home');
  assert.equal(line({ access: 'places', atPlaceName: null }), null, 'the row keeps "You hear when they come and go"');
  assert.equal(line({ access: 'places', places: [HOME] }), null, 'Arrive & leave has no spot to match');
  assert.equal(line({ access: 'none', atPlaceName: 'Home' }), null);
  assert.equal(line({ access: 'street', spot: null }), null);
});

check('road names: a highway by its number, a street by its name', () => {
  assert.equal(roadRef('I 35'), 'I-35');
  assert.equal(roadRef('US 290;TX 71'), 'US 290');
  assert.equal(roadName({ class: 'motorway', name: 'North Interregional Highway', ref: 'I 35' }), 'I-35');
  assert.equal(roadName({ class: 'minor', name: '2nd Street', ref: null }), '2nd Street');
  assert.equal(roadName({ class: 'primary', name: null, ref: 'TX 71' }), 'TX 71');
  // A road known only by its number, as the map data has California's 20: never "Near 20".
  assert.equal(roadName({ class: 'primary', name: null, ref: '20' }), 'Route 20');
  assert.equal(roadName({ class: 'trunk', name: 'Ukiah Road', ref: '20;101' }), 'Route 20');
  assert.equal(roadName({ class: 'minor', name: '  ' }), null);
});

check('names from the map\'s features: the nearest road, spot, park and town within reach', () => {
  const spot = north(0);
  const across = (meters, props) => ({
    properties: props,
    geometry: {
      type: 'LineString',
      coordinates: [
        [VIEWER.lon - 0.01, VIEWER.lat + meters / 111195],
        [VIEWER.lon + 0.01, VIEWER.lat + meters / 111195],
      ],
    },
  });
  const point = (meters, props) => ({
    properties: props,
    geometry: { type: 'Point', coordinates: [VIEWER.lon, VIEWER.lat + meters / 111195] },
  });
  const park = {
    properties: { name: 'Republic Square' },
    geometry: {
      type: 'Polygon',
      coordinates: [[[VIEWER.lon - 0.001, VIEWER.lat - 0.001], [VIEWER.lon + 0.001, VIEWER.lat - 0.001], [VIEWER.lon + 0.001, VIEWER.lat + 0.001], [VIEWER.lon - 0.001, VIEWER.lat + 0.001], [VIEWER.lon - 0.001, VIEWER.lat - 0.001]]],
    },
  };
  const found = namesFromFeatures(spot, {
    roads: [across(40, { name: '3rd Street', class: 'minor' }), across(15, { name: '2nd Street', class: 'minor' }), across(200, { name: 'Far Road' })],
    spots: [point(25, { name: 'Taco Spot' }), point(90, { name: 'Too Far Cafe' })],
    parks: [park],
    towns: [point(30000, { name: 'Round Rock', class: 'city' }), point(2000, { name: 'Austin', class: 'city' }), point(500, { name: 'Downtown', class: 'suburb' })],
  });
  assert.deepEqual(found, { road: '2nd Street', spot: 'Taco Spot', town: 'Austin' });
  assert.deepEqual(
    namesFromFeatures(spot, { roads: [across(200, { name: 'Far Road' })], spots: [], parks: [park], towns: [] }),
    { road: null, spot: 'Republic Square', town: null },
  );
  assert.deepEqual(namesFromFeatures(spot, { roads: [{ properties: { name: 'X' }, geometry: null }], spots: [], parks: [], towns: [] }), names());
});

check('one spot, one name: read from the map data at zoom 14, never from what the viewer\'s map draws', () => {
  // The names take only the spot and its tiles: no zoom, screen size or drawn labels (#1791 read the drawn map).
  const hook = readFileSync(new URL('../src/map/useWhereNames.ts', import.meta.url), 'utf8');
  assert.equal(/queryRenderedFeatures|\.project\(|getZoom|width|height/.test(hook), false);
  // The tiles a spot needs are the same however it is asked for.
  const spot = { lat: 30.2672, lon: -97.7431 };
  const views = [
    { zoom: 11, width: 412, height: 915 },
    { zoom: 15, width: 475, height: 751 },
    { zoom: 18, width: 731, height: 979 },
  ];
  const tilesEach = views.map(() => tilesFor(spot).map((t) => `${t.z}/${t.x}/${t.y}`).join(','));
  assert.equal(new Set(tilesEach).size, 1);
  assert.equal(tilesFor(spot)[0].z, NAME_ZOOM);
});

check('a spot near a tile\'s edge reads the tile next door too, so a road across the line still names it', () => {
  const at = tileAt({ lat: 30.2672, lon: -97.7431 }, NAME_ZOOM);
  // The tile's west edge, and a spot 30 m inside it.
  const westLon = (at.x / 2 ** NAME_ZOOM) * 360 - 180;
  const metersPerDegLon = 111320 * Math.cos((30.2672 * Math.PI) / 180);
  const spot = { lat: 30.2672, lon: westLon + 30 / metersPerDegLon };
  const ids = tilesFor(spot);
  assert.equal(ids.length, 2);
  assert.ok(ids.some((id) => id.x === at.x - 1));
  // A road 20 m west of the edge, so only in the tile next door: found with both tiles, missed with one.
  const roadLon = westLon - 20 / metersPerDegLon;
  const road = { properties: { name: 'Edge Street' }, geometry: { type: 'LineString', coordinates: [[roadLon, 30.26], [roadLon, 30.28]] } };
  const empty = { roads: [], spots: [], parks: [], places: [] };
  const next = { ...empty, roads: [road] };
  assert.equal(namesFromTiles(spot, [empty, next], null).road, 'Edge Street');
  assert.equal(namesFromTiles(spot, [empty], null).road, null);
  // Mid-tile, one tile is enough.
  assert.equal(tilesFor({ lat: 30.2672 + 0.003, lon: westLon + 0.01 }).length, 1);
});

check('no street close: the neighborhood ("Near Park Slope"), then the town (#1801\'s order)', () => {
  const spot = { lat: 40.67, lon: -73.98 };
  const hood = { properties: { name: 'Park Slope', class: 'neighbourhood' }, geometry: { type: 'Point', coordinates: [-73.979, 40.671] } };
  const town = { properties: { name: 'Brooklyn', class: 'city' }, geometry: { type: 'Point', coordinates: [-73.95, 40.65] } };
  const tile = { roads: [], spots: [], parks: [], places: [hood, town] };
  const got = namesFromTiles(spot, [tile], null);
  assert.equal(got.area, 'Park Slope');
  assert.equal(got.town, 'Brooklyn');
  const base = { access: 'street', spot, freshness: 'live', moving: false, speedMps: null, viewer: { spot: null, town: 'Brooklyn' }, units: 'imperial', distance: (m) => `${Math.round(m)} m` };
  assert.equal(whereLine({ ...base, names: got }), 'Near Park Slope');
  assert.equal(whereLine({ ...base, names: { ...got, area: null } }), 'In Brooklyn');
  // A town only in the coarser tile still names the town.
  assert.equal(namesFromTiles(spot, [{ ...tile, places: [hood] }], { ...tile, places: [town] }).town, 'Brooklyn');
});

console.log(`\n${passed} where-line checks passed${failed ? `, ${failed} failed` : ''}.`);
if (failed) process.exit(1);
