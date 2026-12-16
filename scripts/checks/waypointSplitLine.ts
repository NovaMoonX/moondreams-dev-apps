// Run with `npm run check:waypoint-split-line`: the running line under a set-amounts split and its "Split the rest evenly" fill.
import assert from 'node:assert/strict';

import {
  fillRestEvenly,
  getSplitLine,
} from '../../src/apps/waypoint/utils/splitLine.ts';

const ids = ['a', 'b', 'c'];
const placedCents = (amounts: Record<string, string>) =>
  Object.values(amounts).reduce(
    (sum, text) => sum + Math.round(Number(text) * 100),
    0,
  );

assert.deepEqual(getSplitLine(410, { a: '200', b: '210', c: '0' }, ids), {
  remainingCents: 0,
  status: 'placed',
});
assert.deepEqual(getSplitLine(410, { a: '200', b: '190' }, ids), {
  remainingCents: 2000,
  status: 'short',
});
assert.deepEqual(getSplitLine(410, { a: '300', b: '200' }, ids), {
  remainingCents: -9000,
  status: 'over',
});
assert.deepEqual(getSplitLine(10, { a: '3.33', b: '3.33', c: '3.33' }, ids), {
  remainingCents: 1,
  status: 'short',
});
assert.equal(getSplitLine(0.3, { a: '0.1', b: '0.2' }, ids).status, 'placed');
assert.equal(getSplitLine(100, { a: 'abc', b: '' }, ids).remainingCents, 10000);

// Empty boxes take the rest, to the cent
const rest = fillRestEvenly(410, { a: '200', b: '', c: '' }, ids);
assert.equal(rest.a, '200');
assert.deepEqual([rest.b, rest.c], ['105.00', '105.00']);
const odd = fillRestEvenly(10, { a: '', b: '', c: '' }, ids);
assert.deepEqual([odd.a, odd.b, odd.c], ['3.34', '3.33', '3.33']);
assert.equal(placedCents(odd), 1000);

// No empty box: the rest is added to every box
const added = fillRestEvenly(100, { a: '10', b: '20', c: '30' }, ids);
assert.equal(placedCents(added), 10000);
assert.equal(getSplitLine(100, added, ids).status, 'placed');

// Over or already placed: nothing changes
const over = { a: '80', b: '40' };
assert.equal(fillRestEvenly(100, over, ids), over);
const done = { a: '50', b: '50' };
assert.equal(fillRestEvenly(100, done, ids), done);

// Random totals always end placed
Array.from({ length: 300 }).forEach(() => {
  const total = Math.floor(Math.random() * 100000) / 100;
  const typed = {
    a: (Math.floor(Math.random() * total * 50) / 100).toFixed(2),
    b: '',
    c: '',
  };
  const filled = fillRestEvenly(total, typed, ids);
  assert.equal(getSplitLine(total, filled, ids).status, 'placed');
});

console.log('waypoint split line: ok');
