import { logger } from 'firebase-functions';

import type { ImageResult } from '../../../imageSearch/types.js';

const TOP_RESULTS = 5;

/** One of the first few https pictures a search found, chosen at random; null when none is usable. */
export const pickRecipePhoto = (
  results: readonly ImageResult[],
  random: () => number = Math.random,
) => {
  const usable = results
    .filter((result) => /^https:\/\//i.test(result.imageUrl))
    .slice(0, TOP_RESULTS);
  return usable.length === 0
    ? null
    : usable[Math.floor(random() * usable.length) % usable.length].imageUrl;
};

/** A photo for a recipe by its title; a search that fails or finds nothing is null, never an error. */
export const findRecipePhoto = async (
  search: (title: string) => Promise<readonly ImageResult[]>,
  title: string,
  random: () => number = Math.random,
) => {
  try {
    return pickRecipePhoto(await search(title), random);
  } catch (error) {
    logger.warn('Recipe photo search failed', {
      reason: error instanceof Error ? error.name : 'unknown',
    });
    return null;
  }
};
