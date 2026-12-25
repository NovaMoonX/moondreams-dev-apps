// Generated from src/apps/pinch/constants.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  ContainerEventKind,
  ContainerPlace,
  Dimension,
  DishCategory,
  IdeaKind,
  IdeaStartMethod,
  KitchenView,
  ListSortKey,
  MealType,
  NoteKind,
  PackageEventKind,
  PackagePlace,
  PepperLook,
  PinchStartTab,
  PinchTab,
  ReminderKind,
  RecipeLinkKind,
  RecipesView,
  RecipeStartMethod,
  ShareKind,
  ShoppingView,
  Unit,
} from './pinchTypes.js';

export const PINCH_TABS: PinchTab[] = [
  'calendar',
  'recipes',
  'kitchen',
  'shopping',
  'settings',
];
export const DEFAULT_PINCH_TAB: PinchStartTab = 'recipes';
export const START_TAB_CHOICES: PinchStartTab[] = [
  'calendar',
  'recipes',
  'kitchen',
  'shopping',
];

/** A stored value that is not one of the choices (a tab added or removed since) reads as the built-in tab. */
export const toStartTab = (value: unknown): PinchStartTab =>
  START_TAB_CHOICES.find((tab) => tab === value) ?? DEFAULT_PINCH_TAB;

export const PINCH_TAB_LABELS: Record<PinchTab, string> = {
  calendar: 'Calendar',
  recipes: 'Recipes',
  kitchen: 'Kitchen',
  shopping: 'Shopping',
  settings: 'Settings',
};

export const UNIT_LABELS: Record<Unit, string> = {
  G: 'g',
  KG: 'kg',
  OZ: 'oz',
  LB: 'lb',
  ML: 'ml',
  L: 'l',
  TSP: 'tsp',
  TBSP: 'tbsp',
  CUP: 'cup',
  FL_OZ: 'fl oz',
  PINCH: 'pinch',
  EACH: 'each',
};

export const NUTRITION_CELLS = [
  { key: 'calories', label: 'Calories', unit: '' },
  { key: 'protein', label: 'Protein', unit: ' g' },
  { key: 'carbs', label: 'Carbs', unit: ' g' },
  { key: 'fat', label: 'Fat', unit: ' g' },
] as const;

export const NUTRITION_METRICS = NUTRITION_CELLS.map((cell) => cell.key);

/** A list gets a search from this many rows. */
export const LIST_SEARCH_THRESHOLD = 8;
/** A section's heading counts its rows only past this many; fewer are counted at a glance. */
export const SECTION_COUNT_THRESHOLD = 10;
/** Shared links shown before "Show N more". */
export const SHARES_FIRST_PAGE = 12;
/** A shared link's address is this path plus the share's id. */
export const SHARE_LINK_PATH = '/pinch/shared/';
export const SHARE_KIND_EMOJIS: Record<ShareKind, string> = {
  RECIPE: '🍲',
  MEAL: '🍽️',
};

export const UNITS: Unit[] = [
  'G',
  'KG',
  'OZ',
  'LB',
  'ML',
  'L',
  'TSP',
  'TBSP',
  'CUP',
  'FL_OZ',
  'PINCH',
  'EACH',
];

export const UNIT_DIMENSION: Record<Unit, Dimension> = {
  G: 'MASS',
  KG: 'MASS',
  OZ: 'MASS',
  LB: 'MASS',
  ML: 'VOLUME',
  L: 'VOLUME',
  TSP: 'VOLUME',
  TBSP: 'VOLUME',
  CUP: 'VOLUME',
  FL_OZ: 'VOLUME',
  PINCH: 'VOLUME',
  EACH: 'COUNT',
};

export const KITCHEN_VIEWS: KitchenView[] = ['yours', 'all'];
export const KITCHEN_VIEW_LABELS: Record<KitchenView, string> = {
  yours: 'Yours',
  all: 'All',
};

export const MAX_NAME_LENGTH = 120;
export const MAX_SOURCE_LABEL_LENGTH = 80;
/** Writes per batch when a source's removal reaches many recipes: under Firestore's 500. */
export const SOURCE_BATCH_SIZE = 400;
/** The recipes filter's two answers that aren't a source; a source id is a UUID, so neither can collide with one. */
export const SOURCE_FILTER_ANY = 'any';
export const SOURCE_FILTER_NONE = 'none';

// Collections: what the person calls a named set of recipes. Every word on screen comes from these two nouns.
export const COLLECTION_NOUN = 'collection';
export const COLLECTION_NOUN_PLURAL = 'collections';
export const COLLECTIONS_TITLE = `${COLLECTION_NOUN_PLURAL.charAt(0).toUpperCase()}${COLLECTION_NOUN_PLURAL.slice(1)}`;
export const MAX_COLLECTION_LABEL_LENGTH = 40;
/** Counted by the client only: the rules cannot count documents. */
export const MAX_COLLECTIONS = 50;
/** The rules' cap on how many collections one recipe names. */
export const MAX_RECIPE_COLLECTIONS = 20;
/** Under Firestore's 500 writes: the action's limit, not the rules'. */
export const COLLECTION_BATCH_SIZE = 200;
/** A collection id is a UUID, so neither can collide with one. */
export const COLLECTION_FILTER_ANY = 'any';
export const COLLECTION_FILTER_NONE = 'none';
export const HIGH_PROTEIN_GRAMS = 25;
export const QUICK_MAX_MINUTES = 30;
export const COLLECTION_SUGGESTION_LABELS = {
  HIGH_PROTEIN: 'High-protein',
  QUICK: 'Quick',
  FREEZER_FRIENDLY: 'Freezer-friendly',
} as const;
export const MAX_SERVING_AMOUNT = 1_000_000;
/** What "1 serving" is for an ingredient with no serving size of its own. */
export const DEFAULT_SERVING = { amount: 100, unit: 'G' } as const;

export const MAX_DISMISSED_NUDGES = 500;
/** The most ingredient names one copy carries. */
/** The longest recipe text the reader takes, and the biggest photo, screenshot or PDF. */
export const MAX_PASTE_CHARS = 20_000;

