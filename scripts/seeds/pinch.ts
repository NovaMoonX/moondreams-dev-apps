import { deflateSync } from 'node:zlib';

import {
  shareCoverPath,
  toCoveredCopy,
  toSharedMeal,
  toSharedRecipe,
} from '../../functions/src/apps/pinch/pinchShareView.ts';
import { CATALOG_INGREDIENTS } from '../../src/apps/pinch/catalog/catalogIngredients.ts';
import { getCookPhotoPath } from '../../src/apps/pinch/utils/cooks.ts';
import type { PinchOutsideChange } from '../../src/apps/pinch/types.ts';
import { getStepAnchor } from '../../src/apps/pinch/utils/notes.ts';
import {
  EMPTY_SEED_RESULT,
  FIXTURE_USERS,
  type SeedContext,
  type SeedResult,
} from './types.ts';

const DAY_MS = 86_400_000;

const SEED_FAMILIES = [{ id: 'seed-pinch-family-chips', name: 'Chips' }];

// The last one is only on a recipe Alex retired, so the list shows a source with nothing listed under it.
const SEED_SOURCES = [
  { id: 'seed-pinch-source-serious-eats', label: 'Serious Eats' },
  { id: 'seed-pinch-source-recipe-cards', label: "Mom's recipe cards" },
  { id: 'seed-pinch-source-nyt', label: 'NYT Cooking' },
];

// High-protein is on the adobo and the nachos, Weeknight on the adobo and the rice; the retired chili has no `collectionIds` key, the shape from before collections.
const SEED_COLLECTIONS = [
  { id: 'seed-pinch-collection-high-protein', label: 'High-protein' },
  { id: 'seed-pinch-collection-weeknight', label: 'Weeknight' },
];

const shoppingItem = (
  ingredientId: string,
  unit: string,
  amount: number,
  isChecked: boolean,
  sources: string[],
) => ({
  id: `${ingredientId}__${unit}`,
  ingredientId,
  amount,
  unit,
  isChecked,
  sources,
});

// The adobo lines are the recipe at its own four servings, added from its drawer before a recipe's source kept its servings (so that older
// shape stays exercised: it reads as the recipe's own servings); the rice lines are today's and tomorrow's dinners (two servings each), already got;
// the chicken breast was typed on the list.
const ADOBO_ADDED = ['recipe:seed-pinch-recipe-adobo'];
const DINNERS_ADDED = ['seed-pinch-planned-4', 'seed-pinch-planned-7'];
const SEED_SHOPPING = [
  shoppingItem('cat-chicken-thigh', 'LB', 2, false, ADOBO_ADDED),
  shoppingItem('cat-chicken-breast', 'LB', 1, false, []),
  shoppingItem('cat-soy-sauce', 'CUP', 0.25, false, ADOBO_ADDED),
  shoppingItem('cat-soy-sauce', 'TBSP', 2, false, ADOBO_ADDED),
  shoppingItem('cat-garlic', 'EACH', 6, false, ADOBO_ADDED),
  shoppingItem('cat-lime-juice', 'TBSP', 2, true, DINNERS_ADDED),
  shoppingItem('cat-cilantro', 'CUP', 0.25, true, DINNERS_ADDED),
];

const outsideChange = (
  change: Partial<PinchOutsideChange> &
    Pick<PinchOutsideChange, 'id' | 'kind' | 'title' | 'lines'> & {
      minutesAgo: number;
    },
) => ({
  by: { kind: 'assistant' as const, name: 'Gemini' },
  recipeId: null,
  noteId: null,
  plannedMealId: null,
  shoppingItemId: null,
  addedAmount: null,
  createdItem: false,
  previousItem: null,
  undoneAt: null,
  undoneBy: null,
  ...change,
});

// What Gemini did through Helm: a recipe edit, a planned dinner and a line added to the list.
const SEED_OUTSIDE_CHANGES = [
  outsideChange({
    id: 'seed-pinch-outside-1',
    kind: 'recipeUpdated',
    title: 'Chicken adobo',
    lines: ['Servings: 4 \u2192 6', 'Added the ingredient "Bay leaves"'],
    recipeId: 'seed-pinch-recipe-adobo',
    minutesAgo: 25,
  }),
  outsideChange({
    id: 'seed-pinch-outside-2',
    kind: 'mealPlanned',
    title: 'Chicken adobo',
    lines: ['Dinner on Friday'],
    plannedMealId: 'seed-pinch-planned-4',
    minutesAgo: 70,
  }),
  outsideChange({
    id: 'seed-pinch-outside-3',
    kind: 'shoppingAdded',
    title: 'Garlic',
    lines: ['2 more, 6 in all'],
    shoppingItemId: 'cat-garlic__EACH',
    addedAmount: 2,
    minutesAgo: 26 * 60,
  }),
];

const idea = (
  id: string,
  kind: 'LINK' | 'TEXT',
  title: string,
  fields: {
    note?: string;
    url?: string;
    siteName?: string;
    imageUrl?: string;
    recipeId?: string;
  } = {},
) => ({
  id: `seed-pinch-idea-${id}`,
  kind,
  title,
  note: fields.note ?? null,
  url: fields.url ?? null,
  siteName: fields.siteName ?? null,
  imageUrl: fields.imageUrl ?? null,
  photoPath: null,
  photoPaths: [],
  recipeId: fields.recipeId ?? null,
});

const LONG_NOTE = [
  "Had this at a friend's place in the spring: a bowl of rice, miso-glazed salmon and a pile of quick-pickled cucumbers.",
  'The glaze was white miso, mirin and a little honey, brushed on and broiled until it caught at the edges.',
  'Things to work out: how long the salmon sits in the glaze (she said overnight, the recipe I found says 20 minutes), whether the cucumbers need sesame, and what to serve it with so it still feels like a weeknight dinner.',
  'Maybe try it once with the cilantro lime rice before changing anything.',
].join('\n\n');

// Two links with a site and no picture, one whose picture address cannot load offline (so the fallback shows),
// two jotted ideas (one with a long note) and one link already turned into the adobo recipe.
const SEED_IDEAS = [
  idea('smashed-potatoes', 'LINK', 'Crispy smashed potatoes', {
    url: 'https://www.seriouseats.com/crispy-smashed-potatoes',
    siteName: 'Serious Eats',
  }),
  idea('brown-butter-cookies', 'LINK', 'Brown butter chocolate chip cookies', {
    url: 'https://cooking.nytimes.com/recipes/brown-butter-chocolate-chip-cookies',
    siteName: 'NYT Cooking',
    note: 'Chill the dough overnight.',
  }),
  idea('lemon-bars-link', 'LINK', 'Lemon bars with a shortbread crust', {
    url: 'https://smittenkitchen.com/lemon-bars',
    siteName: 'Smitten Kitchen',
    imageUrl: 'https://images.example.test/lemon-bars.jpg',
  }),
  idea('moms-lemon-bars', 'TEXT', "Something like Mom's lemon bars"),
  idea('miso-salmon', 'TEXT', 'Miso salmon and quick pickles', {
    note: LONG_NOTE,
  }),
  idea('adobo', 'LINK', 'Sticky chicken adobo', {
    url: 'https://www.seriouseats.com/chicken-adobo',
    siteName: 'Serious Eats',
    recipeId: 'seed-pinch-recipe-adobo',
  }),
];

const getSeedCookPhotos = (
  photos: { isOldShape: boolean; paths: string[] } | undefined,
  hasPhoto: boolean,
) => {
  if (!hasPhoto || photos === undefined) {
    return { photoPath: null, photoPaths: [] };
  }
  if (photos.isOldShape) return { photoPath: photos.paths[0] };
  return { photoPath: null, photoPaths: photos.paths };
};

