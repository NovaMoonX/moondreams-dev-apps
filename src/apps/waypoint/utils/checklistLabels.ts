import { createOptionMatcher } from '@/utils/optionMatchUtils';

import type { ChecklistCategory, ChecklistItem } from '@apps/waypoint/types';

/** The most labels a trip keeps; the trip's rules hold the same cap. */
export const CHECKLIST_LABEL_LIMIT = 30;
export const CHECKLIST_LABEL_MAX_LENGTH = 40;

/** How a saved label is told apart from a category in a pick (`LABEL:Gifts`). */
export const LABEL_PICK_PREFIX = 'LABEL:';

const labelMatcher = createOptionMatcher<string>({ foldPlurals: true });

/** The saved spelling of a label ("gift" finds "Gifts"), or `null` when it isn't saved. */
export function findSavedLabel(
  label: string | null,
  saved: readonly string[],
): string | null {
  const text = label?.trim() ?? '';
  return text === '' ? null : labelMatcher.match(text, [...saved]);
}

/** The label a new or changed to-do adds to the trip: a shared one's typed label that isn't saved yet. */
export function getLabelToSave(
  values: {
    category: ChecklistCategory;
    customCategoryLabel: string | null;
    isPrivate: boolean;
  },
  saved: readonly string[],
): string | null {
  const label = values.customCategoryLabel?.trim() ?? '';
  return values.isPrivate ||
    values.category !== 'OTHER' ||
    label === '' ||
    saved.length >= CHECKLIST_LABEL_LIMIT ||
    findSavedLabel(label, saved) !== null
    ? null
    : label;
}

/** The saved label a to-do carries, or `null` for a preset category or an unsaved label. */
export function getItemSavedLabel(
  item: ChecklistItem,
  saved: readonly string[],
): string | null {
  return item.category === 'OTHER'
    ? findSavedLabel(item.customCategoryLabel, saved)
    : null;
}
