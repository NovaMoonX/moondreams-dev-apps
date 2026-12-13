import { createHash } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { askGeminiJson } from '../ai/askGeminiJson.js';
import { createDailyReserve } from '../videoSearch/dailyCap.js';
import { readCap } from '../imageSearch/usage.js';
import {
  USDA_FOODS_RELEASE,
  getUsdaFood,
  searchUsdaFoods,
  toFoodWords,
  type FoodNutrition,
  type UsdaFood,
} from './usdaFoods.js';

export interface FoodMatch {
  fdcId: number;
  description: string;
  per100g: FoodNutrition;
  gramsEach: number | null;
  gramsPerMl: number | null;
}

const CANDIDATE_COUNT = 15;
const NO_ANSWER_DAYS = 7;
const DAY_MS = 86_400_000;
const DEFAULT_DAILY_CAP = 3000;
const CACHE_COLLECTION = 'foodMatches';
const CAP_COLLECTION = 'foodMatchUsage';

const COUNT_WORDS = new Set([
  'clove',
  'medium',
  'large',
  'small',
  'whole',
  'each',
  'slice',
  'piece',
  'stalk',
  'sprig',
  'leaf',
  'egg',
  'fruit',
  'item',
  'unit',
]);

const ML_PER_UNIT: Record<string, number> = {
  cup: 236.5882365,
  tbsp: 14.78676478125,
  tablespoon: 14.78676478125,
  tsp: 4.92892159375,
  teaspoon: 4.92892159375,
  'fl oz': 29.5735295625,
};

const roundTo2 = (value: number) => Math.round(value * 100) / 100;

const readPortionLabel = (label: string) => {
  const match = /^\s*(\d+(?:\.\d+)?|\d+\s+\d+\/\d+|\d+\/\d+)\s*(.*)$/.exec(
    label,
  );
  if (match === null) return null;
  const amountText = match[1].trim();
  const amount = amountText.includes('/')
    ? amountText.split(/\s+/).reduce((sum, part) => {
        const [top, bottom] = part.split('/').map(Number);
        return sum + (bottom ? top / bottom : top);
      }, 0)
    : Number(amountText);
  return amount > 0
    ? { amount, rest: match[2].toLowerCase().replace(/[(),]/g, ' ') }
    : null;
};

const toPortionWords = (rest: string) =>
  rest
    .split(/\s+/)
    .filter((word) => word !== '')
    .map((word) => word.replace(/s$/, ''));

/** Grams in one of something that is counted (a clove, a medium one), from the first portion naming a count; `null` when none does. */
export const toGramsEach = (food: UsdaFood) => {
  const found = food.portions
    .map((portion) => ({ portion, read: readPortionLabel(portion.label) }))
    .find(({ read }) => {
      if (read === null) return false;
      const words = toPortionWords(read.rest);
      if (words.length === 0) return false;
      return words.some((word) => COUNT_WORDS.has(word));
    });
  if (!found || found.read === null) return null;
  return roundTo2(found.portion.grams / found.read.amount);
};

/** Grams in one millilitre, from the first portion measured by volume; `null` when none is. */
export const toGramsPerMl = (food: UsdaFood) => {
  const found = food.portions
    .map((portion) => {
      const read = readPortionLabel(portion.label);
      if (read === null) return null;
      const rest = read.rest.trim();
      const unit = Object.keys(ML_PER_UNIT).find(
        (name) =>
          rest === name ||
          rest.startsWith(`${name} `) ||
          rest.startsWith(`${name}s `) ||
          rest === `${name}s`,
      );
      return unit === undefined
        ? null
        : portion.grams / (read.amount * ML_PER_UNIT[unit]);
    })
    .find((value) => value !== null);
  return found === undefined || found === null ? null : roundTo2(found);
};

export const toFoodMatch = (food: UsdaFood): FoodMatch => ({
  fdcId: food.fdcId,
  description: food.description,
  per100g: food.per100g,
  gramsEach: toGramsEach(food),
  gramsPerMl: toGramsPerMl(food),
});