// Older-shape cooks (no `rating` or `photoPath` key) sit beside rated ones, one photo cook in the
// one-photo shape and one with two; plus Alex's dinner from his plan three days ago.
const SEED_COOKS = [
  {
    id: 'seed-pinch-cook-1',
    recipeId: 'seed-pinch-recipe-adobo',
    plannedMealId: null,
    daysAgo: 24,
    hour: 18,
    servings: 4,
  },
  {
    id: 'seed-pinch-cook-2',
    recipeId: 'seed-pinch-recipe-adobo',
    plannedMealId: null,
    daysAgo: 17,
    hour: 18,
    servings: 6,
    rating: 4,
    hasPhoto: true,
    // Timed by cooking mode: the gather screen, the marinade and the simmer, and the last step skipped.
    durationSeconds: 4_215,
    stepTimes: {
      gatherSeconds: 312,
      steps: [
        {
          text: 'Marinate the chicken in the soy sauce, garlic and pepper for 30 minutes.',
          seconds: 1_874,
        },
        {
          text: 'Add the vinegar, the rest of the soy sauce and garlic, and the bay leaves,…',
          seconds: 2_029,
        },
        {
          text: 'Uncover and reduce the sauce until it clings to the chicken.',
          seconds: 0,
        },
      ],
    },
  },
  {
    id: 'seed-pinch-cook-3',
    recipeId: 'seed-pinch-recipe-adobo',
    plannedMealId: null,
    daysAgo: 9,
    hour: 18,
    servings: 2,
    rating: 5,
    hasPhoto: false,
  },
  {
    id: 'seed-pinch-cook-4',
    recipeId: 'seed-pinch-recipe-rice',
    plannedMealId: null,
    daysAgo: 6,
    hour: 18,
    servings: 4,
  },
  {
    id: 'seed-pinch-planned-1__seed-pinch-recipe-adobo',
    recipeId: 'seed-pinch-recipe-adobo',
    plannedMealId: 'seed-pinch-planned-1',
    daysAgo: 3,
    hour: 12,
    servings: 4,
    rating: 4.5,
    hasPhoto: true,
    // Typed by hand on the cook's page, so it has no breakdown.
    durationSeconds: 5_400,
    stepTimes: null,
  },
];

// Adobo's journal: a plain note from before the tweak, the tweak itself (two changes and a why, so the older note reads "Written before your tweak"),
// and a note after the planned dinner that came later (no label). Rice has one note after its own cook. Nachos and the chili have none.
const SEED_NOTES = [
  {
    id: 'seed-pinch-note-adobo-plain',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'NOTE',
    text: 'Mom says a splash of pineapple juice rounds it out. Try it once before changing anything else.',
    changes: [],
    cookId: null,
    daysAgo: 14,
    hour: 20,
  },
  {
    id: 'seed-pinch-note-adobo-tweak',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'TWEAK',
    text: 'The sauce was sharp last time, so less vinegar and a longer reduction.',
    changes: [
      'White vinegar 0.5 → 0.25 cup',
      'Step 3 now reads: “Uncover and reduce the sauce until it clings to the chicken.”',
    ],
    cookId: null,
    daysAgo: 8,
    hour: 21,
  },
  {
    id: 'seed-pinch-note-adobo-cook',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'NOTE',
    text: 'Much better with less vinegar. The kids had seconds. Next time double the garlic and serve it with the cilantro lime rice.',
    changes: [],
    cookId: 'seed-pinch-planned-1__seed-pinch-recipe-adobo',
    daysAgo: 3,
    hour: 19,
  },
  {
    id: 'seed-pinch-note-rice',
    recipeId: 'seed-pinch-recipe-rice',
    kind: 'NOTE',
    text: "Rinse the rice twice so it doesn't clump, and stir the lime in after the heat is off.",
    changes: [],
    cookId: 'seed-pinch-cook-4',
    daysAgo: 6,
    hour: 19,
  },
];

/** Entries written for a step. The four above keep the shape from before steps (no `stepIndex`, `stepText` or `reason` key), so the legacy path stays exercised; these carry them, and their step words are worked out from the recipe, as the app does. */
const SEED_STEP_NOTES = [
  {
    id: 'seed-pinch-tip-adobo-lid',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'TIP',
    text: 'Leave the lid a little open so it simmers without boiling over.',
    changes: [],
    cookId: null,
    stepIndex: 1,
    reason: null,
    daysAgo: 20,
    hour: 18,
  },
  {
    id: 'seed-pinch-tip-adobo-whole',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'TIP',
    text: 'Chicken thighs with the skin on hold up best. Pat them dry first.',
    changes: [],
    cookId: null,
    stepIndex: null,
    reason: null,
    daysAgo: 20,
    hour: 18,
  },
  {
    id: 'seed-pinch-change-adobo-garlic',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'CHANGE',
    text: 'Double the garlic in the marinade.',
    changes: [],
    cookId: 'seed-pinch-planned-1__seed-pinch-recipe-adobo',
    stepIndex: 0,
    reason: 'The kids wanted it garlickier.',
    daysAgo: 3,
    hour: 20,
  },
  {
    id: 'seed-pinch-note-adobo-step',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'NOTE',
    text: 'The sauce was ready in 15 minutes on my stove, so check it early.',
    changes: [],
    cookId: 'seed-pinch-planned-1__seed-pinch-recipe-adobo',
    stepIndex: 2,
    reason: null,
    daysAgo: 3,
    hour: 19,
  },
];

/** Changes written after a cook without being linked to it (the cook page offers to link them), and one an edit already took care of. */
const SEED_LOOSE_CHANGES = [
  {
    id: 'seed-pinch-change-adobo-simmer',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'CHANGE',
    text: 'Simmer ten minutes longer before uncovering.',
    changes: [],
    cookId: null,
    stepIndex: 1,
    reason: 'The chicken was still a little firm.',
    daysAgo: 9,
    hour: 21,
  },
  {
    id: 'seed-pinch-change-adobo-pepper',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'CHANGE',
    text: 'Crack the peppercorns instead of leaving them whole.',
    changes: [],
    cookId: null,
    stepIndex: null,
    reason: null,
    daysAgo: 9,
    hour: 21,
  },
];
const SEED_DONE_CHANGES = [
  {
    id: 'seed-pinch-change-adobo-vinegar',
    recipeId: 'seed-pinch-recipe-adobo',
    kind: 'CHANGE',
    text: 'Use less vinegar. The sauce was too sharp.',
    changes: [],
    cookId: 'seed-pinch-cook-2',
    stepIndex: null,
    reason: null,
    resolvedBy: 'seed-pinch-note-adobo-tweak',
    daysAgo: 17,
    hour: 20,
  },
];

type SeedPackageEventKind = 'ADDED' | 'USED' | 'MOVED' | 'TOSSED' | 'EDITED';

