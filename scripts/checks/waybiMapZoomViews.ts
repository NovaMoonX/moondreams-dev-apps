// Waybi map-zooms pictures (native/waybi/.maestro/screens/map-zooms.yaml): the views are worked out with numbers, not
// by eye (the coordinator, Dec 28). The OnePlus 12 at large text is the tightest phone: 360 points wide, and the part
// of the map open above the people list runs from 123 to 320 points down, with the camera's middle at 211 (measured
// from run 52357407856's city picture, where Kai's pin sat). Run: npx tsx scripts/checks/waybiMapZoomViews.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  CITY_NAME_MIN_ZOOM,
  MID_CITY_MIN_ZOOM,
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
  ...flow.matchAll(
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

check(
  'the city step has Kai beside New York, on the map and clear of its name',
  () => {
    const view = look('03-city');
    const kai = onScreen(view, 40.66, -73.86);
    const newYork = onScreen(view, 40.7128, -74.006);
    assert.ok(
      kai[0] > 30 &&
        kai[0] < 330 &&
        kai[1] > OPEN.top + 22 &&
        kai[1] < OPEN.bottom - 22,
      `Kai at ${kai}`,
    );
    const apart = Math.hypot(kai[0] - newYork[0], kai[1] - newYork[1]);
    assert.ok(
      apart > NAME_HALF_W + 22,
      `Kai ${Math.round(apart)} points from New York`,
    );
    assert.match(
      readFileSync('native/waybi/.maestro/screens/map-zooms-kai.js', 'utf8'),
      /lat: 40\.66, lon: -73\.86/,
    );
  },
);

console.log(`${passed} checks passed`);
