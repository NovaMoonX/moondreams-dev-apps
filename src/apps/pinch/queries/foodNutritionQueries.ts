import { queryOptions } from '@tanstack/react-query';
import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';
import type { NutritionValues } from '@apps/pinch/types';

/** One USDA food as the server returns it; `per100g` may hold nulls where USDA lists no value. */
export interface FoodMatch {
  fdcId: number;
  description: string;
  per100g: NutritionValues;
  gramsEach: number | null;
  gramsPerMl: number | null;
}

type LookupRequest = { names: string[] } | { query: string };
interface LookupResponse {
  matches?: (FoodMatch | null)[];
  results?: FoodMatch[];
}

const lookupFoodNutritionCallable = httpsCallable<
  LookupRequest,
  LookupResponse
>(functions, 'lookupFoodNutrition');

const normalize = (text: string) => text.trim().toLowerCase();

export const foodNutritionKeys = {
  names: (names: string[]) =>
    ['pinch', 'foodNutrition', 'names', names.map(normalize)] as const,
  search: (query: string) =>
    ['pinch', 'foodNutrition', 'search', normalize(query)] as const,
};

/** The best USDA food for each name, in the same order; null where none fits. */
export const foodMatchesQueryOptions = (names: string[]) =>
  queryOptions({
    queryKey: foodNutritionKeys.names(names),
    queryFn: async () => {
      const { data } = await lookupFoodNutritionCallable({
        names: names.map((name) => name.trim()),
      });
      return data.matches ?? names.map(() => null);
    },
    staleTime: 24 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    retry: false,
  });

export const foodSearchQueryOptions = (query: string) =>
  queryOptions({
    queryKey: foodNutritionKeys.search(query),
    queryFn: async () => {
      const { data } = await lookupFoodNutritionCallable({
        query: query.trim(),
      });
      return data.results ?? [];
    },
    staleTime: 24 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    retry: false,
  });