/** The same key for a name however it is cased or pluralised. */
export const toFoodMatchKey = (name: string) =>
  createHash('sha256')
    .update(toFoodWords(name).join(' '))
    .digest('hex')
    .slice(0, 40);

const PICK_INSTRUCTION =
  'You match a food name to one entry of a food composition table. Pick the food a home cook means by the name, as bought: raw, uncooked, plain and unbranded unless the name says otherwise. Answer with the index of that candidate, or -1 when no candidate is the same food.';

const PICK_SCHEMA = {
  type: 'OBJECT',
  properties: { index: { type: 'INTEGER' } },
  required: ['index'],
};

const pickCandidate = async (
  name: string,
  candidates: UsdaFood[],
): Promise<{ answered: false } | { answered: true; index: number }> => {
  const answer = await askGeminiJson(
    PICK_INSTRUCTION,
    `Name: ${name}\nCandidates:\n${candidates
      .map((food, index) => `${index}: ${food.description}`)
      .join('\n')}`,
    PICK_SCHEMA,
  );
  const index = (answer as { index?: unknown } | null)?.index;
  return typeof index === 'number' &&
    Number.isInteger(index) &&
    index >= -1 &&
    index < candidates.length
    ? { answered: true, index }
    : { answered: false };
};

const readCached = async (firestore: Firestore, key: string, now: number) => {
  const snapshot = await firestore.doc(`${CACHE_COLLECTION}/${key}`).get();
  if (!snapshot.exists || snapshot.get('release') !== USDA_FOODS_RELEASE) {
    return undefined;
  }
  const fdcId = snapshot.get('fdcId') as unknown;
  if (typeof fdcId === 'number') return getUsdaFood(fdcId) ?? undefined;
  const decidedAt = snapshot.get('decidedAt') as unknown;
  return typeof decidedAt === 'number' &&
    now - decidedAt < NO_ANSWER_DAYS * DAY_MS
    ? null
    : undefined;
};

const PERSONAL_DAILY_CAP = 150;

/** One person's daily share of AI picks, counted by attempts; every caller of `matchFoodName` passes one. */
export const createPersonalFoodReserve = (
  firestore: Firestore,
  uid: string,
  now: () => number = Date.now,
) =>
  createDailyReserve(
    firestore,
    `foodMatchPersonalUsage/${uid}/days`,
    now,
    PERSONAL_DAILY_CAP,
  );

/** The table's food for a name, or `null` when none is clearly the same food. A decided answer is kept in a shared cache; a failed or unbudgeted AI pick is not. */
export const matchFoodName = async (
  firestore: Firestore,
  name: string,
  reservePersonal: () => Promise<boolean>,
  now: () => number = Date.now,
): Promise<FoodMatch | null> => {
  const words = toFoodWords(name);
  if (words.length === 0) return null;
  const key = toFoodMatchKey(name);
  const cached = await readCached(firestore, key, now());
  if (cached !== undefined) return cached === null ? null : toFoodMatch(cached);
  const remember = (fdcId: number | null) =>
    firestore.doc(`${CACHE_COLLECTION}/${key}`).set({
      fdcId,
      release: USDA_FOODS_RELEASE,
      decidedAt: now(),
    });
  const candidates = searchUsdaFoods(name, CANDIDATE_COUNT);
  if (candidates.length === 0) {
    await remember(null);
    return null;
  }
  if (!(await reservePersonal())) {
    logger.warn('foodData.match.overPersonalCap');
    return null;
  }
  const hasBudget = await createDailyReserve(
    firestore,
    CAP_COLLECTION,
    now,
    readCap(process.env.FOOD_MATCH_DAILY_CAP, DEFAULT_DAILY_CAP),
  )();
  if (!hasBudget) {
    logger.warn('foodData.match.overCap');
    return null;
  }
  const pick = await pickCandidate(name, candidates);
  if (!pick.answered) return null;
  const chosen = pick.index === -1 ? null : candidates[pick.index];
  await remember(chosen?.fdcId ?? null);
  return chosen === null ? null : toFoodMatch(chosen);
};
