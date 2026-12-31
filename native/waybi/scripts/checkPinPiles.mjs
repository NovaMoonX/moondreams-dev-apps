// Pins that sit on top of each other (src/map/pinPiles.ts). Nova, Dec 23: overlapping pins were hard to see one by one,
// and two people at the same spot left one of them out of reach on the map. Also checks that the map draws its pins
// through the piles, so a new pin kind can't skip them. Run: npm run -s pin-piles:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  PILE_MAX_ZOOM,
  APART_GAP_PT,
  PIN_DRAWN_PT,
  PIN_TOUCH_PT,
  CLOSE_BELOW_ZOOM,
  faceOrder,
  HOLD_PT,
  openByZoom,
  OPEN_FROM_ZOOM,
  pilesAt,
  pinsClear,
  pileTap,
  intoView,
  PLACE_RING_PT,
  ringSpots,
  stillOpen,
  worldPoint,
  worldSpot,
  zoomToSeparate,
} from '../src/map/pinPiles.ts';
import { covers, FACE_PT, groupShape, groupTitle, MOST_FACES, PIN_REACH, reachOf, rowsOf } from '../src/map/groupShape.ts';
import { edgeMarkers, pillCenter, visibleArea } from '../src/map/edgeMarkers.ts';

const home = { lon: -73.9442, lat: 40.6782 };
const kai = { id: 'kai', ...home };
const sam = { id: 'sam', ...home };
// About 30 m east of home: on top of home in a city view, apart at street level.
const ash = { id: 'ash', lon: home.lon + 0.00036, lat: home.lat };
// Across town.
const lin = { id: 'lin', lon: -74.006, lat: 40.7128 };
const me = { id: 'me', lon: home.lon, lat: home.lat + 0.000001 };

const apartPt = (a, b, zoom) => {
  const [ax, ay] = worldPoint(a.lon, a.lat, zoom);
  const [bx, by] = worldPoint(b.lon, b.lat, zoom);
  return Math.hypot(ax - bx, ay - by);
};

