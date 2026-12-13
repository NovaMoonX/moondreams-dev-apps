import assert from 'node:assert/strict';

import {
  toFoodMatch,
  toFoodMatchKey,
} from '../../functions/src/foodData/matchFood.ts';
import {
  getUsdaFood,
  searchUsdaFoods,
  type UsdaFood,
} from '../../functions/src/foodData/usdaFoods.ts';

const MUST_FIND: [string, RegExp][] = [
  ['all-purpose flour', /^Wheat flour, white, all-purpose/],
  ['garlic', /^Garlic, raw/],
  ['chicken breast', /^Chicken.*breast/i],
  ['onion', /^Onions, (raw|yellow, raw)/],
  ['olive oil', /^Oil, olive/],
  ['ground beef', /^Beef, ground/],
];

assert.match(
  searchUsdaFoods('sweet paprika', 15)[0]?.description ?? '',
  /paprika/i,
  'a rare word outranks a common one',
);

MUST_FIND.forEach(([name, pattern]) => {
  const found = searchUsdaFoods(name, 15);
  assert.ok(
    found.some((food) => pattern.test(food.description)),
    `${name}: ${found.map((food) => food.description).join(' | ')}`,
  );
});

const garlic = searchUsdaFoods('garlic', 15).find(
  (food) => food.description === 'Garlic, raw' && food.portions.length > 0,
);
assert.ok(garlic);
assert.equal(toFoodMatch(garlic).gramsEach, 3);

const flour: UsdaFood = {
  fdcId: 1,
  description: 'Flour',
  isFoundation: true,
  category: '',
  per100g: { calories: null, protein: null, carbs: null, fat: null },
  portions: [{ label: '1.0 cup', grams: 125 }],
};
const perMl = toFoodMatch(flour).gramsPerMl;
assert.ok(perMl !== null && Math.abs(perMl - 0.53) < 0.005, String(perMl));
assert.equal(toFoodMatch(flour).gramsEach, null);

assert.equal(toFoodMatchKey('Tomatoes'), toFoodMatchKey('  tomato '));
assert.equal(toFoodMatchKey('Garlic Cloves'), toFoodMatchKey('garlic clove'));
assert.equal(toFoodMatchKey('tomato').length, 40);
assert.notEqual(toFoodMatchKey('tomato'), toFoodMatchKey('potato'));
assert.ok(getUsdaFood(garlic.fdcId));

console.log('food data ok');
