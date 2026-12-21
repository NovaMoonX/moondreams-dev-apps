// Generated from src/apps/pinch/utils/categories.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  CATEGORY_FILTER_ANY,
  CATEGORY_FILTER_NONE,
  DISH_CATEGORIES,
} from './pinchConstants.js';
import type { DishCategory } from './pinchTypes.js';

/** A recipe or saved meal written before categories has no key. */
interface HasCategories {
  categories?: readonly string[] | null;
}

export const getCategories = (item: HasCategories): DishCategory[] => {
  const held = new Set(item.categories ?? []);
  const result = DISH_CATEGORIES.map((category) => category.value).filter(
    (value) => held.has(value),
  );

  return result;
};

export const getCategoryLabels = (categories: readonly DishCategory[]) =>
  DISH_CATEGORIES.filter((category) => categories.includes(category.value)).map(
    (category) => category.label,
  );

export interface CategoryCounts {
  byCategory: Map<DishCategory, number>;
  withoutCategory: number;
}

export const getCategoryCounts = (
  items: readonly HasCategories[],
): CategoryCounts => {
  const result = items.reduce<CategoryCounts>(
    (acc, item) => {
      const held = getCategories(item);
      held.forEach((value) =>
        acc.byCategory.set(value, (acc.byCategory.get(value) ?? 0) + 1),
      );

      return held.length === 0
        ? { ...acc, withoutCategory: acc.withoutCategory + 1 }
        : acc;
    },
    { byCategory: new Map(), withoutCategory: 0 },
  );

  return result;
};

export const filterByCategory = <T extends HasCategories>(
  items: readonly T[],
  filter: string,
): T[] => {
  if (filter === CATEGORY_FILTER_ANY) return [...items];
  if (filter === CATEGORY_FILTER_NONE) {
    return items.filter((item) => getCategories(item).length === 0);
  }

  const result = items.filter((item) =>
    getCategories(item).some((value) => value === filter),
  );

  return result;
};

/** The filter's pills: "Any", each category some item holds with its count, and "No category" while some item has none. */
export const getCategoryFilterOptions = (counts: CategoryCounts) => {
  const options = [
    { value: CATEGORY_FILTER_ANY, label: 'Any' },
    ...DISH_CATEGORIES.filter((category) =>
      counts.byCategory.has(category.value),
    ).map((category) => ({
      value: category.value as string,
      label: `${category.label} · ${counts.byCategory.get(category.value)}`,
      emoji: category.emoji,
    })),
    ...(counts.withoutCategory > 0
      ? [
          {
            value: CATEGORY_FILTER_NONE,
            label: `No category · ${counts.withoutCategory}`,
          },
        ]
      : []),
  ];

  return options;
};

export interface CategorySection<T> {
  /** Null is the dishes with no category, which come last. */
  category: DishCategory | null;
  items: T[];
}

/**
 * The cookbook order: one section per category in the fixed order, then the dishes with none, each keeping the order
 * given. A dish with several categories sits under the earliest one the filter leaves on screen (with one category
 * picked, that one), or under each of them when `isEverySection` is on.
 */
export const groupByCategory = <T extends HasCategories>(
  items: readonly T[],
  filter: string,
  isEverySection: boolean,
): CategorySection<T>[] => {
  const shown =
    filter === CATEGORY_FILTER_ANY || filter === CATEGORY_FILTER_NONE
      ? null
      : filter;
  const getPlaces = (item: T): (DishCategory | null)[] => {
    const held = getCategories(item).filter(
      (value) => shown === null || value === shown,
    );
    if (held.length === 0) return [null];
    return isEverySection ? held : held.slice(0, 1);
  };
  const placed = items.map((item) => ({ item, places: getPlaces(item) }));
  const order: (DishCategory | null)[] = [
    ...DISH_CATEGORIES.map((category) => category.value),
    null,
  ];
  const result = order
    .map((category) => ({
      category,
      items: placed
        .filter(({ places }) => places.includes(category))
        .map(({ item }) => item),
    }))
    .filter((section) => section.items.length > 0);

  return result;
};
