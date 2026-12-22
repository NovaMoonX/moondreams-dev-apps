// How the map frames a circle (src/map/frame.ts): every spot on show in one box, clear of the top controls and of
// the people sheet at its height, framed once the first spots are in and never again once the person moves the map
// (found on the Mac emulator check, Dec 22: only the first spot to arrive was framed). Run: npm run -s map-frame:check
import assert from 'node:assert/strict';

import { cameraFrame, FRAME_START, framePadding, nextFrameStep, SINGLE_SPOT_ZOOM } from '../src/map/frame.ts';

const AREA = 800;
const SHEET_MIDDLE = AREA * 0.52;
const RIDE = 56;
const TOP = 64;
const padding = framePadding({ areaHeight: AREA, topCovered: TOP, bottomCovered: SHEET_MIDDLE + RIDE });
const sam = { lat: 40.7128, lon: -74.006 };
const chris = { lat: 40.758, lon: -73.9855 };
const morgan = { lat: 40.6782, lon: -73.9442 };

/** Runs framing through a list of moments for one map, and says at which of them it framed. */
function framedAt(moments) {
  return moments.reduce(
    ({ state, framed }, input, at) => {
      const step = nextFrameStep(state, { allRead: false, waited: false, touched: false, ...input });
      return { state: step.state, framed: step.frame ? [...framed, at] : framed };
    },
    { state: FRAME_START, framed: [] },
  ).framed;
}

const cases = [
  ['the box holds every spot, own spot included, not only the first', () => {
    const frame = cameraFrame([sam, chris, morgan], padding);
    assert.equal(frame.kind, 'fit');
    assert.deepEqual(frame.bounds, [-74.006, 40.6782, -73.9442, 40.758]);
  }],
  ['the bottom padding clears the sheet at the middle and what rides on it', () => {
    assert.ok(padding.bottom >= SHEET_MIDDLE + RIDE, `bottom ${padding.bottom}`);
    assert.ok(padding.top > TOP, `top ${padding.top}`);
  }],
  ['folded, the bottom padding shrinks with the sheet', () => {
    const folded = framePadding({ areaHeight: AREA, topCovered: TOP, bottomCovered: AREA * 0.22 + RIDE });
    assert.ok(folded.bottom < padding.bottom && folded.bottom >= AREA * 0.22 + RIDE);
  }],
  ['opened up, the framed area keeps room to show the pins', () => {
    const open = framePadding({ areaHeight: AREA, topCovered: TOP, bottomCovered: AREA * 0.9 + RIDE });
    assert.ok(AREA - open.top - open.bottom >= 160, `visible ${AREA - open.top - open.bottom}`);
  }],
  ['one spot centres at street level', () => {
    const frame = cameraFrame([chris], padding);
    assert.equal(frame.kind, 'center');
    assert.deepEqual(frame.center, [chris.lon, chris.lat]);
    assert.equal(frame.zoom, SINGLE_SPOT_ZOOM);
  }],
  ['people standing together centre at street level, not the closest zoom', () => {
    const frame = cameraFrame([chris, { lat: chris.lat + 0.0002, lon: chris.lon - 0.0003 }], padding);
    assert.equal(frame.kind, 'center');
  }],
  ['no spots, no frame', () => assert.equal(cameraFrame([], padding), null)],
  ['spots arriving one at a time are framed together once all are in', () => {
    assert.deepEqual(
      framedAt([
        { cid: 'family', holders: 'sam' },
        { cid: 'family', holders: 'chris,sam' },
        { cid: 'family', holders: 'chris,jordan,sam', allRead: true },
      ]),
      [2],
    );
  }],
  ['with no spot of your own, everyone else is framed, not the first person', () => {
    assert.deepEqual(framedAt([{ cid: 'family', holders: 'chris' }, { cid: 'family', holders: 'chris,jordan', allRead: true }]), [1]);
  }],
  ['a slow spot doesn\'t hold the frame back, and adds itself once it arrives', () => {
    assert.deepEqual(
      framedAt([
        { cid: 'family', holders: 'chris,sam' },
        { cid: 'family', holders: 'chris,sam', waited: true },
        { cid: 'family', holders: 'chris,jordan,sam', waited: true, allRead: true },
      ]),
      [1, 2],
    );
  }],
  ['once framed, spots moving or someone new never move the camera again', () => {
    assert.deepEqual(
      framedAt([
        { cid: 'family', holders: 'chris,sam', allRead: true },
        { cid: 'family', holders: 'chris,sam', allRead: true },
        { cid: 'family', holders: 'chris,jordan,sam', allRead: true },
      ]),
      [0],
    );
  }],
  ['after the person moves the map, a slow spot doesn\'t pull it back', () => {
    assert.deepEqual(
      framedAt([
        { cid: 'family', holders: 'chris,sam', waited: true },
        { cid: 'family', holders: 'chris,sam', waited: true, touched: true },
        { cid: 'family', holders: 'chris,jordan,sam', waited: true, allRead: true },
      ]),
      [0],
    );
  }],
  ['switching circles frames the new one', () => {
    assert.deepEqual(
      framedAt([
        { cid: 'family', holders: 'chris,sam', allRead: true },
        { cid: 'family', holders: 'chris,sam', allRead: true, touched: true },
        { cid: 'work', holders: 'morgan,sam', allRead: true },
      ]),
      [0, 2],
    );
  }],
  ['a circle with nobody on the map yet waits for its first spot', () => {
    assert.deepEqual(framedAt([{ cid: 'work', holders: '', allRead: true }, { cid: 'work', holders: 'sam', allRead: true }]), [1]);
  }],
];

const failures = cases.flatMap(([name, run]) => {
  try {
    run();
    return [];
  } catch (error) {
    return [`${name}: ${error.message}`];
  }
});
if (failures.length > 0) {
  console.error(`map-frame:check failed:\n${failures.map((line) => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
console.log(`map-frame:check: ${cases.length} cases pass`);