const cases = [
  [
    'a spot and its point on the map go back and forth',
    () => {
      const [x, y] = worldPoint(home.lon, home.lat, 14);
      const [lon, lat] = worldSpot(x, y, 14);
      assert.ok(Math.abs(lon - home.lon) < 1e-9 && Math.abs(lat - home.lat) < 1e-9);
    },
  ],
  [
    'two people at the very same spot share a pile at every zoom',
    () => {
      for (const zoom of [3, 10, 15, PILE_MAX_ZOOM]) {
        const piles = pilesAt([kai, sam], zoom);
        assert.equal(piles.length, 1, `zoom ${zoom}`);
        assert.deepEqual(piles[0].ids, ['kai', 'sam']);
      }
    },
  ],
  [
    'you and someone at the same spot make one pile with a 2, and a tap opens it since zooming cannot part you',
    () => {
      for (const zoom of [3, 12, PILE_MAX_ZOOM]) {
        const piles = pilesAt([kai, me], zoom);
        assert.equal(piles.length, 1, `zoom ${zoom}`);
        assert.equal(piles[0].ids.length, 2);
        assert.ok(piles[0].ids.includes('me'));
      }
      const pile = pilesAt([kai, me], 12)[0];
      assert.equal(pileTap(pile, [kai, me], 12).kind, 'open');
      const ring = ringSpots(pile, 12);
      assert.ok(ring.me && ring.kai);
      assert.ok(apartPt({ lon: ring.me[0], lat: ring.me[1] }, { lon: ring.kai[0], lat: ring.kai[1] }, 12) >= PIN_TOUCH_PT);
      // Side by side, as Nova was shown (Dec 25): the same height, one left of the other.
      assert.ok(Math.abs(ring.me[1] - ring.kai[1]) < 1e-9, 'two people open side by side');
      assert.ok(Math.abs(ring.me[0] - ring.kai[0]) > 0);
    },
  ],
  [
    'people close together pile in a city view and come apart at street level',
    () => {
      assert.equal(pilesAt([kai, ash], 12).length, 1);
      assert.equal(pilesAt([kai, ash], PILE_MAX_ZOOM).length, 2);
      // A tap leaves room between them, not pins touching at the edge (the Mac, Dec 25).
      const tap = pileTap(pilesAt([kai, ash], 12)[0], [kai, ash], 12);
      assert.equal(tap.kind, 'zoom');
      assert.ok(apartPt(kai, ash, tap.zoom) >= PIN_TOUCH_PT + APART_GAP_PT);
    },
  ],
  [
    'people across town never share a pile at street level',
    () => {
      assert.equal(pilesAt([kai, lin], 14).length, 2);
    },
  ],
  [
    'a pin touching a pin that touches another joins the same pile',
    () => {
      const step = (PIN_TOUCH_PT * 0.8 * 360) / (512 * 2 ** 14);
      const chain = [0, 1, 2].map((i) => ({ id: `p${i}`, lon: home.lon + i * step, lat: home.lat }));
      assert.equal(pilesAt(chain, 14).length, 1);
    },
  ],
  [
    'a pile key is the same whoever comes first',
    () => {
      assert.equal(pilesAt([kai, sam], 14)[0].key, pilesAt([sam, kai], 14)[0].key);
    },
  ],
  [
    'tapping a pile that zooming pulls apart zooms to where the pins stop touching',
    () => {
      const pins = [kai, ash];
      const tap = pileTap(pilesAt(pins, 12)[0], pins, 12);
      assert.equal(tap.kind, 'zoom');
      assert.ok(tap.zoom > 12 && tap.zoom <= PILE_MAX_ZOOM);
      assert.equal(pilesAt(pins, tap.zoom).length, 2);
      assert.ok(apartPt(kai, ash, tap.zoom) >= PIN_TOUCH_PT);
    },
  ],
  [
    'tapping a pile at one spot opens it out, since zooming never pulls it apart',
    () => {
      const pins = [kai, sam];
      const tap = pileTap(pilesAt(pins, 15)[0], pins, 15);
      assert.deepEqual(tap, { kind: 'open', key: 'kai,sam' });
      assert.equal(zoomToSeparate(pins, 15), null);
    },
  ],
  [
    'your own pin piles with the people at your spot',
    () => {
      const piles = pilesAt([kai, sam, me], 15);
      assert.equal(piles.length, 1);
      assert.ok(piles[0].ids.includes('me'));
    },
  ],
  [
    'an opened pile sets each pin on a ring, none touching another or the spot',
    () => {
      const pile = pilesAt([kai, sam, me], 15)[0];
      const ring = ringSpots(pile, 15);
      const placed = Object.entries(ring).map(([id, [lon, lat]]) => ({ id, lon, lat }));
      assert.equal(placed.length, 3);
      assert.equal(pilesAt(placed, 15).length, 3);
      for (const pin of placed) assert.ok(apartPt(pin, { lon: pile.center[0], lat: pile.center[1] }, 15) > 40);
    },
  ],
  [
    'a big pile opens out into wider rings with no pin on another',
    () => {
      const many = Array.from({ length: 13 }, (_, i) => ({ id: `p${String(i).padStart(2, '0')}`, ...home }));
      const pile = pilesAt(many, 15)[0];
      const placed = Object.entries(ringSpots(pile, 15)).map(([id, [lon, lat]]) => ({ id, lon, lat }));
      assert.equal(pilesAt(placed, 15).length, 13);
    },
  ],
  [
    'an open pile stays open while a Live pin in it moves a little',
    () => {
      const moved = { ...sam, lon: sam.lon + 0.00001 };
      const open = stillOpen('kai,sam', pilesAt([kai, moved, lin], 15));
      assert.deepEqual(open?.ids, ['kai', 'sam']);
    },
  ],
  [
    'an open pile closes once its people move apart',
    () => {
      const away = { ...sam, lon: -74.1 };
      assert.equal(stillOpen('kai,sam', pilesAt([kai, away], 15)), null);
    },
  ],
  [
    'an open pile takes in someone who walks up',
    () => {
      assert.deepEqual(stillOpen('kai,sam', pilesAt([kai, sam, ash], 13))?.ids, ['kai', 'sam', 'ash']);
    },
  ],
  [
    'the map draws its pins through the piles',
    () => {
      const map = readFileSync(new URL('../src/app/(tabs)/map.tsx', import.meta.url), 'utf8');
      assert.match(map, /pilesAt\(/, 'map.tsx no longer gathers its pins into piles');
      assert.match(map, /ringSpots\(/, 'map.tsx no longer opens out a pile at one spot');
      assert.doesNotMatch(map, /\{mySpot \? \(\s*<ViewAnnotation/, 'your own pin is drawn outside the piles');
      assert.doesNotMatch(
        map,
        /\{pinned\.map\(\(person\) => \{\s*const spot/,
        "people's pins are drawn outside the piles",
      );
    },
  ],
  [
    'a pin fully in open map is clear',
    () => assert.equal(pinsClear([{ label: 'Kai', x: 200, y: 300 }], { width: 400, height: 700 }, []), 'clear:yes'),
  ],
  [
    'a pin half past the right edge is off screen (OnePlus 12, Dec 28)',
    () =>
      assert.equal(
        pinsClear([{ label: 'pile', x: 400 - PIN_DRAWN_PT / 2 + 1, y: 300 }], { width: 400, height: 700 }, []),
        'clear:no pile off-screen',
      ),
  ],
  [
    'a pin touching Center on me is not clear (folded Fold 8, Dec 28)',
    () =>
      assert.equal(
        pinsClear([{ label: 'Kai', x: 350, y: 500 }], { width: 400, height: 700 }, [
          { name: 'center-on-me', box: { left: 340, top: 520, right: 384, bottom: 564 } },
        ]),
        'clear:no Kai under center-on-me',
      ),
  ],
  [
    'a pin just above the sheet is clear, one point lower is not',
    () => {
      const sheet = [{ name: 'sheet', box: { left: 0, top: 500, right: 400, bottom: 700 } }];
      assert.equal(pinsClear([{ label: 'me', x: 100, y: 500 - PIN_DRAWN_PT / 2 }], { width: 400, height: 700 }, sheet), 'clear:yes');
      assert.equal(pinsClear([{ label: 'me', x: 100, y: 501 - PIN_DRAWN_PT / 2 }], { width: 400, height: 700 }, sheet), 'clear:no me under sheet');
    },
  ],
  [
    'a group draws everyone whole, side by side, for 1 to 50 people (Nova, Dec 31: "we\'re never trying to hide information")',
    () => {
      for (let n = 1; n <= 50; n += 1) {
        const people = Array.from({ length: n }, (_, i) => `p${i}`);
        const shape = groupShape(n);
        const rows = rowsOf(people);
        assert.deepEqual(rows.flat(), people.slice(0, MOST_FACES), `${n}: nobody is left out or drawn twice`);
        assert.equal(rows.length, shape.rows, `${n}: rows`);
        for (const row of rows) assert.ok(row.length > 0 && row.length <= shape.columns, `${n}: a row fits`);
        assert.ok(shape.width >= shape.columns * shape.face && shape.height >= shape.rows * shape.face, `${n}: no picture on another`);
        assert.ok(shape.width <= 200 && shape.height <= 200, `${n}: small enough to leave the map in view`);
        // More than fit: the shape says how many people, so nobody is missing without a word.
        assert.equal(shape.count, n > MOST_FACES ? `${n} people` : null);
      }
      assert.deepEqual([2, 3, 4, 5, 8, 12, 20].map((n) => groupShape(n).columns), [2, 3, 2, 3, 4, 4, 5]);
      assert.equal(groupShape(12).face, FACE_PT, 'full size up to 12');
    },
  ],
  [
    'no pin or group covers any of another, for 1 to 50 people at every zoom',
    () => {
      // Made-up people around home, the same ones every run: some at one spot, some down the street, some across town.
      let seed = 7;
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (const n of [1, 2, 3, 5, 8, 13, 21, 34, 50]) {
        const people = Array.from({ length: n }, (_, i) => {
          const far = [0, 0.0004, 0.004, 0.05][i % 4];
          return { id: `p${i}`, lon: home.lon + (next() - 0.5) * far, lat: home.lat + (next() - 0.5) * far };
        });
        for (let zoom = 9; zoom <= PILE_MAX_ZOOM; zoom += 0.5) {
          const piles = pilesAt(people, zoom);
          assert.deepEqual(piles.flatMap((pile) => pile.ids).sort(), people.map((one) => one.id).sort(), `${n} at ${zoom}: everyone once`);
          const on = piles.map((pile) => ({ at: worldPoint(...pile.center, zoom), n: pile.ids.length }));
          on.forEach((one, i) =>
            on.slice(i + 1).forEach((two) => {
              const apart =
                one.n === 1 && two.n === 1
                  ? Math.hypot(one.at[0] - two.at[0], one.at[1] - two.at[1]) >= PIN_TOUCH_PT
                  : !covers(one.at, reachOf(one.n, one.n > 1), two.at, reachOf(two.n, two.n > 1));
              assert.ok(apart, `${n} people at zoom ${zoom}: ${one.n} and ${two.n} cover each other`);
            }),
          );
        }
      }
    },
  ],
  [
    'someone down the street is pulled apart from two people at one spot, not opened out beside them',
    () => {
      const pins = [kai, sam, ash];
      const tap = pileTap(pilesAt(pins, 12)[0], pins, 12);
      assert.equal(tap.kind, 'zoom');
      assert.deepEqual(pilesAt(pins, tap.zoom).map((pile) => pile.ids.length).sort(), [1, 2]);
    },
  ],
  [
    'people opened around a place leave room for its icon and name, and nobody covers anybody',
    () => {
      for (const n of [2, 3, 4, 8, 9, 20, 50]) {
        const many = Array.from({ length: n }, (_, i) => ({ id: `p${String(i).padStart(2, '0')}`, ...home }));
        const pile = pilesAt(many, 15)[0];
        for (const atPlace of [true, false]) {
          const ring = Object.values(ringSpots(pile, 15, atPlace)).map(([lon, lat]) => worldPoint(lon, lat, 15));
          assert.equal(ring.length, n);
          const middle = worldPoint(...pile.center, 15);
          ring.forEach((one, i) => {
            ring.slice(i + 1).forEach((two) => assert.ok(Math.hypot(one[0] - two[0], one[1] - two[1]) >= PIN_TOUCH_PT, `${n} ${atPlace}: two people touch`));
            const name = { side: (n === 2 ? 110 : 128) / 2, up: 18, down: 46 };
            if (atPlace) assert.ok(!covers(middle, name, one, PIN_REACH), `${n}: someone covers the place's name`);
          });
        }
      }
      assert.ok(PLACE_RING_PT.across > PLACE_RING_PT.down);
    },
  ],
  [
    'a group opened near the side or the drawer moves in, all together, so everyone is in view',
    () => {
      const area = { left: 0, top: 80, right: 400, bottom: 500 };
      const pair = [[-20, 490], [80, 490]];
      const [dx, dy] = intoView(pair, area);
      for (const [x, y] of pair) assert.ok(x + dx - 22 >= 0 && y + dy + 22 <= 500, `${x + dx},${y + dy}`);
      assert.deepEqual(intoView([[150, 300], [250, 300]], area), [0, 0], 'already in view: unmoved');
      const wide = [[-200, 300], [600, 300]];
      assert.equal(intoView(wide, area)[0], 0, 'too wide for the map: in the middle of it');
    },
  ],
  [
    'an opened group with no place says who it is',
    () => {
      assert.equal(groupTitle(['Kai', 'Mom']), 'Kai and Mom');
      assert.equal(groupTitle(['you', 'Kai']), 'Kai and you');
      assert.equal(groupTitle(['Kai', 'Mom', 'you']), '3 people');
    },
  ],
  [
    'Live shows first in a pile and you last',
    () => {
      assert.deepEqual(faceOrder(['me', 'mom', 'kai'], (id) => id === 'kai', 'me'), ['kai', 'mom', 'me']);
      assert.deepEqual(faceOrder(['sam', 'me', 'mom'], () => false, 'me'), ['sam', 'mom', 'me']);
    },
  ],
  [
    "an opened pile puts you lowest, so your You tag sits under nobody's face",
    () => {
      const pile = { key: 'kai,mom,me', ids: ['me', 'kai', 'mom'], center: [home.lon, home.lat] };
      const ring = ringSpots(pile, 15);
      const ys = Object.fromEntries(Object.entries(ring).map(([id, [lon, lat]]) => [id, worldPoint(lon, lat, 15)[1]]));
      assert.ok(ys.me >= ys.kai && ys.me >= ys.mom, JSON.stringify(ys));
    },
  ],
  [
    "a pile's whole pill must be clear, not only its middle",
    () => {
      const width = 150;
      assert.equal(pinsClear([{ label: 'pile', x: 200, y: 80, width, height: 124 }], { width: 400, height: 700 }, [{ name: 'top-controls', box: { left: 0, top: 0, right: 400, bottom: 40 } }]), 'clear:no pile under top-controls', 'its rows count too');
      assert.equal(pinsClear([{ label: 'pile', x: 390 - width / 2, y: 300, width }], { width: 400, height: 700 }, []), 'clear:yes');
      assert.equal(pinsClear([{ label: 'pile', x: 410 - width / 2, y: 300, width }], { width: 400, height: 700 }, []), 'clear:no pile off-screen');
    },
  ],
  [
    'groups open by themselves when zoomed in and close when zoomed out, with no flicker at the line',
    () => {
      assert.equal(openByZoom(false, OPEN_FROM_ZOOM - 0.1), false);
      assert.equal(openByZoom(false, OPEN_FROM_ZOOM), true);
      assert.equal(openByZoom(true, OPEN_FROM_ZOOM - 0.1), true, 'stays open between the two lines');
      assert.equal(openByZoom(true, CLOSE_BELOW_ZOOM - 0.01), false);
      assert.ok(OPEN_FROM_ZOOM > CLOSE_BELOW_ZOOM);
    },
  ],
  [
    "a pile holds together a little longer, so a Live pin moving along the line doesn't split and join it",
    () => {
      // Two pins just past touching at zoom 16: apart when they weren't together, held when they were.
      const zoom = 16;
      const [x, y] = worldPoint(home.lon, home.lat, zoom);
      const [lon, lat] = worldSpot(x + PIN_TOUCH_PT + HOLD_PT / 2, y, zoom);
      const pins = [{ id: 'kai', ...home }, { id: 'sam', lon, lat }];
      assert.equal(pilesAt(pins, zoom).length, 2);
      assert.equal(pilesAt(pins, zoom, PIN_TOUCH_PT, ['kai,sam']).length, 1);
      const [farLon, farLat] = worldSpot(x + PIN_TOUCH_PT + HOLD_PT + 1, y, zoom);
      assert.equal(pilesAt([pins[0], { id: 'sam', lon: farLon, lat: farLat }], zoom, PIN_TOUCH_PT, ['kai,sam']).length, 2);
    },
  ],
  [
    'people off the map show at its edge in their true direction, and nobody on the map gets a marker (Nova, Dec 28)',
    () => {
      const area = { left: 0, top: 80, right: 400, bottom: 500 };
      const marks = edgeMarkers([{ id: 'sam', x: 200, y: 300 }, { id: 'kai', x: 900, y: 290 }, { id: 'mom', x: -300, y: -400 }], area);
      assert.deepEqual(marks.map((m) => m.key).sort(), ['kai', 'mom']);
      const kai = marks.find((m) => m.key === 'kai');
      assert.ok(Math.abs(kai.angle) < 0.1, 'Kai is east');
      assert.ok(kai.x <= 400 - 30 + 1e-6 && kai.x >= 300, 'on the right edge, inside by the inset');
      const mom = marks.find((m) => m.key === 'mom');
      assert.ok(mom.angle < -Math.PI / 2 && mom.angle > -Math.PI, 'Mom is up and to the left');
      assert.ok(mom.y >= 80 + 30 - 1e-6, 'below the top row');
    },
  ],
  [
    'an edge pill stays whole on the map, moved in only as far as its size needs (OnePlus 12, Dec 28)',
    () => {
      const area = { left: 0, top: 80, right: 400, bottom: 500 };
      const left = pillCenter({ x: 30, y: 300 }, { width: 260, height: 44 }, area);
      assert.ok(left.x - 130 >= 8 - 1e-6, `the pill starts on the map (${left.x - 130})`);
      assert.equal(left.y, 300);
      const right = pillCenter({ x: 370, y: 490 }, { width: 120, height: 44 }, area);
      assert.ok(right.x + 60 <= 392 + 1e-6 && right.y + 22 <= 492 + 1e-6, JSON.stringify(right));
      assert.deepEqual(pillCenter({ x: 200, y: 300 }, { width: 120, height: 44 }, area), { x: 200, y: 300 }, 'room already: unmoved');
      // Every side, with the widest pill the words allow (four faces, +N and 160pt of words: about 300pt).
      for (const at of [{ x: 0, y: 300 }, { x: 400, y: 300 }, { x: 200, y: 80 }, { x: 200, y: 500 }]) {
        const c = pillCenter(at, { width: 300, height: 44 }, area);
        assert.ok(c.x - 150 >= 8 - 1e-6 && c.x + 150 <= 392 + 1e-6 && c.y - 22 >= 88 - 1e-6 && c.y + 22 <= 492 + 1e-6, JSON.stringify([at, c]));
      }
    },
  ],
  [
    'an edge pill never sits under a control: the round buttons down the right side (#2022, OnePlus 12 and folded Fold 8)',
    () => {
      const area = { left: 0, top: 80, right: 400, bottom: 500 };
      // You, Add someone and Report a problem: a 72pt column at the right, reaching to 240 (below the top row).
      const side = { left: 328, top: 0, right: 400, bottom: 240 };
      const overlaps = (c, w, h, b) => c.x - w / 2 < b.right && c.x + w / 2 > b.left && c.y - h / 2 < b.bottom && c.y + h / 2 > b.top;
      for (const at of [{ x: 400, y: 120 }, { x: 400, y: 200 }, { x: 370, y: 80 }, { x: 400, y: 239 }]) {
        for (const width of [80, 160, 300]) {
          const c = pillCenter(at, { width, height: 44 }, area, 8, [side]);
          assert.ok(!overlaps(c, width, 44, side), `clear of the buttons: ${JSON.stringify([at, width, c])}`);
          assert.ok(c.x - width / 2 >= 8 - 1e-6 && c.x + width / 2 <= 392 + 1e-6 && c.y - 22 >= 88 - 1e-6 && c.y + 22 <= 492 + 1e-6, `on the map: ${JSON.stringify([at, width, c])}`);
        }
      }
      // A pill already clear of the column doesn't move.
      assert.deepEqual(pillCenter({ x: 370, y: 400 }, { width: 80, height: 44 }, area, 8, [side]), { x: 352, y: 400 });
    },
  ],
  [
    'with the new-place card up, a pill to the north sits just below the card, not under it (Dec 28)',
    () => {
      // Top row ends at 80; the card under it is 72 tall plus its 8 gap: topCovered 160. Sheet and its row cover 300.
      const area = visibleArea({ width: 400, height: 800, topCovered: 80 + 72 + 8, bottomCovered: 300 });
      assert.deepEqual(area, { left: 0, top: 160, right: 400, bottom: 500 });
      const [north] = edgeMarkers([{ id: 'kai', x: 200, y: -600 }], area);
      assert.ok(north.y >= 160, `the marker is under the card (${north.y})`);
      const at = pillCenter(north, { width: 120, height: 44 }, area);
      assert.ok(at.y - 22 >= 160 + 8 - 1e-6, `the pill's top clears the card (${at.y - 22})`);
      assert.ok(at.y - 22 <= 160 + 40, `and sits just below it, not far down (${at.y - 22})`);
      const bare = visibleArea({ width: 400, height: 800, topCovered: 80, bottomCovered: 300 });
      assert.ok(pillCenter(edgeMarkers([{ id: 'kai', x: 200, y: -600 }], bare)[0], { width: 120, height: 44 }, bare).y < at.y, 'without the card the pill sits higher');
    },
  ],
  [
    'with the people list pulled up, nobody gets a marker behind the circle button (you-row--01, Dec 29)',
    () => {
      const strip = visibleArea({ width: 400, height: 800, topCovered: 110, bottomCovered: 700 });
      assert.deepEqual(edgeMarkers([{ id: 'kai', x: 200, y: 900 }], strip), []);
      const enough = visibleArea({ width: 400, height: 800, topCovered: 110, bottomCovered: 620 });
      assert.equal(edgeMarkers([{ id: 'kai', x: 200, y: 900 }], enough).length, 1);
    },
  ],
  [
    'a north-east arrow points up and to the right, along the real direction',
    () => {
      const area = { left: 0, top: 0, right: 400, bottom: 400 };
      const [m] = edgeMarkers([{ id: 'kai', x: 800, y: -400 }], area);
      assert.ok(Math.cos(m.angle) > 0 && Math.sin(m.angle) < 0, String(m.angle));
    },
  ],
  [
    "two groups at the map's edge never cover each other: they become one",
    () => {
      const area = { left: 0, top: 0, right: 400, bottom: 600 };
      const people = [900, 950, 980].flatMap((x, i) => [0, 1, 2].map((k) => ({ id: `p${i}${k}`, x, y: 60 + i * 190 + k * 25 })));
      const marks = edgeMarkers(people, area);
      assert.equal(marks.flatMap((m) => m.ids).length, 9);
      marks.forEach((one, i) =>
        marks.slice(i + 1).forEach((two) => assert.ok(!covers([one.x, one.y], reachOf(one.ids.length), [two.x, two.y], reachOf(two.ids.length)), `${one.key} and ${two.key}`)),
      );
    },
  ],
  [
    'people in about the same direction share one marker; far apart directions keep their own',
    () => {
      const area = { left: 0, top: 0, right: 400, bottom: 400 };
      const marks = edgeMarkers(
        [{ id: 'kai', x: 900, y: 200 }, { id: 'mom', x: 950, y: 230 }, { id: 'ana', x: 1000, y: 180 }, { id: 'leo', x: 200, y: 1200 }],
        area,
      );
      assert.equal(marks.length, 2);
      assert.deepEqual(marks.find((m) => m.ids.length === 3).key, 'ana,kai,mom');
    },
  ],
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
  console.error(`pin-piles:check failed:\n${failures.map((line) => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
console.log(`pin-piles:check: ${cases.length} cases pass`);