/** Eight packages over five ingredients, each its own document: two cartons of milk with different dates and amounts, a tray of chicken past its date beside a frozen one, a bag of rice with no date, and herbs and greens due soon. `expiresInDays` is from the seed's day, null for no date; the amount is what is left. */
const SEED_PACKAGES = [
  {
    id: 'seed-pinch-package-milk-1',
    ingredientId: 'cat-whole-milk',
    ingredientName: 'Whole milk',
    amount: 1,
    unit: 'L',
    place: 'FRIDGE',
    expiresInDays: 1,
    openedDaysAgo: null,
    events: [{ kind: 'ADDED', daysAgo: 4, amount: 1, place: 'FRIDGE' }],
  },
  {
    id: 'seed-pinch-package-milk-2',
    ingredientId: 'cat-whole-milk',
    ingredientName: 'Whole milk',
    amount: 0.5,
    unit: 'L',
    place: 'FRIDGE',
    expiresInDays: 6,
    openedDaysAgo: 2,
    events: [
      { kind: 'ADDED', daysAgo: 7, amount: 1, place: 'FRIDGE' },
      { kind: 'USED', daysAgo: 2, amount: 0.5, place: null },
    ],
  },
  {
    id: 'seed-pinch-package-chicken-fridge',
    ingredientId: 'cat-chicken-thigh',
    ingredientName: 'Chicken thigh',
    amount: 1.2,
    unit: 'LB',
    place: 'FRIDGE',
    expiresInDays: -2,
    openedDaysAgo: null,
    events: [{ kind: 'ADDED', daysAgo: 6, amount: 1.2, place: 'FRIDGE' }],
  },
  {
    id: 'seed-pinch-package-chicken-freezer',
    ingredientId: 'cat-chicken-thigh',
    ingredientName: 'Chicken thigh',
    amount: 2,
    unit: 'LB',
    place: 'FREEZER',
    expiresInDays: 75,
    openedDaysAgo: null,
    events: [{ kind: 'ADDED', daysAgo: 20, amount: 2, place: 'FREEZER' }],
  },
  {
    id: 'seed-pinch-package-rice',
    ingredientId: 'cat-jasmine-rice',
    ingredientName: 'Jasmine rice',
    amount: 8,
    unit: 'LB',
    place: 'PANTRY',
    expiresInDays: null,
    openedDaysAgo: 25,
    events: [
      { kind: 'ADDED', daysAgo: 30, amount: 12, place: 'PANTRY' },
      { kind: 'USED', daysAgo: 25, amount: 4, place: null },
    ],
  },
  {
    id: 'seed-pinch-package-cilantro',
    ingredientId: 'cat-cilantro',
    ingredientName: 'Cilantro',
    amount: 1,
    unit: 'CUP',
    place: 'FRIDGE',
    expiresInDays: 1,
    openedDaysAgo: null,
    events: [{ kind: 'ADDED', daysAgo: 5, amount: 1, place: 'FRIDGE' }],
  },
  {
    id: 'seed-pinch-package-spinach-1',
    ingredientId: 'cat-spinach',
    ingredientName: 'Spinach',
    amount: 5,
    unit: 'OZ',
    place: 'FRIDGE',
    expiresInDays: 3,
    openedDaysAgo: null,
    events: [{ kind: 'ADDED', daysAgo: 3, amount: 5, place: 'FRIDGE' }],
  },
  {
    id: 'seed-pinch-package-spinach-2',
    ingredientId: 'cat-spinach',
    ingredientName: 'Spinach',
    amount: 10,
    unit: 'OZ',
    place: 'FRIDGE',
    expiresInDays: 9,
    openedDaysAgo: null,
    events: [{ kind: 'ADDED', daysAgo: 1, amount: 10, place: 'FRIDGE' }],
  },
] satisfies {
  id: string;
  ingredientId: string;
  ingredientName: string;
  amount: number;
  unit: string;
  place: 'PANTRY' | 'FRIDGE' | 'FREEZER';
  expiresInDays: number | null;
  openedDaysAgo: number | null;
  events: {
    kind: SeedPackageEventKind;
    daysAgo: number;
    amount: number;
    place: 'PANTRY' | 'FRIDGE' | 'FREEZER' | null;
  }[];
}[];

type SeedEventKind =
  'MADE' | 'FRIDGE' | 'FREEZE' | 'THAW' | 'EAT' | 'TOSS' | 'CLEAR' | 'EDIT';

const seedEvent = (
  kind: SeedEventKind,
  daysAgo: number,
  hour: number,
  details: {
    servings?: number;
    place?: 'FRIDGE' | 'FREEZER';
    note?: string;
  } = {},
) => ({
  kind,
  daysAgo,
  hour,
  servings: details.servings ?? null,
  place: details.place ?? null,
  note: details.note ?? null,
});

const SEED_CONTAINERS = [
  {
    id: 'seed-pinch-container-adobo-fridge',
    title: 'Adobo chicken',
    recipeId: 'seed-pinch-recipe-adobo',
    mealId: null,
    cookId: 'seed-pinch-planned-1__seed-pinch-recipe-adobo',
    servings: 2,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: 1,
    events: [
      seedEvent('MADE', 3, 12, { servings: 4 }),
      seedEvent('FRIDGE', 3, 12, { servings: 4, place: 'FRIDGE' }),
      seedEvent('EAT', 1, 19, { servings: 2 }),
    ],
  },
  {
    id: 'seed-pinch-container-rice-fridge',
    title: 'Cilantro lime rice',
    recipeId: 'seed-pinch-recipe-rice',
    mealId: null,
    cookId: null,
    servings: 3,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: 4,
    events: [seedEvent('FRIDGE', 0, 9, { servings: 3, place: 'FRIDGE' })],
  },
  {
    id: 'seed-pinch-container-adobo-freezer',
    title: 'Adobo chicken',
    recipeId: 'seed-pinch-recipe-adobo',
    mealId: null,
    cookId: 'seed-pinch-cook-2',
    servings: 5,
    status: 'IN_STOCK',
    place: 'FREEZER',
    eatByDays: 80,
    events: [
      seedEvent('MADE', 10, 19, { servings: 6 }),
      seedEvent('FREEZE', 10, 19, { servings: 6, place: 'FREEZER' }),
      seedEvent('EAT', 4, 18, { servings: 1 }),
    ],
  },
  {
    id: 'seed-pinch-container-stock-freezer',
    title: 'Chicken stock',
    recipeId: null,
    mealId: null,
    cookId: null,
    servings: 4,
    status: 'IN_STOCK',
    place: 'FREEZER',
    eatByDays: -3,
    events: [seedEvent('FREEZE', 100, 17, { servings: 4, place: 'FREEZER' })],
  },
  {
    id: 'seed-pinch-container-adobo-thawed',
    title: 'Adobo chicken',
    recipeId: 'seed-pinch-recipe-adobo',
    mealId: null,
    cookId: null,
    servings: 3,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: 2,
    events: [
      seedEvent('FREEZE', 40, 18, { servings: 3, place: 'FREEZER' }),
      seedEvent('THAW', 12, 8, { servings: 3, place: 'FRIDGE' }),
      seedEvent('FREEZE', 12, 20, { servings: 3, place: 'FREEZER' }),
      seedEvent('THAW', 0, 8, { servings: 3, place: 'FRIDGE' }),
    ],
  },
  {
    id: 'seed-pinch-container-meal-fridge',
    title: 'Adobo and rice',
    recipeId: null,
    mealId: 'seed-pinch-meal-adobo-rice',
    cookId: null,
    servings: 2,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: 3,
    events: [seedEvent('FRIDGE', 1, 20, { servings: 2, place: 'FRIDGE' })],
  },
  {
    id: 'seed-pinch-container-soup-fridge-1',
    title: 'Pumpkin soup',
    recipeId: null,
    mealId: null,
    cookId: null,
    servings: 2,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: -2,
    events: [seedEvent('FRIDGE', 6, 19, { servings: 2, place: 'FRIDGE' })],
  },
  {
    id: 'seed-pinch-container-soup-fridge-2',
    title: 'Pumpkin soup',
    recipeId: null,
    mealId: null,
    cookId: null,
    servings: 2,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: -2,
    events: [seedEvent('FRIDGE', 6, 19, { servings: 2, place: 'FRIDGE' })],
  },
  {
    id: 'seed-pinch-container-chili-fridge',
    title: 'Turkey chili',
    recipeId: null,
    mealId: null,
    cookId: null,
    servings: 3,
    status: 'IN_STOCK',
    place: 'FRIDGE',
    eatByDays: -1,
    events: [seedEvent('FRIDGE', 5, 20, { servings: 3, place: 'FRIDGE' })],
  },
  {
    id: 'seed-pinch-container-lentil-freezer',
    title: "Grandma's lentil soup",
    recipeId: null,
    mealId: null,
    cookId: null,
    servings: 6,
    status: 'IN_STOCK',
    place: 'FREEZER',
    eatByDays: 45,
    events: [seedEvent('FREEZE', 30, 16, { servings: 6, place: 'FREEZER' })],
  },
  {
    id: 'seed-pinch-container-adobo-done',
    title: 'Adobo chicken',
    recipeId: 'seed-pinch-recipe-adobo',
    mealId: null,
    cookId: 'seed-pinch-cook-1',
    servings: 2,
    status: 'DONE',
    place: 'FRIDGE',
    eatByDays: -16,
    events: [
      seedEvent('MADE', 24, 18, { servings: 4 }),
      seedEvent('FRIDGE', 24, 18, { servings: 4, place: 'FRIDGE' }),
      seedEvent('EAT', 23, 19, { servings: 2 }),
      seedEvent('EAT', 21, 19, { servings: 2 }),
    ],
  },
  {
    id: 'seed-pinch-container-rice-tossed',
    title: 'Cilantro lime rice',
    recipeId: 'seed-pinch-recipe-rice',
    mealId: null,
    cookId: null,
    servings: 2,
    status: 'DONE',
    place: 'FRIDGE',
    eatByDays: -10,
    events: [
      seedEvent('FRIDGE', 14, 20, { servings: 2, place: 'FRIDGE' }),
      seedEvent('EDIT', 12, 8, { note: 'EAT_BY_MOVED' }),
      seedEvent('TOSS', 8, 18, { servings: 2 }),
    ],
  },
  {
    id: 'seed-pinch-container-chili-cleared',
    title: 'Turkey chili',
    recipeId: null,
    mealId: null,
    cookId: null,
    servings: 3,
    status: 'DONE',
    place: 'FREEZER',
    eatByDays: 30,
    events: [
      seedEvent('FREEZE', 60, 19, { servings: 4, place: 'FREEZER' }),
      seedEvent('EAT', 40, 19, { servings: 1 }),
      seedEvent('CLEAR', 5, 10, { servings: 3 }),
    ],
  },
];