/** The longest guidance the person can give a reading, and how much of what it changed the form tells back. */
export const MAX_GUIDANCE_CHARS = 300;
export const MAX_GUIDED_ITEMS = 5;
export const MAX_GUIDED_LENGTH = 80;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** How many photos, screenshots or PDFs one reading takes, read together as one recipe. */
export const MAX_RECIPE_FILES = 3;
export const MAX_MEAL_ITEMS = 10;

/** What the slot on the page behind a share link says, by what was shared. */
export const SHARE_BENEFITS_TITLE = 'With an account';

export const SHARE_SLOT_COPY: Record<
  'RECIPE' | 'MEAL',
  {
    eyebrow: string;
    emoji: string;
    ownerLead: string;
    visitorLead: string;
    visitorHint: string;
    addLabel: string;
    addingLabel: string;
    addedHint: string;
    signedOutLead: string;
    signedOutHint: string;
    benefits: { emoji: string; text: string }[];
  }
> = {
  RECIPE: {
    eyebrow: 'Shared recipe',
    emoji: '🍲',
    ownerLead: 'Your shared recipe',
    visitorLead: 'Want this in your recipes?',
    visitorHint: 'Adds your own copy to change, plan and cook.',
    addLabel: 'Add to my recipes',
    addingLabel: 'Adding it to your recipes…',
    addedHint: 'Find it under Recipes in Pinch.',
    signedOutLead: 'Keep this recipe',
    signedOutHint: 'Sign in to add it to your own recipes.',
    benefits: [
      {
        emoji: '📅',
        text: 'Plan it on a day and get a shopping list, with nutrition and cost',
      },
      { emoji: '⏲️', text: 'Cook it step by step, with timers' },
    ],
  },
  MEAL: {
    eyebrow: 'Shared saved meal',
    emoji: '🍽️',
    ownerLead: 'Your shared saved meal',
    visitorLead: 'Want this saved meal?',
    visitorHint: 'Adds your own copy, with the recipes it uses.',
    addLabel: 'Add to my saved meals',
    addingLabel: 'Adding it to your saved meals…',
    addedHint: 'Find it under Saved meals, in Recipes.',
    signedOutLead: 'Keep this saved meal',
    signedOutHint: 'Sign in to add it to your own saved meals.',
    benefits: [
      {
        emoji: '📅',
        text: 'Plan it on a day and get a shopping list, with nutrition and cost',
      },
      { emoji: '⏲️', text: 'Cook its recipes step by step, with timers' },
    ],
  },
};

/** The caps on lines per add and on items are not enforced by the rules. */
export const MAX_SHOPPING_LINES_PER_ADD = 200;
export const SOFT_MAX_SHOPPING_ITEMS = 300;
/** The rules' cap on what one item remembers put it on the list. */
export const MAX_SHOPPING_SOURCES = 60;
export const SHOPPING_GROUP_PAGE_SIZE = 100;
export const SHOPPING_MOVE_DELAY_MS = 1200;
export const SHOPPING_VIEWS: ShoppingView[] = ['toBuy', 'got', 'all'];
export const SHOPPING_VIEW_LABELS: Record<ShoppingView, string> = {
  toBuy: 'To buy',
  got: 'Got it',
  all: 'All',
};
/** The shopping list's sections, in the order a shop is walked. */
export const SHOP_SECTIONS = [
  'produce',
  'meat',
  'dairy',
  'bakery',
  'pantry',
  'spices',
  'snacks',
  'frozen',
  'other',
] as const;
export type ShopSection = (typeof SHOP_SECTIONS)[number];
export const SHOP_SECTION_LABELS: Record<ShopSection, string> = {
  produce: 'Produce',
  meat: 'Meat & fish',
  dairy: 'Dairy & eggs',
  bakery: 'Bakery',
  pantry: 'Pantry',
  spices: 'Spices & oils',
  snacks: 'Snacks & drinks',
  frozen: 'Frozen',
  other: 'Other',
};
/** Where each catalog family is found in a shop; a family not listed, the person's own included, is Other. */
export const SHOP_SECTION_BY_FAMILY: Partial<Record<string, ShopSection>> = {
  'cat-fam-onion': 'produce',
  'cat-fam-pepper': 'produce',
  'cat-fam-tomato': 'produce',
  'cat-fam-potato': 'produce',
  'cat-fam-vegetables': 'produce',
  'cat-fam-greens': 'produce',
  'cat-fam-fruit': 'produce',
  'cat-fam-citrus': 'produce',
  'cat-fam-berries': 'produce',
  'cat-fam-herbs': 'produce',
  'cat-fam-soy': 'produce',
  'cat-fam-chicken': 'meat',
  'cat-fam-beef': 'meat',
  'cat-fam-pork': 'meat',
  'cat-fam-turkey': 'meat',
  'cat-fam-lamb': 'meat',
  'cat-fam-fish': 'meat',
  'cat-fam-shellfish': 'meat',
  'cat-fam-eggs': 'dairy',
  'cat-fam-milk': 'dairy',
  'cat-fam-cheese': 'dairy',
  'cat-fam-yogurt': 'dairy',
  'cat-fam-butter': 'dairy',
  'cat-fam-bread': 'bakery',
  'cat-fam-rice': 'pantry',
  'cat-fam-grains': 'pantry',
  'cat-fam-pasta': 'pantry',
  'cat-fam-flour': 'pantry',
  'cat-fam-baking': 'pantry',
  'cat-fam-sugar': 'pantry',
  'cat-fam-beans': 'pantry',
  'cat-fam-broth': 'pantry',
  'cat-fam-pickles': 'pantry',
  'cat-fam-sauces': 'pantry',
  'cat-fam-nuts': 'pantry',
  'cat-fam-seeds': 'pantry',
  'cat-fam-spices': 'spices',
  'cat-fam-oil': 'spices',
  'cat-fam-vinegar': 'spices',
  'cat-fam-snacks': 'snacks',
  'cat-fam-drinks': 'snacks',
};
/** Catalog ingredients shelved away from their family: a can of tomatoes sits in the pantry, ice cream in the freezer. */
export const SHOP_SECTION_BY_INGREDIENT: Partial<Record<string, ShopSection>> =
  {
    'cat-fresh-ginger': 'produce',
    'cat-canned-diced-tomatoes': 'pantry',
    'cat-crushed-tomatoes': 'pantry',
    'cat-tomato-sauce': 'pantry',
    'cat-tomato-paste': 'pantry',
    'cat-marinara-sauce': 'pantry',
    'cat-sun-dried-tomatoes': 'pantry',
    'cat-pumpkin-puree': 'pantry',
    'cat-raisins': 'pantry',
    'cat-dates': 'pantry',
    'cat-dried-cranberries': 'pantry',
    'cat-shredded-coconut': 'pantry',
    'cat-canned-tuna': 'pantry',
    'cat-sardines': 'pantry',
    'cat-coconut-milk': 'pantry',
    'cat-evaporated-milk': 'pantry',
    'cat-vanilla-ice-cream': 'frozen',
  };
