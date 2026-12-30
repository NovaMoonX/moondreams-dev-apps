// Waybi map-zooms and places-map pictures (native/waybi/.maestro/screens/map-zooms.yaml and places-map.yaml): the views are worked out with numbers, not
// by eye (the coordinator, Dec 28). The OnePlus 12 at large text is the tightest phone: 360 points wide, and the part
// of the map open above the people list runs from 123 to 320 points down, with the camera's middle at 211 (measured
// from run 52357407856's city picture, where Kai's pin sat). Run: npx tsx scripts/checks/waybiMapZoomViews.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  CITY_NAME_MIN_ZOOM,
  MID_CITY_MIN_ZOOM,
  PLACES_MIN_ZOOM,
  TOWN_NAME_MIN_ZOOM,
} from '../../native/waybi/src/map/bearings';
import { worldPoint } from '../../native/waybi/src/places/placeOverlap';

const OPEN = {
  left: 0,
  right: 360,
  top: 123,
  bottom: 320,
  middleX: 180,
  middleY: 211,
};
/** Room a name needs around its point: half a long name's width, half its height and the attribution's top edge. */
const NAME_HALF_W = 48;
const NAME_HALF_H = 9;
const ATTRIBUTION_TOP = 288; // the two-line attribution's top, measured on run 52368698291's cities picture (291)

let passed = 0;
function check(name: string, run: () => void) {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
}

const flow = readFileSync(
  'native/waybi/.maestro/screens/map-zooms.yaml',
  'utf8',
);
const looks = [
  ...(
    flow + readFileSync('native/waybi/.maestro/screens/places-map.yaml', 'utf8')
  ).matchAll(
    /look\?lat=([-\d.]+)&lon=([-\d.]+)&zoom=([\d.]+)\n- extendedWaitUntil[\s\S]*?takeScreenshot: (\S+)/g,
  ),
].map((m) => ({
  lat: Number(m[1]),
  lon: Number(m[2]),
  zoom: Number(m[3]),
  step: m[4],
}));
const look = (step: string) => {
  const found = looks.find((l) => l.step === step);
  assert.ok(found, `no look for ${step}`);
  return found;
};

function onScreen(
  view: { lat: number; lon: number; zoom: number },
  lat: number,
  lon: number,
): [number, number] {
  const [cx, cy] = worldPoint(view.lon, view.lat, view.zoom);
  const [x, y] = worldPoint(lon, lat, view.zoom);
  return [OPEN.middleX + x - cx, OPEN.middleY + y - cy];
}

function nameFits([x, y]: [number, number]): boolean {
  return (
    x - NAME_HALF_W >= OPEN.left &&
    x + NAME_HALF_W <= OPEN.right &&
    y - NAME_HALF_H >= OPEN.top &&
    y + NAME_HALF_H <= Math.min(OPEN.bottom, ATTRIBUTION_TOP)
  );
}

check(
  'the cities step shows two city names above the list on the OnePlus 12',
  () => {
    const view = look('02b-cities');
    assert.ok(
      view.zoom >= MID_CITY_MIN_ZOOM && view.zoom < CITY_NAME_MIN_ZOOM,
      'the middle-sized cities band',
    );
    const cities = {
      'San Francisco': [37.7749, -122.4194],
      'San Jose': [37.3382, -121.8863],
    } as const;
    for (const [name, [lat, lon]] of Object.entries(cities)) {
      const at = onScreen(view, lat, lon);
      assert.ok(nameFits(at), `${name} at ${at.map(Math.round)}`);
    }
  },
);

/** A pin's half width (44) and a place icon's (48), and the right side the round buttons take (16 + 44 + 12). */
const PIN_HALF = 22;
const ICON_HALF = 24;
const BUTTONS_LEFT = 360 - 72;
/** A name's box and a pin's box don't touch. */
const clearOfName = (pin: [number, number], name: [number, number]) =>
  Math.abs(pin[0] - name[0]) >= NAME_HALF_W + PIN_HALF ||
  Math.abs(pin[1] - name[1]) >= NAME_HALF_H + PIN_HALF;
const pinOnMap = ([x, y]: [number, number]) =>
  x - PIN_HALF >= 0 &&
  x + PIN_HALF <= BUTTONS_LEFT &&
  y - PIN_HALF >= OPEN.top &&
  y + PIN_HALF <= ATTRIBUTION_TOP;

// Your own spot in the screens flows: Home in Brooklyn (the test phone's starting spot, lib/10-people-circles-spots.js).
const YOU = [40.6829, -73.9406] as const;

check(
  'the city step names New York, with you and Kai on the map, both clear of its name, before towns and places',
  () => {
    const view = look('03-city');
    assert.ok(
      view.zoom >= CITY_NAME_MIN_ZOOM &&
        view.zoom < TOWN_NAME_MIN_ZOOM &&
        view.zoom < PLACES_MIN_ZOOM,
      'the city band',
    );
    const kaiSpot = readFileSync(
      'native/waybi/.maestro/screens/map-zooms-kai.js',
      'utf8',
    ).match(/lat: ([-\d.]+), lon: ([-\d.]+)/);
    assert.ok(kaiSpot, "Kai's spot in map-zooms-kai.js");
    const newYork = onScreen(view, 40.7128, -74.006);
    assert.ok(nameFits(newYork), `New York at ${newYork.map(Math.round)}`);
    for (const [who, lat, lon] of [
      ['Kai', Number(kaiSpot[1]), Number(kaiSpot[2])],
      ['you', ...YOU],
    ] as const) {
      const at = onScreen(view, lat, lon);
      assert.ok(pinOnMap(at), `${who} at ${at.map(Math.round)}`);
      assert.ok(clearOfName(at, newYork), `${who} on New York's name`);
    }
  },
);

check(
  "the places map shows Family's places in Brooklyn, each icon clear of the round buttons",
  () => {
    const view = look('01-map');
    assert.ok(view.zoom >= PLACES_MIN_ZOOM, 'places show at this zoom');
    const places = {
      Home: [40.6829, -73.9406],
      School: [40.6745, -73.9567],
      'Swim club': [40.6865, -73.9776],
    } as const;
    for (const [name, [lat, lon]] of Object.entries(places)) {
      const [x, y] = onScreen(view, lat, lon);
      assert.ok(
        x - ICON_HALF >= 0 &&
          x + ICON_HALF <= BUTTONS_LEFT &&
          y - ICON_HALF >= OPEN.top &&
          y + ICON_HALF <= ATTRIBUTION_TOP,
        `${name} at ${Math.round(x)},${Math.round(y)}`,
      );
    }
  },
);

console.log(`${passed} checks passed`);
