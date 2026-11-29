const LEVEL_SEPARATOR = '//';
export const MAX_CATEGORY_RESULTS = 50;

/** A Marketplace category as the person reads it: its last level, and the levels above it. */
export function splitCategory(category: string): {
  name: string;
  path: string;
} {
  const levels = category.split(LEVEL_SEPARATOR);
  return {
    name: levels.at(-1) ?? category,
    path: levels.slice(0, -1).join(' › '),
  };
}

/** The categories where every typed word appears somewhere in the whole path, those whose last level starts with the first word first. */
export function searchCategories(
  categories: string[],
  query: string,
  limit = MAX_CATEGORY_RESULTS,
): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches = categories.filter((category) => {
    const lower = category.toLowerCase();
    return words.every((word) => lower.includes(word));
  });
  const rank = (category: string) =>
    splitCategory(category).name.toLowerCase().startsWith(words[0]) ? 0 : 1;
  return matches
    .map((category, index) => ({ category, index, rank: rank(category) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(({ category }) => category);
}
