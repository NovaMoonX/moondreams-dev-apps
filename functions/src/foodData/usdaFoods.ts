import { USDA_FOODS_JSON, USDA_FOODS_RELEASE } from './usdaFoods.data.js';

export { USDA_FOODS_RELEASE };

export interface FoodNutrition {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface FoodPortion {
  label: string;
  grams: number;
}

export interface UsdaFood {
  fdcId: number;
  description: string;
  isFoundation: boolean;
  category: string;
  per100g: FoodNutrition;
  portions: FoodPortion[];
}

type Row = [
  number,
  string,
  'F' | 'S',
  string,
  number | null,
  number | null,
  number | null,
  number | null,
  [string, number][],
];

interface IndexedFood {
  food: UsdaFood;
  head: string[];
  words: string[];
  isBrand: boolean;
}

const toFood = (row: Row): UsdaFood => ({
  fdcId: row[0],
  description: row[1],
  isFoundation: row[2] === 'F',
  category: row[3],
  per100g: { calories: row[4], protein: row[5], carbs: row[6], fat: row[7] },
  portions: row[8].map(([label, grams]) => ({ label, grams })),
});

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'of',
  'the',
  'with',
  'or',
  'in',
  'for',
  'to',
]);

/** Lower case, accents and punctuation gone, and a plural reduced to its singular, so "Tomatoes" meets "tomato". */
export const toFoodWords = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word))
    .map((word) => {
      if (word.length > 4 && word.endsWith('ies'))
        return `${word.slice(0, -3)}y`;
      if (word.length > 4 && /(oes|ches|shes|sses|xes)$/.test(word))
        return word.slice(0, -2);
      if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss'))
        return word.slice(0, -1);
      return word;
    });

let indexed: IndexedFood[] | null = null;

const getIndex = () => {
  if (indexed !== null) return indexed;
  indexed = (JSON.parse(USDA_FOODS_JSON) as Row[]).map((row) => {
    const food = toFood(row);
    return {
      food,
      head: toFoodWords(food.description.split(',')[0]),
      words: toFoodWords(food.description),
      isBrand: /\b[A-Z]{3,}\b/.test(food.description.split(',')[0]),
    };
  });
  return indexed;
};

const byId = new Map<number, UsdaFood>();

/** One food by its FoodData Central id, or `null` when it isn't in the table. */
export const getUsdaFood = (fdcId: number) => {
  if (byId.size === 0)
    getIndex().forEach(({ food }) => byId.set(food.fdcId, food));
  return byId.get(fdcId) ?? null;
};

const wordWeight = (word: string, words: string[]) => {
  if (words.includes(word)) return 1;
  return word.length >= 4 &&
    words.some((candidate) => candidate.startsWith(word))
    ? 0.5
    : 0;
};

let wordCounts: Map<string, number> | null = null;

const getRarity = (word: string) => {
  if (wordCounts === null) {
    wordCounts = getIndex().reduce((counts, { words }) => {
      new Set(words).forEach((each) =>
        counts.set(each, (counts.get(each) ?? 0) + 1),
      );
      return counts;
    }, new Map<string, number>());
  }
  return Math.log((getIndex().length + 1) / ((wordCounts.get(word) ?? 0) + 1));
};

const score = (query: string[], rarity: number[], entry: IndexedFood) => {
  const total = rarity.reduce((sum, each) => sum + each, 0) || 1;
  const weigh = (words: string[]) =>
    query.reduce(
      (sum, word, index) => sum + wordWeight(word, words) * rarity[index],
      0,
    ) / total;
  const coverage = weigh(entry.words);
  if (coverage === 0) return 0;
  const inHead = weigh(entry.head);
  const matched = query.filter(
    (word) => wordWeight(word, entry.words) > 0,
  ).length;
  const extra = Math.max(0, entry.words.length - matched);
  return (
    coverage * 10 +
    inHead * 4 +
    (entry.food.isFoundation ? 1 : 0) +
    (entry.words.includes('raw') ? 0.5 : 0) -
    (entry.isBrand ? 4 : 0) -
    extra * 0.25
  );
};

/** The closest foods to a name or search, best first: each word of the query counts by how rare it is in the table (\"paprika\" over \"sweet\"), a word naming the food (before the first comma) counts more, and brand-name rows and long descriptions rank lower. */
export const searchUsdaFoods = (text: string, limit = 12): UsdaFood[] => {
  const query = toFoodWords(text);
  if (query.length === 0) return [];
  const rarity = query.map(getRarity);
  return getIndex()
    .map((entry) => ({ entry, value: score(query, rarity, entry) }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map(({ entry }) => entry.food);
};