const nutrition = (
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
) => ({ calories, protein, carbs, fat });

const baseIngredient = {
  catalogId: null,
  name: null,
  familyId: null,
  iconKey: null,
  nutritionPer100g: null,
  servingAmount: null,
  servingUnit: null,
  gramsPerMl: null,
  gramsEach: null,
  defaultProductId: null,
  nutritionSource: null,
};

// A ready-to-eat food in a family of its own, a variant joined to a catalog family, one with nothing but a name,
// and a catalog ingredient Alex adjusted (its document id is the catalog id).
const SEED_INGREDIENTS = [
  {
    ...baseIngredient,
    id: 'seed-pinch-ingredient-doritos',
    name: 'Doritos nacho cheese',
    familyId: 'seed-pinch-family-chips',
    iconKey: null,
    nutritionPer100g: nutrition(497, 7, 60, 25),
    servingAmount: 28,
    servingUnit: 'G',
  },
  {
    ...baseIngredient,
    id: 'seed-pinch-ingredient-chicken-feet',
    name: 'Chicken feet',
    familyId: 'cat-fam-chicken',
    iconKey: null,
    nutritionPer100g: nutrition(215, 19.4, 0.2, 14.6),
    defaultProductId: 'seed-pinch-product-chicken-feet-green-market',
  },
  // Filled in from USDA's table: the drawer and form show where the numbers came from.
  {
    ...baseIngredient,
    id: 'seed-pinch-ingredient-sweet-paprika',
    name: 'Sweet paprika',
    nutritionPer100g: nutrition(282, 14.1, 54, 12.9),
    nutritionSource: {
      kind: 'usda',
      fdcId: 171329,
      description: 'Spices, paprika',
    },
  },
  {
    ...baseIngredient,
    id: 'seed-pinch-ingredient-house-blend',
    name: 'House spice blend',
  },
  {
    ...baseIngredient,
    id: 'cat-chicken-breast',
    catalogId: 'cat-chicken-breast',
    nutritionPer100g: nutrition(120, 26, 0, 1.5),
    servingAmount: 5,
    servingUnit: 'OZ',
    defaultProductId: 'seed-pinch-product-chicken-walmart',
  },
  // A catalog ingredient that only points at a default product: Alex changed nothing else about it.
  {
    ...baseIngredient,
    id: 'cat-jasmine-rice',
    catalogId: 'cat-jasmine-rice',
    defaultProductId: 'seed-pinch-product-rice-costco',
  },
];

const SEED_PRODUCTS = [
  {
    id: 'seed-pinch-product-chicken-walmart',
    ingredientId: 'cat-chicken-breast',
    storeId: 'cat-store-walmart',
    label: 'Great Value',
    priceCents: 948,
    sizeAmount: 3,
    sizeUnit: 'LB',
    url: null,
  },
  {
    id: 'seed-pinch-product-chicken-costco',
    ingredientId: 'cat-chicken-breast',
    storeId: 'cat-store-costco',
    label: null,
    priceCents: 1999,
    sizeAmount: 6.5,
    sizeUnit: 'LB',
    url: 'https://www.costco.com/',
  },
  {
    id: 'seed-pinch-product-rice-costco',
    ingredientId: 'cat-jasmine-rice',
    storeId: 'cat-store-costco',
    label: null,
    priceCents: 1499,
    sizeAmount: 20,
    sizeUnit: 'LB',
    url: null,
  },
  // Priced after the lunch three days back was fixed, so that day can use today's prices.
  {
    id: 'seed-pinch-product-chicken-feet-green-market',
    ingredientId: 'seed-pinch-ingredient-chicken-feet',
    storeId: 'seed-pinch-store-green-market',
    label: null,
    priceCents: 599,
    sizeAmount: 2,
    sizeUnit: 'LB',
    url: null,
  },
  {
    id: 'seed-pinch-product-doritos-green-market',
    ingredientId: 'seed-pinch-ingredient-doritos',
    storeId: 'seed-pinch-store-green-market',
    label: null,
    priceCents: 498,
    sizeAmount: 9.25,
    sizeUnit: 'OZ',
    url: null,
  },
];

const CATALOG_STORE_SEEDS = [
  { id: 'cat-store-walmart', name: 'Walmart' },
  { id: 'cat-store-costco', name: 'Costco' },
];
const CUSTOM_STORE = {
  id: 'seed-pinch-store-green-market',
  name: 'Green Market',
};