/** Staples outside Spices & oils that an add sheet also leaves unticked. */
export const USUALLY_AT_HOME_IDS: readonly string[] = ['cat-water'];
/** Below this many rows the list is one run in shop order, with no section dividers. */
export const SHOP_SECTION_DIVIDER_MIN_ROWS = 8;

export const SHOPPING_ADD_MODES = ['one', 'plan'] as const;
export type ShoppingAddMode = (typeof SHOPPING_ADD_MODES)[number];
export const SHOPPING_ADD_MODE_LABELS: Record<ShoppingAddMode, string> = {
  one: 'One thing',
  plan: 'From your plan',
};
/** A chunk reads then deletes each item, two operations apiece, under Firestore's 500 per transaction. */
export const SHOPPING_BATCH_SIZE = 250;
export const MAX_SHOPPING_AMOUNT = 1_000_000;

export const MAX_IDEA_TITLE_LENGTH = 120;
export const MAX_IDEA_NOTE_LENGTH = 1000;
export const MAX_IDEA_URL_LENGTH = 2000;
export const MAX_IDEA_SITE_NAME_LENGTH = 120;
/** The most ideas the list takes before asking to delete one: the action and the screens, not the rules. */
export const SOFT_MAX_IDEAS = 200;
export const IDEA_LOOKUP_TIMEOUT_MS = 6000;
export const IDEA_KIND_EMOJIS: Record<IdeaKind, string> = {
  LINK: '🔗',
  PHOTO: '📷',
  TEXT: '📝',
};

export const IDEA_START_METHODS: {
  id: IdeaStartMethod;
  emoji: string;
  title: string;
  description: string;
}[] = [
  {
    id: 'link',
    emoji: IDEA_KIND_EMOJIS.LINK,
    title: 'From a link',
    description: 'Paste a recipe page or video you like',
  },
  {
    id: 'photo',
    emoji: IDEA_KIND_EMOJIS.PHOTO,
    title: 'From a photo',
    description: 'A picture or screenshot of a dish or recipe',
  },
  {
    id: 'text',
    emoji: IDEA_KIND_EMOJIS.TEXT,
    title: 'Jot it down',
    description: 'Just a few words',
  },
];

export const RECIPE_START_METHODS: {
  id: RecipeStartMethod;
  emoji: string;
  title: string;
  description: string;
}[] = [
  {
    id: 'text',
    emoji: '📝',
    title: 'From text',
    description: 'Paste a recipe, say from a chat',
  },
  {
    id: 'file',
    emoji: '📎',
    title: 'From a file',
    description: 'A photo, screenshot or PDF',
  },
  {
    id: 'link',
    emoji: '🔗',
    title: 'From a link',
    description: 'A recipe page or a YouTube video',
  },
  {
    id: 'manual',
    emoji: '✍️',
    title: 'Write it yourself',
    description: 'Start with a blank recipe',
  },
];

/** Not a way to make the recipe now, so it follows the list of ways as a quiet row. */
export const KEEP_AS_IDEA_METHOD = {
  id: 'idea',
  emoji: '💡',
  title: 'Keep it as an idea',
  description: 'Save a link, a photo or a few words for later',
};
/** Months loaded on each side of the window's centre: enough that paging a month or a few weeks seldom restarts the listener. */
export const MONTH_WINDOW_PADDING = 2;

export const MEAL_TYPES: MealType[] = [
  'BREAKFAST',
  'LUNCH',
  'DINNER',
  'SNACK',
  'DESSERT',
  'DRINK',
];
/** The order a month cell shows its meals in, so dinner, the meal most people plan, is never the one behind "+N"; drawers and Week keep meal-time order. */
export const MONTH_CELL_MEAL_ORDER: MealType[] = [
  'DINNER',
  'LUNCH',
  'BREAKFAST',
  'SNACK',
  'DESSERT',
  'DRINK',
];
export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
  SNACK: 'Snack',
  DESSERT: 'Dessert',
  DRINK: 'Drink',
};
export const MEAL_TYPE_EMOJIS: Record<MealType, string> = {
  BREAKFAST: '🍳',
  LUNCH: '🥪',
  DINNER: '🍝',
  SNACK: '🍿',
  DESSERT: '🍰',
  DRINK: '🥤',
};

/** What kind of dish a recipe or saved meal is, in the order the pickers and the filter list them. The rules repeat the values. */
export const DISH_CATEGORIES: readonly {
  value: DishCategory;
  label: string;
  emoji: string;
}[] = [
  { value: 'BREAKFAST', label: 'Breakfast', emoji: '🍳' },
  { value: 'MAIN', label: 'Main dishes', emoji: '🍗' },
  { value: 'SIDE', label: 'Sides', emoji: '🥦' },
  { value: 'SOUP_SALAD', label: 'Soups & salads', emoji: '🥗' },
  { value: 'SNACK', label: 'Snacks', emoji: '🍿' },
  { value: 'DESSERT', label: 'Desserts', emoji: '🍰' },
  { value: 'BAKING', label: 'Baking', emoji: '🥖' },
  { value: 'DRINK', label: 'Drinks', emoji: '🥤' },
  { value: 'SAUCE', label: 'Sauces & dips', emoji: '🫙' },
];
export const CATEGORY_TITLE = 'Category';
/** The filter's two answers that aren't a category. */
export const CATEGORY_FILTER_ANY = 'any';
export const CATEGORY_FILTER_NONE = 'none';

