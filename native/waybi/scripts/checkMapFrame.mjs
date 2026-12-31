// How the map frames a circle (src/map/frame.ts): every spot on show in one box, clear of the top controls and of
// the people sheet at its height, framed once the first spots are in and never again once the person moves the map
// (found on the Mac emulator check, Dec 22: only the first spot to arrive was framed). Run: npm run -s map-frame:check
import assert from 'node:assert/strict';

import { pinKey } from '../src/map/pinKey.ts';
import { cameraFrame, FRAME_START, framePadding, middleSheetHeight, nextFrameStep, offersEveryone, SINGLE_SPOT_ZOOM, whoToFrame } from '../src/map/frame.ts';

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
  ["with What's new up the list gives up the room, so the map frames people exactly as without it", () => {
    // A small iPhone, the folded Fold 8, the OnePlus 12 at larger text, a regular phone and the unfolded Fold 8.
    const shares = [0.22, 0.52, 0.9];
    for (const area of [581, 621, 637, 786, 900]) {
      for (const room of [72, 90]) {
        const covered = (cardRoom) => middleSheetHeight(area, shares, cardRoom) + RIDE + cardRoom;
        const frame = (cardRoom) => framePadding({ areaHeight: area, topCovered: TOP, bottomCovered: covered(cardRoom) });
        assert.ok(Math.abs(frame(room).bottom - frame(0).bottom) < 0.01, `${area}: ${frame(room).bottom} against ${frame(0).bottom}`);
        assert.ok(area - frame(room).top - frame(room).bottom >= 95.9, `${area}: too little map for two pins`);
      }
    }
  }],
  ['See everyone shows only with two others or more on the map and someone out of view (Nova, Dec 31)', () => {
    assert.equal(offersEveryone(3, 1), true);
    assert.equal(offersEveryone(3, 0), false, 'everyone is in view');
    assert.equal(offersEveryone(1, 1), false, 'their own marker at the edge does it');
    assert.equal(offersEveryone(0, 0), false);
  }],
  ['however tall the card, the middle of the list stays above folded', () => {
    assert.ok(middleSheetHeight(400, [0.22, 0.52, 0.9], 200) > 400 * 0.22);
    assert.equal(middleSheetHeight(400, [0.22, 0.52, 0.9], 0), 400 * 0.52);
  }],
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
    assert.ok(AREA - open.top - open.bottom >= 96, `visible ${AREA - open.top - open.bottom}`);
  }],
  ['on a folded Fold the sheet in the middle still keeps pins clear of the map credit', () => {
    // The cover screen leaves about 620 dp for the map; a pin is 60 dp across, so its centre needs half that above
    // the sheet and the credit riding on it.
    const area = 620;
    const covered = area * 0.52 + RIDE;
    const fold = framePadding({ areaHeight: area, topCovered: TOP, bottomCovered: covered });
    assert.ok(fold.bottom >= covered + 30, `bottom ${fold.bottom}, covered ${covered}`);
  }],
  ['the pin furthest up and to the right clears Report a problem, and one person stays in the middle', () => {
    // The round buttons end 60 dp from the right edge; a pin is 60 dp across.
    assert.ok(cameraFrame([sam, chris], padding).padding.right - 30 >= 60 + 8);
    const { left, right } = cameraFrame([chris], padding).padding;
    assert.equal(left, right);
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
  // Nova, Dec 28: in Florida with everyone in New York and Maine, the map shows the Northeast, not all three.
  ['the map frames the others on show, not you, and you only when nobody else is on show', () => {
    const me = { uid: 'me', spot: { lat: 27.95, lon: -82.46 } };
    const others = [{ uid: 'sam', spot: sam }, { uid: 'pat', spot: { lat: 44.31, lon: -69.78 } }];
    assert.deepEqual(whoToFrame(me, others), others);
    const frame = cameraFrame(whoToFrame(me, others).map((entry) => entry.spot), padding);
    assert.ok(frame.kind === 'fit' && frame.bounds[1] > 40, 'Florida stays out of the frame');
    assert.deepEqual(whoToFrame(me, []), [me], 'alone, or everyone Hidden or on a break: you');
    assert.deepEqual(whoToFrame(null, []), []);
  }],
  // Android keeps a pin's old picture when its look changes at the same size (Live lane on #1737, Dec 22), so every
  // change of look is a new key and the pin is made again.
  ['a pin is made again when its ring, its initial or the theme changes, and only then', () => {
    const base = { uid: 'sam', scheme: 'light', freshness: 'gettingOld', name: 'Sam' };
    assert.notEqual(pinKey(base), pinKey({ ...base, freshness: 'lastKnown' }), 'faded to faded with a gray ring past 3 hours');
    assert.notEqual(pinKey({ ...base, name: null }), pinKey(base), '"?" to an initial once the name loads');
    assert.notEqual(pinKey(base), pinKey({ ...base, scheme: 'dark' }), 'a light/dark switch');
    assert.equal(pinKey(base), pinKey({ ...base, name: 'Samira' }), 'the same initial keeps the pin');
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