/** A solid-colour square PNG, so the seeded store has a real image without any asset file. */
function makeSquarePng(
  size: number,
  [red, green, blue]: [number, number, number],
) {
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: size }, () => [red, green, blue]).flat()),
  ]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  const crcTable = Array.from({ length: 256 }, (_, n) =>
    Array.from({ length: 8 }).reduce<number>(
      (c) => (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1),
      n,
    ),
  );
  const crc = (buffer: Buffer) =>
    (buffer.reduce(
      (c, byte) => crcTable[(c ^ byte) & 0xff] ^ (c >>> 8),
      0xffffffff,
    ) ^
      0xffffffff) >>>
    0;
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Uploads a seeded image to the Storage emulator; a bucket the app isn't configured for just leaves what `fallback` says. */
async function uploadSeedImage(
  path: string,
  fallback: string,
  color: [number, number, number] = [86, 140, 76],
) {
  const bucket =
    process.env.STORAGE_BUCKET ??
    process.env.VITE_FIREBASE_STORAGE_BUCKET ??
    'moondreams-dev-apps.firebasestorage.app';
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199';
  const response = await fetch(
    `http://${host}/v0/b/${bucket}/o?name=${encodeURIComponent(path)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Authorization: 'Bearer owner' },
      body: makeSquarePng(64, color),
    },
  ).catch(() => null);
  if (!response?.ok) {
    console.warn(
      `Pinch seed: could not upload an image to the Storage emulator, so ${fallback}.`,
    );
  }
  return response?.ok === true;
}

const line = (
  id: string,
  ingredientId: string,
  amount: number,
  unit: string,
  group: string | null = null,
) => ({ id, ingredientId, amount, unit, amountText: null, note: null, group });

// Lines written before groups have no `group` key; the nachos keep that shape so the legacy path stays exercised.
const legacyLine = (
  id: string,
  ingredientId: string,
  amount: number,
  unit: string,
) => ({ id, ingredientId, amount, unit, note: null });

// Adobo's lines sit under two headings, with soy sauce and garlic in both.
const FOR_THE_CHICKEN = 'For the chicken';
const FOR_THE_SAUCE = 'For the sauce';

const SEED_RECIPES = [
  {
    id: 'seed-pinch-recipe-adobo',
    // Alex starred two recipes; nachos and the chili have no `isFavorite` key, the shape from before the star.
    isFavorite: true,
    title: 'Adobo chicken',
    description: 'Sticky, tangy chicken thighs braised in soy and vinegar.',
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 35,
    coverPath: null,
    coverUrl: null,
    ingredients: [
      line('adobo-1', 'cat-chicken-thigh', 2, 'LB', FOR_THE_CHICKEN),
      line('adobo-2', 'cat-soy-sauce', 0.25, 'CUP', FOR_THE_CHICKEN),
      line('adobo-4', 'cat-garlic', 4, 'EACH', FOR_THE_CHICKEN),
      line('adobo-6', 'cat-black-pepper', 1, 'TSP', FOR_THE_CHICKEN),
      line('adobo-8', 'cat-soy-sauce', 2, 'TBSP', FOR_THE_SAUCE),
      line('adobo-3', 'cat-white-vinegar', 0.25, 'CUP', FOR_THE_SAUCE),
      line('adobo-9', 'cat-garlic', 2, 'EACH', FOR_THE_SAUCE),
      line('adobo-5', 'cat-bay-leaves', 2, 'EACH', FOR_THE_SAUCE),
      {
        id: 'adobo-7',
        ingredientId: 'cat-salt',
        amount: null,
        unit: 'EACH',
        amountText: 'to taste',
        note: null,
        group: FOR_THE_SAUCE,
      },
    ],
    steps: [
      'Marinate the chicken in the soy sauce, garlic and pepper for 30 minutes.',
      'Add the vinegar, the rest of the soy sauce and garlic, and the bay leaves, then simmer covered for 25 minutes.',
      'Uncover and reduce the sauce until it clings to the chicken.',
    ],
    // Nachos and the chili keep the older shape (no `care` key) so the legacy path stays exercised.
    care: {
      fridgeDays: 3,
      freezerDays: 90,
      reheat:
        'Warm it in a covered pan over low heat with a splash of water, about 10 minutes.',
      tip: 'Keep the sauce with the chicken. It thickens in the fridge, so loosen it with a little water.',
    },
    // The other recipes have no `links` key, the shape from before links.
    links: [
      {
        id: 'seed-pinch-link-adobo-video',
        kind: 'HOW_TO',
        label: null,
        url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      },
      {
        id: 'seed-pinch-link-adobo-article',
        kind: 'ARTICLE',
        label: null,
        url: 'https://www.seriouseats.com/',
      },
    ],
    nutritionOverride: null,
    source: 'MANUAL',
    sourceId: 'seed-pinch-source-recipe-cards',
    collectionIds: [
      'seed-pinch-collection-high-protein',
      'seed-pinch-collection-weeknight',
    ],
    // Nachos hold two categories and the rice none (no `categories` key, the shape from before categories), so the filter shows "No category".
    categories: ['MAIN'],
  },
  {
    id: 'seed-pinch-recipe-rice',
    isFavorite: true,
    title: 'Cilantro lime rice',
    description: null,
    servings: 4,
    prepMinutes: 5,
    cookMinutes: 20,
    coverPath: null,
    coverUrl: null,
    ingredients: [
      line('rice-1', 'cat-jasmine-rice', 1, 'CUP'),
      line('rice-2', 'cat-cilantro', 0.25, 'CUP'),
      line('rice-3', 'cat-lime-juice', 2, 'TBSP'),
      line('rice-4', 'cat-salt', 0.5, 'TSP'),
      line('rice-5', 'cat-olive-oil', 1, 'TBSP'),
    ],
    steps: [
      'Cook the rice.',
      'Fold in the cilantro, lime juice, salt and olive oil.',
    ],
    care: { fridgeDays: 3, freezerDays: null, reheat: null, tip: null },
    nutritionOverride: null,
    source: 'MANUAL',
    sourceId: 'seed-pinch-source-serious-eats',
    collectionIds: ['seed-pinch-collection-weeknight'],
  },
  {
    id: 'seed-pinch-recipe-nachos',
    title: 'Game night nachos',
    description: 'Sheet-pan nachos built on a bag of Doritos.',
    servings: 6,
    prepMinutes: null,
    cookMinutes: 10,
    coverPath: null,
    coverUrl: null,
    ingredients: [
      legacyLine('nachos-1', 'seed-pinch-ingredient-doritos', 9, 'OZ'),
      legacyLine('nachos-2', 'cat-cheddar', 8, 'OZ'),
      legacyLine('nachos-3', 'cat-jalapeno', 2, 'EACH'),
      legacyLine('nachos-4', 'cat-salsa', 0.5, 'CUP'),
    ],
    steps: [],
    // Typed over the added-up calories; the other metrics stay derived.
    nutritionOverride: { calories: 520, protein: null, carbs: null, fat: null },
    source: 'MANUAL',
    sourceId: null,
    collectionIds: ['seed-pinch-collection-high-protein'],
    categories: ['SNACK', 'MAIN'],
  },
  // A custom ingredient with no nutrition, so the row's warning icon and Kitchen's USDA offer show.
  {
    id: 'seed-pinch-recipe-spiced-rice',
    title: 'Spiced rice',
    description: null,
    servings: 2,
    prepMinutes: 5,
    cookMinutes: 20,
    coverPath: null,
    coverUrl: null,
    ingredients: [
      line('spiced-1', 'cat-jasmine-rice', 1, 'CUP'),
      line('spiced-2', 'seed-pinch-ingredient-house-blend', 1, 'TSP'),
    ],
    steps: ['Stir the spice blend into the rice and cook as usual.'],
    care: { fridgeDays: 3, freezerDays: null, reheat: null, tip: null },
    links: [],
    nutritionOverride: null,
    source: 'MANUAL',
    sourceId: null,
    collectionIds: [],
    categories: ['SIDE'],
  },
  // Steps in sections, one action each, so the drawer's timeline, cooking mode's section line and the form's headings show; the other recipes have no `stepSections` key, the shape from before sections.
  {
    id: 'seed-pinch-recipe-cajun-pasta',
    title: 'Creamy Cajun chicken pasta',
    description: null,
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 25,
    coverPath: null,
    coverUrl: null,
    ingredients: [
      line('cajun-1', 'cat-chicken-breast', 1, 'LB'),
      line('cajun-2', 'cat-garlic', 3, 'EACH'),
      line('cajun-3', 'cat-red-pepper-flakes', 0.5, 'TSP'),
      line('cajun-4', 'cat-lemon-juice', 1, 'TBSP'),
      line('cajun-5', 'cat-penne', 8, 'OZ'),
      line('cajun-6', 'cat-olive-oil', 1, 'TBSP'),
      line('cajun-7', 'cat-heavy-cream', 1, 'CUP'),
      line('cajun-8', 'cat-parmesan', 0.5, 'CUP'),
    ],
    steps: [
      'Dice the chicken breast into even, bite-sized pieces so it cooks quickly.',
      'In a bowl, toss the chicken with the garlic, Cajun seasoning, salt, pepper, chilli flakes and lemon juice until evenly coated.',
      'Bring a pot of salted water to a boil.',
      'Add the pasta and cook for about 8 minutes, until al dente.',
      'Scoop out 1/2 cup of the starchy pasta water, then drain the rest.',
      'Heat a large pan over medium-high heat with the olive oil.',
      'Add the chicken in a single layer and cook for 6-8 minutes, turning now and then, until browned and cooked through (165°F / 74°C).',
      'Move the chicken to a plate and set it aside.',
      'Turn the heat down to low and pour the cream into the same pan.',
      'Stir in the parmesan until it melts, loosening the sauce with a splash of the pasta water.',
      'Toss in the pasta and the chicken and serve hot.',
    ],
    stepSections: [
      'Prep the chicken',
      'Prep the chicken',
      'Boil the pasta',
      'Boil the pasta',
      'Boil the pasta',
      'Cook the chicken',
      'Cook the chicken',
      'Cook the chicken',
      'Make the sauce',
      'Make the sauce',
      'Make the sauce',
    ],
    care: { fridgeDays: 3, freezerDays: null, reheat: null, tip: null },
    links: [],
    nutritionOverride: null,
    source: 'MANUAL',
    sourceId: null,
    collectionIds: ['seed-pinch-collection-weeknight'],
    categories: ['MAIN'],
  },
  // Deleted by Alex while a planned day still used it, so it is archived: hidden from lists and pickers, still named on that day.
  {
    id: 'seed-pinch-recipe-chili',
    title: 'Retired chili',
    description: null,
    servings: 4,
    prepMinutes: null,
    cookMinutes: 40,
    coverPath: null,
    coverUrl: null,
    ingredients: [
      line('chili-1', 'cat-jasmine-rice', 1, 'CUP'),
      line('chili-2', 'cat-salt', 1, 'TSP'),
    ],
    steps: ['Simmer until thick.'],
    nutritionOverride: null,
    source: 'MANUAL',
    sourceId: 'seed-pinch-source-nyt',
    isArchived: true,
  },
];

const HOUR_MS = 60 * 60 * 1000;

// Hours after the seed's base time. Sorting by created, edited and name gives three different orders; the shared Adobo chicken and Adobo and rice keep the base time because a share compares the original's `updatedAt` with the copy's.
const SEED_ORDER_HOURS: Record<string, { created: number; updated: number }> = {
  'seed-pinch-recipe-rice': { created: 4, updated: 4 },
  'seed-pinch-recipe-nachos': { created: 2, updated: 6 },
  'seed-pinch-meal-snack-plate': { created: 1, updated: 3 },
};

type SeedMealType =
  'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK' | 'DESSERT' | 'DRINK';

const item = (
  id: string,
  kind: 'RECIPE' | 'INGREDIENT',
  refId: string,
  servings: number,
) => ({
  id,
  kind,
  refId,
  servings,
});

// Days are offsets from today (UTC midnight): an empty day, one meal, a full day, five meals and a day of ten, so the cells and drawer show every size.
// "Adobo and rice" is starred; "Snack plate" has no `isFavorite` or `categories` key, the shape from before favorites and categories.
const SEED_MEALS = [
  {
    id: 'seed-pinch-meal-adobo-rice',
    name: 'Adobo and rice',
    isFavorite: true,
    categories: ['MAIN'],
    items: [
      item('a', 'RECIPE', 'seed-pinch-recipe-adobo', 2),
      item('b', 'RECIPE', 'seed-pinch-recipe-rice', 2),
    ],
  },
  {
    id: 'seed-pinch-meal-snack-plate',
    name: 'Snack plate',
    items: [
      item('a', 'INGREDIENT', 'seed-pinch-ingredient-doritos', 1),
      item('b', 'INGREDIENT', 'cat-banana', 1),
    ],
  },
];

const PLANNED_BLUEPRINTS: {
  day: number;
  type: SeedMealType;
  items: ReturnType<typeof item>[];
  meal?: string;
  fixedWithoutPrice?: {
    leftOut: { kind: string; ingredientId: string }[];
    nutrition: ReturnType<typeof nutrition>;
    lines: { itemId: string; costCents: number | null }[];
  };
}[] = [
  {
    day: -3,
    type: 'DINNER',
    items: [item('a', 'RECIPE', 'seed-pinch-recipe-adobo', 4)],
  },
  {
    day: -2,
    type: 'DINNER',
    items: [item('a', 'RECIPE', 'seed-pinch-recipe-chili', 2)],
  },
  {
    day: 0,
    type: 'BREAKFAST',
    items: [item('a', 'INGREDIENT', 'cat-banana', 1)],
  },
  {
    day: 0,
    type: 'DINNER',
    items: [
      item('a', 'RECIPE', 'seed-pinch-recipe-adobo', 2),
      item('b', 'RECIPE', 'seed-pinch-recipe-rice', 2),
    ],
  },
  {
    day: 0,
    type: 'DESSERT',
    items: [item('a', 'INGREDIENT', 'seed-pinch-ingredient-doritos', 1)],
  },
  {
    day: 1,
    type: 'LUNCH',
    items: [item('a', 'RECIPE', 'seed-pinch-recipe-rice', 1)],
  },
  // Planned from "Adobo and rice", then tweaked: the saved meal still has two servings of each.
  {
    day: 1,
    type: 'DINNER',
    meal: 'seed-pinch-meal-adobo-rice',
    items: [
      item('a', 'RECIPE', 'seed-pinch-recipe-adobo', 3),
      item('b', 'RECIPE', 'seed-pinch-recipe-rice', 2),
    ],
  },
  {
    day: 2,
    type: 'BREAKFAST',
    items: [item('a', 'INGREDIENT', 'cat-banana', 2)],
  },
  {
    day: 2,
    type: 'LUNCH',
    items: [item('a', 'RECIPE', 'seed-pinch-recipe-rice', 1)],
  },
  {
    day: 2,
    type: 'DINNER',
    items: [item('a', 'RECIPE', 'seed-pinch-recipe-nachos', 3)],
  },
  {
    day: 2,
    type: 'SNACK',
    items: [item('a', 'INGREDIENT', 'seed-pinch-ingredient-doritos', 1)],
  },
  { day: 2, type: 'DRINK', items: [item('a', 'INGREDIENT', 'cat-banana', 1)] },
  ...Array.from({ length: 10 }, (_, index) => ({
    day: 5,
    type: (
      [
        'BREAKFAST',
        'LUNCH',
        'DINNER',
        'SNACK',
        'DESSERT',
        'DRINK',
      ] as SeedMealType[]
    )[index % 6],
    items: [item('a', 'RECIPE', 'seed-pinch-recipe-rice', 1 + (index % 3) / 2)],
  })),
  // Fixed the morning after, before chicken feet had a price, so it says "Wasn't priced" until the day is priced again.
  // Written the way snapshots were before `repricedAt` existed, so that shape stays exercised.
  {
    day: -3,
    type: 'LUNCH',
    items: [item('a', 'INGREDIENT', 'seed-pinch-ingredient-chicken-feet', 1)],
    fixedWithoutPrice: {
      leftOut: [
        {
          kind: 'NO_PRODUCT',
          ingredientId: 'seed-pinch-ingredient-chicken-feet',
        },
      ],
      nutrition: nutrition(215, 19.4, 0.2, 14.6),
      lines: [{ itemId: 'a', costCents: null }],
    },
  },
];

// Fixed ids from the share alphabet, so a seeded link can be opened by hand: /pinch/shared/<id>.
export const SEED_SHARE_IDS = {
  recipe: 'seedsharercp23456789abcdef',
  meal: 'seedsharemeal23456789abcde',
};

const CATALOG_NAMES = new Map(
  CATALOG_INGREDIENTS.map((entry) => [entry.id, entry.name]),
);

interface SeedRecipeLike {
  id: string;
  title: string;
  description: string | null;
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  ingredients: {
    ingredientId: string;
    amount: number | null;
    unit: string;
    amountText?: string | null;
    note: string | null;
    group?: string | null;
  }[];
  steps: string[];
  care?: object | null;
  links?: { kind: string; label: string | null; url: string }[];
}

const toShareEntries = (recipeId: string, kind: 'TIP' | 'NOTE') =>
  [...SEED_NOTES, ...SEED_STEP_NOTES]
    .filter((note) => note.kind === kind && note.recipeId === recipeId)
    .map((note) => ({
      text: note.text,
      step: 'stepIndex' in note ? note.stepIndex : null,
    }));

// What the app builds from a recipe: lines named the way a visitor reads them and nothing of the owner's. The share's own allowlist then rebuilds it.
const toShareRecipe = (
  recipe: SeedRecipeLike,
  includes = { tips: false, notes: false },
) => ({
  title: recipe.title,
  description: recipe.description,
  servings: recipe.servings,
  prepMinutes: recipe.prepMinutes,
  cookMinutes: recipe.cookMinutes,
  ingredients: recipe.ingredients.map((entry) => ({
    name: CATALOG_NAMES.get(entry.ingredientId) ?? entry.ingredientId,
    catalogId: entry.ingredientId.startsWith('cat-')
      ? entry.ingredientId
      : null,
    amount: entry.amount,
    unit: entry.unit,
    amountText: entry.amountText ?? null,
    note: entry.note,
    group: entry.group ?? null,
  })),
  steps: recipe.steps,
  care: recipe.care ?? null,
  links: (recipe.links ?? []).map(({ kind, label, url }) => ({
    kind,
    label,
    url,
  })),
  tips: includes.tips ? toShareEntries(recipe.id, 'TIP') : [],
  notes: includes.notes ? toShareEntries(recipe.id, 'NOTE') : [],
  hasCover: false,
});

const findSeedRecipe = (id: string) =>
  SEED_RECIPES.find((recipe) => recipe.id === id) ?? SEED_RECIPES[0];

/** Alex's two shares as `changePinchShare` would have written them: Adobo chicken (taken from the recipe as it is now, with a cover when `hasRecipeCover`) and "Adobo and rice" (taken before its last edit, so the owner's list reads it as changed since). */
export function buildSeedShares(
  ownerUid: string,
  now: number,
  hasRecipeCover: boolean,
) {
  const recipeSourceId = 'seed-pinch-recipe-adobo';
  const meal = SEED_MEALS[0];
  const recipeIds = Array.from(new Set(meal.items.map((entry) => entry.refId)));
  const recipeCopy = toCoveredCopy(
    {
      recipe: toSharedRecipe(
        toShareRecipe(findSeedRecipe(recipeSourceId), {
          tips: true,
          notes: true,
        }),
      ),
      meal: null,
    },
    new Set(hasRecipeCover ? [0] : []),
  );
  const mealCopy = {
    recipe: null,
    meal: toSharedMeal({
      name: meal.name,
      recipes: recipeIds.map((id) => toShareRecipe(findSeedRecipe(id))),
      items: meal.items.map((entry) => ({
        kind: 'RECIPE',
        servings: entry.servings,
        recipeIndex: recipeIds.indexOf(entry.refId),
      })),
    }),
  };
  const recipeAt = now - 3 * DAY_MS;
  const mealAt = now - 16 * DAY_MS;
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const entryTimes = [...SEED_NOTES, ...SEED_STEP_NOTES]
    .filter((note) => note.kind === 'TIP' || note.kind === 'NOTE')
    .filter((note) => note.recipeId === recipeSourceId)
    .map((note) => today - note.daysAgo * DAY_MS + note.hour * 3_600_000);
  // The app's change stamp for a share that includes tips and notes: the latest change plus the entry count.
  const sourceUpdatedAt =
    Math.max(now - 14 * DAY_MS, ...entryTimes) + entryTimes.length;
  return [
    {
      share: {
        id: SEED_SHARE_IDS.recipe,
        ownerUid,
        kind: 'RECIPE',
        sourceId: recipeSourceId,
        title: 'Adobo chicken',
        sourceUpdatedAt,
        includesTips: true,
        includesNotes: true,
        createdAt: recipeAt,
        updatedAt: recipeAt,
      },
      snapshot: {
        id: SEED_SHARE_IDS.recipe,
        kind: 'RECIPE',
        ...recipeCopy,
        updatedAt: recipeAt,
      },
    },
    {
      share: {
        id: SEED_SHARE_IDS.meal,
        ownerUid,
        kind: 'MEAL',
        sourceId: meal.id,
        title: meal.name,
        sourceUpdatedAt: mealAt,
        includesTips: false,
        includesNotes: false,
        createdAt: mealAt,
        updatedAt: mealAt,
      },
      snapshot: {
        id: SEED_SHARE_IDS.meal,
        kind: 'MEAL',
        ...mealCopy,
        updatedAt: mealAt,
      },
    },
  ];
}

// Alex's own kitchen; every other fixture account starts with an empty one.
export async function seedPinch(context: SeedContext): Promise<SeedResult> {
  const alex = FIXTURE_USERS.partnerOne;
  const kitchenRef = context.firestore
    .collection('apps')
    .doc('pinch')
    .collection('kitchens')
    .doc(alex.uid);
  const createdAt = context.now - 14 * DAY_MS;
  const today = Math.floor(context.now / DAY_MS) * DAY_MS;

  const customImagePath = `apps/pinch/kitchens/${alex.uid}/stores/${CUSTOM_STORE.id}/logo.webp`;
  await uploadSeedImage(customImagePath, 'Green Market shows a letter tile');
  const hasShareCover = await uploadSeedImage(
    shareCoverPath(SEED_SHARE_IDS.recipe, 0),
    'the shared Adobo chicken has no picture',
    [176, 108, 52],
  );
  const seedShares = buildSeedShares(alex.uid, context.now, hasShareCover);
  // The first photo cook keeps the shape from before several photos (one `photoPath`); the next has two in `photoPaths`.
  const cookPhotoPaths = new Map(
    (
      await Promise.all(
        SEED_COOKS.filter((cook) => cook.hasPhoto).map(async (cook, index) => {
          const cookedAt =
            today - cook.daysAgo * DAY_MS + cook.hour * 3_600_000;
          const colors: [number, number, number][] =
            index === 0
              ? [[196, 132, 60]]
              : [
                  [120, 84, 52],
                  [176, 108, 52],
                ];
          const paths = await Promise.all(
            colors.map(async (color, photo) => {
              const path = getCookPhotoPath(
                alex.uid,
                cook.id,
                cookedAt + (photo + 1) * 3_600_000,
              );
              const isUploaded = await uploadSeedImage(
                path,
                'that cook shows a camera tile',
                color,
              );
              return isUploaded ? path : null;
            }),
          );
          const uploaded = paths.filter((path) => path !== null);
          return uploaded.length > 0
            ? ([cook.id, { isOldShape: index === 0, paths: uploaded }] as const)
            : null;
        }),
      )
    ).filter((entry) => entry !== null),
  );

  await Promise.all([
    // Alex already closed the nudge for the vinegar, so the adobo recipe's fill-in starts one short.
    kitchenRef.set({
      uid: alex.uid,
      showNutrition: {
        calories: false,
        protein: false,
        carbs: false,
        fat: false,
      },
      dismissedNudges: { 'NO_PRODUCT:cat-white-vinegar': createdAt },
      createdAt,
      updatedAt: createdAt,
    }),
    ...CATALOG_STORE_SEEDS.map((store) =>
      kitchenRef.collection('stores').doc(store.id).set({
        id: store.id,
        name: store.name,
        catalogStoreId: store.id,
        imagePath: null,
        createdAt,
        updatedAt: createdAt,
      }),
    ),
    kitchenRef.collection('stores').doc(CUSTOM_STORE.id).set({
      id: CUSTOM_STORE.id,
      name: CUSTOM_STORE.name,
      catalogStoreId: null,
      imagePath: customImagePath,
      createdAt,
      updatedAt: createdAt,
    }),
    ...SEED_FAMILIES.map((family) =>
      kitchenRef
        .collection('families')
        .doc(family.id)
        .set({ ...family, createdAt, updatedAt: createdAt }),
    ),
    ...SEED_SOURCES.map((source) =>
      kitchenRef
        .collection('sources')
        .doc(source.id)
        .set({ ...source, createdAt, updatedAt: createdAt }),
    ),
    ...SEED_COLLECTIONS.map((collection) =>
      kitchenRef
        .collection('collections')
        .doc(collection.id)
        .set({ ...collection, createdAt, updatedAt: createdAt }),
    ),
    ...SEED_IDEAS.map((entry, index) =>
      kitchenRef
        .collection('ideas')
        .doc(entry.id)
        .set({
          ...entry,
          createdAt: createdAt + index,
          updatedAt: createdAt + index,
        }),
    ),
    ...SEED_COOKS.map(({ daysAgo, hour, ...cook }) => {
      const cookedAt = today - daysAgo * DAY_MS + hour * 3_600_000;
      const { hasPhoto, ...fields } = {
        hasPhoto: false,
        ...cook,
      };
      return kitchenRef
        .collection('cooks')
        .doc(cook.id)
        .set({
          ...fields,
          ...('rating' in cook
            ? getSeedCookPhotos(cookPhotoPaths.get(cook.id), hasPhoto)
            : {}),
          cookedAt,
          createdAt: cookedAt,
          updatedAt: cookedAt,
        });
    }),
    ...SEED_CONTAINERS.map(({ eatByDays, events, ...container }) => {
      const formatDay = (ms: number) =>
        new Date(ms).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        });
      const history = events.map(({ daysAgo, hour, ...event }) => ({
        ...event,
        note:
          event.note === 'EAT_BY_MOVED'
            ? `Eat by ${formatDay(today + (eatByDays - 2) * DAY_MS)} → ${formatDay(today + eatByDays * DAY_MS)}`
            : event.note,
        at: today - daysAgo * DAY_MS + hour * 3_600_000,
      }));
      const lastAt = history[history.length - 1].at;
      return kitchenRef
        .collection('containers')
        .doc(container.id)
        .set({
          ...container,
          eatBy: today + eatByDays * DAY_MS,
          history,
          createdAt: history[0].at,
          updatedAt: lastAt,
        });
    }),
    ...SEED_PACKAGES.map(({ expiresInDays, openedDaysAgo, events, ...pkg }) => {
      const history = events.map(({ daysAgo, ...event }) => ({
        ...event,
        note: null,
        at: today - daysAgo * DAY_MS + 10 * 3_600_000,
      }));
      return kitchenRef
        .collection('packages')
        .doc(pkg.id)
        .set({
          ...pkg,
          productId: null,
          expiresAt:
            expiresInDays === null ? null : today + expiresInDays * DAY_MS,
          openedAt:
            openedDaysAgo === null
              ? null
              : today - openedDaysAgo * DAY_MS + 10 * 3_600_000,
          status: 'IN_STOCK',
          history,
          createdAt: history[0].at,
          updatedAt: history[history.length - 1].at,
        });
    }),
    ...SEED_NOTES.map(({ daysAgo, hour, ...entry }) => {
      const at = today - daysAgo * DAY_MS + hour * 3_600_000;
      return kitchenRef
        .collection('notes')
        .doc(entry.id)
        .set({ ...entry, createdAt: at, updatedAt: at });
    }),
    ...SEED_STEP_NOTES.map(({ daysAgo, hour, ...entry }) => {
      const at = today - daysAgo * DAY_MS + hour * 3_600_000;
      const steps =
        SEED_RECIPES.find((recipe) => recipe.id === entry.recipeId)?.steps ??
        [];
      return kitchenRef
        .collection('notes')
        .doc(entry.id)
        .set({
          ...entry,
          ...getStepAnchor(steps, entry.stepIndex),
          createdAt: at,
          updatedAt: at,
        });
    }),
    ...[...SEED_LOOSE_CHANGES, ...SEED_DONE_CHANGES].map(
      ({ daysAgo, hour, ...entry }) => {
        const at = today - daysAgo * DAY_MS + hour * 3_600_000;
        const steps =
          SEED_RECIPES.find((recipe) => recipe.id === entry.recipeId)?.steps ??
          [];
        const resolvedBy = 'resolvedBy' in entry ? entry.resolvedBy : null;
        const tweak = SEED_NOTES.find((note) => note.id === resolvedBy);
        return kitchenRef
          .collection('notes')
          .doc(entry.id)
          .set({
            ...entry,
            ...getStepAnchor(steps, entry.stepIndex),
            resolvedBy,
            resolvedAt: tweak
              ? today - tweak.daysAgo * DAY_MS + tweak.hour * 3_600_000
              : null,
            createdAt: at,
            updatedAt: at,
          });
      },
    ),
    ...SEED_SHOPPING.map((entry, index) =>
      kitchenRef
        .collection('shoppingItems')
        .doc(entry.id)
        .set({
          ...entry,
          createdAt: createdAt + index,
          updatedAt: createdAt + index,
        }),
    ),
    ...PLANNED_BLUEPRINTS.map((blueprint, index) => {
      const id = `seed-pinch-planned-${index + 1}`;
      return kitchenRef
        .collection('plannedMeals')
        .doc(id)
        .set({
          id,
          date: today + blueprint.day * DAY_MS,
          mealType: blueprint.type,
          name:
            SEED_MEALS.find((meal) => meal.id === blueprint.meal)?.name ?? null,
          sourceMealId: blueprint.meal ?? null,
          items: blueprint.items,
          refIds: Array.from(
            new Set(blueprint.items.map((entry) => entry.refId)),
          ),
          snapshot: blueprint.fixedWithoutPrice
            ? {
                frozenAt: today - 2 * DAY_MS + 9 * 3_600_000,
                costCents: null,
                ...blueprint.fixedWithoutPrice,
              }
            : null,
          createdAt: createdAt + index,
          updatedAt: createdAt + index,
        });
    }),
    ...SEED_OUTSIDE_CHANGES.map(({ minutesAgo, ...change }) =>
      kitchenRef
        .collection('outsideChanges')
        .doc(change.id)
        .set({ ...change, createdAt: context.now - minutesAgo * 60_000 }),
    ),
    ...seedShares.flatMap(({ share, snapshot }) => [
      context.firestore.doc(`apps/pinch/shares/${share.id}`).set(share),
      context.firestore
        .doc(`apps/pinch/shareSnapshots/${snapshot.id}`)
        .set(snapshot),
    ]),
    ...SEED_MEALS.map((meal) =>
      kitchenRef
        .collection('meals')
        .doc(meal.id)
        .set({
          ...meal,
          createdAt:
            createdAt + (SEED_ORDER_HOURS[meal.id]?.created ?? 0) * HOUR_MS,
          updatedAt:
            createdAt + (SEED_ORDER_HOURS[meal.id]?.updated ?? 0) * HOUR_MS,
        }),
    ),
    ...SEED_RECIPES.map((recipe) =>
      kitchenRef
        .collection('recipes')
        .doc(recipe.id)
        .set({
          isArchived: false,
          ...recipe,
          createdAt:
            createdAt + (SEED_ORDER_HOURS[recipe.id]?.created ?? 0) * HOUR_MS,
          updatedAt:
            createdAt + (SEED_ORDER_HOURS[recipe.id]?.updated ?? 0) * HOUR_MS,
        }),
    ),
    ...SEED_PRODUCTS.map((product) =>
      kitchenRef
        .collection('products')
        .doc(product.id)
        .set({ ...product, createdAt, updatedAt: createdAt }),
    ),
    ...SEED_INGREDIENTS.map((ingredient) =>
      kitchenRef
        .collection('ingredients')
        .doc(ingredient.id)
        .set({ ...ingredient, createdAt, updatedAt: createdAt }),
    ),
    context.firestore.doc('featureGates/pinch').set(
      {
        appId: 'pinch',
        gates: {
          pepper: {
            rollout: 'testing',
            alwaysOnUids: Object.values(FIXTURE_USERS).map((user) => user.uid),
            alwaysOffUids: [],
            reason: 'Seeded: every dev account tries Pepper',
            updatedAt: context.now,
          },
        },
      },
      { merge: true },
    ),
  ]);

  return {
    ...EMPTY_SEED_RESULT,
    firestoreDocuments:
      1 +
      SEED_FAMILIES.length +
      SEED_SOURCES.length +
      SEED_COLLECTIONS.length +
      SEED_SHOPPING.length +
      SEED_COOKS.length +
      SEED_CONTAINERS.length +
      SEED_PACKAGES.length +
      SEED_NOTES.length +
      SEED_STEP_NOTES.length +
      SEED_LOOSE_CHANGES.length +
      SEED_DONE_CHANGES.length +
      SEED_IDEAS.length +
      SEED_INGREDIENTS.length +
      SEED_PRODUCTS.length +
      SEED_RECIPES.length +
      CATALOG_STORE_SEEDS.length +
      PLANNED_BLUEPRINTS.length +
      SEED_MEALS.length +
      SEED_OUTSIDE_CHANGES.length +
      seedShares.length * 2 +
      2,
  };
}
