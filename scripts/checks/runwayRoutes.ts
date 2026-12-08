import assert from 'node:assert/strict';

import {
  findRoute,
  getMainChain,
  getOpenRoutes,
  getRouteRefusal,
} from '../../src/apps/runway/engine/routes.ts';
import { layoutRoutes } from '../../src/apps/runway/utils/routeLayout.ts';

const route = (fromAccountId: string, toAccountId: string) => ({
  fromAccountId,
  toAccountId,
});
const routes = [
  route('a', 'b'),
  route('b', 'w'),
  route('a', 'w'),
  route('c', 'w'),
];

assert.deepEqual(findRoute(routes, 'a', 'a'), ['a'], 'same account');
assert.deepEqual(findRoute(routes, 'a', 'w'), ['a', 'w'], 'fewest hops wins');
assert.deepEqual(findRoute(routes, 'a', 'b'), ['a', 'b']);
assert.equal(findRoute(routes, 'w', 'a'), null, 'routes are one way');
assert.equal(findRoute(routes, 'c', 'b'), null, 'unreachable');
assert.deepEqual(
  findRoute([route('a', 'b'), route('b', 'c'), route('c', 'a')], 'a', 'c'),
  ['a', 'b', 'c'],
  'a loop ends',
);
assert.deepEqual(
  findRoute(
    [route('a', 'x'), route('a', 'y'), route('x', 'z'), route('y', 'z')],
    'a',
    'z',
  ),
  ['a', 'x', 'z'],
  'a tie takes the earliest route',
);

assert.equal(getRouteRefusal(routes, 'a', 'a'), 'same');
assert.equal(getRouteRefusal(routes, 'a', 'b'), 'duplicate');
assert.equal(getRouteRefusal(routes, 'b', 'a'), null, 'the reverse is its own');
assert.equal(getRouteRefusal(routes, 'c', 'b'), null, 'many to many');

assert.deepEqual(
  getOpenRoutes(
    [...routes, route('a', 'a'), route('a', 'b')],
    new Set(['a', 'b', 'w']),
  ),
  [route('a', 'b'), route('b', 'w'), route('a', 'w')],
  'archived accounts, itself and repeats are left out',
);
assert.deepEqual(getOpenRoutes(null, new Set(['a'])), [], 'a missing key');

assert.deepEqual(getMainChain(routes), { ids: ['a', 'b', 'w'], leftOut: 2 });
assert.deepEqual(getMainChain([]), { ids: [], leftOut: 0 });

const ids = ['a', 'b', 'w', 'c'];
const down = layoutRoutes(ids, routes, false);
assert.equal(down.positions.a?.y, 0);
assert.ok(
  (down.positions.b?.y ?? 0) > (down.positions.a?.y ?? 0),
  'chains run downward on a phone',
);
const across = layoutRoutes(ids, routes, true);
assert.ok(
  (across.positions.b?.x ?? 0) > (across.positions.a?.x ?? 0),
  'and across on wide screens',
);
const spots = Object.values(down.positions).map((p) => `${p.x},${p.y}`);
assert.equal(new Set(spots).size, spots.length, 'nodes never share a spot');

console.log('Runway routes: ok');
