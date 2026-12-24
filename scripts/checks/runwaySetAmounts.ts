// `npm run check:runway-set-amounts`
import assert from 'node:assert/strict';

import {
  getLimit,
  getStatus,
  getSuggested,
  getTotal,
  setAmount,
  slideTo,
  splitMoves,
  takeForPicks,
  takeFromWants,
  takeWantsThen,
  takeInOrder,
  takeShared,
  type AmountPlace,
  type PickPlace,
} from '@apps/runway/utils/setAmounts';

const place = (
  id: string,
  hasCents: number,
  suggestedCents = 0,
  floor = 0,
): AmountPlace => ({ id, hasCents, floor, suggestedCents });

const places = [place('fun', 4_200, 4_000), place('dining', 6_000)];

assert.deepEqual(getSuggested(places, 4_000), { fun: 4_000, dining: 0 });
assert.equal(getStatus(places, { fun: 4_000 }, 4_000).canUse, true);
assert.equal(getStatus(places, { fun: 3_999 }, 4_000).canUse, false);
assert.equal(getStatus(places, { fun: 3_999 }, 4_000).toGo, 1);

assert.equal(getLimit(places, { fun: 3_300 }, 'dining', 4_000), 700);
assert.equal(
  setAmount(places, { fun: 3_300 }, 'dining', 9_999, 4_000).dining,
  700,
);
assert.equal(setAmount(places, {}, 'fun', 99_999, 100_000).fun, 4_200);
assert.equal(setAmount(places, {}, 'fun', -5, 4_000).fun, 0);
assert.equal(setAmount([place('a', 500, 0, 200)], {}, 'a', 500, 900).a, 300);
assert.equal(setAmount(places, {}, 'fun', 1_234, 4_000).fun, 1_234);

assert.equal(slideTo(1_249, 4_275), 1_200);
assert.equal(slideTo(4_275, 4_275), 4_275);
assert.equal(slideTo(9_000, 4_275), 4_275);
assert.equal(slideTo(4_260, 4_275), 4_275);
assert.equal(slideTo(4_220, 4_275), 4_200);

const empty = [place('a', 0, 500), place('b', 100, 0, 100)];
assert.equal(getTotal(empty, getSuggested(empty, 500)), 0);
assert.equal(getStatus(empty, {}, 500).target, 0);
assert.equal(getStatus(empty, {}, 500).canUse, false);
assert.equal(getStatus(empty, {}, 500).isShort, true);

const thin = [place('a', 100), place('b', 33)];
const offered = takeInOrder(thin, 1_000);
assert.equal(getTotal(thin, offered), 133);
assert.equal(getStatus(thin, offered, 1_000).canUse, true);
assert.equal(getStatus(thin, offered, 1_000).isShort, true);

assert.deepEqual(takeShared(places, 4_000), { dining: 2_000, fun: 2_000 });
assert.equal(takeShared([place('a', 10), place('b', 1_000)], 101).b, 91);
for (const need of [1, 7, 101, 3_333, 10_200]) {
  const shared = takeShared(places, need);
  assert.equal(getTotal(places, shared), Math.min(need, 10_200));
  assert.equal(
    getTotal(places, takeInOrder(places, need)),
    Math.min(need, 10_200),
  );
}

const moves = splitMoves(
  [
    { id: 'free', cents: 312 },
    { id: 'emergency', cents: 52 },
  ],
  [
    { id: 'phone', cents: 34 },
    { id: 'food', cents: 250 },
    { id: 'gas', cents: 80 },
  ],
);
assert.equal(
  moves.reduce((sum, move) => sum + move.cents, 0),
  364,
);
assert.deepEqual(moves.at(-1), { fromId: 'emergency', toId: 'gas', cents: 52 });
assert.equal(splitMoves([{ id: 'free', cents: 10 }], []).length, 0);

const pickPlace = (
  id: string,
  hasCents: number,
  isWant: boolean,
): PickPlace => ({ ...place(id, hasCents), isWant });
const picks = [
  pickPlace('games', 3_000, true),
  pickPlace('dining', 5_000, true),
  pickPlace('free', 9_000, false),
  pickPlace('food', 4_000, false),
];
const suggestedIds = (amounts: Record<string, number>) =>
  Object.keys(amounts).filter((id) => amounts[id] > 0);

const enough = takeFromWants(picks, 4_000);
assert.deepEqual(enough, { games: 3_000, dining: 1_000 });
assert.equal(getStatus(picks, enough, 4_000).canUse, true);

const partly = takeFromWants(picks, 13_900);
assert.deepEqual(suggestedIds(partly), ['games', 'dining']);
assert.equal(getTotal(picks, partly), 8_000);
assert.equal(13_900 - getTotal(picks, partly), 5_900);
assert.equal(getStatus(picks, partly, 13_900).canUse, false);
const finished = takeForPicks(picks, 13_900, ['games', 'dining', 'free']);
assert.deepEqual(finished, { games: 3_000, dining: 5_000, free: 5_900 });
assert.equal(getStatus(picks, finished, 13_900).canUse, true);
assert.deepEqual(takeForPicks(picks, 13_900, ['games', 'dining']), partly);

const noWants = picks.filter((entry) => !entry.isWant);
assert.deepEqual(takeFromWants(noWants, 5_000), {});
assert.equal(getStatus(noWants, {}, 5_000).canUse, false);
assert.deepEqual(takeForPicks(noWants, 5_000, ['free']), { free: 5_000 });

assert.deepEqual(takeForPicks(picks, 4_000, ['games', 'free']), {
  games: 2_000,
  free: 2_000,
});

// Wants enough: Free to Spend gives nothing.
assert.deepEqual(takeWantsThen(picks, 4_000, 'free'), {
  games: 3_000,
  dining: 1_000,
  free: 0,
});
const topped = takeWantsThen(picks, 13_900, 'free');
assert.deepEqual(topped, { games: 3_000, dining: 5_000, free: 5_900 });
assert.equal(getStatus(picks, topped, 13_900).canUse, true);
assert.deepEqual(
  takeForPicks(picks, 13_900, ['games', 'dining', 'free']),
  topped,
);
const both = takeWantsThen(picks, 20_000, 'free');
assert.equal(both.free, 9_000);
assert.equal(20_000 - getTotal(picks, both), 3_000);
assert.equal(getStatus(picks, both, 20_000).canUse, false);
// Free to Spend at zero or below isn't a place at all.
const noFree = picks.filter((entry) => entry.id !== 'free');
assert.deepEqual(takeWantsThen(noFree, 13_900, 'free'), {
  games: 3_000,
  dining: 5_000,
});

console.log('check:runway-set-amounts passed');