export const LIST_SORT_OPTIONS: readonly {
  value: ListSortKey;
  label: string;
  emoji: string;
}[] = [
  { value: 'default', label: 'Default', emoji: '📋' },
  { value: 'created', label: 'Date created', emoji: '🆕' },
  { value: 'edited', label: 'Last edited', emoji: '✏️' },
  { value: 'alpha', label: 'Name', emoji: '🔤' },
];
/** Each sort's two directions, the first being the one it starts in; the default order has none. */
export const LIST_SORT_ORDER_LABELS: Record<
  Exclude<ListSortKey, 'default'>,
  readonly [string, string]
> = {
  created: ['Newest first', 'Oldest first'],
  edited: ['Latest first', 'Earliest first'],
  alpha: ['A to Z', 'Z to A'],
};

export const MAX_PRICE_CENTS = 100_000_000;

export const MAX_RECIPE_INGREDIENTS = 60;
export const MAX_RECIPE_STEPS = 60;
export const MAX_RECIPE_TITLE_LENGTH = 200;
export const MAX_RECIPE_DESCRIPTION_LENGTH = 2000;
export const MAX_STEP_LENGTH = 2000;
export const MAX_NOTE_LENGTH = 200;
export const MAX_AMOUNT_TEXT_LENGTH = 40;
export const MAX_PEPPER_ASK_LENGTH = 500;
export const MAX_PEPPER_REPLY_LENGTH = 140;
export const MAX_PEPPER_ROUNDS = 12;
export const MAX_SHOPPING_NOTE_LENGTH = 300;
/** The client's cap on the heading a recipe line sits under ("For the sauce"); the rules don't check a line's fields. */
export const MAX_INGREDIENT_GROUP_LENGTH = 40;
/** The client's cap on a steps section's name ("Cook the chicken"); the rules don't check it. */
export const MAX_STEP_SECTION_LENGTH = 40;
export const MAX_MINUTES = 100_000;
/** The cap the rules enforce. */
export const MAX_CARE_DAYS = 365;
export const CARE_DAYS_PER_MONTH = 30;
export const CARE_DAYS_PER_WEEK = 7;
export const MAX_CARE_REHEAT_LENGTH = 300;
export const MAX_CARE_TIP_LENGTH = 300;
/** A web cover is kept as an address; the rules refuse a longer one. */
export const MAX_COVER_URL_LENGTH = 2000;
export const PHOTO_QUERY_MIN_TITLE_LENGTH = 3;
export const PHOTO_QUERY_MAX_TITLE_LENGTH = 70;
export const PHOTO_QUERY_MAX_WORDS_LENGTH = 80;
export const PHOTO_RESULT_COUNT = 6;
/** The callable gives up at 10 seconds; the app waits a little longer than that for its answer. */
export const PHOTO_LOOKUP_TIMEOUT_MS = 14_000;
export const PHOTO_PROBE_TIMEOUT_MS = 8000;
/** A source's picture narrower than this isn't used as a cover: it is a stand-in (YouTube answers a missing large thumbnail with a 120 px one) or too small to fill a recipe's header. */
export const MIN_COVER_WIDTH = 200;

/** The most links one recipe holds, the how-to video included: the rules check the count, the client shapes each link. */
export const MAX_RECIPE_LINKS = 8;
export const MAX_LINK_LABEL_LENGTH = 40;
export const MAX_LINK_URL_LENGTH = 2000;
export const RECIPE_LINK_LABELS: Record<RecipeLinkKind, string> = {
  HOW_TO: 'How-to video',
  ARTICLE: 'Article',
  ORIGINAL: 'Original recipe',
  TECHNIQUE: 'Technique',
  OTHER: 'Link',
};
export const RECIPE_LINK_EMOJIS: Record<RecipeLinkKind, string> = {
  HOW_TO: '🎬',
  ARTICLE: '📰',
  ORIGINAL: '📖',
  TECHNIQUE: '🔪',
  OTHER: '🔗',
};
/** The default labels a link beside the how-to video can pick; a link with none picked is a plain "Link". */
export const RECIPE_LINK_KIND_OPTIONS = [
  { value: 'ARTICLE', label: RECIPE_LINK_LABELS.ARTICLE },
  { value: 'ORIGINAL', label: RECIPE_LINK_LABELS.ORIGINAL },
  { value: 'TECHNIQUE', label: RECIPE_LINK_LABELS.TECHNIQUE },
] as const;

export const RECIPES_VIEWS: RecipesView[] = ['recipes', 'meals', 'ideas'];
export const RECIPES_VIEW_LABELS: Record<RecipesView, string> = {
  recipes: 'Recipes',
  meals: 'Saved meals',
  ideas: 'Ideas',
};
/** The Recipes header's add button for each view: one pattern, naming what it makes. */
export const RECIPES_VIEW_NEW_LABELS: Record<RecipesView, string> = {
  recipes: 'New recipe',
  meals: 'New saved meal',
  ideas: 'New idea',
};

/** Grams for a mass unit, millilitres for a volume unit, 1 for a count. */
export const UNIT_TO_BASE: Record<Unit, number> = {
  G: 1,
  KG: 1000,
  OZ: 28.3495,
  LB: 453.592,
  ML: 1,
  L: 1000,
  TSP: 4.92892,
  TBSP: 14.7868,
  CUP: 236.588,
  FL_OZ: 29.5735,
  PINCH: 0.308,
  EACH: 1,
};

