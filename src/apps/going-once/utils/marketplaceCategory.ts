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

/** Everyday words Facebook's list names differently. */
const SYNONYMS: Record<string, string[]> = {
  bike: ['bicycle'],
  couch: ['sofa'],
  tv: ['television'],
  dresser: ['dressers', 'chest'],
  fridge: ['refrigerator'],
  stroller: ['strollers', 'pram'],
  phone: ['cell'],
};

const toWords = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const isWholeWord = (word: string, typed: string) =>
  word === typed || word === `${typed}s` || word === `${typed}es`;

/** How well one typed word (or one of its synonyms) fits a category: 0 is a whole word of its last level, 3 is no fit. */
const fitOf = (leaf: string[], path: string[], typed: string): number => {
  const forms = [typed, ...(SYNONYMS[typed] ?? [])];
  if (leaf.some((word) => forms.some((form) => isWholeWord(word, form))))
    return 0;
  if (leaf.some((word) => forms.some((form) => word.startsWith(form))))
    return 1;
  if (path.some((word) => forms.some((form) => word.startsWith(form))))
    return 2;
  return 3;
};

/**
 * The categories where every typed word starts a word somewhere in the path (synonyms included),
 * best fits to the last level first then names led by the first word, then the plainest; `total` counts every match, beyond the shown `limit`.
 */
export function searchCategories(
  categories: string[],
  query: string,
  limit = MAX_CATEGORY_RESULTS,
): { results: string[]; total: number } {
  const typed = toWords(query);
  if (typed.length === 0) return { results: [], total: 0 };
  const ranked = categories
    .map((category, index) => {
      const { name, path } = splitCategory(category);
      const leaf = toWords(name);
      const above = toWords(path);
      const fits = typed.map((word) => fitOf(leaf, above, word));
      const leads = fitOf(leaf.slice(0, 1), [], typed[0]) < 3 ? 0 : 1;
      return { category, index, fits, leads, size: leaf.length };
    })
    .filter(({ fits }) => fits.every((fit) => fit < 3))
    .sort(
      (a, b) =>
        Math.min(...a.fits) - Math.min(...b.fits) ||
        a.leads - b.leads ||
        a.size - b.size ||
        a.fits.reduce((sum, fit) => sum + fit, 0) -
          b.fits.reduce((sum, fit) => sum + fit, 0) ||
        a.index - b.index,
    );
  return {
    results: ranked.slice(0, limit).map(({ category }) => category),
    total: ranked.length,
  };
}