export const CALENDAR_VIEWS = ['month', 'week'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];
/** Month from `lg` up, where the grid has room for meal names; Week, starting today, on anything narrower. */
export const DEFAULT_CALENDAR_VIEW: Record<'wide' | 'narrow', CalendarView> = {
  wide: 'month',
  narrow: 'week',
};
export const CALENDAR_VIEW_LABELS: Record<CalendarView, string> = {
  month: 'Month',
  week: 'Week',
};
/** Fewer fully priced meals than this say too little for an average, so the Calendar shows none. */
export const MIN_FULLY_PRICED_MEALS = 3;

/** The meal type's colour tokens from `pinch.css`: the solid for an edge or a dot, the soft tint for a chip or a pill. */
export const MEAL_TYPE_COLORS: Record<
  MealType,
  { solid: string; soft: string }
> = {
  BREAKFAST: {
    solid: 'var(--pinch-meal-breakfast)',
    soft: 'var(--pinch-meal-breakfast-soft)',
  },
  LUNCH: {
    solid: 'var(--pinch-meal-lunch)',
    soft: 'var(--pinch-meal-lunch-soft)',
  },
  DINNER: {
    solid: 'var(--pinch-meal-dinner)',
    soft: 'var(--pinch-meal-dinner-soft)',
  },
  SNACK: {
    solid: 'var(--pinch-meal-snack)',
    soft: 'var(--pinch-meal-snack-soft)',
  },
  DESSERT: {
    solid: 'var(--pinch-meal-dessert)',
    soft: 'var(--pinch-meal-dessert-soft)',
  },
  DRINK: {
    solid: 'var(--pinch-meal-drink)',
    soft: 'var(--pinch-meal-drink-soft)',
  },
};

export const INGREDIENT_PRICE_FILTER_OPTIONS = [
  { value: 'any', label: 'Any' },
  { value: 'needs', label: 'Needs a price', emoji: '🏷️' },
  { value: 'has', label: 'Has a price', emoji: '💰' },
] as const;

export const INGREDIENT_FLAG_OPTIONS = [
  { value: 'noNutrition', label: 'Missing nutrition', emoji: '📊' },
  { value: 'custom', label: 'Custom only', emoji: '🧑‍🍳' },
] as const;

export const PRODUCT_SORT_OPTIONS = [
  { value: 'store', label: 'By store', emoji: '🏪' },
  { value: 'ingredient', label: 'By ingredient', emoji: '🔤' },
  { value: 'price', label: 'By price', emoji: '💰' },
  { value: 'newest', label: 'By date added', emoji: '🆕' },
] as const;

/** Each product sort's two directions, the first being the one it starts in. */
export const PRODUCT_SORT_ORDER_LABELS = {
  store: ['A to Z', 'Z to A'],
  ingredient: ['A to Z', 'Z to A'],
  price: ['Lowest first', 'Highest first'],
  newest: ['Newest first', 'Oldest first'],
} as const;

export const PRODUCT_DEFAULT_FILTER_OPTIONS = [
  { value: 'any', label: 'Any' },
  { value: 'default', label: 'Default only', emoji: '⭐' },
  { value: 'other', label: 'Not the default' },
] as const;

/** Rows a long list draws before "Show more". */
export const LIST_PAGE_SIZE = 60;

/** The most one nutrition value can be, per 100 g: the same cap the rules enforce. */
export const MAX_NUTRITION_VALUE = 100_000;

/** What a typed nutrition label is "per" in the ingredient form. */
export const NUTRITION_ENTRY_UNITS = [
  { value: 'G', label: 'g' },
  { value: 'OZ', label: 'oz' },
  { value: 'SERVING', label: 'serving' },
] as const;

/** What an ingredient's calories and macros are shown per: its serving, or 100 g. */
export const NUTRITION_BASIS_OPTIONS = [
  { value: 'SERVING', label: 'Per serving' },
  { value: 'PER_100G', label: 'Per 100 g' },
] as const;

/** Live timers for the whole session, a dish's and a kitchen timer's together. */
export const MAX_COOK_TIMERS = 10;
export const MAX_COOK_DISHES = 6;
export const COOK_DISH_CAP_LINE = 'Six dishes is the most at once.';
/** An undismissed Time's up buzzes and beeps again this often, up to five more times. */
export const ALERT_REPEAT_MS = 60_000;
export const MAX_ALERT_REPEATS = 5;
/** A step offers a timer card for each of the first four times it mentions. */
export const MAX_STEP_TIMERS = 4;
/** A kitchen timer is a timer the person names themselves, for something no step mentions. */
export const MAX_KITCHEN_TIMER_NAME = 40;
export const KITCHEN_TIMER_NAME = 'Timer';
export const MAX_KITCHEN_TIMER_SECONDS = 24 * 3600;
export const KITCHEN_TIMER_MINUTES = [1, 3, 5, 10, 15, 30] as const;
export const COOK_CHOICE_MS = 20_000;
export const TIMER_EXTEND_MINUTES = [1, 5] as const;
/** The timer view lists this many other timers and folds the rest behind one row that opens the Timers screen, once more than three would hide. */
export const OTHER_TIMER_ROWS = 3;

export const MIN_COOK_SERVINGS = 0.5;
export const MAX_COOK_SERVINGS = 1000;

export const MAX_COOKED_SERVINGS = 1000;
export const COOK_RATING_STEP = 0.5;
/** The most cooks one recipe's history takes before asking to delete one: the action and the screens, not the rules. */
export const SOFT_MAX_COOKS_PER_RECIPE = 500;

export const MAX_COOK_PHOTOS = 3;
/** The longest a cook can say it took, typed or timed: a two-day braise fits, a cooking screen left open for a week does not. */
export const MAX_COOK_DURATION_HOURS = 99;
/** Under Firestore's 500 writes per batch. */
export const COOK_BATCH_SIZE = 400;
export const COOK_HISTORY_FIRST_PAGE = 8;
export const COOK_HISTORY_PAGE_SIZE = 50;

export const MAX_RECIPE_NOTE_LENGTH = 2000;

/** The kinds a person writes (a TWEAK is written by saving the recipe), in the order they show on a step: advice for the dish first, then a change they plan, then their own notes. */
export const WRITTEN_NOTE_KINDS = ['TIP', 'CHANGE', 'NOTE'] as const;

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  TIP: 'Tip',
  CHANGE: 'Change',
  NOTE: 'Note',
  TWEAK: 'Change',
};

export const NOTE_KIND_EMOJIS: Record<NoteKind, string> = {
  TIP: '💡',
  CHANGE: '✏️',
  NOTE: '🗒️',
  TWEAK: '✏️',
};

/** What each kind is for, said under its pill. */
export const NOTE_KIND_HINTS: Record<
  (typeof WRITTEN_NOTE_KINDS)[number],
  string
> = {
  TIP: 'Advice for making it, any time you cook it.',
  CHANGE:
    'A change to make to the recipe. It stays planned until you update the recipe.',
  NOTE: 'Something you noticed, for next time.',
};

/** The label and example under the words box for each kind. */
export const NOTE_TEXT_COPY: Record<
  NoteKind,
  { label: string; placeholder: string }
> = {
  TIP: { label: 'Your tip', placeholder: "Don't overcrowd the pan" },
  CHANGE: { label: 'What to change', placeholder: 'Use 4 cloves of garlic' },
  NOTE: {
    label: 'Your note',
    placeholder: 'Less vinegar next time, the sauce was ready early',
  },
  TWEAK: { label: 'Why you changed it', placeholder: 'Optional' },
};

/** Starting phrases under a change's reason. */
export const NOTE_REASON_CHOICES = [
  'Tasted better',
  'Too much',
  'Not enough',
  'Easier this way',
] as const;

/** The most a spoken tip, note or change takes, cut at a word. */
export const MAX_COOK_DICTATION_CHARS = 400;

/** How many words of a step an entry keeps, so it finds its step again after steps move. */
export const NOTE_STEP_ANCHOR_LENGTH = 80;
/** Past this many spoken characters an entry is read in part, so a long note never holds the kitchen up. */
export const MAX_SPOKEN_NOTE_CHARS = 400;
/** A tweak's lines, the "and N more" one included: the cap the rules enforce. */
export const MAX_TWEAK_CHANGES = 8;
export const MAX_TWEAK_CHANGE_LENGTH = 200;
/** The most notes one recipe's journal takes before asking to delete one: the action and the screens, not the rules. */
export const SOFT_MAX_RECIPE_NOTES = 300;
/** The most recipes and planned meals an outside assistant's change can take a kitchen to: counted by the server only; the rules and the screens do not count documents. */
export const SOFT_MAX_RECIPES = 2000;
export const SOFT_MAX_PLANNED_MEALS = 3000;
/** Under Firestore's 500 writes per batch. */
export const RECIPE_NOTE_BATCH_SIZE = 400;
export const RECIPE_NOTES_FIRST_PAGE = 5;
export const RECIPE_NOTES_PAGE_SIZE = 50;
/** How many of a recipe's latest cooks the note sheet offers as answers. */
export const NOTE_COOK_CHOICES = 4;
/** How long after a cook an entry with no cook is taken to be about it, for the cook's page's offer to link it. */
export const COOK_LINK_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many recent edits "Mark done" offers as the one that took care of a change. */
export const RESOLVE_EDIT_CHOICES = 5;
/** The most meals one day can have priced again in the one transaction that does it, under Firestore's 500 writes: the action's limit, not the rules'. */
export const MAX_REPRICE_MEALS = 400;

export const CONTAINER_PLACES: ContainerPlace[] = ['FRIDGE', 'FREEZER'];
export const CONTAINER_PLACE_LABELS: Record<ContainerPlace, string> = {
  FRIDGE: 'Fridge',
  FREEZER: 'Freezer',
};
export const CONTAINER_PLACE_EMOJIS: Record<ContainerPlace, string> = {
  FRIDGE: '🧊',
  FREEZER: '❄️',
};
export const CONTAINER_PLACE_OPTIONS = CONTAINER_PLACES.map((place) => ({
  value: place,
  label: CONTAINER_PLACE_LABELS[place],
  emoji: CONTAINER_PLACE_EMOJIS[place],
}));
export const CONTAINER_EMOJI = '🍱';
export const CONTAINER_FINISH_EMOJIS: Record<'EAT' | 'TOSS' | 'CLEAR', string> =
  { EAT: '🍽️', TOSS: '🗑️', CLEAR: '🧹' };
export const CONTAINER_EVENT_KINDS: ContainerEventKind[] = [
  'MADE',
  'FRIDGE',
  'FREEZE',
  'THAW',
  'EAT',
  'TOSS',
  'CLEAR',
  'EDIT',
];
export const MAX_CONTAINER_SERVINGS = 100;
export const MAX_CONTAINERS_PER_PUT_AWAY = 20;
/** Set by the rules evaluator's budget of 1,000 expressions a request, not only by the length check: ten events with servings and place each pass; ten that also carry a note can fail. */
export const MAX_CONTAINER_HISTORY = 10;
export const MAX_CONTAINER_NOTE_LENGTH = 80;
export const MAX_CONTAINER_TITLE_LENGTH = 120;
// 2000-01-01 and 2100-01-01, UTC midnight: the bounds the rules take.
export const MIN_EAT_BY_DATE = 946_684_800_000;
export const MAX_EAT_BY_DATE = 4_102_444_800_000;
export const CONTAINER_FRIDGE_DAYS = 3;
export const CONTAINER_FREEZER_DAYS = 90;
export const CONTAINER_THAWED_DAYS = 2;
/** Due today or tomorrow: a wider window tints most of a box's life and stops meaning "eat it now". */
export const CONTAINER_EAT_SOON_DAYS = 1;
/** A freezer row names its eat-by only once it is this close, or past; before that it says when it was frozen. */
export const CONTAINER_FREEZER_DATE_DAYS = 7;
/** Where a freezer date starts for a recipe that doesn't freeze well, when the person's own usual time is longer. */
export const CONTAINER_POOR_FREEZE_DAYS = 30;

export const BULK_MEAL_SERVINGS = 5;
export const CONTAINER_SITTING_SERVINGS = 2;
/** Counted by the client only; the rules do not count documents. */
export const SOFT_MAX_CONTAINERS = 500;
export const CONTAINER_LIST_PAGE_SIZE = 20;
export const CONTAINER_FINISHED_PAGE_SIZE = 25;
export const CONTAINER_QUERY_LIMIT = 200;
/** Containers one transaction of a clear-out or its Undo re-reads and writes, under Firestore's 500: the action's limit, not the rules'. */
export const CONTAINER_CLEAR_CHUNK_SIZE = 200;

/** The days a new box starts with when the person has chosen none: Settings changes these two for them. */
export const FRIDGE_DAYS_RANGE = { min: 1, max: 14 } as const;
export const FREEZER_DAYS_RANGE = { min: 7, max: 365 } as const;
export const FRIDGE_DAY_CHOICES = [2, 3, 4, 5, 7];
export const FREEZER_DAY_CHOICES = [14, 30, 60, 90, 180, 365];
/** The custom stepper for the freezer moves a week at a time, since a year of single days is 275 taps. */
export const FREEZER_STEP_DAYS = 7;
/** Most food-safety guidance says three to four days for cooked leftovers in the fridge, so the note under Settings starts above this. */
export const FRIDGE_GUIDANCE_DAYS = 4;

export const PACKAGE_PLACES: PackagePlace[] = ['PANTRY', 'FRIDGE', 'FREEZER'];
export const PACKAGE_PLACE_LABELS: Record<PackagePlace, string> = {
  PANTRY: 'Pantry',
  FRIDGE: 'Fridge',
  FREEZER: 'Freezer',
};
export const PACKAGE_PLACE_EMOJIS: Record<PackagePlace, string> = {
  PANTRY: '🥫',
  FRIDGE: '🧊',
  FREEZER: '❄️',
};
export const PACKAGE_PLACE_OPTIONS = PACKAGE_PLACES.map((place) => ({
  value: place,
  label: PACKAGE_PLACE_LABELS[place],
  emoji: PACKAGE_PLACE_EMOJIS[place],
}));
export const PACKAGE_EVENT_KINDS: PackageEventKind[] = [
  'ADDED',
  'USED',
  'MOVED',
  'TOSSED',
  'EDITED',
];
/** Set by the rules evaluator's budget, like a box's history. */
export const MAX_PACKAGE_HISTORY = 10;
export const MAX_PACKAGE_NOTE_LENGTH = 80;
export const MAX_PACKAGE_AMOUNT = 1_000_000;
/** Counted by the client only; the rules do not count documents. */
export const SOFT_MAX_PACKAGES = 500;
export const PACKAGE_LIST_PAGE_SIZE = 20;
/** Past this many ingredients the short intro goes and the list splits into what needs a look and the rest. */
export const PANTRY_INTRO_MAX_INGREDIENTS = 4;
export const PANTRY_SPLIT_MIN_ROWS = 8;
/** The most packages an ingredient's list draws before its "Show more". */
export const PACKAGE_ROWS_PAGE_SIZE = 8;
/** The quick answers to "when does it expire?": days from today. The two other answers, a date picked by hand and no date, aren't a number of days. */
export const PACKAGE_DATE_CHOICES = [
  { value: 'DAYS_3', days: 3, label: '3 days' },
  { value: 'WEEK_1', days: 7, label: '1 week' },
  { value: 'MONTH_1', days: 30, label: '1 month' },
] as const;

export const LEAD_DAYS_CHOICES = [1, 2, 3];
export const DEFAULT_LEAD_DAYS = 1;
export const DEFAULT_REMINDER_HOUR = 9;

/** Reminder kinds in the order Settings lists them; a new kind is a row here, a key on `PinchReminderSettings` and a source in the digest function. */
export const REMINDER_KINDS: {
  key: ReminderKind;
  emoji: string;
  title: string;
  description: string;
}[] = [
  {
    key: 'eatSoon',
    emoji: '🍱',
    title: 'Food to eat soon or past its date',
    description:
      'One notification in the morning that names what is due. The dish names show on your lock screen.',
  },
  {
    key: 'expiring',
    emoji: '🥫',
    title: 'Ingredients about to expire',
    description:
      'The same morning notification also names the ingredients in your pantry that are past their date or about to be. Their names show on your lock screen.',
  },
  {
    key: 'timers',
    emoji: '⏲️',
    title: 'Timers when the screen is off',
    description:
      'A push when a cooking timer ends, even if you switched apps. It can’t reach a phone that is offline.',
  },
];

/** A timer's push goes out this long after its end, so a page that is awake can cancel it first and ring on its own. */
export const TIMER_PUSH_GRACE_MS = 3000;

/** Pepper's looks in the order the picker shows them, each with its name. A stored value that is not one of them (a look removed since) reads as the default. */
export const PEPPER_LOOKS: { value: PepperLook; label: string }[] = [
  { value: 'CALM', label: 'Calm eyes' },
  { value: 'BRIGHT', label: 'Bright eyes' },
  { value: 'WARM', label: 'Warm smile' },
  { value: 'BROWS', label: 'Soft brows' },
  { value: 'LINE', label: 'Line mark' },
  { value: 'GLANCE', label: 'Knowing glance' },
  { value: 'ORB', label: 'Just the orb' },
];
export const DEFAULT_PEPPER_LOOK: PepperLook = 'CALM';
export const toPepperLook = (value: unknown): PepperLook =>
  PEPPER_LOOKS.find((look) => look.value === value)?.value ??
  DEFAULT_PEPPER_LOOK;

/** What wakes cooking voice, as shown, with the ways a recognizer writes it and the greetings people use for a name, in one place. Matching is only at the start of what was heard, so a step that says "pepper" or "a pepper mill" never wakes it. */
export const COOK_WAKE_PHRASE = 'Hey Pepper';
export const COOK_WAKE_SPELLINGS = [
  'hey pepper',
  'hay pepper',
  'heypepper',
  'hey peper',
  'hey paper',
  'hay paper',
  'heypaper',
  'hey papper',
  'hey peppa',
  'hey pepa',
  'oh pepper',
  'okay pepper',
  'ok pepper',
  'hi pepper',
  'hello pepper',
  'yo pepper',
];
/** How long a command window stays open after the last thing it understood. */
export const COOK_WINDOW_MS = 10_000;
/** Waiting turns itself off after this long without activity (a step change or anything the app handled), not counting the time a timer runs or the grace after one rings. */
export const COOK_WAKE_IDLE_MS = 20 * 60_000;
/** The wait stays paused this long after a timer rings, so the person tending it is not cut off. */
export const COOK_WAKE_TIMER_GRACE_MS = 2 * 60_000;
/** A window stays open at least this long after the last words heard while someone is still talking. */
export const COOK_TALKING_HOLD_MS = 2_000;
/** The most that hold adds past the window's own end, so endless room noise never keeps it open. */
export const COOK_TALKING_HOLD_MAX_MS = 8_000;
/** A cloud turn waits this long through a pause mid-question, since the service itself says when a turn ends. */
export const COOK_CLOUD_PAUSE_MS = 5_000;
/** "Keep listening" runs to a fixed deadline; commands don't extend it. */
export const COOK_LOCK_MS = 15 * 60_000;

export const SHARE_ID_LENGTH = 26;
/** The most links one person holds at once; the server counts them. */
export const MAX_PINCH_SHARES = 30;
/** The most recipes a shared meal carries: a saved meal holds at most `MAX_MEAL_ITEMS`. */
export const MAX_SHARED_MEAL_RECIPES = MAX_MEAL_ITEMS;
/** The most ingredient lines a shared meal carries across its recipes, so adding it stays one batch of fewer than 500 writes. */
export const MAX_SHARED_MEAL_LINES = 300;
/** The most tips (and, separately, notes) one shared recipe carries, and the longest one, matching the Function's own caps. */
export const MAX_SHARED_TIPS = 30;
export const MAX_SHARED_TIP_LENGTH = 2000;
export const MAX_SHARED_NOTES = 30;
export const MAX_SHARED_NOTE_LENGTH = 2000;
/** The most tips one add brings across all its recipes, so the add stays one batch under Firestore's 500 writes. */
export const MAX_IMPORTED_TIPS = 150;

/** What an assistant's changes are kept for, in days. */
export const OUTSIDE_CHANGES_DAYS = 30;

export const OUTSIDE_CHANGES_WORDS = {
  title: 'Done for you',
  summary: (count: number) =>
    count === 1
      ? 'An assistant changed something in your kitchen'
      : `Your assistants made ${count} changes in your kitchen`,
  view: 'View',
  empty: 'Nothing done for you yet',
  emptyBody:
    'When an assistant you connected to Helm changes your recipes, meal plan or shopping list, it shows here for 30 days, with a way to undo it.',
  undo: 'Undo',
  undoneAgo: (ago: string) => `Taken back ${ago}`,
  undoneNotice: (ago: string) => `Taken back ${ago}`,
  undoFailed: "That wasn't taken back. Nothing was changed.",
  today: 'Today',
  yesterday: 'Yesterday',
  buttonLabel: 'Done for you',
  recipeUpdated: (title: string) => `Changed ${title}`,
  recipeAdded: (title: string) => `Added ${title}`,
  mealPlanned: (title: string) => `Planned ${title}`,
  shoppingAdded: (title: string) => `Added ${title} to your list`,
  ideaSaved: (title: string) => `Saved ${title} as an idea`,
  nutritionFilled: (title: string) => `Filled in nutrition for ${title}`,
  tipsAdded: (title: string) => `Added tips to ${title}`,
  undoTipsAdded: (count: number) =>
    count === 1 ? 'Undo and remove the tip' : 'Undo and remove the tips',
  tipCount: (count: number) => `${count} tips`,
  tipsChangedAfter:
    "A tip was changed or removed after this, so it can't be taken back here.",
  undoIdeaSaved: 'Undo and remove the idea',
  undoNutritionFilled: 'Undo and take the nutrition off',
  ideaChangedAfter:
    "The idea was changed after this, so it can't be taken back here.",
  nutritionChangedAfter:
    "The nutrition was changed after this, so it can't be taken back here.",
  openIdea: 'Open the idea',
  openIdeaSub: 'See it as it is now',
  ideaGone: 'That idea is no longer in your kitchen.',
  openIngredient: 'Open the ingredient',
  openIngredientSub: 'See it as it is now',
  ingredientGone: 'That ingredient is no longer in your kitchen.',
  undoRecipeUpdated: 'Undo and put the recipe back',
  undoRecipeAdded: 'Undo and remove the recipe',
  undoRecipeAddedWithNew: (count: number) =>
    `Undo and remove the recipe and its new ${count === 1 ? 'ingredient' : 'ingredients'}`,
  undoRecipeUpdatedWithNew: (count: number) =>
    `Undo, put the recipe back and remove its new ${count === 1 ? 'ingredient' : 'ingredients'}`,
  undoShoppingAddedWithNew:
    'Undo, take it off your list and remove the new ingredient',
  newIngredientKept:
    'A new ingredient stays in your kitchen if something else uses it by then.',
  undoMealPlanned: 'Undo and take it off the calendar',
  undoShoppingAdded: 'Undo and take it off your list',
  undoShoppingMerged: 'Undo and take off what was added',
  recipeChangedAfter:
    "The recipe was changed after this, so it can't be taken back here.",
  openRecipe: 'Open the recipe',
  openRecipeSub: 'See it as it is now',
  recipeGone: 'That recipe is no longer in your kitchen.',
  openShopping: 'Open your shopping list',
  openShoppingSub: 'See what is on it now',
} as const;
